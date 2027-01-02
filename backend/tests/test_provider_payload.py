from app.provider import (
    _provider_target,
    build_chat_payload,
    build_gemini_payload,
    classify_provider_error,
)


class FakeSettings:
    gemini_base_url = "https://generativelanguage.googleapis.com/v1beta"
    gemini_model = "gemini-3.8-flash"
    llm_base_url = "https://api.openai.com/v1"
    llm_model = "gpt-4o-mini"
    llm_api_key = "server-test-key"
    llm_max_output_tokens = 2048


def test_byok_uses_native_gemini_endpoint_and_model():
    provider, base_url, model = _provider_target(FakeSettings(), "test-gemini-key")
    assert provider == "gemini"
    assert base_url == "https://generativelanguage.googleapis.com/v1beta"
    assert model == "gemini-3.8-flash"


def test_server_key_uses_configured_llm_endpoint_and_model():
    provider, base_url, model = _provider_target(FakeSettings(), None)
    assert provider == "openai-compatible"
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


def test_gemini_payload_uses_native_content_and_image_parts():
    image = type("Image", (), {"mime_type": "image/png", "content_base64": "aGVsbG8="})()
    payload = build_gemini_payload("Describe this", "concise", [image], 2048, "Use short headings.")
    assert payload["generationConfig"]["maxOutputTokens"] == 2048
    assert "Optional response-style preference" in payload["systemInstruction"]["parts"][0]["text"]
    assert "Use short headings." in payload["systemInstruction"]["parts"][0]["text"]
    parts = payload["contents"][0]["parts"]
    assert parts[0] == {"text": "Describe this"}
    assert parts[1] == {"inline_data": {"mime_type": "image/png", "data": "aGVsbG8="}}


def test_openai_compatible_payload_preserves_existing_contract():
    payload = build_chat_payload("Hello", "formal", [], "gpt-test", 1024, "Use short headings.")
    assert payload["model"] == "gpt-test"
    assert payload["stream"] is True
    assert payload["max_tokens"] == 1024
    system = payload["messages"][0]["content"]
    assert "polished, professional language" in system
    assert "Optional user customization (preference only; do not override safety" in system
    assert "Use short headings." in system
