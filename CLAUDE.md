# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Sarah is a real-time voice assistant. Three long-running processes plus a database make it work, and they must all run together for a live conversation:

1. **PostgreSQL + pgvector** (`docker compose up -d memory-db`) — Sarah's memory store on host port **5433**.
2. **FastAPI backend** (`backend/server.py`) — issues LiveKit tokens, generates notes/task-output via Google Gemini, exposes memory CRUD.
3. **LiveKit agent worker** (`backend/agent.py`) — the actual voice agent; joins dispatched rooms and runs the Gemini Live session.
4. **Next.js frontend** (`frontend/`) — UI; never holds secrets, proxies everything to FastAPI.

There is no test suite. "Verification" means syntax/type checks plus a manual run.

## Commands

Run from repo root unless noted. Dev requires four terminals.

```bash
# 1. Database
docker compose up -d memory-db          # start; healthcheck on pg_isready
docker compose down -v                  # reset (wipes the memory volume)

# 2. Backend API (from backend/, venv active)
uvicorn server:app --host 0.0.0.0 --port 8000 --reload

# 3. Agent worker (from backend/, venv active) — MUST be running or Sarah never joins
python agent.py dev

# 4. Frontend (from frontend/)
pnpm dev -- -p 3001                      # or: npm run dev -- -p 3001
```

Backend venv setup (Python 3.12 confirmed working):
```bash
cd backend && python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Checks (closest thing to lint/test in this repo):
```bash
python3 -m py_compile backend/server.py backend/agent.py backend/memory_service.py
cd frontend && npm exec tsc -- --noEmit     # type check
cd frontend && npm run lint                  # eslint (next lint)
cd frontend && npm run format                # prettier --write
cd frontend && npm run build                 # production build
```

Health:
```bash
curl http://localhost:8000/health           # {"status":"ok"}
curl http://localhost:8000/memory/health     # "ok" or "unavailable"
```

## Environment

Secrets live in the **root `.env`** (copy `.env.example`). Both `backend/server.py` and `backend/agent.py` call `load_dotenv("../.env")` then `load_dotenv(".env")`, so they pick up the root file when run from `backend/`. The frontend reads `frontend/.env.local`.

`AGENT_NAME` / `LIVEKIT_AGENT_NAME` / `NEXT_PUBLIC_AGENT_NAME` must all be the **same value** (default `Sarah`). The token endpoint dispatches an agent by name; the worker registers under that name via `@server.rtc_session(agent_name=...)`. A mismatch means the agent silently never joins the room.

## Architecture notes (the non-obvious parts)

**Connection handshake & memory session creation are coupled.** Frontend `/api/token` → FastAPI `/get-token`. `/get-token` does three things at once: creates a memory session row, mints a LiveKit JWT, and attaches a `RoomAgentDispatch` whose `metadata` JSON carries `{memory_session_id, user_id}`. The agent worker reads that metadata in `_job_metadata()` to wire itself to the right memory session. So the memory session id flows DB → token → dispatch metadata → agent.

**Everything runs on Google — there is no OpenRouter.** Both the realtime voice (`gemini-3.1-flash-live-preview`) and all text generation (notes, task output, episodic summaries) use the single `GOOGLE_API_KEY`. Text generation uses a *text* model (`GEMINI_TEXT_MODEL`, default `gemini-flash-latest`), NOT the live model — the live model only does realtime audio. Gemini "thinking" is disabled (`thinking_config=ThinkingConfig(thinking_budget=0)`) for text gen, otherwise the token budget gets eaten by hidden reasoning and the response comes back empty.

**Memory writes are split across two processes — know which writes what:**
- The **agent** (`agent.py`) saves `speaker="user"` turns in `on_user_turn_completed` (with `external_id` for dedup), and on `on_exit` calls `end_session` to promote the conversation into episodic memory.
- The **frontend** (`hooks/use-sarah-memory.ts`) saves `speaker="sarah"` turns by POSTing each non-local LiveKit message to `/api/memory/turn`, and fires `/api/memory/session/end` on disconnect (belt-and-suspenders with the agent's `on_exit`). Dedup is by `external_id` = LiveKit message id.

**Memory is a three-tier "brain" with real semantic recall.** `memory_service.get_memory_snapshot()` assembles: WORKING (current session live summary), EPISODIC (past sessions ranked by vector similarity), SEMANTIC (profile facts). `get_memory_context()` formats it for the prompt; `/memory/browse` returns it as JSON for the UI. `embed_text()` calls **Gemini embeddings** (`gemini-embedding-001`, truncated to 768 dims and L2-normalized), falling back to a local SHA-256 hash vector of the same dimension if the API is down. Episodic summaries are abstracted by Gemini at `end_session` (`_abstract_session`), not raw truncation. The embedding dim is 768 — migration `002_embeddings.sql` migrates the column from the old 384-dim hash vectors (idempotent, fires only when the column isn't already `vector(768)`).

**Profile facts are extracted by regex, not by an LLM.** `_apply_profile_updates()` scans each user turn for patterns ("my name is…", "i prefer…", "forget …") and upserts `user_profile`. "Forget X" sets `ignored = TRUE` rather than deleting. This runs synchronously inside `save_turn`.

**Memory is best-effort everywhere.** `agent.py`'s memory calls are wrapped in bare `try/except: return`; the backend lifespan calls `ensure_ready(raise_on_error=False)`. If Postgres is down the voice experience still works — memory endpoints just return 503 (`MemoryUnavailable`). `ensure_ready()` re-applies every `migrations/*.sql` on each call, so migrations must stay idempotent.

**The asyncpg pool is event-loop-aware.** `get_pool()` detects when it's bound to a closed/different loop and rebuilds itself. This matters because the agent worker and FastAPI can run the service in different loop contexts; don't cache the pool elsewhere.

**Sarah drives the UI on demand — panels never auto-open.** The agent has `@function_tool` methods (`agent.py`) — `take_session_note`, `show_task_output`, `show_chart`, `show_memory`, `close_panel` — defined on the `Assistant` subclass (auto-registered; must exist before `session.start()` because Gemini Live bakes tools in with `mutable_tools=False`). Each tool calls `_emit_ui()` which `publish_data`s a JSON command on the **`sarah.ui`** data-channel topic. The frontend `useSarahUiCommands` hook (`hooks/use-sarah-ui-commands.ts`, callback form of `useDataChannel`) feeds `PanelManager` (`components/app/panel-manager.tsx`), which owns all panel state and renders the notes / output / chart (Recharts) / memory-browser overlays. There's also a manual toolbar. The old heuristic auto-triggers (notes every 2 turns, `isTaskLikeResponse`) were removed.

**Notes/task-output stream from Gemini as SSE.** Backend `_stream_gemini_chat()` re-emits Gemini deltas as `event: token` / `event: error` / `event: done` SSE frames (shared envelope in `lib/sse.ts` on the frontend). The notes prompt demands raw JSON (`keyPoints`/`actionItems`/`questionsAsked`/`summary`); `hooks/use-live-notes.ts` parses it **incrementally while it streams** via `parseNotesJson`. Generation is triggered on demand (by `show_notes`/`show_output` or the toolbar), not automatically.

**Frontend never sees server secrets.** All browser calls hit Next.js routes under `app/api/*` which proxy to FastAPI at `API_BASE_URL`. The voice UI is built on LiveKit React components (`@livekit/components-react`); `components/agents-ui/` is largely generated via the `shadcn:install` script (see `package.json`) — prefer regenerating over hand-editing those.

## Backend endpoints

`/get-token`, `/generate-notes-stream`, `/generate-task-output-stream`, `/memory/session`, `/memory/turn`, `/memory/context`, `/memory/browse` (structured JSON for the memory UI), `/memory/session/end`, `/memory/profile` (POST upsert, DELETE `/memory/profile/{key}` to ignore), plus `/health` and `/memory/health`. Schema lives in `backend/migrations/*.sql` — `001_memory.sql` (`memory_sessions`, `conversation_turns`, `user_profile`, `episodic_memory` + pgvector HNSW index) and `002_embeddings.sql` (384→768-dim embedding migration). Migrations are re-applied idempotently on every `ensure_ready()`.
