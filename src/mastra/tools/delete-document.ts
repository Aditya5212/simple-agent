import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { deleteR2Object } from "@/lib/cloudflare-r2";
import { deleteDocumentVectors } from "@/lib/ingestion/document-pipeline";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { enqueueDocumentDeletion } from "@/lib/queues/deletion.queue";
import { isRedisConfigured } from "@/lib/queues/redis";

const log = createLogger({ component: "tool-delete-document" });

const inputSchema = z.object({
  documentId: z.string().trim().min(1).max(128),
  filename: z.string().trim().max(240).optional(),
});

const outputSchema = z.object({
  success: z.boolean(),
  documentId: z.string(),
  filename: z.string().nullable(),
  mode: z.enum(["bullmq_enqueued", "inline", "none"]),
  message: z.string(),
});

function readVectorIndexName(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const rag = (metadata as Record<string, unknown>).rag;
  if (!rag || typeof rag !== "object" || Array.isArray(rag)) {
    return null;
  }
  const indexName = (rag as Record<string, unknown>).indexName;
  return typeof indexName === "string" && indexName.trim().length > 0
    ? indexName.trim()
    : null;
}

export const deleteDocumentTool = createTool({
  id: "delete-document",
  description:
    "Permanently deletes an uploaded document (vector chunks, stored file, and DB record) from the current session. Always requires explicit user approval before executing.",
  // Native Mastra HITL gate — pauses execution until the user approves or denies.
  requireApproval: true,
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

    if (!userId || !sessionId) {
      return {
        success: false,
        documentId: input.documentId,
        filename: input.filename ?? null,
        mode: "none" as const,
        message: "Missing request context: userId and sessionId are required.",
      };
    }

    const doc = await prisma.document.findFirst({
      where: {
        id: input.documentId,
        userId,
        sessionId,
      },
      select: {
        id: true,
        filename: true,
        r2Key: true,
        sessionId: true,
        metadata: true,
      },
    });

    if (!doc) {
      return {
        success: false,
        documentId: input.documentId,
        filename: input.filename ?? null,
        mode: "none" as const,
        message: "Document not found in the current session.",
      };
    }

    const vectorIndexName = readVectorIndexName(doc.metadata);

    if (isRedisConfigured()) {
      try {
        await enqueueDocumentDeletion({
          documentId: doc.id,
          userId,
          sessionId: doc.sessionId,
          r2Key: doc.r2Key,
          vectorIndexName,
          requestedAt: new Date().toISOString(),
        });

        log.info("document_delete_enqueued", {
          userId,
          sessionId,
          documentId: doc.id,
        });

        return {
          success: true,
          documentId: doc.id,
          filename: doc.filename,
          mode: "bullmq_enqueued" as const,
          message: `Queued deletion for ${doc.filename}.`,
        };
      } catch (error) {
        log.warn("document_delete_enqueue_failed_inline_fallback", {
          userId,
          sessionId,
          documentId: doc.id,
          error,
        });
      }
    }

    await deleteDocumentVectors({
      userId,
      documentId: doc.id,
      indexName: vectorIndexName,
    }).catch((error) => {
      log.warn("inline_delete_vectors_failed", { documentId: doc.id, error });
    });

    if (doc.r2Key) {
      await deleteR2Object(doc.r2Key).catch((error) => {
        log.warn("inline_delete_r2_failed", { documentId: doc.id, error });
      });
    }

    await prisma.document.deleteMany({
      where: { id: doc.id, userId },
    });

    log.info("document_deleted_inline", {
      userId,
      sessionId,
      documentId: doc.id,
    });

    return {
      success: true,
      documentId: doc.id,
      filename: doc.filename,
      mode: "inline" as const,
      message: `Deleted ${doc.filename}.`,
    };
  },
});
