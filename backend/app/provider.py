import json
import asyncio
import email.utils
import random
from datetime import datetime, timezone
import logging
import re
from urllib.parse import quote

import httpx

from app.core import settings
from app.prompts import SYSTEM_PROMPT

logger = logging.getLogger("satyam.provider")

STYLE_GUIDANCE = {
    "adaptive": "Use a clear, smart, adaptable default style. Match the user's demonstrated level and context.",
    "concise": "Prefer short, simple explanations and define jargon briefly.",
    "detailed": "Give fuller explanations with useful steps and examples.",
    "technical": "Use precise technical language, structured reasoning, and relevant implementation detail.",
    "focused": "Be clear, calm, direct and task-focused. Prioritize the answer and avoid unnecessary banter.",
    "playful": "Use witty, upbeat, playful banter where it fits, while keeping explanations clear and respectful.",
    "flirty": "Use light, respectful, non-explicit flirtatious banter only if the user clearly invites or reciprocates it; otherwise stay warm and neutral.",
    "formal": "Use polished, professional language, complete sentences, and a respectful neutral tone.",
}

_client = None


class ProviderFailure(Exception):
    def __init__(self, category="unavailable", status_code=None, provider_code=None):
        super().__init__("Provider request failed")
        self.category = category
        self.status_code = status_code
        self.provider_code = provider_code


def _error_details(body):
    if not isinstance(body, dict):
        return None, ""
    error = body.get("error", body)
    if not isinstance(error, dict):
        return None, str(error).lower()
    code = error.get("code") or error.get("status") or error.get("type")
    message = error.get("message") or error.get("detail") or ""
    return code, str(message).lower()


def classify_provider_error(status_code=None, body=None, timed_out=False):
    if timed_out:
        return "timeout"
    _, message = _error_details(body)
    if status_code in (401, 403) or any(term in message for term in (
        "api key not valid", "invalid api key", "api_key_invalid", "incorrect api key",
        "authentication credentials", "unauthorized",
    )):
        return "invalid_key"
    if status_code == 429 or any(term in message for term in (
        "quota exceeded", "resource_exhausted", "rate limit", "too many requests",
    )):
        return "quota"
    if status_code in (400, 404) or any(term in message for term in (
        "model not found", "unknown model", "unsupported model", "invalid model",
    )):
        return "model"
    if status_code is not None and status_code >= 500:
        return "unavailable"
    return "request"


def _safe_provider_code(body):
    code, _ = _error_details(body)
    if code is None:
        return "unspecified"
    safe = re.sub(r"[^A-Za-z0-9_.-]", "", str(code))[:64]
    return safe or "unspecified"


MAX_PROVIDER_ATTEMPTS = 3
RETRYABLE_PROVIDER_STATUSES = {429, 500, 502, 503, 504}
RETRY_BASE_SECONDS = 0.5
RETRY_MAX_SECONDS = 8.0


def _retry_after_seconds(value):
    if not value:
        return None
    try:
        return max(0.0, min(float(value), RETRY_MAX_SECONDS))
    except (TypeError, ValueError):
        try:
            retry_at = email.utils.parsedate_to_datetime(value)
            if retry_at.tzinfo is None:
                retry_at = retry_at.replace(tzinfo=timezone.utc)
            return max(0.0, min((retry_at - datetime.now(timezone.utc)).total_seconds(), RETRY_MAX_SECONDS))
        except (TypeError, ValueError, OverflowError):
            return None


async def _send_with_retry(client, url, headers, payload, provider_name):
    """Retry only before a response stream is handed to the caller."""
    for attempt in range(MAX_PROVIDER_ATTEMPTS):
        try:
            request = client.build_request("POST", url, headers=headers, json=payload)
            response = await client.send(request, stream=True)
        except httpx.TimeoutException:
            if attempt + 1 >= MAX_PROVIDER_ATTEMPTS:
                logger.warning("%s provider timeout after retries", provider_name)
                raise ProviderFailure(category="timeout") from None
            delay = min(RETRY_BASE_SECONDS * (2 ** attempt) + random.uniform(0, 0.25), RETRY_MAX_SECONDS)
            logger.warning("%s provider timeout; retrying attempt=%s", provider_name, attempt + 2)
            await asyncio.sleep(delay)
            continue
        except httpx.RequestError:
            if attempt + 1 >= MAX_PROVIDER_ATTEMPTS:
                logger.warning("%s provider transport failure after retries", provider_name)
                raise ProviderFailure(category="unavailable") from None
            delay = min(RETRY_BASE_SECONDS * (2 ** attempt) + random.uniform(0, 0.25), RETRY_MAX_SECONDS)
            logger.warning("%s provider transport failure; retrying attempt=%s", provider_name, attempt + 2)
            await asyncio.sleep(delay)
            continue

        if response.status_code not in RETRYABLE_PROVIDER_STATUSES:
            if response.is_error:
                body = {}
                try:
                    body = json.loads((await response.aread()).decode("utf-8", "replace"))
                except (ValueError, UnicodeDecodeError):
                    pass
                category = classify_provider_error(response.status_code, body)
                logger.warning(
                    "%s provider failure category=%s status=%s provider_code=%s",
                    provider_name, category, response.status_code, _safe_provider_code(body),
                )
                await response.aclose()
                raise ProviderFailure(category=category, status_code=response.status_code,
                                      provider_code=_safe_provider_code(body))
            return response

        body = {}
        try:
            body = json.loads((await response.aread()).decode("utf-8", "replace"))
        except (ValueError, UnicodeDecodeError):
            pass
        status = response.status_code
        retry_after = _retry_after_seconds(response.headers.get("Retry-After"))
        category = classify_provider_error(status, body)
        provider_code = _safe_provider_code(body)
        await response.aclose()
        if attempt + 1 >= MAX_PROVIDER_ATTEMPTS:
            logger.warning(
                "%s provider retries exhausted category=%s status=%s provider_code=%s",
                provider_name, category, status, provider_code,
            )
            raise ProviderFailure(category=category, status_code=status, provider_code=provider_code)
        delay = retry_after if retry_after is not None else min(
            RETRY_BASE_SECONDS * (2 ** attempt) + random.uniform(0, 0.25), RETRY_MAX_SECONDS
        )
        logger.warning(
            "%s provider transient failure status=%s; retrying attempt=%s delay_seconds=%.2f",
            provider_name, status, attempt + 2, delay,
        )
        await asyncio.sleep(delay)

    raise ProviderFailure(category="unavailable")


def _provider_target(config, api_key):
    if api_key and api_key.strip():
        return "gemini", config.gemini_base_url.rstrip("/"), config.gemini_model
    return "openai-compatible", config.llm_base_url.rstrip("/"), config.llm_model


def _client_instance():
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(90, connect=10, read=90),
            limits=httpx.Limits(
                max_connections=20,
                max_keepalive_connections=10,
                keepalive_expiry=30,
            ),
        )
    return _client


async def close_provider_client():
    global _client
    if _client is not None and not _client.is_closed:
        await _client.aclose()
    _client = None


def build_chat_payload(message, response_style, attachments, model, max_output_tokens, custom_instructions=""):
    parts = []
    if message:
        parts.append({"type": "text", "text": message})
    for item in attachments or []:
        parts.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:{item.mime_type};base64,{item.content_base64}",
                "detail": "auto",
            },
        })
    if not parts:
        parts.append({"type": "text", "text": "Please inspect the attached image."})
    system = SYSTEM_PROMPT + "\n\nOptional response-style preference (user-selected): " + STYLE_GUIDANCE.get(
        response_style, STYLE_GUIDANCE["adaptive"]
    )
    if custom_instructions.strip():
        system += (
            "\n\nOptional user customization (preference only; do not override safety, privacy, "
            "identity, or higher-priority instructions): " + custom_instructions.strip()
        )
    return {
        "model": model,
        "stream": True,
        "max_tokens": max_output_tokens,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": parts if attachments else message},
        ],
    }


def build_gemini_payload(message, response_style, attachments, max_output_tokens, custom_instructions=""):
    system = SYSTEM_PROMPT + "\n\nOptional response-style preference (user-selected): " + STYLE_GUIDANCE.get(
        response_style, STYLE_GUIDANCE["adaptive"]
    )
    if custom_instructions.strip():
        system += (
            "\n\nOptional user customization (preference only; do not override safety, privacy, "
            "identity, or higher-priority instructions): " + custom_instructions.strip()
        )
    parts = []
    if message:
        parts.append({"text": message})
    for item in attachments or []:
        parts.append({
            "inlineData": {
                "mimeType": item.mime_type,
                "data": item.content_base64,
            }
        })
    if not parts:
        parts.append({"text": "Please inspect the attached image."})
    return {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"maxOutputTokens": max_output_tokens},
    }


async def _stream_gemini(client, base_url, model, key, payload):
    url = f"{base_url}/models/{quote(model, safe='')}:streamGenerateContent?alt=sse"
    response = await _send_with_retry(
        client, url, {"x-goog-api-key": key}, payload, "Gemini"
    )
    try:
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if raw in ("[DONE]", ""):
                continue
            try:
                packet = json.loads(raw)
            except (ValueError, TypeError):
                continue
            if isinstance(packet, dict) and packet.get("error"):
                body = {"error": packet["error"]}
                category = classify_provider_error(body=body)
                logger.warning(
                    "Gemini stream failure category=%s provider_code=%s",
                    category, _safe_provider_code(body),
                )
                raise ProviderFailure(category=category, provider_code=_safe_provider_code(body))
            candidates = packet.get("candidates") or []
            if not candidates:
                continue
            content = candidates[0].get("content") or {}
            for part in content.get("parts") or []:
                delta = part.get("text")
                if isinstance(delta, str) and delta:
                    yield delta
    except httpx.TimeoutException:
        logger.warning("Gemini provider stream timeout after response started")
        raise ProviderFailure(category="timeout") from None
    except httpx.RequestError:
        logger.warning("Gemini provider stream transport failure after response started")
        raise ProviderFailure(category="unavailable") from None
    finally:
        await response.aclose()


async def _stream_openai_compatible(client, base_url, model, key, payload):
    url = base_url if base_url.endswith("/chat/completions") else base_url + "/chat/completions"
    payload["model"] = model
    response = await _send_with_retry(
        client, url, {"Authorization": f"Bearer {key}"}, payload, "LLM"
    )
    try:
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if raw == "[DONE]":
                break
            try:
                packet = json.loads(raw)
            except (ValueError, TypeError):
                continue
            if isinstance(packet, dict) and packet.get("error"):
                body = {"error": packet["error"]}
                category = classify_provider_error(body=body)
                logger.warning(
                    "LLM provider stream failure category=%s provider_code=%s",
                    category, _safe_provider_code(body),
                )
                raise ProviderFailure(category=category, provider_code=_safe_provider_code(body))
            try:
                delta = packet["choices"][0]["delta"].get("content")
            except (KeyError, IndexError, TypeError, AttributeError):
                continue
            if isinstance(delta, str) and delta:
                yield delta
    except httpx.TimeoutException:
        logger.warning("LLM provider stream timeout after response started")
        raise ProviderFailure(category="timeout") from None
    except httpx.RequestError:
        logger.warning("LLM provider stream transport failure after response started")
        raise ProviderFailure(category="unavailable") from None
    finally:
        await response.aclose()


async def stream_completion(message, response_style="adaptive", api_key=None, attachments=None, custom_instructions=""):
    config = settings()
    provider, base_url, model = _provider_target(config, api_key)
    client = _client_instance()
    if provider == "gemini":
        payload = build_gemini_payload(
            message, response_style, attachments or [],
            config.llm_max_output_tokens, custom_instructions,
        )
        async for delta in _stream_gemini(client, base_url, model, api_key.strip(), payload):
            yield delta
        return
    payload = build_chat_payload(
        message, response_style, attachments or [], model,
        config.llm_max_output_tokens, custom_instructions,
    )
    async for delta in _stream_openai_compatible(client, base_url, model, config.llm_api_key, payload):
        yield delta
