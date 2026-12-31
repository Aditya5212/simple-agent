import { Job, Worker } from "bullmq";
import { deleteR2Object } from "@/lib/cloudflare-r2";
import { deleteDocumentVectors } from "@/lib/ingestion/document-pipeline";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  type DeletionQueuePayload,
  type DeletionQueueResult,
  getDeletionDlq,
} from "@/lib/queues/deletion.queue";
import { getRedisConnection } from "@/lib/queues/redis";

const log = createLogger({ component: "deletion-worker" });

let workerSingleton: Worker<DeletionQueuePayload, DeletionQueueResult> | null =
  null;

function isNotFoundStorageError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === "NoSuchKey" ||
    err.Code === "NoSuchKey" ||
    err.$metadata?.httpStatusCode === 404
  );
}

export function createDeletionWorker() {
  if (workerSingleton) {
    return workerSingleton;
  }

  const worker = new Worker<DeletionQueuePayload, DeletionQueueResult>(
    "document-deletion",
    async (job: Job<DeletionQueuePayload, DeletionQueueResult>) => {
      const { documentId, userId, r2Key, parsedPagesKey, vectorIndexName } = job.data;
      const errors: Array<{ step: string; error: unknown }> = [];

      let deletedVectors = false;
      try {
        deletedVectors = await deleteDocumentVectors({
          userId,
          documentId,
          indexName: vectorIndexName,
        });
      } catch (error) {
        errors.push({ step: "vectors", error });
      }

      let deletedR2 = false;
      if (r2Key) {
        try {
          await deleteR2Object(r2Key);
          deletedR2 = true;
        } catch (error) {
          if (isNotFoundStorageError(error)) {
            deletedR2 = true;
          } else {
            errors.push({ step: "r2", error });
          }
        }
      }

      if (parsedPagesKey) {
        try {
          await deleteR2Object(parsedPagesKey);
        } catch (error) {
          if (!isNotFoundStorageError(error)) {
            errors.push({ step: "r2_parsed_pages", error });
          }
        }
      }

      let deletedDbCount = 0;
      try {
        // deleteMany is idempotent across BullMQ retries.
        const deleted = await prisma.document.deleteMany({
          where: { id: documentId, userId },
        });
        deletedDbCount = deleted.count;
      } catch (error) {
        errors.push({ step: "db", error });
      }

      if (errors.length > 0) {
        const summary = errors
          .map((e) => `${e.step}:${e.error instanceof Error ? e.error.message : String(e.error)}`)
          .join("; ");
        throw new Error(`document_deletion_incomplete:${summary}`);
      }

      return { deletedVectors, deletedR2, deletedDbCount };
    },
    {
      connection: getRedisConnection(),
      concurrency: 2,
    }
  );

  worker.on("completed", (job, result) => {
    log.info("job_completed", {
      jobId: job?.id,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
      deletedVectors: result?.deletedVectors,
      deletedR2: result?.deletedR2,
      deletedDbCount: result?.deletedDbCount,
    });
  });

  worker.on("failed", async (job, error) => {
    const maxAttempts = job?.opts.attempts ?? 5;
    const isFinalAttempt = Boolean(job && job.attemptsMade >= maxAttempts);

    log.error(isFinalAttempt ? "job_moved_to_dlq" : "job_failed_will_retry", {
      jobId: job?.id,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
      attemptsMade: job?.attemptsMade,
      maxAttempts,
      reason: error.message,
      error,
    });

    if (job && isFinalAttempt) {
      try {
        await getDeletionDlq().add("dead-letter-delete", {
          ...job.data,
          failedReason: error.message,
          attemptsMade: job.attemptsMade,
          failedAt: new Date().toISOString(),
        });
      } catch (dlqError) {
        log.error("dlq_enqueue_failed", {
          jobId: job.id,
          documentId: job.data.documentId,
          error: dlqError,
        });
      }
    }
  });

  worker.on("stalled", (jobId) => {
    log.warn("job_stalled", { jobId });
  });

  const shutdown = async () => {
    await worker.close();
    workerSingleton = null;
  };

  process.once("SIGTERM", () => {
    void shutdown();
  });

  process.once("SIGINT", () => {
    void shutdown();
  });

  workerSingleton = worker;
  return worker;
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes("deletion.worker");

if (isDirectExecution) {
  createDeletionWorker();
}
