import { Queue } from "bullmq";
import { getRedisConnection } from "./redis";

export type DeletionQueuePayload = {
  documentId: string;
  userId: string;
  sessionId?: string | null;
  r2Key?: string | null;
  parsedPagesKey?: string | null;
  vectorIndexName?: string | null;
  requestedAt: string;
};

export type DeletionDlqPayload = DeletionQueuePayload & {
  failedReason: string;
  attemptsMade: number;
  failedAt: string;
};

export type DeletionQueueResult = {
  deletedVectors: boolean;
  deletedR2: boolean;
  deletedDbCount: number;
};

let _deletionQueue: Queue<DeletionQueuePayload, DeletionQueueResult> | null =
  null;
let _deletionDlq: Queue<DeletionDlqPayload> | null = null;

export function getDeletionQueue(): Queue<
  DeletionQueuePayload,
  DeletionQueueResult
> {
  if (_deletionQueue) {
    return _deletionQueue;
  }

  _deletionQueue = new Queue<DeletionQueuePayload, DeletionQueueResult>(
    "document-deletion",
    {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: "exponential",
          delay: 3000,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 100 },
      },
    }
  );

  return _deletionQueue;
}

export function getDeletionDlq(): Queue<DeletionDlqPayload> {
  if (_deletionDlq) {
    return _deletionDlq;
  }

  _deletionDlq = new Queue<DeletionDlqPayload>("document-deletion-dlq", {
    connection: getRedisConnection(),
    defaultJobOptions: {
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

  return _deletionDlq;
}

export async function enqueueDocumentDeletion(payload: DeletionQueuePayload) {
  return getDeletionQueue().add("delete-document", payload, {
    // Deduplicate concurrent delete requests for the same document.
    jobId: `del-${payload.documentId}`,
  });
}
