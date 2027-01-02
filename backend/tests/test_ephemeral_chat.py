import base64
import importlib
from uuid import uuid4
from fastapi.testclient import TestClient
from app.auth_service import VerifiedSession


def test_chat_stream_is_authenticated_and_ephemeral(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    monkeypatch.setenv("LLM_API_KEY", "test-llm-key")
    monkeypatch.setenv("RESEND_API_KEY", "test-resend-key")
    monkeypatch.setenv("RESEND_FROM_EMAIL", "SATYAM AI <test@example.com>")
    monkeypatch.setenv("OTP_PEPPER", "test-otp-pepper-with-more-than-32-characters")
    monkeypatch.setenv("SESSION_SIGNING_KEY", "test-session-signing-key-with-more-than-32-characters")
    monkeypatch.setenv("CORS_ORIGINS", "https://web.example")
    from app.core.config import settings
    settings.cache_clear()
    main = importlib.import_module("app.main")
    received = []
    async def fake_stream_completion(message, response_style="adaptive", api_key=None, attachments=None):
        received.append({"key": api_key, "attachments": attachments or []})
        yield f"echo: {message or 'image'} [{response_style}]"
    monkeypatch.setattr(main, "stream_completion", fake_stream_completion)
    identity = VerifiedSession(str(uuid4()), "user@example.com", "session-123")
    main.app.dependency_overrides[main.require_user] = lambda: identity
    client = TestClient(main.app)
    png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8WQAAAAASUVORK5CYII="
    png_size = len(base64.b64decode(png_b64))
    try:
        preflight = client.options(
            "/api/auth/send-otp",
            headers={
                "Origin": "https://localhost",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers["access-control-allow-origin"] == "https://localhost"
        rejected = client.post(
            "/api/auth/send-otp",
            json={"email": "user@example.com"},
            headers={"Origin": "https://malicious.example"},
        )
        assert rejected.status_code == 403

        payload = {"conversation_id": str(uuid4()), "message": "ephemeral hello", "attachments": [], "response_style": "concise"}
        response = client.post("/api/v1/chat/stream", json=payload)
        assert response.status_code == 200 and "echo: ephemeral hello [concise]" in response.text and "[DONE]" in response.text
        assert received[-1] == {"key": None, "attachments": []}
        byok = client.post("/api/v1/chat/stream", json=payload, headers={"X-Satyam-Provider-Key": "test-byok-secret"})
        assert byok.status_code == 200 and received[-1]["key"] == "test-byok-secret"
        assert "test-byok-secret" not in byok.text and b"test-byok-secret" not in byok.request.content
        photo = {**payload, "message": "What is in this photo?", "attachments": [{"name": "tiny.png", "mime_type": "image/png", "size": png_size, "content_base64": png_b64}]}
        image_response = client.post("/api/v1/chat/stream", json=photo)
        assert image_response.status_code == 200 and received[-1]["attachments"][0].mime_type == "image/png"
        assert client.post("/api/v1/chat/stream", json={**photo, "message": ""}).status_code == 200
        wrong_mime = {**photo, "attachments": [{**photo["attachments"][0], "mime_type": "image/jpeg"}]}
        assert client.post("/api/v1/chat/stream", json=wrong_mime).status_code == 422
        too_large = {**photo, "attachments": [{**photo["attachments"][0], "size": 5*1024*1024+1}]}
        assert client.post("/api/v1/chat/stream", json=too_large).status_code == 422
    finally:
        main.app.dependency_overrides.pop(main.require_user, None)
        settings.cache_clear()
