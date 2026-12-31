import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/app/(auth)/auth";
import { formatTokenCount, formatUsdCost } from "@/lib/ai/pricing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Usage & Cost — Simple Agent",
  description: "Token usage and estimated API spend for your workspace.",
};

export default async function UsagePage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?redirect=%2Fusage");
  }

  const userId = session.user.id;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [allTime, last30Days, recent] = await Promise.all([
    prisma.conversation.aggregate({
      where: { userId },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, totalCost: true },
    }),
    prisma.conversation.aggregate({
      where: { userId, createdAt: { gte: thirtyDaysAgo } },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, totalCost: true },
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
        userMessage: true,
        createdAt: true,
      },
    }),
  ]);

  const totalInput = allTime._sum.inputTokens ?? 0;
  const totalOutput = allTime._sum.outputTokens ?? 0;
  const totalCost = allTime._sum.totalCost ?? 0;
  const monthCost = last30Days._sum.totalCost ?? 0;

  return (
    <main className="min-h-dvh bg-background px-6 py-10 text-foreground">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <Link
              className="mb-4 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground"
              href="/chat/new"
            >
              <ArrowLeftIcon className="size-3.5" />
              Back to workspace
            </Link>
            <h1 className="text-3xl font-semibold tracking-[-0.03em]">
              Usage & Cost
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Estimated OpenAI spend based on recorded token counts per turn.
            </p>
          </div>
          <span
            aria-hidden="true"
            className="inline-flex size-9 items-center justify-center border border-foreground bg-foreground font-mono text-[11px] font-semibold text-background"
          >
            SA
          </span>
        </div>

        <section className="grid grid-cols-1 border border-border sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-border bg-card p-6 sm:border-r lg:border-b-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Total Spend
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-[-0.03em]">
              {formatUsdCost(totalCost)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {allTime._count._all} turns all time
            </p>
          </div>

          <div className="border-b border-border bg-card p-6 lg:border-r lg:border-b-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Last 30 Days
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-[-0.03em]">
              {formatUsdCost(monthCost)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {last30Days._count._all} turns
            </p>
          </div>

          <div className="border-b border-border bg-card p-6 sm:border-r sm:border-b-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Input Tokens
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-[-0.03em]">
              {formatTokenCount(totalInput)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              $0.10 / 1M (GPT-6 Luna)
            </p>
          </div>

          <div className="bg-card p-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Output Tokens
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-[-0.03em]">
              {formatTokenCount(totalOutput)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              $0.50 / 1M (GPT-6 Luna)
            </p>
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
            Recent Turns
          </h2>

          <div className="overflow-x-auto border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Prompt</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">In</th>
                  <th className="px-4 py-3 text-right">Out</th>
                  <th className="px-4 py-3 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {recent.length === 0 ? (
                  <tr>
                    <td
                      className="px-4 py-8 text-center text-muted-foreground"
                      colSpan={5}
                    >
                      No conversations recorded yet.
                    </td>
                  </tr>
                ) : (
                  recent.map((row) => (
                    <tr className="hover:bg-muted/25" key={row.id}>
                      <td className="max-w-sm truncate px-4 py-3">
                        <Link
                          className="underline-offset-4 hover:underline"
                          href={`/chat/${row.sessionId}`}
                        >
                          {row.userMessage || "(empty prompt)"}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {row.status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {row.inputTokens.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {row.outputTokens.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {formatUsdCost(row.totalCost)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
