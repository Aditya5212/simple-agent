import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Docs — Simple Agent",
  description: "Active authenticated API endpoints for Simple Agent.",
};

type EndpointDoc = {
  method: string;
  path: string;
  auth: string;
  summary: string;
};

const ENDPOINTS: EndpointDoc[] = [
  {
    method: "POST",
    path: "/api/agent/chat",
    auth: "Required",
    summary: "Stream session-aware agent chat using OpenAI GPT-6 Luna.",
  },
  {
    method: "GET / POST",
    path: "/api/agent/sessions",
    auth: "Required",
    summary: "List or create AI_AGENT sessions for the current user.",
  },
  {
    method: "GET",
    path: "/api/agent/sessions/{sessionId}",
    auth: "Required",
    summary: "Read, update, or delete a specific session.",
  },
  {
    method: "GET",
    path: "/api/agent/sessions/{sessionId}/history",
    auth: "Required",
    summary: "Retrieve conversation history for a session.",
  },
  {
    method: "GET",
    path: "/api/agent/sessions/{sessionId}/working-memory",
    auth: "Required",
    summary: "Read or update Mastra working memory for a session.",
  },
  {
    method: "POST",
    path: "/api/files/upload",
    auth: "Required",
    summary: "Upload a file to R2 (magic-byte validated) and enqueue BullMQ ingestion.",
  },
  {
    method: "DELETE",
    path: "/api/files/{documentId}",
    auth: "Required",
    summary: "Delete an uploaded document record and its R2 object.",
  },
  {
    method: "GET",
    path: "/api/ingestion/jobs/{jobId}",
    auth: "Required",
    summary: "Check status and phase of a document ingestion job.",
  },
  {
    method: "POST",
    path: "/api/rag/retrieve",
    auth: "Required",
    summary: "Run session-scoped vector similarity search over uploaded documents.",
  },
  {
    method: "POST",
    path: "/api/embeddings",
    auth: "Required",
    summary: "Generate embeddings via OpenAI text-embedding-3-small.",
  },
  {
    method: "GET",
    path: "/api/users/me",
    auth: "Required",
    summary: "Read, update, or delete the authenticated user's profile.",
  },
  {
    method: "GET",
    path: "/api/auth/dev",
    auth: "Dev only (404 in prod)",
    summary: "Sign in as the persistent local dev user (dev@local.dev).",
  },
];

export default function DocsPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">Simple Agent API</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Active endpoints backed by OpenAI GPT-6 Luna, text-embedding-3-small, Mastra, and Prisma.
        </p>
      </header>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50">
            <tr>
              <th className="px-4 py-3 font-medium">Method</th>
              <th className="px-4 py-3 font-medium">Path</th>
              <th className="px-4 py-3 font-medium">Auth</th>
              <th className="px-4 py-3 font-medium">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {ENDPOINTS.map((endpoint) => (
              <tr key={`${endpoint.method}-${endpoint.path}`}>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                  {endpoint.method}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                  {endpoint.path}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                  {endpoint.auth}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{endpoint.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
