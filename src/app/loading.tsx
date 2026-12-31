export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-dvh items-center justify-center bg-background"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-8 animate-pulse items-center justify-center border border-foreground bg-foreground font-mono text-[10px] font-semibold tracking-[-0.06em] text-background"
        >
          SA
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.26em] text-muted-foreground">
          Loading…
        </span>
      </div>
    </div>
  );
}
