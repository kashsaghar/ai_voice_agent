import os

import pytest
from livekit.agents import AgentSession
from livekit.plugins import google

import agent

pytestmark = [
    pytest.mark.llm,
    pytest.mark.skipif(
        not os.getenv("RUN_LLM_TESTS"),
        reason="set RUN_LLM_TESTS=1 to call the real Gemini API",
    ),
]


async def test_greeting_is_brief_friendly_and_offers_help():
    async with google.LLM() as llm, AgentSession(llm=llm) as session:
        await session.start(agent.Assistant())
        result = await session.run(user_input="Hello")

        await result.expect.next_event().is_message(role="assistant").judge(
            llm, intent="Gives a brief friendly greeting and offers to help."
        )
        result.expect.no_more_events()