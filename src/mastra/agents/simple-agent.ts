import { Agent } from "@mastra/core/agent";
import type { Memory } from "@mastra/memory";
import { MODEL_CATALOG, type ModelConfig } from "../models";
import { getAgentTools } from "../tools";

export type SimpleAgentConfig = {
  id: string;
  name: string;
  model: ModelConfig;
  memory: Memory;
};

export function createSimpleAgent(config: SimpleAgentConfig) {
  return new Agent({
    id: config.id,
    name: config.name,
    instructions:
      "You are a helpful assistant. Keep responses concise. Use similaritySearchDocuments to locate relevant passages and page numbers in uploaded documents. When you need full context from a single page, consecutive page range, or specific pages, use readDocumentPages. Use fetchWebPage to read and clean content from public http/https URLs the user shares. Only call deleteDocument when the user explicitly asks to delete a document (it will ask the user for approval). Cite page numbers or source URLs when referencing content.",
    model: config.model,
    memory: config.memory,
    tools: getAgentTools(),
  });
}

export function createDefaultSimpleAgent(memory: Memory) {
  return createSimpleAgent({
    id: "simple-agent",
    name: "Simple Agent",
    model: MODEL_CATALOG.openaiLuna,
    memory,
  });
}

// --- Legacy NVIDIA Kimi agent config kept for backward compatibility ---
// export function createLegacyKimiAgent(memory: Memory) {
//   return createSimpleAgent({
//     id: "simple-agent",
//     name: "Simple Agent (Kimi K2)",
//     model: MODEL_CATALOG.nvidiaKimiK2,
//     memory,
//   });
// }
