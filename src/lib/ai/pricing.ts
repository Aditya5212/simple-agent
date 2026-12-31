import { DEFAULT_CHAT_MODEL } from "@/lib/ai/models";

export type ModelPricing = {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedInputPerMillionUsd?: number;
  longContextThresholdTokens?: number;
  longContextInputPerMillionUsd?: number;
  longContextOutputPerMillionUsd?: number;
};

/**
 * Per-million-token pricing table (USD).
 * Add new models here as providers are enabled.
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  "openai/gpt-6-luna": {
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.5,
    cachedInputPerMillionUsd: 0.01,
    longContextThresholdTokens: 272_000,
    longContextInputPerMillionUsd: 0.2,
    longContextOutputPerMillionUsd: 0.75,
  },
  "gpt-6-luna": {
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.5,
    cachedInputPerMillionUsd: 0.01,
    longContextThresholdTokens: 272_000,
    longContextInputPerMillionUsd: 0.2,
    longContextOutputPerMillionUsd: 0.75,
  },
  "text-embedding-3-small": {
    inputPerMillionUsd: 0.02,
    outputPerMillionUsd: 0,
  },
};

export type CalculateCostInput = {
  modelId?: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
};

export function calculateTokenCost(input: CalculateCostInput): number {
  const modelId = input.modelId ?? DEFAULT_CHAT_MODEL;
  const pricing = MODEL_PRICING[modelId];
  if (!pricing) {
    return 0;
  }

  const safeInput = Math.max(0, Number.isFinite(input.inputTokens) ? input.inputTokens : 0);
  const safeOutput = Math.max(0, Number.isFinite(input.outputTokens) ? input.outputTokens : 0);
  const safeCached = Math.min(
    safeInput,
    Math.max(0, Number.isFinite(input.cachedInputTokens ?? 0) ? (input.cachedInputTokens ?? 0) : 0)
  );
  const uncachedInput = Math.max(0, safeInput - safeCached);

  const isLongContext =
    pricing.longContextThresholdTokens !== undefined &&
    safeInput > pricing.longContextThresholdTokens;

  const inputRate = isLongContext
    ? (pricing.longContextInputPerMillionUsd ?? pricing.inputPerMillionUsd)
    : pricing.inputPerMillionUsd;
  const outputRate = isLongContext
    ? (pricing.longContextOutputPerMillionUsd ?? pricing.outputPerMillionUsd)
    : pricing.outputPerMillionUsd;
  const cachedRate = pricing.cachedInputPerMillionUsd ?? inputRate;

  const cost =
    (uncachedInput / 1_000_000) * inputRate +
    (safeCached / 1_000_000) * cachedRate +
    (safeOutput / 1_000_000) * outputRate;

  return Math.round(cost * 1e8) / 1e8;
}

export function formatUsdCost(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0.00";
  if (usd < 0.0001) return "<$0.0001";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(3)}`;
}

export function formatTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.round(tokens));
}
