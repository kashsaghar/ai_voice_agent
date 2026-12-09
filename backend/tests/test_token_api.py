import json
import time

import jwt
import pytest
from fastapi.testclient import TestClient

import agent
import main

API_KEY = "test-api-key"
API_SECRET = "test-secret-that-is-long-enough-for-hs256-signing"
SERVER_URL = "wss://test-project.livekit.cloud"
VITE_ORIGIN = "http://localhost:5173"


@pytest.fixture(autouse=True)
def livekit_env(monkeypatch):
    monkeypatch.setenv("LIVEKIT_API_KEY", API_KEY)
    monkeypatch.setenv("LIVEKIT_API_SECRET", API_SECRET)
    monkeypatch.setenv("LIVEKIT_URL", SERVER_URL)


@pytest.fixture
def client():
    return TestClient(main.app)


def request_token(client, customer_id="test-customer-123"):
    response = client.post("/api/token", json={"customer_id": customer_id})
    assert response.status_code == 200
    return response.json()


def decode(token):
    return jwt.decode(
        token,
        API_SECRET,
        algorithms=["HS256"],
        options={"verify_aud": False},
        leeway=10,
    )


def test_root_reports_the_api_is_running(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "AI Voice Agent API is running"}


def test_token_response_has_the_fields_the_frontend_reads(client):
    data = request_token(client)
    assert set(data) == {
        "serverUrl",
        "participantIdentity",
        "roomName",
        "participantToken",
        "customerId",
    }
    assert data["serverUrl"] == SERVER_URL
    assert data["roomName"].startswith("voice-room-")
    assert data["participantIdentity"].startswith("customer-")


def test_token_is_signed_with_the_secret_and_grants_room_access(client):
    data = request_token(client)
    claims = decode(data["participantToken"])
    assert claims["iss"] == API_KEY
    assert claims["sub"] == data["participantIdentity"]
    video = claims["video"]
    assert video["room"] == data["roomName"]
    assert video["roomJoin"] is True
    assert video["canPublish"] is True
    assert video["canSubscribe"] is True


def test_token_requests_the_voice_agent_dispatch(client):
    claims = decode(request_token(client)["participantToken"])
    room_config = json.dumps(claims.get("roomConfig") or claims.get("room_config"))
    assert agent.AGENT_NAME in room_config


def test_token_expires_within_ten_minutes(client):
    claims = decode(request_token(client)["participantToken"])
    remaining = claims["exp"] - time.time()
    assert 0 < remaining <= 605


def test_every_request_gets_a_fresh_room_and_identity(client):
    first = request_token(client)
    second = request_token(client)
    assert first["roomName"] != second["roomName"]
    assert first["participantIdentity"] != second["participantIdentity"]


@pytest.mark.parametrize(
    "missing", ["LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "LIVEKIT_URL"]
)
def test_missing_livekit_setting_returns_a_clean_500(client, monkeypatch, missing):
    monkeypatch.delenv(missing)
    response = client.post("/api/token", json={"customer_id": "test-customer-123"})
    assert response.status_code == 500
    assert "missing" in response.json()["detail"].lower()


def test_response_never_contains_the_api_secret(client):
    response = client.post("/api/token", json={"customer_id": "test-customer-123"})
    assert API_SECRET not in response.text


def test_token_route_only_accepts_post(client):
    assert client.get("/api/token").status_code == 405


def test_cors_allows_only_the_vite_dev_origin(client):
    preflight = {"Access-Control-Request-Method": "POST"}
    allowed = client.options("/api/token", headers={**preflight, "Origin": VITE_ORIGIN})
    blocked = client.options(
        "/api/token", headers={**preflight, "Origin": "http://evil.example"}
    )
    assert allowed.headers["access-control-allow-origin"] == VITE_ORIGIN
    assert "access-control-allow-origin" not in blocked.headers