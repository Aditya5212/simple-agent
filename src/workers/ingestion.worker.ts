import { Job, Worker } from "bullmq";
import {
  type IngestionQueuePayload,
  type IngestionQueueResult,
} from "@/lib/queues/ingestion.queue";
import { getRedisConnection } from "@/lib/queues/redis";
import { createLogger } from "@/lib/logger";
import { runDocumentIngestionPipeline } from "@/lib/ingestion/document-pipeline";

const log = createLogger({ component: "ingestion-worker" });

let workerSingleton: Worker<IngestionQueuePayload, IngestionQueueResult> | null = null;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export function createIngestionWorker() {
  if (workerSingleton) {
    return workerSingleton;
  }

  const concurrency = parsePositiveInt(process.env.INGESTION_WORKER_CONCURRENCY, 3);
  const limiterMax = parsePositiveInt(process.env.INGESTION_WORKER_RATE_LIMIT_MAX, 10);
  const limiterDuration = parsePositiveInt(
    process.env.INGESTION_WORKER_RATE_LIMIT_DURATION,
    60000
  );

  const worker = new Worker<IngestionQueuePayload, IngestionQueueResult>(
    "document-ingestion",
    async (job: Job<IngestionQueuePayload, IngestionQueueResult>) => {
      const result = await runDocumentIngestionPipeline({
        documentId: job.data.documentId,
        userId: job.data.userId,
        ingestionJobId: job.data.ingestionJobId,
        trigger: job.data.trigger ?? "upload-auto",
        onPhaseChange: async (phase, pct) => {
          await job.updateProgress({ phase, pct });
        },
      });

      if (!result.success) {
        throw new Error(result.reason ?? "document_pipeline_failed");
      }

      return result;
    },
    {
      connection: getRedisConnection(),
      concurrency,
      limiter: {
        max: limiterMax,
        duration: limiterDuration,
      },
    }
  );

  worker.on("active", (job) => {
    log.info("job_active", {
      jobId: job?.id,
      ingestionJobId: job?.data.ingestionJobId,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
    });
  });

  worker.on("progress", (job, progress) => {
    log.info("job_progress", {
      jobId: job?.id,
      ingestionJobId: job?.data.ingestionJobId,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
      progress,
    });
  });

  worker.on("completed", (job, result) => {
    log.info("job_completed", {
      jobId: job?.id,
      ingestionJobId: job?.data.ingestionJobId,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
      chunkCount: result?.chunkCount,
      vectorIndex: result?.vectorIndex,
    });
  });

  worker.on("failed", (job, error) => {
    log.error("job_failed", {
      jobId: job?.id,
      ingestionJobId: job?.data.ingestionJobId,
      documentId: job?.data.documentId,
      userId: job?.data.userId,
      reason: error.message,
      error,
    });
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
  process.argv[1]?.includes("ingestion.worker");

if (isDirectExecution) {
  createIngestionWorker();
}
