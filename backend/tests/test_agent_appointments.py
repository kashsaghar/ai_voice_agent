import json

import pytest

import agent


class FakeResponse:
    def raise_for_status(self):
        pass

    def json(self):
        return {"appointments": [{"status": "cancelled"}]}


class FakeAsyncClient:
    def __init__(self):
        self.request = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return None

    async def get(self, url, params=None):
        self.request = (url, params)
        return FakeResponse()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("history", "expected_params"),
    [(False, None), (True, {"history": "true"})],
)
async def test_agent_requests_upcoming_or_history_appointments(
    monkeypatch, history, expected_params
):
    state = agent.ConversationState(session_id="test-session", customer_id="customer-1")
    assistant = agent.Assistant(state)
    client = FakeAsyncClient()
    monkeypatch.setattr(agent.httpx, "AsyncClient", lambda timeout: client)

    tool = next(
        tool for tool in assistant.tools if tool.info.name == "get_customer_appointments"
    )
    result = await tool.__wrapped__(assistant, None, history)

    assert client.request == (
        f"{agent.FASTAPI_BASE_URL}/api/customers/customer-1/appointments",
        expected_params,
    )
    assert json.loads(result)["appointments"][0]["status"] == "cancelled"
