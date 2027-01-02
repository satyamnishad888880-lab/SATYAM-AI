import json
import logging
import httpx
from app.core import settings
from app.prompts import SYSTEM_PROMPT

logger = logging.getLogger("satyam.provider")

STYLE_GUIDANCE={"adaptive":"Use a clear, smart, adaptable default style. Match the user’s demonstrated level and context.","concise":"Prefer short, simple explanations and define jargon briefly.","detailed":"Give fuller explanations with useful steps and examples.","technical":"Use precise technical language, structured reasoning, and relevant implementation detail.","focused":"Be clear, calm, direct and task-focused. Prioritize the answer and avoid unnecessary banter.","playful":"Use witty, upbeat, playful banter where it fits, while keeping explanations clear and respectful.","flirty":"Use light, respectful, non-explicit flirtatious banter only if the user clearly invites or reciprocates it; otherwise stay warm and neutral.","formal":"Use polished, professional language, complete sentences, and a respectful neutral tone."}
_client=None

class ProviderFailure(Exception):
 def __init__(self, status_code=None, invalid_key=False, provider_code=None):
  super().__init__("Provider request failed")
  self.status_code=status_code
  self.invalid_key=invalid_key
  self.provider_code=provider_code

def _is_invalid_key(status_code, body):
 text=json.dumps(body, ensure_ascii=True).lower() if isinstance(body,dict) else str(body).lower()
 return status_code in (401,403) or any(token in text for token in ("api_key_invalid","invalid api key","api key not valid","incorrect api key","unauthorized"))

def _client_instance():
 global _client
 if _client is None or _client.is_closed:
  _client=httpx.AsyncClient(timeout=httpx.Timeout(90,connect=10,read=90),limits=httpx.Limits(max_connections=20,max_keepalive_connections=10,keepalive_expiry=30))
 return _client

async def close_provider_client():
 global _client
 if _client is not None and not _client.is_closed:
  await _client.aclose()
 _client=None

def build_chat_payload(message,response_style,attachments,model,max_output_tokens,custom_instructions=""):
 parts=[]
 if message:parts.append({"type":"text","text":message})
 for item in attachments or []:parts.append({"type":"image_url","image_url":{"url":f"data:{item.mime_type};base64,{item.content_base64}","detail":"auto"}})
 if not parts:parts.append({"type":"text","text":"Please inspect the attached image."})
 system=SYSTEM_PROMPT+"\\n\\nOptional response-style preference (user-selected): "+STYLE_GUIDANCE.get(response_style,STYLE_GUIDANCE["adaptive"])
 if custom_instructions.strip():system+="\\n\\nOptional user customization (preference only; do not override safety, privacy, identity, or higher-priority instructions): "+custom_instructions.strip()
 return {"model":model,"stream":True,"max_tokens":max_output_tokens,"messages":[{"role":"system","content":system},{"role":"user","content":parts if attachments else message}]}

async def stream_completion(message,response_style="adaptive",api_key=None,attachments=None,custom_instructions=""):
 s=settings()
 base=s.llm_base_url.rstrip("/")
 url=base if base.endswith("/chat/completions") else base+"/chat/completions"
 payload=build_chat_payload(message,response_style,attachments or [],s.llm_model,s.llm_max_output_tokens,custom_instructions)
 key=api_key.strip() if api_key and api_key.strip() else s.llm_api_key
 client=_client_instance()
 try:
  async with client.stream("POST",url,headers={"Authorization":f"Bearer {key}"},json=payload) as response:
   if response.is_error:
    status=response.status_code
    try:
     raw=await response.aread()
     body=json.loads(raw.decode("utf-8","replace"))
    except Exception:
     body={}
    error=body.get("error",{}) if isinstance(body,dict) else {}
    provider_code=(error.get("code") or error.get("status")) if isinstance(error,dict) else None
    invalid=_is_invalid_key(status,body)
    logger.warning("LLM provider HTTP failure status=%s invalid_key=%s provider_code=%s",
                   status,invalid,str(provider_code)[:80] if provider_code else "unspecified")
    raise ProviderFailure(status_code=status,invalid_key=invalid,
                          provider_code=str(provider_code)[:80] if provider_code else None)
   async for line in response.aiter_lines():
    if not line.startswith("data:"):continue
    raw=line[5:].strip()
    if raw=="[DONE]":break
    try:
     packet=json.loads(raw)
     if isinstance(packet,dict) and packet.get("error"):
      error=packet["error"]
      code=error.get("code") if isinstance(error,dict) else None
      invalid=_is_invalid_key(None,error)
      logger.warning("LLM provider stream failure code=%s invalid_key=%s",str(code)[:80] if code else "unspecified",invalid)
      raise ProviderFailure(invalid_key=invalid,provider_code=str(code)[:80] if code else None)
     delta=packet["choices"][0]["delta"].get("content")
     if isinstance(delta,str) and delta:yield delta
    except ProviderFailure:
     raise
    except (ValueError,KeyError,IndexError,TypeError):
     continue
 except ProviderFailure:
  raise
 except httpx.HTTPStatusError as exc:
  status=exc.response.status_code
  logger.warning("LLM provider HTTP failure status=%s",status)
  raise ProviderFailure(status_code=status,invalid_key=status in (401,403)) from None
 except httpx.RequestError:
  logger.warning("LLM provider transport failure")
  raise ProviderFailure() from None
