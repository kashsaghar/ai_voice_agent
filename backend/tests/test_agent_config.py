from unittest.mock import MagicMock, patch
from datetime import date

from livekit.agents import Agent

import agent
from service_catalog import SERVICE_CATALOG


def test_assistant_is_a_voice_friendly_agent():
    state = agent.ConversationState(session_id="test-session", customer_id="test-customer")
    assistant = agent.Assistant(state)
    text = assistant.instructions.lower()
    assert isinstance(assistant, Agent)
    assert "short" in text
    assert "emoji" in text
    assert "markdown" in text


def test_assistant_uses_only_the_fixed_service_catalog_and_known_center_facts():
    state = agent.ConversationState(session_id="test-session", customer_id="test-customer")
    assistant = agent.Assistant(state)
    text = assistant.instructions.lower()

    for service in SERVICE_CATALOG:
        assert service.name.lower() in text
        assert service.description.lower() in text

    assert "massage" not in text
    assert "not available" in text
    assert "monday-friday: 9:00 am to 5:00 pm" in text
    assert "saturday: 10:00 am to 2:00 pm" in text
    assert "sunday: closed" in text
    assert "services@gmail.com" in text
    assert "do not invent a phone number or address" in text
    assert "full name" in text
    assert "contact number" in text
    assert "explicit confirmation" in text
    assert "history=true" in text


def test_assistant_includes_current_date_and_natural_date_time_speech():
    state = agent.ConversationState(session_id="test-session", customer_id="test-customer")
    assistant = agent.Assistant(state)
    text = assistant.instructions.lower()

    assert f"current date: {date.today().isoformat()}" in text
    assert "say appointment times naturally, such as 2 pm" in text
    assert "say dates naturally" in text


def test_assistant_registers_each_appointment_tool_once():
    state = agent.ConversationState(session_id="test-session", customer_id="test-customer")
    assistant = agent.Assistant(state)
    tool_names = [tool.info.name for tool in assistant.tools]

    assert len(tool_names) == len(set(tool_names))
    assert "get_customer_appointments" in tool_names
    assert "book_appointment" in tool_names
    assert "reschedule_appointment" in tool_names


def test_prewarm_loads_silero_vad_once_into_process_userdata():
    proc = MagicMock()
    proc.userdata = {}
    with patch.object(agent.silero.VAD, "load", return_value="fake-vad") as load:
        agent.prewarm(proc)
    load.assert_called_once()
    assert proc.userdata["vad"] == "fake-vad"
    
def test_build_session_wires_deepgram_gemini_and_vad():
    with (
        patch.object(agent, "AgentSession") as session_cls,
        patch.object(agent, "deepgram") as dg,
        patch.object(agent, "google") as goog,
    ):
        result = agent.build_session("fake-vad")

    dg.STT.assert_called_once_with(model="nova-3", language="en")
    dg.TTS.assert_called_once_with(model="aura-2-thalia-en")
    goog.LLM.assert_called_once_with(
        model=agent.GEMINI_MODEL, thinking_config=agent.GEMINI_THINKING
    )

    kwargs = session_cls.call_args.kwargs
    assert kwargs["stt"] is dg.STT.return_value
    assert kwargs["llm"] is goog.LLM.return_value
    assert kwargs["tts"] is dg.TTS.return_value
    assert kwargs["vad"] == "fake-vad"
    assert kwargs["conn_options"].llm_conn_options == agent.LLM_CONN_OPTIONS
    assert result is session_cls.return_value