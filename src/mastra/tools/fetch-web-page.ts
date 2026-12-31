import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { createLogger } from "@/lib/logger";

const log = createLogger({ component: "tool-fetch-webpage" });

const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const MAX_RAW_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_OUTPUT_CHARS = 12_000;
const USER_AGENT = "SimpleAgentBot/1.0 (+https://github.com)";

const ALLOWED_CONTENT_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "text/plain",
  "text/markdown",
  "application/json",
];

const inputSchema = z.object({
  url: z.string().trim().url().max(2048),
  maxChars: z.number().int().min(500).max(MAX_OUTPUT_CHARS).optional(),
});

const outputSchema = z.object({
  success: z.boolean(),
  url: z.string(),
  finalUrl: z.string().nullable(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  contentType: z.string().nullable(),
  charCount: z.number().int().nonnegative(),
  truncated: z.boolean(),
  content: z.string(),
  message: z.string().optional(),
});

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIp(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    return isPrivateIpv4(address);
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      if (isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("invalid_url");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("unsupported_protocol");
  }

  if (parsed.username || parsed.password) {
    throw new Error("credentials_in_url_not_allowed");
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("blocked_host");
  }

  if (isIP(host) !== 0) {
    if (isPrivateIp(host)) {
      throw new Error("blocked_private_ip");
    }
    return parsed;
  }

  const resolved = await lookup(host, { all: true, verbatim: true });
  if (!resolved.length) {
    throw new Error("dns_resolution_failed");
  }
  for (const record of resolved) {
    if (isPrivateIp(record.address)) {
      throw new Error("blocked_private_ip");
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

function extractMeta(html: string): { title: string | null; description: string | null } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitleMatch = html.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
  );
  const rawTitle = titleMatch?.[1] ?? ogTitleMatch?.[1] ?? null;
  const title = rawTitle
    ? decodeHtmlEntities(rawTitle.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim()
    : null;

  const descMatch =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
    ) ??
    html.match(
      /<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i
    ) ??
    html.match(
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
    );
  const rawDesc = descMatch?.[1] ?? null;
  const description = rawDesc
    ? decodeHtmlEntities(rawDesc).replace(/\s+/g, " ").trim()
    : null;

  return {
    title: title && title.length > 0 ? title : null,
    description: description && description.length > 0 ? description : null,
  };
}

function pickPrimaryHtmlRegion(html: string): string {
  // Prefer semantic main/article container when substantial to drop boilerplate chrome.
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch?.[1] && articleMatch[1].length > 300) {
    return articleMatch[1];
  }
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch?.[1] && mainMatch[1].length > 300) {
    return mainMatch[1];
  }
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch?.[1] ?? html;
}

export function cleanHtmlToText(html: string): {
  title: string | null;
  description: string | null;
  content: string;
} {
  const { title, description } = extractMeta(html);
  let region = pickPrimaryHtmlRegion(html);

  // Strip comments and non-content / chrome tags completely.
  region = region
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|noscript|svg|canvas|iframe|template|head|nav|header|footer|aside|form|button|select|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi,
      "\n"
    )
    .replace(/<(script|style|noscript|input|meta|link|img|source|picture)\b[^>]*\/?>/gi, " ");

  // Preserve readable Markdown-like structure for headings, lists, code, and paragraphs.
  region = region
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, inner: string) => {
      const hashes = "#".repeat(Number(lvl));
      return `\n\n${hashes} ${inner}\n`;
    })
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<blockquote\b[^>]*>/gi, "\n> ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|tr|pre|ul|ol|blockquote|table)>/gi, "\n\n")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(region);
  const content = decoded
    .replace(/\r\n/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, description, content };
}

async function readResponseWithLimit(
  response: Response,
  maxBytes: number
): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new Error("response_too_large");
    }
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total > maxBytes ? maxBytes : total);
  let offset = 0;
  for (const chunk of chunks) {
    const remaining = combined.byteLength - offset;
    if (remaining <= 0) break;
    combined.set(chunk.subarray(0, remaining), offset);
    offset += Math.min(chunk.byteLength, remaining);
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

async function fetchWithSafeRedirects(initialUrl: string): Promise<{
  response: Response;
  finalUrl: string;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const response = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.1",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        return { response, finalUrl: safeUrl.toString() };
      }
      if (hop >= MAX_REDIRECTS) {
        throw new Error("too_many_redirects");
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    return { response, finalUrl: safeUrl.toString() };
  }

  throw new Error("too_many_redirects");
}

export const fetchWebPageTool = createTool({
  id: "fetch-web-page",
  description:
    "Safely fetches a public http/https webpage, strips scripts/navigation/boilerplate HTML, and returns clean readable text with title and description. Blocks private/local networks and caps size and runtime.",
  inputSchema,
  outputSchema,
  execute: async (input) => {
    const maxChars = input.maxChars ?? MAX_OUTPUT_CHARS;

    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(input.url);

      if (!response.ok) {
        return {
          success: false,
          url: input.url,
          finalUrl,
          title: null,
          description: null,
          contentType: response.headers.get("content-type"),
          charCount: 0,
          truncated: false,
          content: "",
          message: `Failed to fetch URL (HTTP ${response.status}).`,
        };
      }

      const rawContentType =
        response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
        "";

      if (
        rawContentType &&
        !ALLOWED_CONTENT_TYPES.some((type) => rawContentType.startsWith(type))
      ) {
        return {
          success: false,
          url: input.url,
          finalUrl,
          title: null,
          description: null,
          contentType: rawContentType,
          charCount: 0,
          truncated: false,
          content: "",
          message: `Unsupported content type: ${rawContentType}.`,
        };
      }

      const rawBody = await readResponseWithLimit(response, MAX_RAW_BYTES);
      const isHtml =
        rawContentType === "text/html" ||
        rawContentType === "application/xhtml+xml" ||
        (!rawContentType && /<html|<body|<article/i.test(rawBody));

      const cleaned = isHtml
        ? cleanHtmlToText(rawBody)
        : {
            title: null,
            description: null,
            content: rawBody.replace(/\r\n/g, "\n").trim(),
          };

      const truncated = cleaned.content.length > maxChars;
      const content = truncated
        ? `${cleaned.content.slice(0, maxChars).trimEnd()}\n\n[truncated]`
        : cleaned.content;

      log.info("webpage_fetched", {
        host: new URL(finalUrl).hostname,
        status: response.status,
        contentType: rawContentType || "unknown",
        charCount: content.length,
        truncated,
      });

      return {
        success: true,
        url: input.url,
        finalUrl,
        title: cleaned.title,
        description: cleaned.description,
        contentType: rawContentType || null,
        charCount: content.length,
        truncated,
        content,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "fetch_failed";
      log.warn("webpage_fetch_failed", { reason });
      return {
        success: false,
        url: input.url,
        finalUrl: null,
        title: null,
        description: null,
        contentType: null,
        charCount: 0,
        truncated: false,
        content: "",
        message: `Unable to fetch webpage: ${reason}.`,
      };
    }
  },
});
