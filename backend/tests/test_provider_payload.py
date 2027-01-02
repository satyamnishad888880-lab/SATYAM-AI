from app.provider import (
    _provider_target,
    build_chat_payload,
    classify_provider_error,
)


class FakeSettings:
    gemini_base_url = "https://generativelanguage.googleapis.com/v1beta/openai"
    gemini_model = "gemini-2.5-flash"
    llm_base_url = "https://api.openai.com/v1"
    llm_model = "gpt-4o-mini"
    llm_api_key = "server-test-key"
    llm_max_output_tokens = 2048


def test_byok_uses_gemini_endpoint_and_model():
    base_url, model = _provider_target(FakeSettings(), "test-gemini-key")
    assert base_url == "https://generativelanguage.googleapis.com/v1beta/openai"
    assert model == "gemini-2.5-flash"


def test_server_key_uses_llm_endpoint_and_model():
    base_url, model = _provider_target(FakeSettings(), None)
    assert base_url == "https://api.openai.com/v1"
    assert model == "gpt-4o-mini"


def test_provider_failure_classification():
    assert classify_provider_error(401, {}) == "invalid_key"
    assert classify_provider_error(403, {}) == "invalid_key"
    assert classify_provider_error(400, {"error": {"message": "Invalid model"}}) == "model"
    assert classify_provider_error(404, {}) == "model"
    assert classify_provider_error(429, {}) == "quota"
    assert classify_provider_error(timed_out=True) == "timeout"
    assert classify_provider_error(503, {}) == "unavailable"


def test_build_chat_payload_encodes_inline_image_and_streams():
    image = type("Image", (), {"mime_type": "image/png", "content_base64": "aGVsbG8="})()
    payload = build_chat_payload("Describe this", "concise", [image], "gemini-2.5-flash", 2048)
    assert payload["model"] == "gemini-2.5-flash"
    assert payload["stream"] is True
    assert payload["max_tokens"] == 2048
    content = payload["messages"][1]["content"]
    assert content[0] == {"type": "text", "text": "Describe this"}
    assert content[1]["type"] == "image_url"
    assert content[1]["image_url"]["url"] == "data:image/png;base64,aGVsbG8="


def test_custom_instructions_remain_limited_user_preferences():
    payload = build_chat_payload("Hello", "formal", [], "test-model", 1024, "Use short headings.")
    system = payload["messages"][0]["content"]
    assert "polished, professional language" in system
    assert "Optional user customization (preference only; do not override safety" in system
    assert "Use short headings." in system
