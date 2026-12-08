from dotenv import load_dotenv

from livekit import agents
from livekit.agents import Agent, AgentServer, AgentSession, JobContext, JobProcess
from livekit.plugins import deepgram, google, silero

load_dotenv()

AGENT_NAME = "voice-agent"
GEMINI_MODEL = "gemini-3.5-flash-lite"


class Assistant(Agent):
    def __init__(self) -> None:
        super().__init__(
            instructions=(
                "You are a friendly voice assistant. "
                "Keep every reply to one to three short sentences in plain spoken language. "
                "Never use emojis, markdown, lists or special symbols."
            )
        )


server = AgentServer()


def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


def build_session(vad) -> AgentSession:
    return AgentSession(
        stt=deepgram.STT(model="nova-3", language="en"),
        llm=google.LLM(model=GEMINI_MODEL),
        tts=deepgram.TTS(model="aura-2-thalia-en"),
        vad=vad,
    )


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: JobContext) -> None:
    session = build_session(ctx.proc.userdata["vad"])

    await session.start(room=ctx.room, agent=Assistant())

    await session.generate_reply(
        instructions="Greet the user in one short sentence and ask how you can help."
    )


if __name__ == "__main__":
    agents.cli.run_app(server)