"use client";

import {
  AlertCircleIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  Loader2Icon,
  RefreshCwIcon,
} from "lucide-react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import type { DocumentPreviewTarget } from "./workspace-panel-provider";

type SignedUrlPayload = {
  documentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  signedUrl: string;
  expiresAt: string;
};

type PreviewLoadResult = {
  payload: SignedUrlPayload;
  textContent: string | null;
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function fetchPreview(url: string): Promise<PreviewLoadResult> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(
      body?.error === "not_found"
        ? "Document not found or already deleted."
        : `Failed to load document preview (HTTP ${res.status}).`
    );
  }
  const payload = (await res.json()) as SignedUrlPayload;
  let textContent: string | null = null;

  if (payload.mimeType?.startsWith("text/")) {
    try {
      const textRes = await fetch(payload.signedUrl);
      if (textRes.ok) {
        const raw = await textRes.text();
        textContent = raw.slice(0, 120_000);
      }
    } catch {
      // Cross-origin fetch may be blocked if R2 CORS isn't configured for GET.
      textContent = null;
    }
  }

  return { payload, textContent };
}

export function DocumentPreviewView({
  target,
}: {
  target: DocumentPreviewTarget | null;
}) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const swrKey = target?.documentId
    ? `${base}/api/documents/${encodeURIComponent(target.documentId)}/signed-url?disposition=inline&expiresInSeconds=900`
    : null;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<PreviewLoadResult>(swrKey, fetchPreview, {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    });

  if (!target) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs text-muted-foreground">
        <FileTextIcon className="size-8 opacity-40" />
        <p className="font-medium text-foreground/80">No document selected</p>
        <p className="max-w-[260px]">
          Click any citation chip or pick a file from the Docs tab to preview it
          inline.
        </p>
      </div>
    );
  }

  const payload = data?.payload ?? null;
  const textContent = data?.textContent ?? null;
  const loading = isLoading || isValidating;
  const errorMessage =
    error instanceof Error
      ? error.message
      : error
        ? "Failed to load document preview."
        : null;

  const pageNumber =
    typeof target.pageNumber === "number" && target.pageNumber > 0
      ? target.pageNumber
      : null;

  const mimeType = payload?.mimeType ?? target.mimeType ?? "";
  const isPdf =
    mimeType === "application/pdf" ||
    target.filename.toLowerCase().endsWith(".pdf");
  const isImage = mimeType.startsWith("image/");
  const isText = mimeType.startsWith("text/");

  const iframeSrc =
    payload && isPdf
      ? `${payload.signedUrl}#page=${pageNumber ?? 1}`
      : payload?.signedUrl;

  const downloadHref = payload
    ? `${base}/api/documents/${encodeURIComponent(payload.documentId)}/signed-url?disposition=attachment`
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-2 border-b border-border/50 px-3.5 py-2.5">
        <div className="min-w-0">
          <p
            className="truncate text-xs font-medium text-foreground"
            title={payload?.filename ?? target.filename}
          >
            {payload?.filename ?? target.filename}
          </p>
          <p className="font-mono text-[10px] text-muted-foreground">
            {pageNumber ? `Page ${pageNumber}` : "Preview"}
            {payload?.sizeBytes ? ` · ${formatBytes(payload.sizeBytes)}` : ""}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            className="size-7"
            disabled={loading}
            onClick={() => mutate()}
            size="icon-sm"
            title="Refresh preview link"
            variant="ghost"
          >
            <RefreshCwIcon
              className={`size-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </Button>
          {payload && (
            <Button
              asChild
              className="size-7"
              size="icon-sm"
              title="Open in new tab"
              variant="ghost"
            >
              <a
                href={iframeSrc ?? payload.signedUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                <ExternalLinkIcon className="size-3.5" />
              </a>
            </Button>
          )}
          {downloadHref && (
            <Button
              className="size-7"
              onClick={async () => {
                const res = await fetch(downloadHref, { cache: "no-store" });
                if (!res.ok) return;
                const d = (await res.json()) as { signedUrl?: string };
                if (d.signedUrl) {
                  window.open(d.signedUrl, "_blank", "noopener,noreferrer");
                }
              }}
              size="icon-sm"
              title="Download original file"
              variant="ghost"
            >
              <DownloadIcon className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {target.snippet && (
        <div className="border-b border-border/50 bg-muted/35 px-3.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
          <span className="font-mono text-[10px] uppercase tracking-wider text-foreground/70">
            Cited passage{pageNumber ? ` · p.${pageNumber}` : ""}
          </span>
          <p className="mt-1 line-clamp-3 text-foreground/85">
            {target.snippet}
          </p>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col bg-muted/20">
        {loading && !payload && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2Icon className="size-5 animate-spin" />
            <span>Loading signed preview…</span>
          </div>
        )}

        {!loading && errorMessage && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-6 text-center text-xs">
            <AlertCircleIcon className="size-6 text-destructive" />
            <p className="text-muted-foreground">{errorMessage}</p>
            <Button onClick={() => mutate()} size="sm" variant="outline">
              Retry
            </Button>
          </div>
        )}

        {!errorMessage && payload && isPdf && (
          <iframe
            className="h-full w-full border-0 bg-white"
            key={`${payload.documentId}-${pageNumber ?? 1}-${payload.expiresAt}`}
            src={iframeSrc}
            title={payload.filename}
          />
        )}

        {!errorMessage && payload && isImage && (
          <div className="flex flex-1 items-center justify-center overflow-auto p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={payload.filename}
              className="max-h-full max-w-full rounded border border-border/50 object-contain"
              src={payload.signedUrl}
            />
          </div>
        )}

        {!errorMessage && payload && isText && textContent !== null && (
          <pre className="h-full w-full overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-[11px] leading-relaxed text-foreground/90">
            {textContent}
          </pre>
        )}

        {!errorMessage &&
          payload &&
          ((isText && textContent === null) ||
            (!isPdf && !isImage && !isText)) && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-xs text-muted-foreground">
              <FileTextIcon className="size-8 opacity-50" />
              <div className="space-y-1">
                <p className="font-medium text-foreground">
                  {payload.filename}
                </p>
                <p>
                  {mimeType || "Document"} · {formatBytes(payload.sizeBytes)}
                </p>
                <p className="max-w-[260px] pt-1">
                  Inline preview isn&apos;t available for this file type in the
                  browser. Open it in a new tab or download it.
                </p>
              </div>
              <Button asChild size="sm" variant="outline">
                <a
                  href={payload.signedUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Open file
                </a>
              </Button>
            </div>
          )}
      </div>
    </div>
  );
}
