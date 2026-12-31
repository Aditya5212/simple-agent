"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app-error]", error.digest ?? error.message);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md border border-border bg-card p-8">
        <div className="mb-6 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex size-8 items-center justify-center border border-foreground bg-foreground font-mono text-[10px] font-semibold tracking-[-0.06em] text-background"
          >
            SA
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            Error
          </span>
        </div>

        <h1 className="text-2xl font-semibold tracking-[-0.03em]">
          Something went wrong.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          An unexpected error interrupted this view. You can retry the request
          or return to the home page.
        </p>

        {error.digest && (
          <p className="mt-4 font-mono text-[11px] text-muted-foreground">
            Ref: {error.digest}
          </p>
        )}

        <div className="mt-7 flex flex-wrap gap-3">
          <button
            className="inline-flex h-10 items-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90"
            onClick={() => reset()}
            type="button"
          >
            Try again
          </button>
          <Link
            className="inline-flex h-10 items-center border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            href="/"
          >
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
