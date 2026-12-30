<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project Architecture & Conventions

- **Stack:** Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `4.3.5`, NextAuth `5.0.0-beta.32`, Prisma `7.10.1` (`@prisma/adapter-pg`), Mastra `1.91` (`@mastra/*`), AI SDK `6`, BullMQ `5` + `ioredis` `5`, Cloudflare R2, LlamaParse.
- **Active AI Models:**
  - Chat LLM: `openai/gpt-6-luna` (`src/mastra/models.ts`, `src/lib/ai/models.ts`). Chat requests default to `reasoningEffort: "low"` in `src/app/api/agent/chat/route.ts`.
  - Embeddings: `text-embedding-3-small` (`1536` dims) in `src/mastra/storage.ts`.
  - Session titles: standalone `src/lib/ai/generate-session-title.ts` (`gpt-6-luna`, `reasoning_effort: "none"`), run concurrently on the first turn of a new session and emitted via `data-chat-title`. Mastra's built-in `generateTitle` is intentionally commented out.
  - Legacy NVIDIA Kimi K2 & Gemini configs remain commented out in place for backward compatibility.
- **Database & Lazy Initialization:**
  - Use `new PrismaPg({ connectionString, ssl })` (`src/lib/prisma.ts`). Passing a `pg.Pool` instance directly to `PrismaPg` breaks in `@prisma/adapter-pg@7.10.1` (`ECONNREFUSED`).
  - `DATABASE_URL` may use a transaction-mode pooler (`?pgbouncer=true`); `DIRECT_URL` (session-mode pooler / direct Postgres) is preferred by `prisma.config.ts` and `src/mastra/storage.ts`.
  - Keep `src/mastra/storage.ts`, `src/mastra/index.ts`, `src/lib/queues/redis.ts`, and `src/lib/queues/ingestion.queue.ts` **lazy-initialized** (`getStorage()`, `getMastra()`, `getRedisConnection()`, `getIngestionQueue()`) so `next build` never opens DB/Redis sockets or runs DDL.
  - `PostgresStore` defaults to `disableInit: true` (`MASTRA_DISABLE_INIT=false` only when bootstrapping a brand-new database).
  - `CloudExporter` in `src/mastra/index.ts` is gated behind `ENABLE_MASTRA_CLOUD_EXPORTER=true`.
- **Auth & Routing:**
  - `/` (`src/app/page.tsx`) renders the Server Component Monogram landing page (`src/components/landing/landing-page.tsx`) when unauthenticated, and server-side redirects authenticated users straight to `/chat/new`.
  - Dev login (`GET /api/auth/dev` + `dev` Credentials provider) is active only when `NODE_ENV !== "production"` or `ALLOW_DEV_LOGIN=true` (`404` otherwise).
  - Theme uses warm-stone light mode and neutral dark mode (`src/app/globals.css`). Landing page includes `src/components/landing/theme-toggle.tsx`.
  - Do not globally block `/chat/[id]` in `src/app/(chat)/layout.tsx`; shared chats with `visibility === "public"` remain viewable.
- **Security & Rate Limiting:**
  - Every API route (other than auth endpoints and `/api/models`) must enforce `auth()` and ownership checks.
  - Tool scope (`userId`, `sessionId`) in `src/mastra/tools/document-similarity-search.ts` comes strictly from server-trusted `requestContext`, never from LLM tool input.
  - Use `enforceRateLimit(req, userId, scope)` from `src/lib/ratelimit.ts` (atomic Redis Lua script returning `429` with `Retry-After`, failing open on Redis outages). Applied to `chat`, `embeddings`, `rag`, `upload`, and `parse`.
  - Never print or commit `.env` values or hardcode credentials/default passwords in scripts.
- **Code Cleanliness:**
  - Removed unused artifact editors (CodeMirror, ProseMirror, `react-data-grid`, `papaparse`, `diff-match-patch`, Pyodide), redundant Streamdown plugins (`cjk`, `math`, `mermaid`, `katex`), `motion` (use `framer-motion`), `tailwindcss-animate`, `/api/threads/*`, `/api/agent/route.ts`, `/api/document`, and `/api/suggestions`.
  - Before finishing changes, verify with `yarn typecheck` and `yarn build` (and `yarn lint` for touched files).
