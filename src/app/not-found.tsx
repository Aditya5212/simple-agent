import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md border border-border bg-card p-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-8 items-center justify-center border border-foreground bg-foreground font-mono text-[10px] font-semibold tracking-[-0.06em] text-background"
            >
              SA
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Simple Agent
            </span>
          </div>
          <span className="border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            404
          </span>
        </div>

        <h1 className="text-2xl font-semibold tracking-[-0.03em]">
          Page not found.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The page you’re looking for doesn’t exist or may have been moved.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            className="inline-flex h-10 items-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90"
            href="/"
          >
            Back to home
          </Link>
          <Link
            className="inline-flex h-10 items-center border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            href="/chat/new"
          >
            Open workspace
          </Link>
        </div>
      </div>
    </main>
  );
}
