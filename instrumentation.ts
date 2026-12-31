declare global {
  // Prevent duplicate worker boot in dev HMR cycles.
  var __simpleAgentIngestionWorkerStarted: boolean | undefined;
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  if (globalThis.__simpleAgentIngestionWorkerStarted) {
    return;
  }

  if (!process.env.REDIS_URL) {
    console.info("[ingestion-worker] skipped (REDIS_URL not set)");
    return;
  }

  const [{ createIngestionWorker }, { createDeletionWorker }] =
    await Promise.all([
      import("./src/workers/ingestion.worker"),
      import("./src/workers/deletion.worker"),
    ]);
  createIngestionWorker();
  createDeletionWorker();
  globalThis.__simpleAgentIngestionWorkerStarted = true;

  console.info(
    "[workers] ingestion + deletion workers started via instrumentation.register()"
  );
}
