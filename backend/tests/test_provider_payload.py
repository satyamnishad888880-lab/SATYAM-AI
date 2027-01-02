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
    assert parts[1] == {"inlineData": {"mimeType": "image/png", "data": "aGVsbG8="}}


def test_openai_compatible_payload_preserves_existing_contract():
    payload = build_chat_payload("Hello", "formal", [], "gpt-test", 1024, "Use short headings.")
    assert payload["model"] == "gpt-test"
    assert payload["stream"] is True
    assert payload["max_tokens"] == 1024
    system = payload["messages"][0]["content"]
    assert "polished, professional language" in system
    assert "Optional user customization (preference only; do not override safety" in system
    assert "Use short headings." in system


import asyncio
import unittest
import httpx
import app.provider as provider


class ProviderRetryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.delays = []
        self.original_sleep = provider.asyncio.sleep

        async def fake_sleep(delay):
            self.delays.append(delay)

        provider.asyncio.sleep = fake_sleep

    async def asyncTearDown(self):
        provider.asyncio.sleep = self.original_sleep

    async def test_retries_429_then_returns_successful_stream(self):
        calls = []

        async def handler(request):
            calls.append(request)
            if len(calls) == 1:
                return httpx.Response(429, headers={"Retry-After": "1"}, json={"error": {"message": "rate limited"}})
            return httpx.Response(200, content='data: {"candidates":[]}\\n\\n')

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            response = await provider._send_with_retry(client, "https://provider.test/generate", {}, {}, "Gemini")
            self.assertEqual(response.status_code, 200)
            await response.aclose()
        self.assertEqual(len(calls), 2)
        self.assertEqual(self.delays, [1.0])

    async def test_retries_503_with_bounded_backoff(self):
        calls = []

        async def handler(request):
            calls.append(request)
            if len(calls) < 3:
                return httpx.Response(503, json={"error": {"message": "temporarily unavailable"}})
            return httpx.Response(200, content="data: [DONE]\\n\\n")

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            response = await provider._send_with_retry(client, "https://provider.test/generate", {}, {}, "Gemini")
            self.assertEqual(response.status_code, 200)
            await response.aclose()
        self.assertEqual(len(calls), 3)
        self.assertEqual(len(self.delays), 2)
        self.assertTrue(all(0 <= delay <= provider.RETRY_MAX_SECONDS for delay in self.delays))

    async def test_does_not_retry_non_transient_400(self):
        calls = []

        async def handler(request):
            calls.append(request)
            return httpx.Response(400, json={"error": {"message": "bad request"}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaises(provider.ProviderFailure) as raised:
                await provider._send_with_retry(client, "https://provider.test/generate", {}, {}, "Gemini")
        self.assertEqual(raised.exception.category, "model")
        self.assertEqual(len(calls), 1)

    async def test_503_exhaustion_returns_provider_failure_not_network_error(self):
        calls = []

        async def handler(request):
            calls.append(request)
            return httpx.Response(503, json={"error": {"message": "unavailable"}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaises(provider.ProviderFailure) as raised:
                await provider._send_with_retry(client, "https://provider.test/generate", {}, {}, "Gemini")
        self.assertEqual(raised.exception.category, "unavailable")
        self.assertEqual(len(calls), provider.MAX_PROVIDER_ATTEMPTS)
