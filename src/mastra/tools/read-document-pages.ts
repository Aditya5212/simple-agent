import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { loadStoredParsedPages } from "@/lib/ingestion/document-pipeline";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

const MAX_PAGES_PER_CALL = 10;
const log = createLogger({ component: "tool-read-pages" });

const inputSchema = z.object({
  documentId: z.string().trim().min(1).max(128).optional(),
  // Single page number (1-indexed)
  page: z.number().int().positive().max(2000).optional(),
  // Consecutive range (inclusive, 1-indexed)
  startPage: z.number().int().positive().max(2000).optional(),
  endPage: z.number().int().positive().max(2000).optional(),
  // Explicit list of non-consecutive page numbers (1-indexed)
  pages: z.array(z.number().int().positive().max(2000)).min(1).max(MAX_PAGES_PER_CALL).optional(),
});

const outputSchema = z.object({
  success: z.boolean(),
  documentId: z.string().nullable(),
  filename: z.string().nullable(),
  totalPages: z.number().int().nonnegative(),
  requestedPages: z.array(z.number().int().positive()),
  returnedPages: z.number().int().nonnegative(),
  pages: z.array(
    z.object({
      pageNumber: z.number().int().positive(),
      content: z.string(),
    })
  ),
  missingPages: z.array(z.number().int().positive()).optional(),
  message: z.string().optional(),
});

function resolveRequestedPages(input: z.infer<typeof inputSchema>): number[] {
  const selected = new Set<number>();

  if (typeof input.page === "number") {
    selected.add(input.page);
  }

  if (Array.isArray(input.pages)) {
    for (const p of input.pages) {
      selected.add(p);
    }
  }

  if (typeof input.startPage === "number" || typeof input.endPage === "number") {
    const start = input.startPage ?? input.endPage ?? 1;
    const end = input.endPage ?? input.startPage ?? start;
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let p = lo; p <= hi && selected.size < MAX_PAGES_PER_CALL; p += 1) {
      selected.add(p);
    }
  }

  return [...selected].sort((a, b) => a - b).slice(0, MAX_PAGES_PER_CALL);
}

function readParsedPagesKey(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const rag = (metadata as Record<string, unknown>).rag;
  if (!rag || typeof rag !== "object" || Array.isArray(rag)) {
    return null;
  }
  const key = (rag as Record<string, unknown>).parsedPagesKey;
  return typeof key === "string" && key.trim().length > 0 ? key.trim() : null;
}

export const readDocumentPagesTool = createTool({
  id: "read-document-pages",
  description:
    "Reads full content for a single page (`page`), consecutive page range (`startPage`..`endPage`), or specific list of pages (`pages`) from an uploaded document in the current session. Max 10 pages per call. Omit `documentId` to read the most recent ready document.",
  inputSchema,
  outputSchema,
  requestContextSchema: z.object({
    userId: z.string().min(1),
    sessionId: z.string().min(1),
  }),
  execute: async (input, context) => {
    const requestContext = context?.requestContext;
    const userId =
      typeof requestContext?.get("userId") === "string"
        ? (requestContext.get("userId") as string).trim()
        : "";
    const sessionId =
      typeof requestContext?.get("sessionId") === "string"
        ? (requestContext.get("sessionId") as string).trim()
        : "";

    const requestedPages = resolveRequestedPages(input);

    if (!userId || !sessionId) {
      return {
        success: false,
        documentId: input.documentId ?? null,
        filename: null,
        totalPages: 0,
        requestedPages,
        returnedPages: 0,
        pages: [],
        message: "Missing request context: userId and sessionId are required.",
      };
    }

    if (requestedPages.length === 0) {
      return {
        success: false,
        documentId: input.documentId ?? null,
        filename: null,
        totalPages: 0,
        requestedPages: [],
        returnedPages: 0,
        pages: [],
        message:
          "Specify `page`, `startPage`/`endPage`, or `pages` (max 10 pages per call).",
      };
    }

    const doc = input.documentId
      ? await prisma.document.findFirst({
          where: {
            id: input.documentId,
            userId,
            sessionId,
            status: "ready",
          },
          select: {
            id: true,
            filename: true,
            metadata: true,
          },
        })
      : await prisma.document.findFirst({
          where: {
            userId,
            sessionId,
            status: "ready",
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            filename: true,
            metadata: true,
          },
        });

    if (!doc) {
      return {
        success: false,
        documentId: input.documentId ?? null,
        filename: null,
        totalPages: 0,
        requestedPages,
        returnedPages: 0,
        pages: [],
        message: "No ready document found for this session.",
      };
    }

    const parsedPagesKey = readParsedPagesKey(doc.metadata);
    const stored = await loadStoredParsedPages({
      userId,
      documentId: doc.id,
      parsedPagesKey,
    });

    if (!stored) {
      log.warn("parsed_pages_unavailable", {
        userId,
        sessionId,
        documentId: doc.id,
      });
      return {
        success: false,
        documentId: doc.id,
        filename: doc.filename,
        totalPages: 0,
        requestedPages,
        returnedPages: 0,
        pages: [],
        message:
          "Full page cache is unavailable for this document. Use similaritySearchDocuments instead, or re-upload the document.",
      };
    }

    const pageMap = new Map(stored.pages.map((p) => [p.pageNumber, p.content]));
    const pages: Array<{ pageNumber: number; content: string }> = [];
    const missingPages: number[] = [];

    for (const pageNum of requestedPages) {
      const content = pageMap.get(pageNum);
      if (content !== undefined) {
        pages.push({ pageNumber: pageNum, content: `[Page ${pageNum}]\n${content}` });
      } else {
        missingPages.push(pageNum);
      }
    }

    log.info("pages_read", {
      userId,
      sessionId,
      documentId: doc.id,
      requestedCount: requestedPages.length,
      returnedCount: pages.length,
      totalPages: stored.totalPages,
    });

    return {
      success: pages.length > 0,
      documentId: doc.id,
      filename: doc.filename,
      totalPages: stored.totalPages,
      requestedPages,
      returnedPages: pages.length,
      pages,
      ...(missingPages.length > 0 ? { missingPages } : {}),
      message:
        missingPages.length > 0
          ? `Returned ${pages.length} of ${stored.totalPages} pages. Not found: ${missingPages.join(", ")}.`
          : undefined,
    };
  },
});
