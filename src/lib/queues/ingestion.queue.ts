import { Queue } from "bullmq";
import { getRedisConnection } from "./redis";

export type IngestionQueuePayload = {
  ingestionJobId?: string;
  documentId: string;
  userId: string;
  trigger?: "upload-auto" | "testing-route" | "manual";
};

export type IngestionQueueResult = {
  success: boolean;
  documentId: string;
  ingestionJobId?: string;
  parseJobId?: string;
  chunkCount?: number;
  vectorIndex?: string;
  reason?: string;
};

let _queue: Queue<IngestionQueuePayload, IngestionQueueResult> | null = null;

export function getIngestionQueue(): Queue<
  IngestionQueuePayload,
  IngestionQueueResult
> {
  if (_queue) {
    return _queue;
  }

  _queue = new Queue<IngestionQueuePayload, IngestionQueueResult>(
    "document-ingestion",
    {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 50 },
      },
    }
  );

  return _queue;
}
