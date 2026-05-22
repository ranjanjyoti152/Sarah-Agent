# Frontend

This frontend is based on LiveKit's `livekit-examples/agent-starter-react` template.

It runs as a Next.js app and uses local API routes as a thin proxy to the FastAPI backend:

- `POST /api/token` calls `POST http://localhost:8000/get-token`
- `POST /api/generate-notes` calls `POST http://localhost:8000/generate-notes`

## Run

```bash
corepack enable
corepack prepare pnpm@9.15.9 --activate
corepack pnpm install
PORT=3001 corepack pnpm dev
```

Open http://localhost:3001.
