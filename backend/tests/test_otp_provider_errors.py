import httpx
import pytest
from fastapi.testclient import TestClient

from app import otp_main


PAYLOAD = {
    "conversation_id": "00000000-0000-0000-0000-000000000001",
    "message": "hello",
    "attachments": [],
    "response_style": "adaptive",
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai")
    monkeypatch.setenv("LLM_MODEL", "gemini-helium")
    otp_main.app.dependency_overrides[otp_main.require_otp_user] = lambda: {"user_id": "test-user"}
    with TestClient(otp_main.app) as test_client:
        yield test_client
    otp_main.app.dependency_overrides.pop(otp_main.require_otp_user, None)


def test_missing_byok_returns_actionable_400(client):
    response = client.post("/api/v1/chat/stream", json=PAYLOAD)
    assert response.status_code == 400
    assert response.json()["detail"] == "Add your Gemini API key in Settings to start chatting."


class FakeUpstream:
    def __init__(self, status_code):
        self.status_code = status_code
        self.is_error = True

    async def aclose(self):
        return None


class FakeAsyncClient:
    def __init__(self, status_code=None, error=None, **_kwargs):
        self.status_code = status_code
        self.error = error

    def build_request(self, *_args, **_kwargs):
        return object()

    async def send(self, request, stream=True):
        if self.error:
            raise self.error
        return FakeUpstream(self.status_code)

    async def aclose(self):
        return None


@pytest.mark.parametrize(
    ("upstream_status", "expected_status", "expected_code", "message_part"),
    [
        (401, 401, "PROVIDER_KEY_INVALID", "Gemini API key invalid"),
        (429, 429, None, "quota"),
        (500, 503, None, "temporarily unavailable"),
    ],
)
def test_provider_errors_are_actionable(client, monkeypatch, upstream_status, expected_status, expected_code, message_part):
    monkeypatch.setattr(
        otp_main.httpx,
        "AsyncClient",
        lambda **kwargs: FakeAsyncClient(status_code=upstream_status, **kwargs),
    )
    response = client.post(
        "/api/v1/chat/stream",
        json=PAYLOAD,
        headers={"X-Satyam-Provider-Key": "test-provider-key"},
    )
    assert response.status_code == expected_status
    detail = response.json()["detail"]
    if expected_code:
        assert detail["code"] == expected_code
        message = detail["message"]
    else:
        message = detail
    assert message_part.lower() in message.lower()
    assert "test-provider-key" not in response.text


def test_provider_timeout_returns_503(client, monkeypatch):
    def make_client(**kwargs):
        request = object()
        return FakeAsyncClient(error=httpx.ReadTimeout("provider timeout", request=request), **kwargs)

    monkeypatch.setattr(otp_main.httpx, "AsyncClient", make_client)
    response = client.post(
        "/api/v1/chat/stream",
        json=PAYLOAD,
        headers={"X-Satyam-Provider-Key": "test-provider-key"},
    )
    assert response.status_code == 503
    assert "too long to respond" in response.json()["detail"].lower()
    assert "test-provider-key" not in response.text
