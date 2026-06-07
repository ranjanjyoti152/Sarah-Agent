import asyncio
import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Optional
from uuid import UUID

import asyncpg
from google import genai
from google.genai import types

# Episodic recall uses Google Gemini embeddings (gemini-embedding-001) truncated to
# 768 dims. embed_text() falls back to a deterministic local hash vector of the same
# dimension if the embedding API is unavailable, so memory stays best-effort.
EMBEDDING_DIM = 768
EMBED_MODEL = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
SUMMARY_MODEL = os.getenv("GEMINI_TEXT_MODEL", "gemini-flash-latest")
DEFAULT_USER_ID = "default"
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://sarah:sarah_password@localhost:5433/sarah_memory",
)
MIGRATIONS_DIR = Path(__file__).parent / "migrations"

_pool: asyncpg.Pool | None = None
_pool_loop: asyncio.AbstractEventLoop | None = None
_genai: genai.Client | None = None


def _genai_client() -> genai.Client | None:
    """Lazily build a shared Gemini client, or None if no API key is configured."""
    global _genai
    if _genai is None:
        api_key = os.getenv("GOOGLE_API_KEY")
        if not api_key:
            return None
        _genai = genai.Client(api_key=api_key)
    return _genai


class MemoryUnavailable(RuntimeError):
    pass


async def ensure_ready(*, raise_on_error: bool = True) -> bool:
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
                await conn.execute(path.read_text())
        return True
    except Exception as exc:
        if raise_on_error:
            raise MemoryUnavailable(str(exc)) from exc
        return False


async def close_pool() -> None:
    global _pool, _pool_loop
    if _pool is not None:
        try:
            if _pool_loop and _pool_loop.is_closed():
                _pool.terminate()
            else:
                await _pool.close()
        except RuntimeError:
            _pool.terminate()
        finally:
            _pool = None
            _pool_loop = None


async def get_pool() -> asyncpg.Pool:
    global _pool, _pool_loop
    current_loop = asyncio.get_running_loop()
    if _pool is not None:
        pool_loop = _pool_loop or getattr(_pool, "_loop", None)
        pool_closed = bool(getattr(_pool, "_closed", False))
        if pool_closed or pool_loop is not current_loop or (pool_loop and pool_loop.is_closed()):
            _pool.terminate()
            _pool = None
            _pool_loop = None

    if _pool is None:
        _pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=5)
        _pool_loop = current_loop
    return _pool


async def create_session(
    *,
    user_id: str = DEFAULT_USER_ID,
    room_name: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
) -> UUID:
    await ensure_ready()
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO memory_sessions(user_id, room_name, metadata)
            VALUES($1, $2, $3::jsonb)
            ON CONFLICT (room_name) DO UPDATE
            SET metadata = memory_sessions.metadata || EXCLUDED.metadata
            RETURNING id
            """,
            user_id,
            room_name,
            json.dumps(metadata or {}),
        )
    return row["id"]


async def find_or_create_session(
    *,
    session_id: Optional[str | UUID] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
) -> UUID:
    await ensure_ready()
    pool = await get_pool()
    async with pool.acquire() as conn:
        if session_id:
            row = await conn.fetchrow("SELECT id FROM memory_sessions WHERE id = $1", UUID(str(session_id)))
            if row:
                return row["id"]
        if room_name:
            row = await conn.fetchrow("SELECT id FROM memory_sessions WHERE room_name = $1", room_name)
            if row:
                return row["id"]
    return await create_session(user_id=user_id, room_name=room_name)


async def save_turn(
    *,
    text: str,
    speaker: str,
    session_id: Optional[str | UUID] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
    external_id: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
) -> int:
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Cannot save an empty memory turn.")

    resolved_session_id = await find_or_create_session(
        session_id=session_id,
        room_name=room_name,
        user_id=user_id,
    )
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO conversation_turns(session_id, user_id, speaker, text, external_id, metadata)
            VALUES($1, $2, $3, $4, $5, $6::jsonb)
            ON CONFLICT (session_id, external_id)
            WHERE external_id IS NOT NULL
            DO UPDATE SET text = EXCLUDED.text, metadata = conversation_turns.metadata || EXCLUDED.metadata
            RETURNING id
            """,
            resolved_session_id,
            user_id,
            speaker,
            clean_text,
            external_id,
            json.dumps(metadata or {}),
        )

        turn_id = row["id"]
        if speaker == "user":
            await _apply_profile_updates(conn, user_id=user_id, text=clean_text, source_turn_id=turn_id)
        await _update_live_summary(conn, resolved_session_id)
        return turn_id


async def get_memory_snapshot(
    *,
    query: str = "",
    session_id: Optional[str | UUID] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
    limit: int = 5,
) -> dict[str, Any]:
    """Assemble Sarah's three memory tiers as structured data:

    - SEMANTIC: stable profile facts (user_profile).
    - EPISODIC: long-term session memories, ranked by vector similarity when a
      query is given, else by recency.
    - WORKING: the current session's live summary.

    Both the prompt context (get_memory_context) and the UI memory browser build
    on this so they never drift apart.
    """
    await ensure_ready()
    pool = await get_pool()
    async with pool.acquire() as conn:
        profile_rows = await conn.fetch(
            """
            SELECT key, value
            FROM user_profile
            WHERE user_id = $1 AND ignored = FALSE
            ORDER BY updated_at DESC
            LIMIT 24
            """,
            user_id,
        )

        if query.strip():
            memory_rows = await conn.fetch(
                """
                SELECT topic, summary, emotional_tone, created_at,
                       1 - (embedding <=> $2::vector) AS score
                FROM episodic_memory
                WHERE user_id = $1
                ORDER BY embedding <=> $2::vector, created_at DESC
                LIMIT $3
                """,
                user_id,
                _vector_literal(await embed_text(query)),
                limit,
            )
        else:
            memory_rows = await conn.fetch(
                """
                SELECT topic, summary, emotional_tone, created_at, 0.0 AS score
                FROM episodic_memory
                WHERE user_id = $1
                ORDER BY created_at DESC
                LIMIT $2
                """,
                user_id,
                limit,
            )

        resolved_session_id = None
        if session_id or room_name:
            resolved_session_id = await find_or_create_session(
                session_id=session_id,
                room_name=room_name,
                user_id=user_id,
            )

        session_summary = ""
        if resolved_session_id:
            row = await conn.fetchrow(
                "SELECT live_summary FROM memory_sessions WHERE id = $1",
                resolved_session_id,
            )
            session_summary = row["live_summary"] if row else ""

    return {
        "profile": [{"key": row["key"], "value": row["value"]} for row in profile_rows],
        "episodic": [
            {
                "date": row["created_at"].date().isoformat(),
                "topic": row["topic"],
                "summary": row["summary"],
                "emotional_tone": row["emotional_tone"],
            }
            for row in memory_rows
        ],
        "session_summary": session_summary,
    }


async def get_memory_context(
    *,
    query: str = "",
    session_id: Optional[str | UUID] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
    limit: int = 5,
) -> str:
    snapshot = await get_memory_snapshot(
        query=query,
        session_id=session_id,
        room_name=room_name,
        user_id=user_id,
        limit=limit,
    )
    return format_memory_context(
        profile={item["key"]: item["value"] for item in snapshot["profile"]},
        episodic=snapshot["episodic"],
        session_summary=snapshot["session_summary"],
    )


async def end_session(
    *,
    session_id: Optional[str | UUID] = None,
    room_name: Optional[str] = None,
    user_id: str = DEFAULT_USER_ID,
) -> Optional[UUID]:
    resolved_session_id = await find_or_create_session(
        session_id=session_id,
        room_name=room_name,
        user_id=user_id,
    )
    pool = await get_pool()
    async with pool.acquire() as conn:
        existing_memory = await conn.fetchrow(
            "SELECT id FROM episodic_memory WHERE session_id = $1",
            resolved_session_id,
        )
        if existing_memory:
            await conn.execute(
                "UPDATE memory_sessions SET ended_at = COALESCE(ended_at, NOW()) WHERE id = $1",
                resolved_session_id,
            )
            return existing_memory["id"]

        rows = await conn.fetch(
            """
            SELECT speaker, text, created_at
            FROM conversation_turns
            WHERE session_id = $1
            ORDER BY created_at ASC
            """,
            resolved_session_id,
        )
        if not rows:
            await conn.execute(
                "UPDATE memory_sessions SET ended_at = NOW() WHERE id = $1",
                resolved_session_id,
            )
            return None

        transcript = "\n".join(f"{row['speaker']}: {row['text']}" for row in rows)
        topic, summary = await _abstract_session(transcript, fallback_topic=_topic_from_rows(rows))
        emotional_tone = _detect_emotional_tone(transcript)
        embedding = _vector_literal(await embed_text(f"{topic}\n{summary}"))
        memory_row = await conn.fetchrow(
            """
            INSERT INTO episodic_memory(user_id, session_id, topic, summary, emotional_tone, key_facts_learned, embedding)
            VALUES($1, $2, $3, $4, $5, $6::jsonb, $7::vector)
            ON CONFLICT (session_id) WHERE session_id IS NOT NULL
            DO UPDATE SET topic = EXCLUDED.topic,
                          summary = EXCLUDED.summary,
                          emotional_tone = EXCLUDED.emotional_tone,
                          key_facts_learned = EXCLUDED.key_facts_learned,
                          embedding = EXCLUDED.embedding
            RETURNING id
            """,
            user_id,
            resolved_session_id,
            topic,
            summary,
            emotional_tone,
            json.dumps([]),
            embedding,
        )
        await conn.execute(
            """
            UPDATE memory_sessions
            SET ended_at = COALESCE(ended_at, NOW()),
                live_summary = $2,
                emotional_tone = $3
            WHERE id = $1
            """,
            resolved_session_id,
            summary,
            emotional_tone,
        )
    return memory_row["id"]


async def upsert_profile(
    *,
    key: str,
    value: str,
    user_id: str = DEFAULT_USER_ID,
    confidence: float = 0.9,
) -> None:
    await ensure_ready()
    pool = await get_pool()
    async with pool.acquire() as conn:
        await _upsert_profile(conn, user_id=user_id, key=key, value=value, confidence=confidence)


async def forget_profile_key(*, key: str, user_id: str = DEFAULT_USER_ID) -> None:
    await ensure_ready()
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            """
            UPDATE user_profile
            SET ignored = TRUE, updated_at = NOW()
            WHERE user_id = $1 AND key ILIKE $2
            """,
            user_id,
            key,
        )


def format_memory_context(
    *,
    profile: dict[str, str],
    episodic: list[dict[str, str]],
    session_summary: str,
) -> str:
    profile_lines = [f"- {key.replace('_', ' ').title()}: {value}" for key, value in profile.items()]
    episodic_lines = [
        f"- {item['date']}: {item['summary']} Emotional tone: {item['emotional_tone']}."
        for item in episodic
    ]

    return "\n".join(
        [
            "[SARAH MEMORY CONTEXT]",
            "USER PROFILE:",
            *(profile_lines or ["- No stable profile memories yet."]),
            "",
            "RECENT EPISODIC MEMORIES (last 5 relevant):",
            *(episodic_lines or ["- No relevant past sessions yet."]),
            "",
            "CURRENT SESSION SUMMARY SO FAR:",
            f"- {session_summary or 'No session summary yet.'}",
            "[END MEMORY CONTEXT]",
        ]
    )


async def _apply_profile_updates(
    conn: asyncpg.Connection,
    *,
    user_id: str,
    text: str,
    source_turn_id: int,
) -> None:
    lowered = text.lower()
    forget_match = re.search(r"\bforget (?:what i said about |that )?(.+)$", lowered)
    if forget_match:
        key_hint = _normalize_key(forget_match.group(1))
        await conn.execute(
            """
            UPDATE user_profile
            SET ignored = TRUE, updated_at = NOW()
            WHERE user_id = $1 AND key ILIKE '%' || $2 || '%'
            """,
            user_id,
            key_hint,
        )
        return

    patterns = [
        ("name", r"\bmy name is ([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,2})(?=[\s,.?!]|$)"),
        ("age", r"\bi am (\d{1,3}) years old\b"),
        ("age", r"\bi'm (\d{1,3}) years old\b"),
        ("location", r"\bi live in ([A-Za-z][A-Za-z\s,.-]{1,80})"),
        ("location", r"\bi am from ([A-Za-z][A-Za-z\s,.-]{1,80})"),
        ("location", r"\bi'm from ([A-Za-z][A-Za-z\s,.-]{1,80})"),
        ("current_goal", r"\bmy goal is ([^.?!]{3,160})"),
        ("current_goal", r"\bi want to ([^.?!]{3,160})"),
        ("current_phase", r"\bi am currently ([^.?!]{3,140})"),
        ("known_struggle", r"\bi struggle with ([^.?!]{3,140})"),
        ("known_struggle", r"\bi'm struggling with ([^.?!]{3,140})"),
    ]

    for key, pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            value = _clean_memory_value(match.group(1))
            # Guard the name slot: "my name is what I want it to be" must not
            # overwrite the user's actual name with conversational filler.
            if key == "name" and not _looks_like_name(value):
                continue
            await _upsert_profile(
                conn,
                user_id=user_id,
                key=key,
                value=value,
                confidence=0.82,
                source_turn_id=source_turn_id,
            )

    preference_match = re.search(r"\bi prefer ([^.?!]{3,160})", text, flags=re.IGNORECASE)
    if preference_match:
        value = _clean_memory_value(preference_match.group(1))
        await _upsert_profile(
            conn,
            user_id=user_id,
            key=f"preference_{_normalize_key(value)[:48]}",
            value=value,
            confidence=0.78,
            source_turn_id=source_turn_id,
        )


async def _upsert_profile(
    conn: asyncpg.Connection,
    *,
    user_id: str,
    key: str,
    value: str,
    confidence: float,
    source_turn_id: Optional[int] = None,
) -> None:
    await conn.execute(
        """
        INSERT INTO user_profile(user_id, key, value, confidence, source_turn_id, ignored)
        VALUES($1, $2, $3, $4, $5, FALSE)
        ON CONFLICT(user_id, key) DO UPDATE
        SET value = EXCLUDED.value,
            confidence = GREATEST(user_profile.confidence, EXCLUDED.confidence),
            source_turn_id = COALESCE(EXCLUDED.source_turn_id, user_profile.source_turn_id),
            ignored = FALSE,
            updated_at = NOW()
        """,
        user_id,
        _normalize_key(key),
        value,
        confidence,
        source_turn_id,
    )


async def _update_live_summary(conn: asyncpg.Connection, session_id: UUID) -> None:
    rows = await conn.fetch(
        """
        SELECT speaker, text
        FROM conversation_turns
        WHERE session_id = $1
        ORDER BY created_at DESC
        LIMIT 12
        """,
        session_id,
    )
    recent = list(reversed(rows))
    summary = _summarize_transcript("\n".join(f"{row['speaker']}: {row['text']}" for row in recent))
    await conn.execute(
        "UPDATE memory_sessions SET live_summary = $2, emotional_tone = $3 WHERE id = $1",
        session_id,
        summary,
        _detect_emotional_tone(summary),
    )


async def embed_text(text: str) -> list[float]:
    """Embed text with Gemini for semantic recall, falling back to a local hash vector.

    The Gemini API key is shared with the voice agent. gemini-embedding-001 is not
    L2-normalized when output_dimensionality < 3072, so we normalize here to keep
    pgvector cosine distance well-behaved.
    """
    clean = (text or "").strip()
    if not clean:
        return [0.0] * EMBEDDING_DIM

    client = _genai_client()
    if client is not None:
        try:
            response = await client.aio.models.embed_content(
                model=EMBED_MODEL,
                contents=clean,
                config=types.EmbedContentConfig(
                    output_dimensionality=EMBEDDING_DIM,
                    task_type="SEMANTIC_SIMILARITY",
                ),
            )
            values = list(response.embeddings[0].values)
            if values:
                return _normalize(values)
        except Exception:
            pass

    return _hash_embed(clean)


def _hash_embed(text: str) -> list[float]:
    tokens = re.findall(r"[a-z0-9']+", text.lower())
    vector = [0.0] * EMBEDDING_DIM
    if not tokens:
        return vector
    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:4], "big") % EMBEDDING_DIM
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[index] += sign
    return _normalize(vector)


def _normalize(values: list[float]) -> list[float]:
    magnitude = sum(value * value for value in values) ** 0.5 or 1.0
    return [round(value / magnitude, 6) for value in values]


def _vector_literal(values: list[float]) -> str:
    return "[" + ",".join(str(value) for value in values) + "]"


def _topic_from_rows(rows: list[asyncpg.Record]) -> str:
    for row in rows:
        if row["speaker"] == "user":
            return _clean_memory_value(row["text"])[:120]
    return "Conversation with Sarah"


def _summarize_transcript(transcript: str) -> str:
    compact = re.sub(r"\s+", " ", transcript).strip()
    if not compact:
        return ""
    if len(compact) <= 700:
        return compact
    return compact[:680].rsplit(" ", 1)[0] + "..."


async def _abstract_session(transcript: str, *, fallback_topic: str) -> tuple[str, str]:
    """Promote a finished session into a long-term memory: a short topic + abstracted
    summary generated by Gemini. Falls back to truncation if the model is unavailable.
    """
    compact = re.sub(r"\s+", " ", transcript).strip()
    if not compact:
        return fallback_topic, ""

    client = _genai_client()
    if client is not None:
        try:
            response = await client.aio.models.generate_content(
                model=SUMMARY_MODEL,
                contents=(
                    "Summarize this voice conversation for long-term memory. Return raw JSON "
                    'only: {"topic": "<=6 word label", "summary": "2-3 sentence abstraction of '
                    'what the user cares about, decisions, and any durable facts"}.\n\n'
                    f"Transcript:\n{compact}"
                ),
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    max_output_tokens=400,
                    response_mime_type="application/json",
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                ),
            )
            data = json.loads(response.text)
            topic = _clean_memory_value(str(data.get("topic", "")))[:120] or fallback_topic
            summary = re.sub(r"\s+", " ", str(data.get("summary", ""))).strip()
            if summary:
                return topic, summary
        except Exception:
            pass

    return fallback_topic, _summarize_transcript(compact)


def _detect_emotional_tone(text: str) -> str:
    lowered = text.lower()
    if any(word in lowered for word in ["stressed", "overwhelmed", "frustrated", "stuck", "worried"]):
        return "strained"
    if any(word in lowered for word in ["happy", "excited", "great", "worked", "finally"]):
        return "positive"
    if any(word in lowered for word in ["confused", "unsure", "not sure"]):
        return "uncertain"
    return "neutral"


def _normalize_key(value: str) -> str:
    key = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return key or "memory"


def _clean_memory_value(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip(" .,!?:;")


_NAME_STOPWORDS = {
    "what", "whatever", "going", "gonna", "not", "the", "a", "an", "my", "your",
    "his", "her", "it", "that", "this", "just", "really", "actually", "kind",
    "sort", "like", "you", "me", "we", "they", "to", "be",
}


def _looks_like_name(value: str) -> bool:
    """Reject conversational filler captured by the loose 'my name is ...' pattern."""
    words = value.split()
    if not 1 <= len(words) <= 3:
        return False
    if any(word.lower() in _NAME_STOPWORDS for word in words):
        return False
    return all(re.fullmatch(r"[A-Za-z][A-Za-z'-]*", word) for word in words)
