import { randomUUID } from "node:crypto";
import { MDocument } from "@mastra/rag";
import {
  createLlamaParseJobFromSourceUrl,
  getLlamaParseDefaults,
  getLlamaParseJob,
  LlamaParseHttpError,
  type LlamaParseCreateJobResult,
} from "@/lib/llama-parse";
import { getR2SignedGetUrl } from "@/lib/cloudflare-r2";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

const pipelineLogger = createLogger({ component: "document-pipeline" });
import { documentVectorStore, embedValues } from "@/mastra/storage";

type JsonObject = Record<string, unknown>;

type PipelineTrigger = "upload-auto" | "testing-route" | "manual";

type RunPipelineInput = {
  documentId: string;
  userId: string;
  ingestionJobId?: string;
  trigger: PipelineTrigger;
  onPhaseChange?: (phase: string, pct: number) => Promise<void> | void;
};

type ChunkRecord = {
  chunkIndex: number;
  pageNumber: number | null;
  content: string;
  tokenCount: number;
  startIndex: number | null;
};

type ParsedPage = {
  pageNumber: number;
  content: string;
};

type ParsedContentFormat = "markdown" | "text";

type ParsedContent = {
  content: string;
  pages: ParsedPage[];
  format: ParsedContentFormat;
  source: string;
};

type ChunkingResult = {
  chunks: ChunkRecord[];
  strategy: "per-page" | "markdown" | "recursive";
  format: ParsedContentFormat;
};

type RetrieveDocumentContextInput = {
  userId: string;
  query: string;
  topK?: number;
  sessionId?: string;
  documentIds?: string[];
};

type RetrievalFilter = {
  userId: string;
  sessionId?: string;
  documentId?: { $in: string[] };
};

const DEFAULT_CHUNK_SIZE = 1200;
const DEFAULT_CHUNK_OVERLAP = 200;
const DEFAULT_TOP_K = 6;
const DEFAULT_MIN_SCORE = 0.35;
const DEFAULT_POLL_ATTEMPTS = 25;
const DEFAULT_POLL_INTERVAL_MS = 3000;
const DEFAULT_VECTOR_INDEX_NAME = "uploaded_document_chunks";
const MAX_VECTOR_INDEX_DIMENSION = 2000;
const MAX_HALFVEC_INDEX_DIMENSION = 4000;
const DEFAULT_PARSE_CREATE_RETRIES = 3;
const DEFAULT_EMBED_BATCH_SIZE = 24;
const DEFAULT_EMBED_BATCH_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 1500;
const DEFAULT_PARSE_SOURCE_URL_TTL_SECONDS = 3600;

type VectorStorageType = "vector" | "halfvec";

function asObject(value: unknown): JsonObject {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonObject;
  }

  return {};
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes") return true;
  if (normalized === "0" || normalized === "false" || normalized === "no") return false;
  return fallback;
}

function parseFloatWithFallback(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function getNestedString(payload: unknown, path: string[]): string | null {
  let current: unknown = payload;

  for (const key of path) {
    const objectValue = asObject(current);
    current = objectValue[key];
  }

  return asNonEmptyString(current);
}

function inferParseStatus(payload: unknown): "success" | "failed" | "processing" {
  const status =
    getNestedString(payload, ["status"]) ??
    getNestedString(payload, ["job", "status"]) ??
    getNestedString(payload, ["data", "status"]);

  if (!status) return "processing";

  const normalized = status.toLowerCase();

  if (
    normalized === "success" ||
    normalized === "completed" ||
    normalized === "done"
  ) {
    return "success";
  }

  if (
    normalized === "failed" ||
    normalized === "error" ||
    normalized === "cancelled"
  ) {
    return "failed";
  }

  return "processing";
}

function getDocumentVectorIndexName(): string {
  return (
    asNonEmptyString(process.env.DOCUMENT_RAG_VECTOR_INDEX) ??
    DEFAULT_VECTOR_INDEX_NAME
  );
}

function isValidVectorIndexName(value: string): boolean {
  return /^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,127}$/.test(value);
}

function getValidatedVectorIndexName(): string {
  const indexName = getDocumentVectorIndexName();

  if (!isValidVectorIndexName(indexName)) {
    throw new Error("invalid_vector_index_name");
  }

  return indexName;
}

function getChunkSize(): number {
  return parsePositiveInteger(process.env.DOCUMENT_RAG_CHUNK_SIZE, DEFAULT_CHUNK_SIZE);
}

function getChunkOverlap(chunkSize: number): number {
  const parsed = parsePositiveInteger(
    process.env.DOCUMENT_RAG_CHUNK_OVERLAP,
    DEFAULT_CHUNK_OVERLAP
  );

  return Math.min(parsed, Math.max(chunkSize - 1, 0));
}

function getPollAttempts(): number {
  return parsePositiveInteger(
    process.env.LLAMA_PARSE_POLL_ATTEMPTS,
    DEFAULT_POLL_ATTEMPTS
  );
}

function getPollIntervalMs(): number {
  return parsePositiveInteger(
    process.env.LLAMA_PARSE_POLL_INTERVAL_MS,
    DEFAULT_POLL_INTERVAL_MS
  );
}

function getParseCreateRetries(): number {
  return parsePositiveInteger(
    process.env.LLAMA_PARSE_CREATE_JOB_RETRIES,
    DEFAULT_PARSE_CREATE_RETRIES
  );
}

function getEmbedBatchRetries(): number {
  return parsePositiveInteger(
    process.env.DOCUMENT_RAG_EMBED_BATCH_RETRIES,
    DEFAULT_EMBED_BATCH_RETRIES
  );
}

function getEmbedBatchSize(): number {
  return parsePositiveInteger(
    process.env.DOCUMENT_RAG_EMBED_BATCH_SIZE,
    DEFAULT_EMBED_BATCH_SIZE
  );
}

function getRetryDelayMs(): number {
  return parsePositiveInteger(
    process.env.DOCUMENT_PIPELINE_RETRY_DELAY_MS,
    DEFAULT_RETRY_DELAY_MS
  );
}

function getParseSourceUrlTtlSeconds(): number {
  const configured = parsePositiveInteger(
    process.env.LLAMA_PARSE_SOURCE_URL_TTL_SECONDS,
    0
  );

  if (configured > 0) {
    return configured;
  }

  const estimatedPollWindowSeconds = Math.ceil(
    (getPollAttempts() * getPollIntervalMs()) / 1000
  );

  return Math.max(
    DEFAULT_PARSE_SOURCE_URL_TTL_SECONDS,
    estimatedPollWindowSeconds + 300
  );
}

function getDefaultTopK(): number {
  return parsePositiveInteger(process.env.DOCUMENT_RAG_TOP_K, DEFAULT_TOP_K);
}

function getDefaultMinScore(): number {
  return parseFloatWithFallback(process.env.DOCUMENT_RAG_MIN_SCORE, DEFAULT_MIN_SCORE);
}

export function isDocumentPipelineAutoStartEnabled(): boolean {
  return parseBoolean(process.env.DOCUMENT_PIPELINE_AUTO_START, true);
}

function logPipeline(
  level: "info" | "warn" | "error",
  message: string,
  context?: JsonObject
) {
  if (level === "error") {
    pipelineLogger.error(message, context);
    return;
  }

  if (level === "warn") {
    pipelineLogger.warn(message, context);
    return;
  }

  pipelineLogger.info(message, context);
}

function normalizeErrorForLog(error: unknown): JsonObject {
  if (error instanceof LlamaParseHttpError) {
    return {
      name: error.name,
      message: error.message,
      status: error.status,
    };
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }

  return {
    message: String(error),
  };
}

function getErrorStatusCode(error: unknown): number | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const objectError = error as Record<string, unknown>;
  const candidates = [
    objectError.status,
    objectError.statusCode,
    objectError.responseStatus,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
  }

  const cause = objectError.cause;
  if (cause && typeof cause === "object") {
    const nested = getErrorStatusCode(cause);
    if (nested !== null) return nested;
  }

  return null;
}

function isRetryableEmbeddingError(error: unknown): boolean {
  const statusCode = getErrorStatusCode(error);
  if (statusCode !== null) {
    if (statusCode === 429) return true;
    if (statusCode >= 500) return true;
  }

  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();

  return (
    message.includes("internal server error") ||
    message.includes("timeout") ||
    message.includes("temporar") ||
    message.includes("rate limit")
  );
}

function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.3));
}

async function withRetry<T>(input: {
  label: string;
  attempts: number;
  delayMs: number;
  fn: (attempt: number) => Promise<T>;
  context?: JsonObject;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}): Promise<T> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= input.attempts; attempt += 1) {
    try {
      return await input.fn(attempt);
    } catch (error) {
      lastError = error;
      const retryable = input.shouldRetry
        ? input.shouldRetry(error, attempt)
        : true;

      if (!retryable) {
        const reason =
          error instanceof Error ? error.message : "unknown_non_retryable_error";
        const wrapped = new Error(`${input.label}_non_retryable:${reason}`) as Error & {
          cause?: unknown;
        };
        wrapped.cause = error;
        throw wrapped;
      }

      if (attempt >= input.attempts) {
        const reason =
          error instanceof Error ? error.message : "unknown_retry_failure";
        const wrapped = new Error(`${input.label}_failed:${reason}`) as Error & {
          cause?: unknown;
        };
        wrapped.cause = error;
        throw wrapped;
      }

      logPipeline("warn", `${input.label}_retrying`, {
        ...asObject(input.context),
        attempt,
        maxAttempts: input.attempts,
        reason: error instanceof Error ? error.message : "unknown_retry_error",
        error: normalizeErrorForLog(error),
      });

      await sleep(input.delayMs);
    }
  }

  const fallbackReason =
    lastError instanceof Error ? lastError.message : "unknown_retry_failure";
  const wrapped = new Error(`${input.label}_failed:${fallbackReason}`) as Error & {
    cause?: unknown;
  };
  wrapped.cause = lastError;
  throw wrapped;
}

// Safety guard for OpenAI text-embedding-3-small (8,191 token max input).
// Normal pages become exactly 1 chunk; only oversized pages are split.
const MAX_SINGLE_PAGE_CHARS = 24_000;

async function chunkTextWithMDocument(input: ParsedContent): Promise<ChunkingResult> {
  const isMarkdown = input.format === "markdown";
  const pagesToChunk: ParsedPage[] =
    input.pages.length > 0
      ? input.pages
      : [{ pageNumber: 1, content: input.content }];

  const chunkSize = getChunkSize();
  const overlap = getChunkOverlap(chunkSize);
  const chunks: ChunkRecord[] = [];
  let runningChunkIndex = 0;
  let splitOversizedPage = false;

  for (const page of pagesToChunk) {
    const sanitized = page.content.replace(/\r\n/g, "\n").trim();
    if (sanitized.length === 0) continue;

    if (sanitized.length <= MAX_SINGLE_PAGE_CHARS) {
      const content = `[Page ${page.pageNumber}]\n${sanitized}`;
      chunks.push({
        chunkIndex: runningChunkIndex,
        pageNumber: page.pageNumber,
        content,
        tokenCount: estimateTokenCount(content),
        startIndex: 0,
      });
      runningChunkIndex += 1;
      continue;
    }

    splitOversizedPage = true;
    const doc = isMarkdown
      ? MDocument.fromMarkdown(sanitized)
      : MDocument.fromText(sanitized);

    const nodes = isMarkdown
      ? await doc.chunk({
          strategy: "markdown",
          maxSize: Math.max(chunkSize, 4000),
          overlap,
          addStartIndex: true,
          stripWhitespace: true,
        })
      : await doc.chunk({
          strategy: "recursive",
          maxSize: Math.max(chunkSize, 4000),
          overlap,
          separators: ["\n\n", "\n", " "],
          addStartIndex: true,
          stripWhitespace: true,
        });

    for (const node of nodes) {
      const rawContent = asNonEmptyString(node.text);
      if (!rawContent) continue;

      const content = `[Page ${page.pageNumber}]\n${rawContent}`;
      const metadata = asObject(node.metadata);
      const startIndex =
        typeof metadata.startIndex === "number" ? metadata.startIndex : null;

      chunks.push({
        chunkIndex: runningChunkIndex,
        pageNumber: page.pageNumber,
        content,
        tokenCount: estimateTokenCount(content),
        startIndex,
      });
      runningChunkIndex += 1;
    }
  }

  return {
    chunks,
    strategy: splitOversizedPage
      ? isMarkdown
        ? "markdown"
        : "recursive"
      : "per-page",
    format: input.format,
  };
}

function extractPagesArray(pages: unknown, key: string): ParsedPage[] {
  if (!Array.isArray(pages)) return [];

  const collected: ParsedPage[] = [];

  for (const [idx, page] of pages.entries()) {
    const pageObj = asObject(page);
    const value = asNonEmptyString(pageObj[key]);
    if (!value) continue;

    const rawPageNum =
      typeof pageObj.page_number === "number"
        ? pageObj.page_number
        : typeof pageObj.page === "number"
          ? pageObj.page
          : idx + 1;
    const pageNumber =
      Number.isFinite(rawPageNum) && rawPageNum > 0
        ? Math.floor(rawPageNum)
        : idx + 1;

    collected.push({ pageNumber, content: value });
  }

  return collected;
}

function extractParsedContent(payload: unknown): ParsedContent | null {
  const root = asObject(payload);
  const data = asObject(root.data);

  // Prefer structured per-page arrays so page numbers stay accurate across chunking and page reading.
  const markdownPages = extractPagesArray(
    asObject(root.markdown).pages ?? asObject(data.markdown).pages,
    "markdown"
  );
  if (markdownPages.length > 0) {
    return {
      content: markdownPages.map((p) => `[Page ${p.pageNumber}]\n${p.content}`).join("\n\n"),
      pages: markdownPages,
      format: "markdown",
      source: "markdown.pages",
    };
  }

  const textPages = extractPagesArray(
    asObject(root.text).pages ?? asObject(data.text).pages,
    "text"
  );
  if (textPages.length > 0) {
    return {
      content: textPages.map((p) => `[Page ${p.pageNumber}]\n${p.content}`).join("\n\n"),
      pages: textPages,
      format: "text",
      source: "text.pages",
    };
  }

  const markdownFull =
    getNestedString(payload, ["markdown_full"]) ??
    getNestedString(payload, ["markdown", "markdown_full"]) ??
    getNestedString(payload, ["data", "markdown_full"]);

  if (markdownFull) {
    return {
      content: markdownFull,
      pages: [{ pageNumber: 1, content: markdownFull }],
      format: "markdown",
      source: "markdown_full",
    };
  }

  const directText =
    getNestedString(payload, ["text_full"]) ??
    getNestedString(payload, ["text", "text_full"]) ??
    getNestedString(payload, ["data", "text_full"]);

  if (directText) {
    return {
      content: directText,
      pages: [{ pageNumber: 1, content: directText }],
      format: "text",
      source: "text_full",
    };
  }

  return null;
}

function getParseJobId(result: LlamaParseCreateJobResult): string {
  const id = asNonEmptyString(result.jobId);
  if (!id) {
    throw new Error("llama_parse_job_id_missing");
  }

  return id;
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForParseCompletion(input: {
  parseJobId: string;
  expand: string[];
}): Promise<unknown> {
  const attempts = getPollAttempts();
  const intervalMs = getPollIntervalMs();
  let lastPollError: unknown = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let payload: unknown;

    try {
      payload = await getLlamaParseJob({
        jobId: input.parseJobId,
        expand: input.expand,
      });
    } catch (error) {
      lastPollError = error;

      if (attempt < attempts) {
        logPipeline("warn", "llama_parse_poll_retry", {
          parseJobId: input.parseJobId,
          attempt,
          maxAttempts: attempts,
          reason: error instanceof Error ? error.message : "unknown_poll_error",
        });
        await sleep(intervalMs);
        continue;
      }

      throw new Error("llama_parse_poll_failed");
    }

    const status = inferParseStatus(payload);

    if (status === "success") {
      return payload;
    }

    if (status === "failed") {
      throw new Error("llama_parse_failed");
    }

    if (attempt < attempts) {
      await sleep(intervalMs);
    }
  }

  if (lastPollError) {
    throw new Error("llama_parse_poll_failed");
  }

  throw new Error("llama_parse_timeout");
}

async function embedChunkBatch(chunks: ChunkRecord[]): Promise<number[][]> {
  const embeddings: number[][] = [];
  const initialBatchSize = Math.max(1, getEmbedBatchSize());
  const attempts = getEmbedBatchRetries();
  const delayMs = getRetryDelayMs();

  for (let i = 0; i < chunks.length; ) {
    let batchSize = Math.min(initialBatchSize, chunks.length - i);

    while (true) {
      const batch = chunks.slice(i, i + batchSize);

      try {
        const result = await withRetry({
          label: "embedding_batch",
          attempts,
          delayMs,
          shouldRetry: (error) => isRetryableEmbeddingError(error),
          context: {
            batchStart: i,
            batchSize: batch.length,
          },
          fn: async () => {
            const embedded = await embedValues({
              values: batch.map((chunk) => chunk.content),
              inputType: "passage",
            });

            if (embedded.embeddings.length !== batch.length) {
              throw new Error("embedding_batch_count_mismatch");
            }

            return embedded;
          },
        });

        embeddings.push(...result.embeddings);
        i += batch.length;
        break;
      } catch (error) {
        const nextBatchSize = Math.max(1, Math.floor(batchSize / 2));
        const shouldDownshift = isRetryableEmbeddingError(error) && nextBatchSize < batchSize;

        if (!shouldDownshift) {
          throw error;
        }

        logPipeline("warn", "embedding_batch_downshift", {
          batchStart: i,
          previousBatchSize: batchSize,
          nextBatchSize,
          reason: error instanceof Error ? error.message : "embedding_batch_failed",
          error: normalizeErrorForLog(error),
        });

        batchSize = nextBatchSize;
      }
    }
  }

  return embeddings;
}

async function ensureVectorIndex(input: {
  indexName: string;
  dimension: number;
}) {
  if (input.dimension <= 0) {
    throw new Error("invalid_embedding_dimension");
  }

  const knownIndexes = await documentVectorStore.listIndexes();
  const indexAlreadyExists = knownIndexes.includes(input.indexName);

  if (indexAlreadyExists) {
    const indexInfo = await documentVectorStore.describeIndex({
      indexName: input.indexName,
    });

    if (indexInfo.dimension !== input.dimension) {
      throw new Error(
        `vector_index_dimension_mismatch:${indexInfo.dimension}:${input.dimension}`
      );
    }

    return;
  }

  const vectorType: VectorStorageType =
    input.dimension > MAX_VECTOR_INDEX_DIMENSION &&
    input.dimension <= MAX_HALFVEC_INDEX_DIMENSION
      ? "halfvec"
      : "vector";

  const indexConfig =
    input.dimension > MAX_HALFVEC_INDEX_DIMENSION
      ? ({
          type: "flat",
        } as const)
      : ({
          type: "hnsw",
          hnsw: {
            m: 16,
            efConstruction: 64,
          },
        } as const);

  if (vectorType !== "vector" || indexConfig.type === "flat") {
    logPipeline("warn", "vector_index_strategy_selected", {
      indexName: input.indexName,
      dimension: input.dimension,
      vectorType,
      indexType: indexConfig.type,
      reason:
        indexConfig.type === "flat"
          ? "dimension_exceeds_halfvec_index_limit"
          : "dimension_exceeds_vector_hnsw_limit",
    });
  }

  await documentVectorStore.createIndex({
    indexName: input.indexName,
    dimension: input.dimension,
    metric: "cosine",
    vectorType,
    indexConfig,
    metadataIndexes: ["userId", "documentId", "sessionId", "pageNumber"],
  });
}

function buildFilter(input: {
  userId: string;
  sessionId?: string;
  documentIds?: string[];
}): RetrievalFilter {
  const normalizedDocIds = (input.documentIds ?? []).filter(
    (value) => typeof value === "string" && value.trim().length > 0
  );

  const filter: RetrievalFilter = {
    userId: input.userId,
  };

  if (input.sessionId) {
    filter.sessionId = input.sessionId;
  }

  if (normalizedDocIds.length > 0) {
    filter.documentId = { $in: normalizedDocIds };
  }

  return filter;
}

function parseErrorMessage(error: unknown): string {
  const cause =
    error && typeof error === "object" && "cause" in error
      ? (error as { cause?: unknown }).cause
      : undefined;

  if (error instanceof Error) {
    if (cause instanceof Error && cause.message && cause.message !== error.message) {
      return `${error.message} | cause: ${cause.message}`.slice(0, 1000);
    }

    return error.message.slice(0, 1000);
  }

  return "document_pipeline_failed";
}

export async function runDocumentIngestionPipeline(input: RunPipelineInput) {
  const onPhaseChange = input.onPhaseChange;

  const document = await prisma.document.findFirst({
    where: {
      id: input.documentId,
      userId: input.userId,
    },
    select: {
      id: true,
      userId: true,
      sessionId: true,
      filename: true,
      mimeType: true,
      r2Key: true,
      checksum: true,
      metadata: true,
    },
  });

  if (!document) {
    return {
      success: false,
      documentId: input.documentId,
      reason: "document_not_found",
    };
  }

  const now = new Date();

  const ingestionJob = await prisma.$transaction(async (tx) => {
    const existing = input.ingestionJobId
      ? await tx.ingestionJob.findFirst({
          where: {
            id: input.ingestionJobId,
            documentId: document.id,
            userId: document.userId,
          },
          select: {
            id: true,
            attempt: true,
            metadata: true,
          },
        })
      : await tx.ingestionJob.findFirst({
          where: {
            documentId: document.id,
            userId: document.userId,
            status: "queued",
          },
          orderBy: {
            createdAt: "asc",
          },
          select: {
            id: true,
            attempt: true,
            metadata: true,
          },
        });

    const nextMetadata = {
      ...asObject(existing?.metadata),
      pipeline: {
        trigger: input.trigger,
        state: "started",
      },
    };

    const nextAttempt = (existing?.attempt ?? 0) + 1;

    const currentJob = existing
      ? await tx.ingestionJob.update({
          where: {
            id: existing.id,
          },
          data: {
            status: "processing",
            phase: "parse",
            startedAt: now,
            completedAt: null,
            errorMessage: null,
            attempt: nextAttempt,
            metadata: nextMetadata,
          },
          select: {
            id: true,
            attempt: true,
          },
        })
      : await tx.ingestionJob.create({
          data: {
            documentId: document.id,
            userId: document.userId,
            status: "processing",
            phase: "parse",
            startedAt: now,
            attempt: nextAttempt,
            metadata: nextMetadata,
          },
          select: {
            id: true,
            attempt: true,
          },
        });

    await tx.document.update({
      where: { id: document.id },
      data: {
        status: "processing",
        errorMessage: null,
      },
    });

    return currentJob;
  });

  let currentPhase: "parse" | "chunk" | "embed" | "index" = "parse";

  try {
    const vectorIndexName = getValidatedVectorIndexName();
    const parseDefaults = getLlamaParseDefaults();
    const parseCreateRetries = getParseCreateRetries();
    const retryDelayMs = getRetryDelayMs();
    const sourceUrlTtlSeconds = getParseSourceUrlTtlSeconds();

    logPipeline("info", "pipeline_started", {
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      trigger: input.trigger,
      vectorIndexName,
    });

    const parseSubmission = await withRetry({
      label: "llama_parse_create_job",
      attempts: parseCreateRetries,
      delayMs: retryDelayMs,
      shouldRetry: (error) => {
        if (error instanceof LlamaParseHttpError) {
          if (error.status === 429) return true;
          if (error.status >= 500) return true;
          return false;
        }

        return true;
      },
      context: {
        documentId: document.id,
      },
      fn: async () => {
        const source = await getR2SignedGetUrl({
          key: document.r2Key,
          fileName: document.filename,
          expiresInSeconds: sourceUrlTtlSeconds,
        });

        const parseCreate = await createLlamaParseJobFromSourceUrl({
          sourceUrl: source.url,
          tier: parseDefaults.defaultTier,
          version: parseDefaults.defaultVersion,
          expand: parseDefaults.defaultExpand,
          configuration: parseDefaults.defaultConfiguration,
        });

        return {
          source,
          parseCreate,
          parseJobId: getParseJobId(parseCreate),
        };
      },
    });

    const { source, parseCreate, parseJobId } = parseSubmission;

    await prisma.ingestionJob.update({
      where: {
        id: ingestionJob.id,
      },
      data: {
        phase: "parse",
        metadata: {
          parser: {
            provider: "llama-parse",
            parseJobId,
            request: parseCreate.request,
            sourceUrlExpiresAt: source.expiresAt,
            sourceUrlTtlSeconds,
            submittedAt: new Date().toISOString(),
          },
          pipeline: {
            trigger: input.trigger,
            state: "parse_submitted",
          },
        },
      },
    });

    logPipeline("info", "parse_job_submitted", {
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      parseJobId,
    });

    await onPhaseChange?.("parsing", 10);

    const parseResult = await waitForParseCompletion({
      parseJobId,
      expand: parseDefaults.defaultExpand,
    });

    await prisma.ingestionJob.update({
      where: {
        id: ingestionJob.id,
      },
      data: {
        phase: "chunk",
      },
    });

    currentPhase = "chunk";
    const parsedContent = extractParsedContent(parseResult);
    if (!parsedContent) {
      throw new Error("parsed_text_empty");
    }

    const chunkingResult = await chunkTextWithMDocument(parsedContent);
    const chunks = chunkingResult.chunks;
    if (chunks.length === 0) {
      throw new Error("chunk_generation_empty");
    }

    logPipeline("info", "chunking_completed", {
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      chunkCount: chunks.length,
      totalPages: parsedContent.pages.length,
      chunkStrategy: chunkingResult.strategy,
      parsedFormat: chunkingResult.format,
      parsedSource: parsedContent.source,
    });

    await onPhaseChange?.("chunking", 40);

    await prisma.ingestionJob.update({
      where: {
        id: ingestionJob.id,
      },
      data: {
        phase: "embed",
      },
    });
    currentPhase = "embed";

    await onPhaseChange?.("embedding", 60);

    const embeddings = await embedChunkBatch(chunks);
    if (embeddings.length !== chunks.length) {
      throw new Error("embedding_count_mismatch");
    }

    const distinctDimensions = new Set(embeddings.map((vector) => vector.length));
    if (distinctDimensions.size > 1) {
      throw new Error("embedding_dimension_inconsistent");
    }

    const dimension = embeddings[0]?.length;
    if (!dimension || dimension <= 0) {
      throw new Error("invalid_embedding_dimension");
    }

    await ensureVectorIndex({
      indexName: vectorIndexName,
      dimension,
    });

    const vectorIds = chunks.map(
      (chunk) => `${document.id}:${chunk.chunkIndex}:${randomUUID()}`
    );

    await documentVectorStore.upsert({
      indexName: vectorIndexName,
      vectors: embeddings,
      ids: vectorIds,
      metadata: chunks.map((chunk) => ({
        text: chunk.content,
        userId: document.userId,
        documentId: document.id,
        sessionId: document.sessionId,
        filename: document.filename,
        mimeType: document.mimeType,
        checksum: document.checksum,
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        startIndex: chunk.startIndex,
      })),
      deleteFilter: {
        userId: document.userId,
        documentId: document.id,
      },
    });

    await onPhaseChange?.("indexing", 85);

    currentPhase = "index";

    await prisma.$transaction(async (tx) => {
      await tx.ingestionJob.update({
        where: { id: ingestionJob.id },
        data: {
          status: "completed",
          phase: "index",
          completedAt: new Date(),
          errorMessage: null,
          metadata: {
            parser: {
              provider: "llama-parse",
              parseJobId,
              state: "completed",
            },
            pipeline: {
              trigger: input.trigger,
              state: "completed",
              chunkCount: chunks.length,
              chunkStrategy: chunkingResult.strategy,
              parsedFormat: chunkingResult.format,
              vectorIndex: vectorIndexName,
            },
          },
        },
      });

      await tx.document.update({
        where: { id: document.id },
        data: {
          status: "ready",
          errorMessage: null,
          metadata: {
            ...asObject(document.metadata),
            parser: {
              provider: "llama-parse",
              parseJobId,
              state: "completed",
            },
            rag: {
              indexName: vectorIndexName,
              chunkCount: chunks.length,
              totalPages: parsedContent.pages.length,
              chunkStrategy: chunkingResult.strategy,
              parsedFormat: chunkingResult.format,
              updatedAt: new Date().toISOString(),
            },
          },
        },
      });
    });

    await onPhaseChange?.("completed", 100);

    return {
      success: true,
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      parseJobId,
      chunkCount: chunks.length,
      vectorIndex: vectorIndexName,
    };
  } catch (error) {
    const errorMessage = parseErrorMessage(error);

    logPipeline("error", "pipeline_failed", {
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      phase: currentPhase,
      reason: errorMessage,
      error: normalizeErrorForLog(error),
    });

    await prisma.$transaction(async (tx) => {
      await tx.ingestionJob.update({
        where: { id: ingestionJob.id },
        data: {
          status: "failed",
          phase: currentPhase,
          completedAt: new Date(),
          errorMessage,
          metadata: {
            pipeline: {
              trigger: input.trigger,
              state: "failed",
              failedPhase: currentPhase,
            },
          },
        },
      });

      await tx.document.update({
        where: { id: document.id },
        data: {
          status: "failed",
          errorMessage,
        },
      });
    });

    return {
      success: false,
      documentId: document.id,
      ingestionJobId: ingestionJob.id,
      reason: errorMessage,
    };
  }
}

export async function deleteDocumentVectors(input: {
  userId: string;
  documentId: string;
  indexName?: string | null;
}): Promise<boolean> {
  const candidateIndex =
    input.indexName && isValidVectorIndexName(input.indexName)
      ? input.indexName
      : getValidatedVectorIndexName();

  const knownIndexes = await documentVectorStore.listIndexes();
  if (!knownIndexes.includes(candidateIndex)) {
    return false;
  }

  await documentVectorStore.deleteVectors({
    indexName: candidateIndex,
    filter: {
      userId: input.userId,
      documentId: input.documentId,
    },
  });

  return true;
}

export async function readDocumentPagesFromVectors(input: {
  userId: string;
  sessionId: string;
  documentId: string;
  pageNumbers: number[];
  indexName?: string | null;
}): Promise<{
  pages: Array<{ pageNumber: number; content: string }>;
  totalPages: number;
}> {
  const candidateIndex =
    input.indexName && isValidVectorIndexName(input.indexName)
      ? input.indexName
      : getValidatedVectorIndexName();

  const knownIndexes = await documentVectorStore.listIndexes();
  if (!knownIndexes.includes(candidateIndex)) {
    return { pages: [], totalPages: 0 };
  }

  // Index name is strictly validated against /^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,127}$/
  // and confirmed to exist in documentVectorStore.listIndexes(); all user values are parameterized.
  const rows = await prisma.$queryRawUnsafe<
    Array<{ pageNumber: number | null; chunkIndex: number | null; text: string | null }>
  >(
    `SELECT
       (metadata->>'pageNumber')::int AS "pageNumber",
       (metadata->>'chunkIndex')::int AS "chunkIndex",
       metadata->>'text' AS "text"
     FROM public."${candidateIndex}"
     WHERE metadata->>'userId' = $1
       AND metadata->>'sessionId' = $2
       AND metadata->>'documentId' = $3
       AND (metadata->>'pageNumber')::int = ANY($4::int[])
     ORDER BY (metadata->>'pageNumber')::int ASC, (metadata->>'chunkIndex')::int ASC`,
    input.userId,
    input.sessionId,
    input.documentId,
    input.pageNumbers
  );

  const stats = await prisma.$queryRawUnsafe<Array<{ totalPages: number | null }>>(
    `SELECT COUNT(DISTINCT (metadata->>'pageNumber')::int)::int AS "totalPages"
     FROM public."${candidateIndex}"
     WHERE metadata->>'userId' = $1
       AND metadata->>'sessionId' = $2
       AND metadata->>'documentId' = $3
       AND metadata->>'pageNumber' IS NOT NULL`,
    input.userId,
    input.sessionId,
    input.documentId
  );

  const grouped = new Map<number, string[]>();
  for (const row of rows) {
    if (typeof row.pageNumber !== "number" || !row.text) continue;
    const list = grouped.get(row.pageNumber) ?? [];
    // Avoid duplicating [Page N] header if an oversized page was split across multiple chunks.
    const body =
      list.length > 0
        ? row.text.replace(new RegExp(`^\\[Page ${row.pageNumber}\\]\\n?`), "")
        : row.text;
    list.push(body);
    grouped.set(row.pageNumber, list);
  }

  const pages = [...grouped.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pageNumber, parts]) => ({
      pageNumber,
      content: parts.join("\n\n"),
    }));

  return {
    pages,
    totalPages: stats[0]?.totalPages ?? pages.length,
  };
}

export async function retrieveDocumentContext(input: RetrieveDocumentContextInput) {
  const normalizedQuery = input.query.trim();

  if (normalizedQuery.length === 0) {
    return {
      context: "",
      citations: [],
      matches: [],
      topK: 0,
    };
  }

  const topK = input.topK && input.topK > 0 ? input.topK : getDefaultTopK();
  const minScore = getDefaultMinScore();
  const vectorIndexName = getValidatedVectorIndexName();

  const embedded = await embedValues({
    values: [normalizedQuery],
    inputType: "query",
  });

  const queryVector = embedded.embeddings[0];
  if (!queryVector) {
    throw new Error("query_embedding_failed");
  }

  const filter = buildFilter({
    userId: input.userId,
    sessionId: input.sessionId,
    documentIds: input.documentIds,
  });

  const matches = await documentVectorStore.query({
    indexName: vectorIndexName,
    queryVector,
    topK,
    filter,
    includeVector: false,
    minScore,
  });

  const finalMatches =
    matches.length > 0 || minScore <= 0
      ? matches
      : await documentVectorStore.query({
          indexName: vectorIndexName,
          queryVector,
          topK,
          filter,
          includeVector: false,
        });

  if (matches.length === 0 && finalMatches.length > 0 && minScore > 0) {
    logPipeline("warn", "retrieval_min_score_fallback", {
      userId: input.userId,
      sessionId: input.sessionId,
      documentIds: input.documentIds,
      minScore,
      recoveredCount: finalMatches.length,
    });
  }

  const citations = finalMatches.map((match) => {
    const metadata = asObject(match.metadata);

    return {
      vectorId: match.id,
      score: match.score,
      documentId: asNonEmptyString(metadata.documentId),
      filename: asNonEmptyString(metadata.filename),
      pageNumber:
        typeof metadata.pageNumber === "number" ? metadata.pageNumber : null,
      chunkIndex:
        typeof metadata.chunkIndex === "number" ? metadata.chunkIndex : null,
    };
  });

  const context = finalMatches
    .map((match, index) => {
      const metadata = asObject(match.metadata);
      const text = asNonEmptyString(metadata.text) ?? "";
      const filename = asNonEmptyString(metadata.filename) ?? "unknown";
      const pageNumber =
        typeof metadata.pageNumber === "number" ? metadata.pageNumber : null;
      const chunkIndex =
        typeof metadata.chunkIndex === "number" ? metadata.chunkIndex : index;
      const pageLabel = pageNumber !== null ? `Page ${pageNumber}, ` : "";

      return `[${index + 1}] ${filename} (${pageLabel}chunk #${chunkIndex})\n${text}`;
    })
    .join("\n\n");

  return {
    context,
    citations,
    matches: finalMatches,
    topK,
  };
}
