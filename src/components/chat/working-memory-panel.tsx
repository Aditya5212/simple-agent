"use client";

import {
  AlertCircleIcon,
  BrainIcon,
  Loader2Icon,
  RefreshCwIcon,
  SaveIcon,
} from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { toast } from "@/components/chat/toast";
import { Button } from "@/components/ui/button";

type WorkingMemoryState =
  | { kind: "not_found" }
  | { kind: "ready"; workingMemory: string };

async function fetchWorkingMemory(url: string): Promise<WorkingMemoryState> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) {
    return { kind: "not_found" };
  }
  if (!res.ok) {
    throw new Error(`Failed to load memory (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { workingMemory?: string | null };
  return {
    kind: "ready",
    workingMemory:
      typeof data.workingMemory === "string" ? data.workingMemory : "",
  };
}

export function WorkingMemoryPanel({ sessionId }: { sessionId: string }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const swrKey = `${base}/api/agent/sessions/${encodeURIComponent(sessionId)}/working-memory`;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<WorkingMemoryState>(swrKey, fetchWorkingMemory, {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    });

  const [draftState, setDraftState] = useState<{
    sessionId: string;
    value: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const notCreatedYet = data?.kind === "not_found";
  const savedContent = data?.kind === "ready" ? data.workingMemory : "";
  const content =
    draftState && draftState.sessionId === sessionId
      ? draftState.value
      : savedContent;
  const isDirty = content !== savedContent;
  const loading = isLoading || isValidating;

  const handleRefresh = async () => {
    setDraftState(null);
    await mutate();
  };

  const handleSave = async () => {
    if (!content.trim()) {
      toast({
        type: "error",
        description: "Working memory cannot be empty when saving.",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(swrKey, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workingMemory: content }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Save failed (HTTP ${res.status})`);
      }
      await mutate({ kind: "ready", workingMemory: content }, false);
      setDraftState(null);
      toast({ type: "success", description: "Working memory updated." });
    } catch (err) {
      toast({
        type: "error",
        description:
          err instanceof Error ? err.message : "Failed to save working memory.",
      });
    } finally {
      setSaving(false);
    }
  };

  const errorMessage =
    error instanceof Error
      ? error.message
      : error
        ? "Failed to load working memory."
        : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border/50 px-3.5 py-2.5">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-foreground">Working memory</p>
          <p className="font-mono text-[10px] text-muted-foreground">
            {isDirty ? "Unsaved changes" : "Persistent agent notes"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            className="size-7"
            disabled={loading}
            onClick={handleRefresh}
            size="icon-sm"
            title="Refresh working memory"
            variant="ghost"
          >
            <RefreshCwIcon
              className={`size-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </Button>
          <Button
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={saving || !isDirty || notCreatedYet}
            onClick={handleSave}
            size="sm"
            variant="outline"
          >
            {saving ? (
              <Loader2Icon className="size-3 animate-spin" />
            ) : (
              <SaveIcon className="size-3" />
            )}
            Save
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3">
        {loading && !data && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2Icon className="size-5 animate-spin" />
            <span>Loading working memory…</span>
          </div>
        )}

        {!loading && errorMessage && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground">
            <AlertCircleIcon className="size-5 text-destructive" />
            <p>{errorMessage}</p>
            <Button onClick={handleRefresh} size="sm" variant="outline">
              Retry
            </Button>
          </div>
        )}

        {!errorMessage && notCreatedYet && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground">
            <BrainIcon className="size-8 opacity-40" />
            <p className="font-medium text-foreground/80">No memory yet</p>
            <p className="max-w-[260px]">
              Send your first message in this session to initialize working
              memory. You can inspect and edit it here afterward.
            </p>
          </div>
        )}

        {!errorMessage && data?.kind === "ready" && (
          <textarea
            aria-label="Working memory content"
            className="min-h-0 flex-1 resize-none rounded-lg border border-border/60 bg-card/60 p-3 font-mono text-[11px] leading-relaxed text-foreground outline-none focus:border-foreground/40"
            onChange={(e) =>
              setDraftState({ sessionId, value: e.target.value })
            }
            placeholder="No working memory stored for this session yet."
            value={content}
          />
        )}
      </div>
    </div>
  );
}
