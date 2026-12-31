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

- **Stack & Package Manager:** `pnpm@10.2.0`, Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `4.3.5`, NextAuth `5.0.0-beta.32`, Prisma `7.10.1` (`@prisma/adapter-pg`), Mastra `1.91` (`@mastra/*`), AI SDK `6`, BullMQ `5` + `ioredis` `5`, Cloudflare R2, LlamaParse.
- **Active AI Models & Pricing:**
  - Chat LLM: `openai/gpt-6-luna` (`src/mastra/models.ts`, `src/lib/ai/models.ts`). Chat requests default to `reasoningEffort: "low"` in `src/app/api/agent/chat/route.ts`.
  - Embeddings: `text-embedding-3-small` (`1536` dims) in `src/mastra/storage.ts`.
  - Session titles: standalone `src/lib/ai/generate-session-title.ts` (`gpt-6-luna`, `reasoning_effort: "none"`), run concurrently on the first turn of a new session and emitted via `data-chat-title`. Mastra's built-in `generateTitle` is intentionally commented out.
  - Token cost tracking: `src/lib/ai/pricing.ts` calculates `Conversation.totalCost`, exposed via `GET /api/usage` and `/usage`.
  - Legacy NVIDIA Kimi K2 & Gemini configs remain commented out in place for backward compatibility.
- **Database, Queues & Lazy Initialization:**
  - Active Prisma models (5): `User`, `Session`, `Conversation`, `Document`, `IngestionJob`; enums: `DocumentStatus`, `IngestionJobStatus`, `IngestionJobPhase`. Legacy template models (`Chat`, `Message_v2`, `Vote_v2`, old `Document`, `Suggestion`, `Stream`) were dropped.
  - Use `new PrismaPg({ connectionString, ssl })` (`src/lib/prisma.ts`). Passing a `pg.Pool` instance directly to `PrismaPg` breaks in `@prisma/adapter-pg@7.10.1` (`ECONNREFUSED`).
  - `DATABASE_URL` may use a transaction-mode pooler (`?pgbouncer=true`); `DIRECT_URL` (session-mode pooler / direct Postgres) is preferred by `prisma.config.ts` and `src/mastra/storage.ts`.
  - Keep `src/mastra/storage.ts`, `src/mastra/index.ts`, `src/lib/queues/redis.ts`, `src/lib/queues/ingestion.queue.ts`, and `src/lib/queues/deletion.queue.ts` **lazy-initialized** so `next build` never opens DB/Redis sockets or runs DDL.
  - `PostgresStore` defaults to `disableInit: true` (`MASTRA_DISABLE_INIT=false` only when bootstrapping a brand-new database).
  - `CloudExporter` in `src/mastra/index.ts` is gated behind `ENABLE_MASTRA_CLOUD_EXPORTER=true`.
  - Background workers: `src/workers/ingestion.worker.ts` and `src/workers/deletion.worker.ts` (BullMQ retry + DLQ for pgvector/R2/DB cleanup, with inline/`after()` fallback) are booted in `src/instrumentation.ts` when `REDIS_URL` is configured.
- **Pluggable Tool Registry, RAG & HITL:**
  - Register all agent tools in `src/mastra/tools/index.ts`:
    - `similaritySearchDocuments` (`document-similarity-search.ts`) — semantic vector search scoped strictly by server-trusted `requestContext` (`userId`, `sessionId`), never LLM input.
    - `readDocumentPages` (`read-document-pages.ts`) — reads single pages, ranges, or explicit page lists directly from `pgvector` metadata (`readDocumentPagesFromVectors`, parameterized SQL).
    - `fetchWebPage` (`fetch-web-page.ts`) — SSRF-safe public `http`/`https` webpage reader.
    - `deleteDocument` (`delete-document.ts`) — native Mastra `requireApproval: true` HITL deletion via BullMQ queue (with inline fallback).
  - Page-aware chunking: **1 page = 1 chunk** (capped at `24,000` chars) with `pageNumber` indexed in `pgvector` `metadataIndexes`. No R2 `parsed/` text cache.
  - HITL continuation contract:
    - `sendAutomaticallyWhen` in `src/hooks/use-active-chat.tsx` MUST fire for both **Allow** (`approved: true`) and **Deny** (`approved: false`) once no `approval-requested` parts remain on the last message, so Mastra closes the suspended run and transitions it to `output-denied`.
    - `createUIMessageStream` in `src/app/api/agent/chat/route.ts` MUST pass `originalMessages: normalizedMessages` whenever `hasApprovalResponse` is true (otherwise AI SDK throws `AI_UIMessageStreamError: No tool invocation found for tool call ID`).
    - Tool cards in `src/components/chat/message.tsx` render concise human-readable summaries (never raw JSON dumps) and keep `approval-requested`, `approval-responded`, and `output-denied` expanded.
- **Rich RAG & Agent UI:**
  - `src/components/chat/workspace-panel-provider.tsx` manages the right-hand workspace state and SWR `GET /api/documents?sessionId=...` (polls every `3s` only while a document is `queued` or `processing`).
  - `src/components/chat/shell.tsx` renders a full-height 3-column ChatGPT-style split layout (`Sidebar | Chat | WorkspacePanel`), with a drag-to-resize divider on `md+` and an overlay drawer on mobile.
  - `src/components/chat/document-preview.tsx` fetches `GET /api/documents/[documentId]/signed-url?disposition=inline` (via `getR2SignedGetUrl(..., { disposition: "inline" })` in `src/lib/cloudflare-r2.ts`), rendering PDFs inline (`#page=N&zoom=page-width&toolbar=0&navpanes=0`) with page/zoom/download/open/close controls.
  - `src/components/chat/session-documents-panel.tsx` shows active session documents with the 5-phase stepper (`upload → parse → chunk → embed → index`), error display, retry (`POST /api/documents/[documentId]/parse`), and inline delete confirmation (`DELETE /api/files/[documentId]`).
  - `src/components/chat/working-memory-panel.tsx` provides an SWR-backed inspector/editor for `GET/PUT /api/agent/sessions/[sessionId]/working-memory`.
  - Citation chips in `similaritySearchDocuments`, `readDocumentPages`, and the compact `Sources` strip below assistant messages open the cited document and page in the side panel.
  - Prefer SWR over `useEffect` + synchronous `setState` in client panels to satisfy React 19 `react-hooks/set-state-in-effect`.
- **Logging:**
  - Use `createLogger` / `getAppLogger` from `src/lib/logger.ts` (wraps `@mastra/loggers` `PinoLogger` with secret redaction and correlation IDs: `requestId`, `sessionId`, `userId`). Keep logs concise and traceable — never dump full RAG JSON blobs.
  - Never import `src/lib/logger.ts` into client components or `src/lib/errors.ts`.
- **Auth, Routing & Boundaries:**
  - `/` (`src/app/page.tsx`) renders the Server Component Monogram landing page (`src/components/landing/landing-page.tsx`) when unauthenticated, and server-side redirects authenticated users straight to `/chat/new`.
  - Dev login (`GET /api/auth/dev` + `dev` Credentials provider) is active only when `NODE_ENV !== "production"` or `ALLOW_DEV_LOGIN=true` (`404` otherwise).
  - Theme uses warm-stone light mode and neutral dark mode (`src/app/globals.css`). Landing page includes `src/components/landing/theme-toggle.tsx`.
  - Do not globally block `/chat/[id]` in `src/app/(chat)/layout.tsx`; shared chats with `visibility === "public"` remain viewable.
  - App Router boundaries & SEO metadata routes live in `src/app/` (`error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx`, `robots.ts`, `sitemap.ts`, `manifest.ts`, `opengraph-image.tsx`).
- **Security & Rate Limiting:**
  - Every API route (other than auth endpoints and `/api/models`) must enforce `auth()` and ownership checks.
  - Use `enforceRateLimit(req, userId, scope)` from `src/lib/ratelimit.ts` (atomic Redis Lua script returning `429` with `Retry-After`, failing open on Redis outages). Applied to `chat`, `embeddings`, `rag`, `upload`, and `parse`.
  - Never print or commit `.env` values or hardcode credentials/default passwords in scripts.
- **Code Cleanliness:**
  - Keep `mastra` CLI in `devDependencies` (used for testing).
  - Removed unused artifact editors (CodeMirror, ProseMirror, `react-data-grid`, `papaparse`, `diff-match-patch`, Pyodide), redundant Streamdown plugins (`cjk`, `math`, `mermaid`, `katex`), `motion` (use `framer-motion`), `tailwindcss-animate`, `/api/threads/*`, `/api/agent/route.ts`, `/api/document`, `/api/suggestions`, `/api/vote`, `/api/chat/[id]/stream`, and `useAutoResume`.
  - Before finishing changes, verify with `pnpm typecheck` and `pnpm build` (and `pnpm exec eslint <touched-files>`).
