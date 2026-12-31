import { createLogger } from "@/lib/logger";
import { MODEL_CATALOG } from "@/mastra/models";

const log = createLogger({ component: "session-title" });

const DEFAULT_FALLBACK_MAX_LENGTH = 60;
const DEFAULT_TIMEOUT_MS = 4000;
const OPENAI_TITLE_MODEL = MODEL_CATALOG.openaiLuna.replace(/^openai\//, "");

export function buildFallbackSessionTitle(
  prompt: string,
  maxLength = DEFAULT_FALLBACK_MAX_LENGTH
): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New chat";
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

function sanitizeGeneratedTitle(raw: string, maxLength: number): string | null {
  const cleaned = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/^["'`#\s*-]+|["'`.\s!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export type GenerateSessionTitleOptions = {
  fallbackMaxLength?: number;
  timeoutMs?: number;
};

/**
 * Generates a concise ChatGPT-style session title from the user's first prompt
 * using OpenAI GPT-6 Luna with reasoning disabled for minimal latency and cost.
 * Always falls back safely to a truncated copy of the prompt on error/timeout.
 */
export async function generateSessionTitle(
  firstPrompt: string,
  options: GenerateSessionTitleOptions = {}
): Promise<string> {
  const maxLength = options.fallbackMaxLength ?? DEFAULT_FALLBACK_MAX_LENGTH;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fallback = buildFallbackSessionTitle(firstPrompt, maxLength);

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return fallback;
  }

  const trimmedPrompt = firstPrompt.trim().slice(0, 1000);
  if (!trimmedPrompt) {
    return fallback;
  }

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_TITLE_MODEL,
        reasoning_effort: "none",
        max_completion_tokens: 24,
        messages: [
          {
            role: "system",
            content:
              "Generate a concise 3 to 6 word title summarizing the user's message. Return only the title with no quotes, markdown, or trailing punctuation.",
          },
          {
            role: "user",
            content: trimmedPrompt,
          },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      log.warn("openai_title_request_failed", {
        status: response.status,
      });
      return fallback;
    }

    const data = (await response.json().catch(() => null)) as
      | { choices?: Array<{ message?: { content?: string | null } }> }
      | null;

    const rawTitle = data?.choices?.[0]?.message?.content;
    if (typeof rawTitle !== "string") {
      return fallback;
    }

    return sanitizeGeneratedTitle(rawTitle, maxLength) ?? fallback;
  } catch (error) {
    log.warn("fallback_used", { error });
    return fallback;
  }
}
