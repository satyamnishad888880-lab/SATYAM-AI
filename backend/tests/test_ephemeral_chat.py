import importlib
import inspect
from uuid import uuid4

from fastapi.testclient import TestClient


def test_chat_stream_is_authenticated_and_ephemeral(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "test-anon-key")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    monkeypatch.setenv("LLM_API_KEY", "test-llm-key")

    from app.core.config import settings
    settings.cache_clear()
    main = importlib.import_module("app.main")

    received_keys = []

    async def fake_stream_completion(message, response_style="adaptive", api_key=None):
        received_keys.append(api_key)
        yield f"echo: {message} [{response_style}]"

    monkeypatch.setattr(main, "stream_completion", fake_stream_completion)
    main.app.dependency_overrides[main.require_user] = lambda: {"user_id": str(uuid4())}
    client = TestClient(main.app)

    try:
        payload = {
            "conversation_id": str(uuid4()),
            "message": "ephemeral hello",
            "attachments": [],
            "response_style": "concise",
        }
        response = client.post("/api/v1/chat/stream", json=payload)
        assert response.status_code == 200
        assert "echo: ephemeral hello [concise]" in response.text
        assert "[DONE]" in response.text
        assert "idempotency-key" not in response.request.headers
        assert received_keys == [None]

        byok_response = client.post("/api/v1/chat/stream", json=payload,
            headers={"X-Satyam-Provider-Key": "test-byok-secret"})
        assert byok_response.status_code == 200
        assert received_keys[-1] == "test-byok-secret"
        assert "test-byok-secret" not in byok_response.text
        assert b"test-byok-secret" not in byok_response.request.content

        route_source = inspect.getsource(main.chat_stream)
        assert "ChatService" not in route_source
        assert ".table(" not in route_source
        assert ".rpc(" not in route_source
    finally:
        main.app.dependency_overrides.pop(main.require_user, None)
        settings.cache_clear()
