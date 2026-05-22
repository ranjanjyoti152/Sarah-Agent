CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS memory_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL DEFAULT 'default',
    room_name TEXT UNIQUE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    live_summary TEXT NOT NULL DEFAULT '',
    emotional_tone TEXT NOT NULL DEFAULT 'neutral',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS conversation_turns (
    id BIGSERIAL PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES memory_sessions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL DEFAULT 'default',
    speaker TEXT NOT NULL CHECK (speaker IN ('user', 'sarah', 'system')),
    text TEXT NOT NULL,
    external_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS conversation_turns_external_id_idx
    ON conversation_turns(session_id, external_id)
    WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS conversation_turns_session_created_idx
    ON conversation_turns(session_id, created_at);

CREATE TABLE IF NOT EXISTS user_profile (
    user_id TEXT NOT NULL DEFAULT 'default',
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    confidence REAL NOT NULL DEFAULT 0.7,
    source_turn_id BIGINT REFERENCES conversation_turns(id) ON DELETE SET NULL,
    ignored BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS episodic_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL DEFAULT 'default',
    session_id UUID REFERENCES memory_sessions(id) ON DELETE SET NULL,
    topic TEXT NOT NULL,
    summary TEXT NOT NULL,
    emotional_tone TEXT NOT NULL DEFAULT 'neutral',
    key_facts_learned JSONB NOT NULL DEFAULT '[]'::jsonb,
    embedding VECTOR(384) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS episodic_memory_user_created_idx
    ON episodic_memory(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS episodic_memory_session_unique_idx
    ON episodic_memory(session_id)
    WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS episodic_memory_embedding_idx
    ON episodic_memory USING hnsw (embedding vector_cosine_ops);
