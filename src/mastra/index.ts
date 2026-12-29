import { Mastra } from "@mastra/core";
import { PinoLogger } from "@mastra/loggers";
import {
  CloudExporter,
  DefaultExporter,
  Observability,
  SensitiveDataFilter,
} from "@mastra/observability";
import { createDefaultSimpleAgent } from "./agents/simple-agent";
import { getStorage } from "./storage";

let _mastraInstance: Mastra | null = null;
let _mastraInitPromise: Promise<Mastra> | null = null;

export async function getMastra(): Promise<Mastra> {
  if (_mastraInstance) return _mastraInstance;
  if (_mastraInitPromise) return _mastraInitPromise;

  _mastraInitPromise = (async () => {
    const { storage, companionMemory } = await getStorage();

    const isProd = process.env.NODE_ENV === "production";
    const cloudAccessToken = process.env.MASTRA_CLOUD_ACCESS_TOKEN;
    const enableCloudExporter =
      process.env.ENABLE_MASTRA_CLOUD_EXPORTER === "true";
    const exporters = [
      new DefaultExporter(),
      ...(isProd && enableCloudExporter && cloudAccessToken
        ? [new CloudExporter({ accessToken: cloudAccessToken })]
        : []),
    ];

    const simpleAgent = createDefaultSimpleAgent(companionMemory);

    const instance = new Mastra({
      agents: {
        simpleAgent,
        // Legacy Gemini agents (commented out for OpenAI Luna migration):
        // ...createGeminiAgents(companionMemory),
      },
      storage,
      observability: new Observability({
        configs: {
          default: {
            serviceName: "simple-agent",
            exporters,
            spanOutputProcessors: [new SensitiveDataFilter()],
          },
        },
      }),
      logger: new PinoLogger({ name: "simple-agent", level: "info" }),
    });

    _mastraInstance = instance;
    return instance;
  })().catch((error) => {
    _mastraInitPromise = null;
    throw error;
  });

  return _mastraInitPromise;
}
