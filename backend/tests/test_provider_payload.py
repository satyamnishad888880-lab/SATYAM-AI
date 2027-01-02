from app.provider import build_chat_payload, _is_invalid_key

def test_build_chat_payload_encodes_inline_image_and_streams():
 image=type("Image",(),{"mime_type":"image/png","content_base64":"aGVsbG8="})()
 payload=build_chat_payload("Describe this","concise",[image],"gemini-3.8-flash",2048)
 assert payload["model"]=="gemini-3.8-flash" and payload["stream"] is True and payload["max_tokens"]==2048
 content=payload["messages"][1]["content"]
 assert content[0]=={"type":"text","text":"Describe this"}
 assert content[1]["type"]=="image_url"
 assert content[1]["image_url"]["url"]=="data:image/png;base64,aGVsbG8="

def test_invalid_gemini_key_is_classified_without_exposing_key():
 assert _is_invalid_key(401,{})
 assert _is_invalid_key(400,{"error":{"message":"API key not valid"}})
 assert not _is_invalid_key(429,{"error":{"message":"Quota exceeded"}})

def test_system_prompt_style_guidance_uses_real_line_breaks():
 payload=build_chat_payload("Hello","concise",[],"test-model",1024)
 system=payload["messages"][0]["content"]
 assert "\n\nOptional response-style preference" in system
 assert "\\n\\nOptional response-style preference" not in system

def test_custom_instructions_are_appended_as_limited_user_preferences():
 payload=build_chat_payload("Hello","formal",[],"test-model",1024,"Use short headings.")
 system=payload["messages"][0]["content"]
 assert "polished, professional language" in system
 assert "Optional user customization (preference only; do not override safety" in system
 assert "Use short headings." in system
