import json
import httpx
from app.core import settings
from app.prompts import SYSTEM_PROMPT

async def stream_completion(message: str, response_style: str = "adaptive", api_key: str | None = None):
    s = settings()
    url = f"{s.llm_base_url.rstrip('/')}/chat/completions"
    style_guidance = {
        "adaptive": "Use a clear, smart, adaptable default style. Match the user’s demonstrated level and context.",
        "concise": "Prefer short, simple explanations and define jargon briefly.",
        "detailed": "Give fuller explanations with useful steps and examples.",
        "technical": "Use precise technical language, structured reasoning, and relevant implementation detail.",
        "focused": "Be clear, calm, direct and task-focused. Prioritize the answer and avoid unnecessary banter.",
        "playful": "Use witty, upbeat, playful banter where it fits, while keeping explanations clear and respectful.",
        "flirty": "Use light, respectful, non-explicit flirtatious banter only if the user clearly invites or reciprocates it; otherwise stay warm and neutral.",
    }.get(response_style, "Use a clear, smart, adaptable default style.")
    payload = {"model": s.llm_model, "stream": True, "messages": [
        {"role": "system", "content": SYSTEM_PROMPT + "\n\nOptional response-style preference (user-selected): " + style_guidance},
        {"role": "user", "content": message},
    ]}
    # The BYOK override is request-scoped only; never persist or log it.
    effective_key = api_key.strip() if api_key and api_key.strip() else s.llm_api_key
    async with httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15)) as client:
        async with client.stream("POST", url, headers={"Authorization": f"Bearer {effective_key}"}, json=payload) as response:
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
