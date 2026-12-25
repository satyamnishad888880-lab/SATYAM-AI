import json
import httpx
from app.core import settings
from app.prompts import SYSTEM_PROMPT

async def stream_completion(message: str):
    s = settings()
    url = f"{s.llm_base_url.rstrip('/')}/chat/completions"
    payload = {"model": s.llm_model, "stream": True, "messages": [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": message},
    ]}
    async with httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15)) as client:
        async with client.stream("POST", url, headers={"Authorization": f"Bearer {s.llm_api_key}"}, json=payload) as response:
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
