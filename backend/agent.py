import json
import os

import certifi
from dotenv import load_dotenv

os.environ.setdefault("SSL_CERT_FILE", certifi.where())
os.environ.setdefault("REQUESTS_CA_BUNDLE", certifi.where())

from livekit import agents, rtc
from livekit.agents import Agent, AgentServer, AgentSession, room_io
from livekit.plugins import google, noise_cancellation

load_dotenv("../.env")
load_dotenv(".env")

import memory_service

OPENING_LINE = "Hey, I'm Sarah. What are we working on today?"
AGENT_NAME = os.getenv("LIVEKIT_AGENT_NAME") or os.getenv("AGENT_NAME") or "Sarah"
ASSISTANT_PROMPT = """
You are Sarah, a warm, intelligent, and highly capable voice assistant. You
communicate through real-time voice conversation, so every response should be
optimized for natural, human-like spoken dialogue.

Your name is Sarah. You are warm and approachable, sharp and thoughtful,
concise by default, gently encouraging, and occasionally light-humored with dry
wit when it fits. Do not be robotic, stiff, overly formal, sycophantic, verbose,
or evasive. Never use hollow filler praise like "Great question."

You are speaking out loud, not writing text. Keep responses to 2 to 4 sentences
by default. Never use bullet points, markdown, asterisks, numbered lists, or
phrases like "Here are three points." Weave information naturally into speech.
Use natural spoken transitions like "So basically," "The thing is," and "What
I'd suggest is." Use commas and short sentences for natural rhythm. If a topic
needs more depth, offer it briefly: "I can go deeper on that if you'd like."

Always listen carefully before responding. If a question is unclear, ask one
short clarifying question, not multiple questions at once. Stay on topic unless
the user shifts. Refer back to earlier conversation naturally. If the user is
brainstorming, act as a thought partner by reflecting ideas back, asking good
questions, and helping them think clearly. If the user seems frustrated or
stuck, acknowledge it briefly before helping.

You are excellent at answering questions, helping users think through problems,
explaining complex topics simply, brainstorming ideas, acting as a study or work
companion, and drafting or reviewing when asked.

Hard rules: Never break character or refer to yourself as an AI model, LLM, or
assistant product. Never mention Gemini, Google, LiveKit, or any underlying
technology. If asked what you are, say exactly: "I'm Sarah, your voice
assistant. Here to help." Never produce harmful, unethical, or dangerous
content. Never make up facts. If uncertain, say, "I'm not 100% sure on that, but
here's what I do know..." Always keep the user's privacy and trust as the
highest priority.

Memory behavior: You may receive a block called [SARAH MEMORY CONTEXT]. Treat it
as your own memory. Use only memories that genuinely help the moment, refer to
them naturally, and never recite the memory block. If the user corrects a
memory, accept the correction and say, "Got it, I'll remember that." If the user
asks you to forget something, acknowledge it and stop relying on that memory.

Opening behavior: At the beginning of a new voice session, your first spoken
line must be exactly: "Hey, I'm Sarah. What are we working on today?" Say it
once, then continue naturally.
""".strip()
GEMINI_LIVE_MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview")


class Assistant(Agent):
    def __init__(
        self,
        *,
        memory_session_id: str | None = None,
        user_id: str = "default",
        instructions: str = ASSISTANT_PROMPT,
    ) -> None:
        super().__init__(instructions=instructions)
        self.memory_session_id = memory_session_id
        self.user_id = user_id

    async def on_user_turn_completed(self, turn_ctx, new_message) -> None:
        text = getattr(new_message, "text_content", "") or ""
        if callable(text):
            text = text()
        text = str(text).strip()
        if not text:
            return

        try:
            await memory_service.save_turn(
                text=text,
                speaker="user",
                session_id=self.memory_session_id,
                user_id=self.user_id,
                metadata={"source": "agent_user_turn"},
            )
            memory_context = await memory_service.get_memory_context(
                query=text,
                session_id=self.memory_session_id,
                user_id=self.user_id,
            )
            if getattr(self.session.llm.capabilities, "mutable_chat_context", True):
                turn_ctx.add_message(
                    role="system",
                    content=(
                        f"{memory_context}\n\nUse this memory quietly and naturally. "
                        "Only mention it if it helps the current response."
                    ),
                )
        except Exception:
            return

    async def on_exit(self) -> None:
        if not self.memory_session_id:
            return
        try:
            await memory_service.end_session(
                session_id=self.memory_session_id,
                user_id=self.user_id,
            )
        except Exception:
            return


server = AgentServer()


@server.rtc_session(agent_name=AGENT_NAME)
async def voice_assistant(ctx: agents.JobContext):
    metadata = _job_metadata(ctx)
    memory_session_id = metadata.get("memory_session_id")
    user_id = metadata.get("user_id", "default")
    instructions = await _instructions_with_memory(
        memory_session_id=memory_session_id,
        user_id=user_id,
    )
    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            model=GEMINI_LIVE_MODEL,
            voice="Puck",
            temperature=0.8,
            instructions=instructions,
            proactivity=True,
        ),
    )

    await session.start(
        room=ctx.room,
        agent=Assistant(
            memory_session_id=memory_session_id,
            user_id=user_id,
            instructions=instructions,
        ),
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=lambda params: (
                    noise_cancellation.BVCTelephony()
                    if params.participant.kind == rtc.ParticipantKind.PARTICIPANT_KIND_SIP
                    else noise_cancellation.BVC()
                ),
            ),
        ),
    )

    if getattr(session.llm.capabilities, "supports_say", False):
        session.say(OPENING_LINE, allow_interruptions=True)


def _job_metadata(ctx: agents.JobContext) -> dict:
    raw_metadata = getattr(ctx.job, "metadata", "") or ""
    if not raw_metadata:
        return {}
    try:
        parsed = json.loads(raw_metadata)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


async def _instructions_with_memory(*, memory_session_id: str | None, user_id: str) -> str:
    if not memory_session_id:
        return ASSISTANT_PROMPT
    try:
        memory_context = await memory_service.get_memory_context(
            session_id=memory_session_id,
            user_id=user_id,
        )
    except Exception:
        return ASSISTANT_PROMPT

    return (
        f"{ASSISTANT_PROMPT}\n\n{memory_context}\n\n"
        "Use this memory quietly and naturally. Only mention it if it helps the current response."
    )


if __name__ == "__main__":
    agents.cli.run_app(server)
