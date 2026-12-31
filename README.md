# Simple Agent

A lean, monochrome AI chat and document-RAG workspace built with **Next.js 16**, **OpenAI GPT-6 Luna**, **Mastra**, **Prisma 7** (`pgvector`), and **BullMQ + Redis**.

## Features

- **Auth-Gated Monogram Landing Page (`/`)**: Pure Server Component landing page with warm-stone light mode & dark mode toggle. Unauthenticated visitors see `/` with zero chat JS bundle; signed-in users redirect straight to `/chat/new`.
- **Streaming Chat (`/chat/new`, `/chat/[id]`)**: Powered by `openai/gpt-6-luna` via Mastra + AI SDK 6, with `reasoningEffort: "low"` default for fast responses and concurrent ChatGPT-style session title generation (`src/lib/ai/generate-session-title.ts`).
- **Document Ingestion & RAG**: Magic-byte MIME validation → Cloudflare R2 storage → BullMQ/Redis queue → LlamaParse extraction → Mastra `MDocument` chunking → OpenAI `text-embedding-3-small` (`1536` dims) → Postgres `pgvector` similarity search strictly scoped to the user and session.
- **Authentication (NextAuth v5)**: Email/password, guest access, and a dev-only persistent user (`dev@local.dev`) via `/api/auth/dev` (disabled in production unless `ALLOW_DEV_LOGIN=true`).
- **Hardened API & Rate Limiting**: Atomic Redis Lua rate limiter (`src/lib/ratelimit.ts`) with per-scope limits (`chat`, `embeddings`, `rag`, `upload`, `parse`), `Retry-After` headers, and fail-open behavior on Redis outages.
- **Warm-Stone Monochrome Theme**: Glare-free warm alabaster light mode and dark mode (`src/app/globals.css`), synced across both the landing page and chat workspace.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `5.9.3` |
| Styling | Tailwind CSS `4.3.5`, `radix-ui`, `lucide-react`, `framer-motion` |
| AI / Agents | OpenAI `gpt-6-luna`, `text-embedding-3-small`, Mastra `1.91`, AI SDK `6` |
| Database | PostgreSQL + `pgvector`, Prisma `7.10.1` (`@prisma/adapter-pg`) |
| Queue & Cache | BullMQ `5`, `ioredis` `5` |
| Storage & Parsing | Cloudflare R2 (`@aws-sdk/client-s3`), LlamaParse |
| Auth | NextAuth `5.0.0-beta.32` |

*(Legacy NVIDIA Kimi K2, NVIDIA embedder, and Gemini configurations remain commented out in `src/mastra/` and `src/lib/ai/models.ts` for reference.)*

## Getting Started

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your credentials:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (supports pooled `?pgbouncer=true`) |
| `DIRECT_URL` | Direct / session-mode Postgres URL used for Prisma migrations & Mastra storage |
| `REDIS_URL` | Redis URL for BullMQ ingestion queue & atomic rate limiting (`noeviction` recommended) |
| `OPENAI_API_KEY` | OpenAI API key for `gpt-6-luna` and `text-embedding-3-small` |
| `AUTH_SECRET` | NextAuth v5 secret (`npx auth secret`) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_REGION` | Cloudflare R2 credentials |
| `LLAMA_CLOUD_API_KEY` | LlamaParse API key for document extraction |
| `ALLOW_DEV_LOGIN` | Optional: set `true` to enable `/api/auth/dev` in a local production build |
| `MASTRA_DISABLE_INIT` | Optional: set `false` once when provisioning Mastra tables on a brand-new DB |
| `ENABLE_MASTRA_CLOUD_EXPORTER` | Optional: set `true` with a valid `MASTRA_CLOUD_ACCESS_TOKEN` to export traces |

### 3. Prepare the database

Ensure the `vector` extension (`pgvector`) is enabled on your Postgres database, then generate the Prisma client and apply migrations:

```bash
pnpm db:generate
pnpm exec prisma migrate deploy
```

*(For local Postgres + Redis, run `docker compose up -d`.)*

### 4. Run the app

```bash
# Development (includes dev login on / and /login)
pnpm dev

# Production build & start
pnpm build
pnpm start

# Optional standalone ingestion worker (also booted via instrumentation.ts when REDIS_URL is set)
pnpm worker:dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start Next.js dev server |
| `pnpm build` | Build production bundle |
| `pnpm start` | Run production server |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm lint` | Run ESLint |
| `pnpm db:generate` | Generate Prisma Client |
| `pnpm worker` / `pnpm worker:dev` | Run the BullMQ document ingestion worker |

## Key API Endpoints

Visit `/docs` in the running app for the active endpoint table. Main routes:

- `POST /api/agent/chat` & `POST /api/chat` — Streaming chat (auth + `chat` rate limit)
- `GET/POST /api/agent/sessions` & `/api/agent/sessions/[sessionId]/*` — Session lifecycle, history, working memory
- `POST /api/files/upload` & `DELETE /api/files/[documentId]` — R2 upload + BullMQ ingestion (`upload` rate limit)
- `POST /api/documents/[documentId]/parse` — Manual ingestion trigger (`parse` rate limit)
- `GET /api/ingestion/jobs/[jobId]` — Ingestion job status
- `POST /api/rag/retrieve` — Session-scoped vector retrieval (`rag` rate limit)
- `POST /api/embeddings` — OpenAI `text-embedding-3-small` endpoint (`embeddings` rate limit)
- `GET/PATCH/DELETE /api/users/me` — Current user profile
- `GET /api/auth/dev` — Dev-only login (`404` in production unless `ALLOW_DEV_LOGIN=true`)
- `GET /api/auth/guest` — Guest session creation

## Notes

- **Cloudflare R2:** Ensure R2 API credentials are valid before testing document uploads.
- **Redis eviction policy:** Set eviction policy to `noeviction` on managed Redis instances for BullMQ reliability.
- **Database region:** Placing Postgres close to your server minimizes Mastra memory roundtrip latency.
