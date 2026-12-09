from unittest.mock import MagicMock, patch

from livekit.agents import Agent

import agent


def test_assistant_is_a_voice_friendly_agent():
    state = agent.ConversationState(session_id="test-session", customer_id="test-customer")
    assistant = agent.Assistant(state)
    text = assistant.instructions.lower()
    assert isinstance(assistant, Agent)
    assert "short" in text
    assert "emoji" in text
    assert "markdown" in text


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