import { deleteDocumentTool } from "./delete-document";
import { similaritySearchDocumentsTool } from "./document-similarity-search";
import { fetchWebPageTool } from "./fetch-web-page";
import { readDocumentPagesTool } from "./read-document-pages";

export type ToolRegistryEntry = {
  /** Key exposed to the LLM and tool-call UI */
  name: string;
  /** Optional gate — omit to always enable */
  isEnabled?: () => boolean;
  /** Mastra tool instance */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tool: any;
};

/**
 * Central pluggable tool registry for Simple Agent.
 *
 * To add a new tool:
 * 1. Create `src/mastra/tools/<my-tool>.ts` exporting a `createTool(...)` instance.
 * 2. Append an entry below (add `isEnabled: () => Boolean(process.env.MY_KEY)` for env-gated tools).
 */
export const TOOL_REGISTRY: ToolRegistryEntry[] = [
  {
    name: "similaritySearchDocuments",
    tool: similaritySearchDocumentsTool,
  },
  {
    name: "readDocumentPages",
    tool: readDocumentPagesTool,
  },
  {
    name: "fetchWebPage",
    tool: fetchWebPageTool,
  },
  {
    // HITL tool: pauses for explicit user Allow/Deny approval before deleting.
    name: "deleteDocument",
    tool: deleteDocumentTool,
  },
  // Example env-gated tool:
  // {
  //   name: "webSearch",
  //   isEnabled: () => Boolean(process.env.TAVILY_API_KEY),
  //   tool: webSearchTool,
  // },
];

export function getAgentTools(): Record<string, ToolRegistryEntry["tool"]> {
  const active: Record<string, ToolRegistryEntry["tool"]> = {};
  for (const entry of TOOL_REGISTRY) {
    if (!entry.isEnabled || entry.isEnabled()) {
      active[entry.name] = entry.tool;
    }
  }
  return active;
}

export function getRegisteredToolNames(): string[] {
  return TOOL_REGISTRY.filter((entry) =>
    entry.isEnabled ? entry.isEnabled() : true
  ).map((entry) => entry.name);
}
