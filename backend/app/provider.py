import json
import httpx
from app.core import settings
from app.prompts import SYSTEM_PROMPT

STYLE_GUIDANCE = {
    "adaptive": "Use a clear, smart, adaptable default style. Match the user’s demonstrated level and context.",
    "concise": "Prefer short, simple explanations and define jargon briefly.",
    "detailed": "Give fuller explanations with useful steps and examples.",
    "technical": "Use precise technical language, structured reasoning, and relevant implementation detail.",
    "focused": "Be clear, calm, direct and task-focused. Prioritize the answer and avoid unnecessary banter.",
    "playful": "Use witty, upbeat, playful banter where it fits, while keeping explanations clear and respectful.",
    "flirty": "Use light, respectful, non-explicit flirtatious banter only if the user clearly invites or reciprocates it; otherwise stay warm and neutral.",
}
_client = None


def _client_instance():
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(90, connect=10, read=90),
            limits=httpx.Limits(
                max_connections=20, max_keepalive_connections=10, keepalive_expiry=30
            ),
        )
    return _client


async def close_provider_client():
    global _client
    if _client is not None and not _client.is_closed:
        await _client.aclose()
    _client = None


def build_chat_payload(message, response_style, attachments, model, max_output_tokens):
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
    return {
        "model": model,
        "stream": True,
        "max_tokens": max_output_tokens,
        "messages": [
            {
                "role": "system",
                "content": SYSTEM_PROMPT
                + "\\n\\nOptional response-style preference (user-selected): "
                + STYLE_GUIDANCE.get(response_style, STYLE_GUIDANCE["adaptive"]),
            },
            {"role": "user", "content": parts if attachments else message},
        ],
    }


async def stream_completion(message, response_style="adaptive", api_key=None, attachments=None):
    config = settings()
    url = f"{config.llm_base_url.rstrip('/')}/chat/completions"
    payload = build_chat_payload(
        message, response_style, attachments or [], config.llm_model, config.llm_max_output_tokens
    )
    key = api_key.strip() if api_key and api_key.strip() else (config.llm_api_key or "").strip()
    if not key:
        raise RuntimeError("No LLM provider key is configured")
    client = _client_instance()
    async with client.stream(
        "POST", url, headers={"Authorization": f"Bearer {key}"}, json=payload
    ) as response:
        response.raise_for_status()
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if raw == "[DONE]":
                break
            try:
                delta = json.loads(raw)["choices"][0]["delta"].get("content")
                if isinstance(delta, str) and delta:
                    yield delta
            except (ValueError, KeyError, IndexError, TypeError):
                continue
