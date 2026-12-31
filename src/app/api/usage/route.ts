import { auth } from "@/app/(auth)/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const authSession = await auth();
  if (!authSession?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const userId = authSession.user.id;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [allTime, last30Days, recent] = await Promise.all([
    prisma.conversation.aggregate({
      where: { userId },
      _count: { _all: true },
      _sum: {
        inputTokens: true,
        outputTokens: true,
        totalCost: true,
      },
    }),
    prisma.conversation.aggregate({
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo },
      },
      _count: { _all: true },
      _sum: {
        inputTokens: true,
        outputTokens: true,
        totalCost: true,
      },
    }),
    prisma.conversation.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        sessionId: true,
        agentType: true,
        status: true,
        inputTokens: true,
        outputTokens: true,
        totalCost: true,
        createdAt: true,
        userMessage: true,
      },
    }),
  ]);

  return Response.json({
    allTime: {
      requests: allTime._count._all,
      inputTokens: allTime._sum.inputTokens ?? 0,
      outputTokens: allTime._sum.outputTokens ?? 0,
      totalCost: allTime._sum.totalCost ?? 0,
    },
    last30Days: {
      requests: last30Days._count._all,
      inputTokens: last30Days._sum.inputTokens ?? 0,
      outputTokens: last30Days._sum.outputTokens ?? 0,
      totalCost: last30Days._sum.totalCost ?? 0,
    },
    recent,
  });
}
