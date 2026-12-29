import { Agent } from "@mastra/core/agent";
import type { Memory } from "@mastra/memory";
import { MODEL_CATALOG, type ModelConfig } from "../models";
import { similaritySearchDocumentsTool } from "../tools/document-similarity-search";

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
      "You are a helpful assistant. Keep responses concise. When users ask to search uploaded documents or find relevant passages, use the similaritySearchDocuments tool.",
    model: config.model,
    memory: config.memory,
    tools: {
      similaritySearchDocuments: similaritySearchDocumentsTool,
    },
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
