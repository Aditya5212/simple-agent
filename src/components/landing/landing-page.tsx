import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  DatabaseIcon,
  FileTextIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { LandingThemeToggle } from "./theme-toggle";

const CAPABILITIES = [
  {
    index: "01",
    label: "STREAMING CHAT",
    title: "Low-latency GPT-6 Luna",
    description:
      "Tuned reasoning effort, concurrent session-title generation, and real-time token streaming over AI SDK.",
    icon: SparklesIcon,
  },
  {
    index: "02",
    label: "DOCUMENT RAG",
    title: "Grounded retrieval pipeline",
    description:
      "Upload PDF, Markdown, or DOCX files through R2, BullMQ, and LlamaParse into pgvector embeddings.",
    icon: FileTextIcon,
  },
  {
    index: "03",
    label: "PERSISTENT MEMORY",
    title: "Session-aware context",
    description:
      "Postgres-backed chat history, working memory, and scoped tool execution tied strictly to your session.",
    icon: DatabaseIcon,
  },
  {
    index: "04",
    label: "SECURITY & LIMITS",
    title: "Hardened by default",
    description:
      "Auth-gated routes, magic-byte file verification, and atomic Redis Lua rate limits with Retry-After headers.",
    icon: ShieldCheckIcon,
  },
] as const;

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Upload",
    detail: "Content-validated files stored in Cloudflare R2 and queued via BullMQ.",
  },
  {
    step: "02",
    title: "Index",
    detail: "LlamaParse extracts structure, chunks text, and embeds with text-embedding-3-small.",
  },
  {
    step: "03",
    title: "Converse",
    detail: "Ask naturally — citations and passages are retrieved strictly within your session.",
  },
] as const;

function MonogramMark({ size = "md" }: { size?: "sm" | "md" }) {
  const dimensions = size === "sm" ? "size-7 text-[10px]" : "size-9 text-[11px]";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center border border-foreground bg-foreground font-mono font-semibold tracking-[-0.06em] text-background select-none ${dimensions}`}
    >
      SA
    </span>
  );
}

export function LandingPage({
  devLoginEnabled = false,
}: {
  devLoginEnabled?: boolean;
}) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const guestHref = `${basePath}/api/auth/guest?redirectUrl=${encodeURIComponent("/chat/new")}`;
  const devHref = `${basePath}/api/auth/dev?redirectUrl=${encodeURIComponent("/chat/new")}`;

  return (
    <div className="relative min-h-dvh bg-background text-foreground">
      {/* Subtle monogram hairline grid backdrop (pure CSS, zero JS / zero asset fetch) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[640px] opacity-[0.35] dark:opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(ellipse 80% 70% at 50% 20%, black 35%, transparent 100%)",
        }}
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link className="flex items-center gap-3" href="/">
            <MonogramMark size="sm" />
            <span className="font-mono text-xs font-medium uppercase tracking-[0.28em]">
              Simple Agent
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground md:flex">
            <a
              className="transition-colors hover:text-foreground"
              href="#capabilities"
            >
              Capabilities
            </a>
            <a
              className="transition-colors hover:text-foreground"
              href="#pipeline"
            >
              Pipeline
            </a>
            <Link
              className="transition-colors hover:text-foreground"
              href="/docs"
            >
              API Docs
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <LandingThemeToggle />
            <Link
              className="px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              href="/login?redirect=%2Fchat%2Fnew"
            >
              Sign in
            </Link>
            <Link
              className="inline-flex h-8 items-center gap-1.5 border border-foreground bg-foreground px-3.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
              href="/register?redirect=%2Fchat%2Fnew"
            >
              Get started
              <ArrowUpRightIcon className="size-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pt-20 pb-20 md:pt-28 md:pb-28">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <div className="mb-7 inline-flex items-center gap-2.5 border border-border bg-card px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                <span className="size-1.5 rounded-full bg-foreground" />
                GPT-6 Luna · text-embedding-3-small · pgvector
              </div>

              <h1 className="max-w-xl text-4xl font-semibold leading-[1.05] tracking-[-0.04em] sm:text-5xl md:text-6xl">
                Answers grounded in your own documents.
              </h1>

              <p className="mt-6 max-w-lg text-base leading-relaxed text-muted-foreground">
                A fast, monochrome AI workspace built for real conversations,
                session-scoped document retrieval, and persistent memory — with
                zero interface clutter.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link
                  className="inline-flex h-11 items-center gap-2 border border-foreground bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
                  href="/login?redirect=%2Fchat%2Fnew"
                >
                  Open workspace
                  <ArrowRightIcon className="size-4" />
                </Link>
                <a
                  className="inline-flex h-11 items-center border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  href={guestHref}
                >
                  Continue as guest
                </a>
                {devLoginEnabled && (
                  <a
                    className="inline-flex h-11 items-center border border-dashed border-border px-4 font-mono text-xs uppercase tracking-[0.16em] text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
                    data-testid="landing-dev-login"
                    href={devHref}
                  >
                    Dev Login
                  </a>
                )}
              </div>

              <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                Already signed in? Visiting / opens your workspace directly.
              </p>
            </div>

            {/* Monogram Preview Panel (pure HTML/CSS, zero JS) */}
            <div className="lg:col-span-5">
              <div className="border border-border bg-card">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <MonogramMark size="sm" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                      Session · Preview
                    </span>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Luna
                  </span>
                </div>

                <div className="space-y-5 p-5">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] border border-border bg-muted px-3.5 py-2.5 text-[13px] leading-relaxed">
                      Summarize the SLA penalties in our vendor contract.
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                      <span className="inline-block size-1.5 bg-foreground" />
                      Retrieved 2 passages
                    </div>
                    <div className="border-l-2 border-foreground pl-3.5 text-[13px] leading-relaxed text-foreground">
                      Uptime below 99.9% triggers a 5% monthly service credit,
                      rising to 15% below 99.5%. Credits must be claimed within
                      30 days of the affected billing cycle.
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      <span className="border border-border px-2 py-0.5">
                        vendor-sla.pdf · #04
                      </span>
                      <span className="border border-border px-2 py-0.5">
                        vendor-sla.pdf · #07
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  <span>Scope: Session-only</span>
                  <span>Ready</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section
          className="border-t border-border"
          id="capabilities"
        >
          <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
            <div className="mb-12 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-muted-foreground">
                  Architecture
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] md:text-3xl">
                  Built lean for speed and clarity.
                </h2>
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                Every layer stays minimal — lazy storage initialization, pruned
                client bundles, and strict session isolation.
              </p>
            </div>

            <div className="grid grid-cols-1 border border-border sm:grid-cols-2">
              {CAPABILITIES.map((item, idx) => {
                const Icon = item.icon;
                const borderClasses = [
                  idx < 2 ? "border-b border-border" : "",
                  idx === 2 ? "border-b border-border sm:border-b-0" : "",
                  idx % 2 === 0 ? "sm:border-r sm:border-border" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <article
                    className={`group flex flex-col justify-between bg-card p-7 transition-colors hover:bg-muted/40 ${borderClasses}`}
                    key={item.index}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                        {item.index} / {item.label}
                      </span>
                      <Icon
                        aria-hidden="true"
                        className="size-4 text-muted-foreground transition-colors group-hover:text-foreground"
                      />
                    </div>
                    <div className="mt-10">
                      <h3 className="text-lg font-medium tracking-[-0.02em]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pipeline Strip */}
        <section
          className="border-t border-border bg-muted/25"
          id="pipeline"
        >
          <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
            <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-muted-foreground">
              Workflow
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] md:text-3xl">
              From raw file to cited answer.
            </h2>

            <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
              {PIPELINE_STEPS.map((item) => (
                <div
                  className="border-t border-foreground pt-5"
                  key={item.step}
                >
                  <span className="font-mono text-xs text-muted-foreground">
                    {item.step}
                  </span>
                  <h3 className="mt-3 text-lg font-medium tracking-[-0.02em]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-6 py-20 md:flex-row md:items-center md:py-24">
            <div>
              <h2 className="text-3xl font-semibold tracking-[-0.03em]">
                Ready to start a session?
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Sign in with an account, create one in seconds, or try as a guest.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                className="inline-flex h-11 items-center gap-2 border border-foreground bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
                href="/register?redirect=%2Fchat%2Fnew"
              >
                Create account
                <ArrowRightIcon className="size-4" />
              </Link>
              <Link
                className="inline-flex h-11 items-center border border-border bg-card px-5 text-sm font-medium transition-colors hover:bg-muted"
                href="/docs"
              >
                View API docs
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <MonogramMark size="sm" />
            <span className="font-mono text-[11px] uppercase tracking-[0.26em] text-muted-foreground">
              Simple Agent
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            <Link className="transition-colors hover:text-foreground" href="/login?redirect=%2Fchat%2Fnew">
              Sign in
            </Link>
            <Link className="transition-colors hover:text-foreground" href="/register?redirect=%2Fchat%2Fnew">
              Register
            </Link>
            <Link className="transition-colors hover:text-foreground" href="/docs">
              Docs
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
