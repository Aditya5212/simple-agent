// --- Legacy Gemini agents kept for backward compatibility ---
// Active runtime now uses OpenAI GPT-6 Luna (`simple-agent`) only.
// Uncomment and register in src/mastra/index.ts to re-enable Gemini models.
//
// import type { Memory } from "@mastra/memory";
// import { MODEL_CATALOG } from "../models";
// import { createSimpleAgent } from "./simple-agent";
//
// export function createGeminiAgents(memory: Memory) {
//   return {
//     simpleAgentGeminiFlash: createSimpleAgent({
//       id: "simple-agent-gemini-flash",
//       name: "Simple Agent (Gemini Flash)",
//       model: MODEL_CATALOG.geminiFlashPreview,
//       memory,
//     }),
//     simpleAgentGeminiPro: createSimpleAgent({
//       id: "simple-agent-gemini-pro",
//       name: "Simple Agent (Gemini Pro)",
//       model: MODEL_CATALOG.geminiProPreview,
//       memory,
//     }),
//     simpleAgentGeminiLite: createSimpleAgent({
//       id: "simple-agent-gemini-lite",
//       name: "Simple Agent (Gemini Lite)",
//       model: MODEL_CATALOG.geminiLitePreview,
//       memory,
//     }),
//   };
// }

export {};
