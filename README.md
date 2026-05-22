# Sarah - Real-Time Voice AI Assistant

Sarah is a full-stack real-time voice assistant built with LiveKit, a Gemini Live voice agent, OpenRouter, FastAPI, Next.js, and PostgreSQL with pgvector.

Talk to Sarah naturally using your microphone. She joins the LiveKit room as a voice agent, responds conversationally, streams live notes, remembers useful context across sessions, and can open a clean output panel for longer generated work like code, plans, drafts, or analysis.

## Features

- Real-time voice conversation through LiveKit Cloud.
- Gemini Live voice agent through the LiveKit Agents Python framework.
- Default live model: `gemini-3.1-flash-live-preview`, configurable with `GEMINI_LIVE_MODEL`.
- Sarah persona with the opening line: `Hey, I'm Sarah. What are we working on today?`
- Claude-style dark interface with a reactive plasma orb avatar.
- Connection-state driven idle, connecting, and active screens.
- Live transcript from LiveKit conversation messages.
- Streaming OpenRouter notes every two Sarah turns.
- Notes sections: key points, action items, questions asked, and summary.
- Task output panel for long responses, code blocks, HTML, markdown, plans, and structured output.
- Camera toggle, local preview, remote video support, and screen sharing.
- Multi-layer memory backed by Docker PostgreSQL and pgvector.
- FastAPI backend for LiveKit tokens, OpenRouter calls, and memory endpoints.

## Architecture

```text
Browser / Next.js frontend
  - LiveKit React components
  - Sarah orb, transcript, notes, output panel
  - API proxies under /api/*
        |
        | /api/token, /api/notes, /api/output, /api/memory/*
        v
FastAPI backend
  - /get-token
  - /generate-notes-stream
  - /generate-task-output-stream
  - /memory/*
        |
        +--> LiveKit Cloud for room tokens and agent dispatch
        +--> OpenRouter for notes and task output
        +--> PostgreSQL + pgvector for Sarah memory

LiveKit Agent worker
  - backend/agent.py
  - joins dispatched LiveKit rooms as Sarah
  - uses Gemini Live through LiveKit's Google plugin
  - reads and writes memory context
```

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15, React 19, Tailwind CSS, LiveKit React components |
| Voice transport | LiveKit Cloud |
| Voice agent | LiveKit Agents Python framework |
| Live model | Gemini Live via `livekit-plugins-google` |
| Notes and output | OpenRouter chat completions with SSE streaming |
| Backend | Python, FastAPI, Uvicorn |
| Memory | PostgreSQL 16, pgvector, asyncpg |
| Local database | Docker Compose |

## Repository Structure

```text
.
|-- backend/
|   |-- agent.py                 # Sarah LiveKit voice agent
|   |-- server.py                # FastAPI token, notes, output, memory API
|   |-- memory_service.py        # Postgres/pgvector memory service
|   |-- migrations/
|   |   `-- 001_memory.sql       # Memory schema and indexes
|   `-- requirements.txt
|-- frontend/
|   |-- app/
|   |   |-- api/                 # Next.js API proxy routes
|   |   `-- page.tsx
|   |-- components/
|   |   |-- app/                 # Sarah app shell, orb, notes panel
|   |   `-- agents-ui/           # LiveKit agent UI components
|   |-- hooks/                   # Live notes and memory hooks
|   `-- package.json
|-- docker-compose.yml           # PostgreSQL + pgvector
|-- .env.example
`-- README.md
```

## Prerequisites

- Node.js 20 or newer.
- pnpm 9.15.9 recommended, or npm as a fallback.
- Python 3.10 or newer. Python 3.12 works for this project.
- Docker Desktop or Docker Engine.
- A LiveKit Cloud project.
- A Google API key with Gemini access.
- An OpenRouter API key.

## Environment Variables

Copy the example file and fill in your own secrets:

```bash
cp .env.example .env
```

Required root variables:

```bash
LIVEKIT_URL=wss://your-app.livekit.cloud
LIVEKIT_API_KEY=your_livekit_api_key
LIVEKIT_API_SECRET=your_livekit_api_secret
GOOGLE_API_KEY=your_gemini_api_key
OPENROUTER_API_KEY=your_openrouter_api_key
```

Recommended optional variables:

```bash
GEMINI_LIVE_MODEL=gemini-3.1-flash-live-preview
LIVEKIT_AGENT_NAME=Sarah
AGENT_NAME=Sarah
NEXT_PUBLIC_AGENT_NAME=Sarah
CORS_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:5173
OPENROUTER_NOTES_MODEL=mistralai/mistral-7b-instruct:free
OPENROUTER_TASK_MODEL=google/gemma-3-1b-it:free
OPENROUTER_SITE_URL=http://localhost:3001
OPENROUTER_APP_NAME=Sarah Voice Assistant
API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
DATABASE_URL=postgresql://sarah:sarah_password@localhost:5433/sarah_memory
SARAH_DEFAULT_USER_ID=default
```

Frontend local env:

```bash
cp frontend/.env.example frontend/.env.local
```

The frontend proxies requests to the backend through `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL`, so the browser does not need your OpenRouter or LiveKit server secrets.

## Getting API Keys

LiveKit:

1. Create or open a LiveKit Cloud project.
2. Copy the WebSocket URL into `LIVEKIT_URL`.
3. Create an API key and secret, then set `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.

Google Gemini:

1. Create a Google AI Studio API key.
2. Set it as `GOOGLE_API_KEY`.
3. Keep `GEMINI_LIVE_MODEL` set to the model you want the LiveKit Google plugin to use.

OpenRouter:

1. Create an OpenRouter key.
2. Set it as `OPENROUTER_API_KEY`.
3. Keep free-tier models in `OPENROUTER_NOTES_MODEL` and `OPENROUTER_TASK_MODEL` if you want to avoid paid usage.

## Run Locally

Use four terminals: database, backend API, agent worker, and frontend.

### 1. Start the memory database

```bash
docker compose up -d memory-db
```

Check it:

```bash
docker compose ps
```

The FastAPI backend automatically applies SQL migrations from `backend/migrations` on startup. The current schema creates:

- `memory_sessions`
- `conversation_turns`
- `user_profile`
- `episodic_memory`
- a pgvector HNSW index for semantic memory retrieval

### 2. Start the FastAPI backend

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8000 --reload
```

Health check:

```bash
curl http://localhost:8000/health
curl http://localhost:8000/memory/health
```

Expected backend health response:

```json
{"status":"ok"}
```

### 3. Start the Sarah LiveKit agent

In a separate terminal:

```bash
cd backend
source .venv/bin/activate
python agent.py dev
```

Keep this process running. When the frontend asks the backend for a token, the backend dispatches the `Sarah` agent into the LiveKit room.

The agent name must match across:

```bash
LIVEKIT_AGENT_NAME=Sarah
AGENT_NAME=Sarah
NEXT_PUBLIC_AGENT_NAME=Sarah
```

### 4. Start the frontend

Recommended pnpm setup:

```bash
cd frontend
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install
pnpm dev -- -p 3001
```

npm fallback:

```bash
cd frontend
npm install
npm run dev -- -p 3001
```

Open:

```text
http://localhost:3001
```

Click `Start conversation`, allow microphone access, and Sarah should join the room.

## Runtime Flow

1. The frontend starts on an idle screen with Sarah's orb.
2. Clicking `Start conversation` asks the Next.js `/api/token` route for LiveKit connection details.
3. `/api/token` calls FastAPI `/get-token`.
4. FastAPI generates a LiveKit JWT and includes a room agent dispatch for Sarah.
5. The frontend connects to LiveKit.
6. The Sarah agent worker joins the room and starts the Gemini Live session.
7. Conversation messages update the transcript.
8. Every two Sarah turns, the frontend streams notes through `/api/notes`.
9. Longer Sarah responses or code-like output can trigger the output panel through `/api/output`.
10. User turns and session summaries are saved into PostgreSQL memory.

## Backend API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Backend health check |
| `GET` | `/memory/health` | Memory database readiness |
| `POST` | `/get-token` | Create a LiveKit participant token and dispatch Sarah |
| `POST` | `/generate-notes` | Non-streaming notes generation |
| `POST` | `/generate-notes-stream` | SSE notes generation through OpenRouter |
| `POST` | `/generate-task-output-stream` | SSE task output generation through OpenRouter |
| `POST` | `/memory/session` | Create a memory session |
| `POST` | `/memory/turn` | Save a user/Sarah/system conversation turn |
| `GET` | `/memory/context` | Retrieve Sarah memory context |
| `POST` | `/memory/session/end` | Promote session summary into episodic memory |
| `POST` | `/memory/profile` | Add or update profile memory |
| `DELETE` | `/memory/profile/{key}` | Mark a profile memory as ignored |

Token request example:

```bash
curl -X POST http://localhost:8000/get-token \
  -H "Content-Type: application/json" \
  -d '{"room_name":"sarah-room","participant_name":"local-user","agent_name":"Sarah"}'
```

Notes request example:

```bash
curl -X POST http://localhost:8000/generate-notes-stream \
  -H "Content-Type: application/json" \
  -d '{"transcript":"User: Help me plan a study schedule.\nSarah: Let us keep it simple and consistent."}'
```

## Frontend API Routes

These routes run inside Next.js and proxy to FastAPI:

| Method | Route | Backend target |
| --- | --- | --- |
| `POST` | `/api/token` | `/get-token` |
| `POST` | `/api/notes` | `/generate-notes-stream` |
| `POST` | `/api/output` | `/generate-task-output-stream` |
| `POST` | `/api/memory/turn` | `/memory/turn` |
| `POST` | `/api/memory/session/end` | `/memory/session/end` |

## Memory System

Sarah's memory has three project-level layers:

- Short-term session memory: live conversation turns in `conversation_turns`.
- Episodic memory: session summaries in `episodic_memory`, embedded into 384-dimensional vectors.
- Semantic/profile memory: persistent user facts and preferences in `user_profile`.

How it works:

1. `/get-token` creates a memory session and passes the session id to the LiveKit agent as dispatch metadata.
2. The agent saves user turns through `memory_service.save_turn`.
3. The memory service updates live summaries and profile facts when useful.
4. Before responding, Sarah retrieves relevant memory context and quietly injects it into the agent instructions.
5. When the session ends, `memory_service.end_session` promotes the conversation into episodic memory.

Memory is optional at runtime. If the database is unavailable, the voice experience can still run, but memory endpoints return unavailable and Sarah will not persist context.

## Notes and Output Streaming

Live notes use `/api/notes`, which proxies to `/generate-notes-stream`.

The notes system asks OpenRouter to return raw JSON:

```json
{
  "keyPoints": [],
  "actionItems": [],
  "questionsAsked": [],
  "summary": ""
}
```

The frontend parses the streamed JSON as tokens arrive and updates the notepad live. Notes are triggered after every two Sarah turns to avoid excessive API calls.

Task output uses `/api/output`, which proxies to `/generate-task-output-stream`. It is intended for longer responses, code, HTML, markdown, and structured work.

## Useful Commands

Backend syntax check:

```bash
python3 -m py_compile backend/server.py backend/agent.py
```

Frontend type check:

```bash
cd frontend
npm exec tsc -- --noEmit
```

Frontend production build:

```bash
cd frontend
npm run build
```

Stop the database:

```bash
docker compose down
```

Reset the local memory database:

```bash
docker compose down -v
docker compose up -d memory-db
```

## Troubleshooting

### Start conversation asks for microphone but stays on the idle screen

Check that the frontend can fetch a token:

```bash
curl -X POST http://localhost:3001/api/token
```

Then check the backend:

```bash
curl http://localhost:8000/health
```

Make sure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` are set in `.env`, and that the frontend has `API_BASE_URL=http://localhost:8000`.

### Sarah does not join the room

Make sure the agent worker is running:

```bash
cd backend
source .venv/bin/activate
python agent.py dev
```

Also make sure the agent names match:

```bash
LIVEKIT_AGENT_NAME=Sarah
AGENT_NAME=Sarah
NEXT_PUBLIC_AGENT_NAME=Sarah
```

### Notes do not update

Check `OPENROUTER_API_KEY`, `OPENROUTER_NOTES_MODEL`, and backend logs. If OpenRouter returns a rate limit, the frontend shows a notes error and retries after more conversation.

### Memory is unavailable

Start Docker and the database:

```bash
docker compose up -d memory-db
curl http://localhost:8000/memory/health
```

Check that `DATABASE_URL` points to port `5433`:

```bash
DATABASE_URL=postgresql://sarah:sarah_password@localhost:5433/sarah_memory
```

### pnpm is missing

Use Corepack:

```bash
corepack enable
corepack prepare pnpm@9.15.9 --activate
```

Or use npm:

```bash
cd frontend
npm install
npm run dev -- -p 3001
```

### Next.js cache issues

Stop the frontend dev server and clear the local build cache:

```bash
rm -rf frontend/.next
```

Then restart the frontend.

## Security Notes

- Never commit `.env`, `.env.local`, or real API keys.
- Keep LiveKit API secrets and OpenRouter keys only on the server side.
- The browser talks to Next.js proxy routes, not directly to secret-bearing backend services.
- For deployment, restrict `CORS_ORIGINS` to your real frontend domain.
- Rotate keys immediately if a secret is accidentally exposed.

## Deployment Notes

For production, run these as separate services:

- PostgreSQL with pgvector.
- FastAPI backend with the root `.env` secrets.
- LiveKit agent worker running `backend/agent.py`.
- Next.js frontend with `API_BASE_URL` pointed at the backend.

Make sure the deployed frontend origin is included in `CORS_ORIGINS`, and make sure the LiveKit Cloud project allows the agent worker to connect with the same API credentials used by the backend.

## Current Defaults

| Setting | Default |
| --- | --- |
| Backend URL | `http://localhost:8000` |
| Frontend URL | `http://localhost:3001` |
| Database URL | `postgresql://sarah:sarah_password@localhost:5433/sarah_memory` |
| Agent name | `Sarah` |
| Gemini Live model | `gemini-3.1-flash-live-preview` |
| Notes model | `mistralai/mistral-7b-instruct:free` |
| Task output model | `google/gemma-3-1b-it:free` |
