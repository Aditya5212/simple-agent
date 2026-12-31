import { auth } from "@/app/(auth)/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function readPageCount(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const obj = metadata as Record<string, unknown>;
  const rag =
    obj.rag && typeof obj.rag === "object" && !Array.isArray(obj.rag)
      ? (obj.rag as Record<string, unknown>)
      : null;

  const candidates = [rag?.totalPages, rag?.pageCount, obj.pageCount];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return null;
}

export async function GET(request: Request) {
  const authSession = await auth();
  if (!authSession?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawSessionId = url.searchParams.get("sessionId");
  const sessionId =
    typeof rawSessionId === "string" && rawSessionId.trim().length > 0
      ? rawSessionId.trim()
      : null;

  const documents = await prisma.document.findMany({
    where: {
      userId: authSession.user.id,
      ...(sessionId ? { sessionId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      sessionId: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      errorMessage: true,
      metadata: true,
      createdAt: true,
      updatedAt: true,
      ingestionJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          phase: true,
          attempt: true,
          errorMessage: true,
          startedAt: true,
          completedAt: true,
          updatedAt: true,
        },
      },
    },
  });

  const payload = documents.map((doc) => {
    const latestJob = doc.ingestionJobs[0] ?? null;
    return {
      id: doc.id,
      sessionId: doc.sessionId,
      filename: doc.filename,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      status: doc.status,
      errorMessage: doc.errorMessage,
      pageCount: readPageCount(doc.metadata),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
      latestJob: latestJob
        ? {
            id: latestJob.id,
            status: latestJob.status,
            phase: latestJob.phase,
            attempt: latestJob.attempt,
            errorMessage: latestJob.errorMessage,
            startedAt: latestJob.startedAt?.toISOString() ?? null,
            completedAt: latestJob.completedAt?.toISOString() ?? null,
            updatedAt: latestJob.updatedAt.toISOString(),
          }
        : null,
    };
  });

  return Response.json(
    { documents: payload },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
