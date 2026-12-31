import { z } from "zod";
import { auth } from "@/app/(auth)/auth";
import { createLogger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/ratelimit";
import { EmbeddingHttpError, embedValues } from "@/mastra/storage";

const embeddingRequestSchema = z
  .object({
    input: z.union([z.string(), z.array(z.string()).max(64)]).optional(),
    inputType: z.enum(["query", "passage"]).optional(),
    dimensions: z.number().int().min(64).max(3072).optional(),
    user: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export async function POST(req: Request) {
  const authSession = await auth();
  if (!authSession?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const rateLimitResponse = await enforceRateLimit(
    req,
    authSession.user.id,
    "embeddings"
  );
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = embeddingRequestSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return Response.json({ error: "invalid_request_body" }, { status: 400 });
  }

  const input = parsed.data.input ?? "Test embedding";
  const values = Array.isArray(input) ? input : [input];
  const sanitized = values
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  if (sanitized.length === 0) {
    return Response.json({ error: "input is required" }, { status: 400 });
  }

  try {
    const result = await embedValues({
      values: sanitized,
      inputType: parsed.data.inputType ?? "passage",
      dimensions: parsed.data.dimensions,
      user: parsed.data.user ?? authSession.user.id,
    });

    return Response.json({
      provider: result.provider,
      modelId: result.modelId,
      count: result.embeddings.length,
      dimensions: result.embeddings[0]?.length ?? 0,
      embeddings: result.embeddings,
    });
  } catch (error) {
    if (error instanceof EmbeddingHttpError) {
      createLogger({
        component: "embeddings",
        userId: authSession.user.id,
      }).error("provider_error", {
        status: error.status,
        error,
      });
      return Response.json(
        { error: "embedding_provider_error" },
        { status: error.status >= 400 && error.status < 600 ? error.status : 502 }
      );
    }

    createLogger({
      component: "embeddings",
      userId: authSession.user.id,
    }).error("unexpected_error", { error });
    return Response.json({ error: "embedding_failed" }, { status: 500 });
  }
}
