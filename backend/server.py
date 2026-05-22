import json
import os
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from livekit import api

load_dotenv("../.env")
load_dotenv(".env")

import memory_service

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_USER_ID = os.getenv("SARAH_DEFAULT_USER_ID", "default")
NOTES_SYSTEM_PROMPT = (
    "You are a smart note-taker. From this conversation transcript, extract: "
    "1) Key Points 2) Action Items 3) Questions Asked 4) A 3-sentence summary. "
    "Format as clean structured text."
)
STREAMING_NOTES_SYSTEM_PROMPT = (
    "You are a precise note-taker. From the conversation transcript given, extract "
    "and return ONLY a JSON object with these exact keys: keyPoints (array of strings), "
    "actionItems (array of strings), questionsAsked (array of strings), summary "
    "(one paragraph string). Return raw JSON only, no markdown, no extra text."
)
TASK_OUTPUT_SYSTEM_PROMPT = (
    "You are a precise assistant. Complete the user's task fully. If writing code, use "
    "proper code blocks with language tags. If writing HTML, write complete valid HTML. "
    "Be thorough and production quality."
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    await memory_service.ensure_ready(raise_on_error=False)
    yield
    await memory_service.close_pool()


app = FastAPI(title="Real-Time Voice AI Assistant API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:3001,http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TokenRequest(BaseModel):
    room_name: Optional[str] = None
    participant_name: Optional[str] = None
    agent_name: Optional[str] = None
    room_config: Optional[dict[str, Any]] = None


class TokenResponse(BaseModel):
    token: str
    url: str
    room_name: str
    participant_name: str
    memory_session_id: Optional[str] = None


class NotesRequest(BaseModel):
    transcript: str = Field(..., min_length=1)


class NotesResponse(BaseModel):
    notes: str


class TaskOutputRequest(BaseModel):
    transcript: str = Field(..., min_length=1)
    agent_response: Optional[str] = None


class MemorySessionRequest(BaseModel):
    user_id: str = DEFAULT_USER_ID
    room_name: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class MemoryTurnRequest(BaseModel):
    text: str = Field(..., min_length=1)
    speaker: str = Field(..., pattern="^(user|sarah|system)$")
    session_id: Optional[str] = None
    room_name: Optional[str] = None
    user_id: str = DEFAULT_USER_ID
    external_id: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class MemoryContextResponse(BaseModel):
    context: str


class MemoryProfileRequest(BaseModel):
    key: str = Field(..., min_length=1)
    value: str = Field(..., min_length=1)
    user_id: str = DEFAULT_USER_ID
    confidence: float = 0.9


class MemoryEndSessionRequest(BaseModel):
    session_id: Optional[str] = None
    room_name: Optional[str] = None
    user_id: str = DEFAULT_USER_ID


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/memory/health")
async def memory_health():
    ready = await memory_service.ensure_ready(raise_on_error=False)
    return {"status": "ok" if ready else "unavailable"}


@app.post("/get-token", response_model=TokenResponse)
async def get_token(request: TokenRequest):
    api_key = os.getenv("LIVEKIT_API_KEY")
    api_secret = os.getenv("LIVEKIT_API_SECRET")
    livekit_url = os.getenv("LIVEKIT_URL")

    if not all([api_key, api_secret, livekit_url]):
        raise HTTPException(status_code=500, detail="Missing LiveKit environment variables.")

    room_name = request.room_name or f"voice-room-{int(time.time())}"
    participant_name = request.participant_name or f"user-{int(time.time())}"
    agent_name = request.agent_name or _agent_name_from_room_config(request.room_config)
    memory_session_id = None
    agent_metadata: dict[str, Any] = {}

    try:
        memory_session_id = await memory_service.create_session(
            user_id=DEFAULT_USER_ID,
            room_name=room_name,
            metadata={"participant_name": participant_name},
        )
        agent_metadata = {
            "memory_session_id": str(memory_session_id),
            "user_id": DEFAULT_USER_ID,
        }
    except Exception:
        agent_metadata = {}

    try:
        access_token = (
            api.AccessToken(api_key, api_secret)
            .with_identity(participant_name)
            .with_name(participant_name)
            .with_grants(
                api.VideoGrants(
                    room_join=True,
                    room=room_name,
                    can_publish=True,
                    can_publish_data=True,
                    can_subscribe=True,
                )
            )
        )

        if agent_name:
            access_token = access_token.with_room_config(
                api.RoomConfiguration(
                    agents=[
                        api.RoomAgentDispatch(
                            agent_name=agent_name,
                            metadata=_agent_metadata_from_room_config(
                                request.room_config,
                                extra=agent_metadata,
                            ),
                        )
                    ],
                )
            )

        token = access_token.to_jwt()
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Failed to generate LiveKit token.") from exc

    return TokenResponse(
        token=token,
        url=livekit_url,
        room_name=room_name,
        participant_name=participant_name,
        memory_session_id=str(memory_session_id) if memory_session_id else None,
    )


def _agent_name_from_room_config(room_config: Optional[dict[str, Any]]) -> Optional[str]:
    if not room_config:
        return os.getenv("LIVEKIT_AGENT_NAME") or os.getenv("AGENT_NAME") or "Sarah"

    agents = room_config.get("agents")
    if not isinstance(agents, list) or not agents:
        return os.getenv("LIVEKIT_AGENT_NAME") or os.getenv("AGENT_NAME") or "Sarah"

    first_agent = agents[0]
    if not isinstance(first_agent, dict):
        return os.getenv("LIVEKIT_AGENT_NAME") or os.getenv("AGENT_NAME") or "Sarah"

    return (
        first_agent.get("agent_name")
        or first_agent.get("agentName")
        or os.getenv("LIVEKIT_AGENT_NAME")
        or os.getenv("AGENT_NAME")
        or "Sarah"
    )


def _agent_metadata_from_room_config(
    room_config: Optional[dict[str, Any]],
    *,
    extra: Optional[dict[str, Any]] = None,
) -> str:
    metadata_payload: dict[str, Any] = dict(extra or {})
    if not room_config:
        return json.dumps(metadata_payload) if metadata_payload else ""

    agents = room_config.get("agents")
    if not isinstance(agents, list) or not agents or not isinstance(agents[0], dict):
        return json.dumps(metadata_payload) if metadata_payload else ""

    metadata = agents[0].get("metadata")
    if isinstance(metadata, str) and metadata.strip():
        try:
            metadata_payload = {**json.loads(metadata), **metadata_payload}
        except json.JSONDecodeError:
            metadata_payload = {**metadata_payload, "frontend_metadata": metadata}
    return json.dumps(metadata_payload) if metadata_payload else ""


@app.post("/memory/session")
async def create_memory_session(request: MemorySessionRequest):
    try:
        session_id = await memory_service.create_session(
            user_id=request.user_id,
            room_name=request.room_name,
            metadata=request.metadata,
        )
        return {"session_id": str(session_id)}
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/memory/turn")
async def save_memory_turn(request: MemoryTurnRequest):
    try:
        turn_id = await memory_service.save_turn(
            text=request.text,
            speaker=request.speaker,
            session_id=request.session_id,
            room_name=request.room_name,
            user_id=request.user_id,
            external_id=request.external_id,
            metadata=request.metadata,
        )
        return {"turn_id": turn_id}
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/memory/context", response_model=MemoryContextResponse)
async def get_memory_context(
    query: str = "",
    session_id: Optional[str] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
):
    try:
        context = await memory_service.get_memory_context(
            query=query,
            session_id=session_id,
            room_name=room_name,
            user_id=user_id,
        )
        return MemoryContextResponse(context=context)
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/memory/session/end")
async def end_memory_session(request: MemoryEndSessionRequest):
    try:
        memory_id = await memory_service.end_session(
            session_id=request.session_id,
            room_name=request.room_name,
            user_id=request.user_id,
        )
        return {"episodic_memory_id": str(memory_id) if memory_id else None}
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/memory/profile")
async def upsert_memory_profile(request: MemoryProfileRequest):
    try:
        await memory_service.upsert_profile(
            key=request.key,
            value=request.value,
            user_id=request.user_id,
            confidence=request.confidence,
        )
        return {"status": "ok"}
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.delete("/memory/profile/{key}")
async def forget_memory_profile(key: str, user_id: str = DEFAULT_USER_ID):
    try:
        await memory_service.forget_profile_key(key=key, user_id=user_id)
        return {"status": "ok"}
    except memory_service.MemoryUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/generate-notes", response_model=NotesResponse)
async def generate_notes(request: NotesRequest):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="Missing OPENROUTER_API_KEY.")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": os.getenv("OPENROUTER_SITE_URL", "http://localhost:3001"),
        "X-Title": os.getenv("OPENROUTER_APP_NAME", "Real-Time Voice AI Assistant"),
    }
    payload = {
        "model": os.getenv("OPENROUTER_NOTES_MODEL", "mistralai/mistral-7b-instruct:free"),
        "messages": [
            {"role": "system", "content": NOTES_SYSTEM_PROMPT},
            {"role": "user", "content": request.transcript},
        ],
        "temperature": 0.2,
        "max_tokens": 900,
    }

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(OPENROUTER_URL, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="OpenRouter request failed.") from exc

    if response.status_code == 429:
        raise HTTPException(status_code=429, detail="OpenRouter rate limit reached.")
    if response.status_code >= 400:
        raise HTTPException(status_code=response.status_code, detail=response.text)

    data = response.json()
    notes = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
    if not notes:
        raise HTTPException(status_code=502, detail="OpenRouter returned an empty notes response.")

    return NotesResponse(notes=notes)


def _openrouter_headers() -> dict[str, str]:
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="Missing OPENROUTER_API_KEY.")

    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": os.getenv("OPENROUTER_SITE_URL", "http://localhost:3001"),
        "X-Title": os.getenv("OPENROUTER_APP_NAME", "Sarah Voice Assistant"),
    }


def _sse_payload(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def _stream_openrouter_chat(payload: dict[str, Any]) -> AsyncIterator[str]:
    try:
        headers = _openrouter_headers()
    except HTTPException as exc:
        yield _sse_payload("error", {"detail": exc.detail})
        return

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
            async with client.stream(
                "POST",
                OPENROUTER_URL,
                headers=headers,
                json={**payload, "stream": True},
            ) as response:
                if response.status_code == 429:
                    yield _sse_payload("error", {"detail": "OpenRouter rate limit reached."})
                    return
                if response.status_code >= 400:
                    detail = await response.aread()
                    yield _sse_payload(
                        "error",
                        {"detail": detail.decode("utf-8", errors="ignore") or "OpenRouter error."},
                    )
                    return

                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line.removeprefix("data:").strip()
                    if not data:
                        continue
                    if data == "[DONE]":
                        break

                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError:
                        continue

                    token = (
                        chunk.get("choices", [{}])[0]
                        .get("delta", {})
                        .get("content", "")
                    )
                    if token:
                        yield _sse_payload("token", token)
    except httpx.HTTPError:
        yield _sse_payload("error", {"detail": "OpenRouter request failed."})
        return

    yield _sse_payload("done", "[DONE]")


@app.post("/generate-notes-stream")
async def generate_notes_stream(request: NotesRequest):
    payload = {
        "model": os.getenv("OPENROUTER_NOTES_MODEL", "mistralai/mistral-7b-instruct:free"),
        "messages": [
            {"role": "system", "content": STREAMING_NOTES_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Conversation transcript:\n{request.transcript}",
            },
        ],
        "temperature": 0.1,
        "max_tokens": 900,
    }
    return StreamingResponse(_stream_openrouter_chat(payload), media_type="text/event-stream")


@app.post("/generate-task-output-stream")
async def generate_task_output_stream(request: TaskOutputRequest):
    user_content = (
        "Use the conversation transcript and latest Sarah response to produce the clean task "
        "output the user asked for.\n\n"
        f"Conversation transcript:\n{request.transcript}\n\n"
        f"Latest Sarah response:\n{request.agent_response or ''}"
    )
    payload = {
        "model": os.getenv(
            "OPENROUTER_TASK_MODEL",
            os.getenv("OPENROUTER_NOTES_MODEL", "google/gemma-3-1b-it:free"),
        ),
        "messages": [
            {"role": "system", "content": TASK_OUTPUT_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.2,
        "max_tokens": 2200,
    }
    return StreamingResponse(_stream_openrouter_chat(payload), media_type="text/event-stream")
