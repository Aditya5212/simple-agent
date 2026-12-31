"use client";

import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  FileTextIcon,
  Loader2Icon,
  RefreshCwIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "@/components/chat/toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  type IngestionPhase,
  type SessionDocumentSummary,
  useWorkspacePanel,
} from "./workspace-panel-provider";

const PHASES: IngestionPhase[] = ["upload", "parse", "chunk", "embed", "index"];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function PhaseStepper({ doc }: { doc: SessionDocumentSummary }) {
  const phase = doc.latestJob?.phase ?? (doc.status === "ready" ? "index" : "upload");
  const currentIdx = PHASES.indexOf(phase);
  const failed = doc.status === "failed" || doc.latestJob?.status === "failed";
  const ready = doc.status === "ready" && !failed;

  return (
    <div className="mt-2.5 flex items-center gap-1" aria-label="Ingestion phases">
      {PHASES.map((step, idx) => {
        const isDone = ready || (currentIdx > idx && !failed);
        const isCurrent = !ready && currentIdx === idx;
        return (
          <div className="flex flex-1 flex-col gap-1" key={step}>
            <div
              className={cn(
                "h-1 w-full rounded-full transition-colors",
                isDone && "bg-foreground/75",
                isCurrent && !failed && "animate-pulse bg-amber-500",
                isCurrent && failed && "bg-destructive",
                !isDone && !isCurrent && "bg-border"
              )}
            />
            <span
              className={cn(
                "font-mono text-[9px] uppercase tracking-wider",
                isCurrent && failed
                  ? "text-destructive"
                  : isDone || isCurrent
                    ? "text-foreground/80"
                    : "text-muted-foreground/60"
              )}
            >
              {step}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function StatusBadge({ status }: { status: SessionDocumentSummary["status"] }) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
        <CheckCircle2Icon className="size-3" />
        Ready
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-destructive">
        <AlertCircleIcon className="size-3" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-400">
      <Loader2Icon className="size-3 animate-spin" />
      {status === "queued" ? "Queued" : "Processing"}
    </span>
  );
}

export function SessionDocumentsPanel() {
  const workspace = useWorkspacePanel();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!workspace) return null;

  const {
    documents,
    documentsLoading,
    documentsError,
    isIngesting,
    openDocumentPreview,
    refreshDocuments,
    setDocumentsOptimistic,
    previewTarget,
    closePanel,
  } = workspace;

  const handleRetry = async (doc: SessionDocumentSummary) => {
    setBusyId(doc.id);
    try {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      const res = await fetch(
        `${base}/api/documents/${encodeURIComponent(doc.id)}/parse`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "background" }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Retry failed (HTTP ${res.status})`);
      }
      toast({
        type: "success",
        description: `Re-queued ingestion for ${doc.filename}.`,
      });
      await setDocumentsOptimistic((docs) =>
        docs.map((item) =>
          item.id === doc.id
            ? {
                ...item,
                status: "queued",
                errorMessage: null,
                latestJob: item.latestJob
                  ? {
                      ...item.latestJob,
                      status: "queued",
                      phase: "upload",
                      errorMessage: null,
                    }
                  : null,
              }
            : item
        )
      );
      await refreshDocuments();
    } catch (err) {
      toast({
        type: "error",
        description:
          err instanceof Error ? err.message : "Failed to retry ingestion.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: SessionDocumentSummary) => {
    setBusyId(doc.id);
    setConfirmDeleteId(null);
    try {
      await setDocumentsOptimistic((docs) =>
        docs.filter((item) => item.id !== doc.id)
      );
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      const res = await fetch(
        `${base}/api/files/${encodeURIComponent(doc.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        await refreshDocuments();
        throw new Error(`Delete failed (HTTP ${res.status})`);
      }
      toast({
        type: "success",
        description: `Removed ${doc.filename}.`,
      });
      if (previewTarget?.documentId === doc.id) {
        closePanel();
      }
    } catch (err) {
      toast({
        type: "error",
        description:
          err instanceof Error ? err.message : "Failed to delete document.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const readyCount = documents.filter((d) => d.status === "ready").length;
  const failedCount = documents.filter((d) => d.status === "failed").length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border/50 px-3.5 py-2.5">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-foreground">
            Session documents
          </p>
          <p className="font-mono text-[10px] text-muted-foreground">
            {documents.length} total · {readyCount} ready
            {failedCount > 0 ? ` · ${failedCount} failed` : ""}
            {isIngesting ? " · syncing…" : ""}
          </p>
        </div>
        <Button
          className="size-7"
          disabled={documentsLoading}
          onClick={() => refreshDocuments()}
          size="icon-sm"
          title="Refresh documents"
          variant="ghost"
        >
          <RefreshCwIcon
            className={`size-3.5 ${documentsLoading ? "animate-spin" : ""}`}
          />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {documentsLoading && documents.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
            <Loader2Icon className="size-5 animate-spin" />
            <span>Loading session documents…</span>
          </div>
        )}

        {Boolean(documentsError) && documents.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-muted-foreground">
            <AlertCircleIcon className="size-5 text-destructive" />
            <p>Couldn&apos;t load session documents.</p>
            <Button
              onClick={() => refreshDocuments()}
              size="sm"
              variant="outline"
            >
              Retry
            </Button>
          </div>
        )}

        {!documentsLoading && !documentsError && documents.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-xs text-muted-foreground">
            <FileTextIcon className="size-8 opacity-40" />
            <p className="font-medium text-foreground/80">
              No documents in this session
            </p>
            <p className="max-w-[260px]">
              Upload a PDF, TXT, Markdown, or DOCX file using the paperclip in
              the chat input to index it for this conversation.
            </p>
          </div>
        )}

        <div className="space-y-2.5">
          {documents.map((doc) => {
            const isBusy = busyId === doc.id;
            const errorText = doc.errorMessage || doc.latestJob?.errorMessage;
            const isConfirming = confirmDeleteId === doc.id;

            return (
              <div
                className="rounded-lg border border-border/60 bg-card/70 p-3 text-xs transition-colors hover:border-border"
                data-testid={`session-doc-${doc.id}`}
                key={doc.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() =>
                      openDocumentPreview({
                        documentId: doc.id,
                        filename: doc.filename,
                        mimeType: doc.mimeType,
                        pageNumber: 1,
                      })
                    }
                    type="button"
                  >
                    <p
                      className="truncate font-medium text-foreground hover:underline"
                      title={doc.filename}
                    >
                      {doc.filename}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {formatBytes(doc.sizeBytes)}
                      {doc.pageCount ? ` · ${doc.pageCount} pp.` : ""}
                    </p>
                  </button>
                  <StatusBadge status={doc.status} />
                </div>

                {(doc.status !== "ready" || doc.latestJob?.phase) && (
                  <PhaseStepper doc={doc} />
                )}

                {doc.status === "failed" && errorText && (
                  <p className="mt-2 rounded border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-[11px] leading-snug text-destructive">
                    {errorText}
                  </p>
                )}

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/40 pt-2">
                  <button
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground/80 transition-colors hover:text-foreground"
                    onClick={() =>
                      openDocumentPreview({
                        documentId: doc.id,
                        filename: doc.filename,
                        mimeType: doc.mimeType,
                        pageNumber: 1,
                      })
                    }
                    type="button"
                  >
                    <ExternalLinkIcon className="size-3" />
                    Preview
                  </button>

                  <div className="flex items-center gap-1.5">
                    {doc.status === "failed" && (
                      <Button
                        className="h-6 gap-1 px-2 text-[11px]"
                        disabled={isBusy}
                        onClick={() => handleRetry(doc)}
                        size="sm"
                        variant="outline"
                      >
                        <RotateCcwIcon className="size-3" />
                        Retry
                      </Button>
                    )}

                    {isConfirming ? (
                      <>
                        <Button
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setConfirmDeleteId(null)}
                          size="sm"
                          variant="ghost"
                        >
                          Cancel
                        </Button>
                        <Button
                          className="h-6 px-2 text-[11px]"
                          disabled={isBusy}
                          onClick={() => handleDelete(doc)}
                          size="sm"
                          variant="destructive"
                        >
                          Delete
                        </Button>
                      </>
                    ) : (
                      <Button
                        className="h-6 px-1.5 text-muted-foreground hover:text-destructive"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(doc.id)}
                        size="sm"
                        title="Delete document"
                        variant="ghost"
                      >
                        <Trash2Icon className="size-3" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
