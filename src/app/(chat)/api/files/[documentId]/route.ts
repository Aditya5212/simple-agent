import { auth } from "@/app/(auth)/auth";
import { deleteR2Object } from "@/lib/cloudflare-r2";
import { deleteDocumentVectors } from "@/lib/ingestion/document-pipeline";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { enqueueDocumentDeletion } from "@/lib/queues/deletion.queue";
import { isRedisConfigured } from "@/lib/queues/redis";
import { revalidatePath } from "next/cache";
import { NextResponse, after } from "next/server";

export const runtime = "nodejs";

function readRagStringField(metadata: unknown, field: string): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const rag = (metadata as Record<string, unknown>).rag;
  if (!rag || typeof rag !== "object" || Array.isArray(rag)) {
    return null;
  }
  const value = (rag as Record<string, unknown>)[field];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  tries = 2,
  initialDelayMs = 200
): Promise<T> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt < tries) {
    try {
      return await operation();
    } catch (err) {
      lastErr = err;
      attempt += 1;
      if (attempt >= tries) break;
      const delay = initialDelayMs * Math.pow(2, attempt - 1);
      await new Promise((res) => setTimeout(res, delay));
    }
  }
  throw lastErr;
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const authSession = await auth();
  if (!authSession?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const userId = authSession.user.id;
  const { documentId } = await params;

  if (!documentId) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
  });

  if (!doc) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const vectorIndexName = readRagStringField(doc.metadata, "indexName");
  const parsedPagesKey = readRagStringField(doc.metadata, "parsedPagesKey");
  const log = createLogger({
    component: "files-delete",
    userId,
    sessionId: doc.sessionId ?? undefined,
    documentId,
  });

  // Prefer durable BullMQ retry queue (5x exponential backoff + DLQ).
  if (isRedisConfigured()) {
    try {
      await enqueueDocumentDeletion({
        documentId,
        userId,
        sessionId: doc.sessionId,
        r2Key: doc.r2Key,
        parsedPagesKey,
        vectorIndexName,
        requestedAt: new Date().toISOString(),
      });

      if (doc.sessionId) {
        try {
          revalidatePath(`/chat/${doc.sessionId}`);
        } catch (err) {
          log.error("revalidate_path_failed", { error: err });
        }
      }

      return NextResponse.json({
        deleted: true,
        documentId,
        mode: "bullmq_enqueued",
      });
    } catch (err) {
      log.warn("deletion_enqueue_failed_falling_back_to_after", { error: err });
    }
  }

  // Fallback: in-process after() cleanup when Redis is unavailable.
  after(async () => {
    try {
      await retryWithBackoff(
        () =>
          deleteDocumentVectors({
            userId,
            documentId,
            indexName: vectorIndexName,
          }),
        2,
        200
      );
    } catch (err) {
      log.error("delete_vectors_failed", { error: err });
    }

    if (doc.r2Key) {
      try {
        await retryWithBackoff(() => deleteR2Object(doc.r2Key), 2, 200);
      } catch (err) {
        log.error("delete_r2_failed", { error: err });
      }
    }

    if (parsedPagesKey) {
      try {
        await retryWithBackoff(() => deleteR2Object(parsedPagesKey), 2, 200);
      } catch (err) {
        log.error("delete_parsed_pages_failed", { error: err });
      }
    }

    try {
      await retryWithBackoff(
        () => prisma.document.deleteMany({ where: { id: documentId, userId } }),
        2,
        200
      );
    } catch (err) {
      log.error("delete_db_record_failed", { error: err });
    }

    if (doc.sessionId) {
      try {
        revalidatePath(`/chat/${doc.sessionId}`);
      } catch (err) {
        log.error("revalidate_path_failed", { error: err });
      }
    }
  });

  return NextResponse.json({
    deleted: true,
    documentId,
    mode: "after_fallback",
  });
}
