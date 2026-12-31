"use client";

import { BrainIcon, EyeIcon, FileTextIcon, XIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DocumentPreviewView } from "./document-preview";
import { SessionDocumentsPanel } from "./session-documents-panel";
import { WorkingMemoryPanel } from "./working-memory-panel";
import {
  type WorkspaceTab,
  useWorkspacePanel,
} from "./workspace-panel-provider";

const TABS: Array<{ id: WorkspaceTab; label: string; icon: typeof EyeIcon }> = [
  { id: "preview", label: "Preview", icon: EyeIcon },
  { id: "documents", label: "Docs", icon: FileTextIcon },
  { id: "memory", label: "Memory", icon: BrainIcon },
];

const MIN_WIDTH_PX = 360;
const MAX_WIDTH_PX = 900;

export function WorkspacePanel() {
  const workspace = useWorkspacePanel();
  const [customWidth, setCustomWidth] = useState<number | null>(null);
  const draggingRef = useRef(false);

  const handleResizeStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      draggingRef.current = true;
      const startX = event.clientX;
      const panelEl = event.currentTarget.parentElement;
      const startWidth = panelEl?.getBoundingClientRect().width ?? 520;

      const onMove = (moveEvent: PointerEvent) => {
        if (!draggingRef.current) return;
        const delta = startX - moveEvent.clientX;
        const next = Math.min(
          MAX_WIDTH_PX,
          Math.max(MIN_WIDTH_PX, startWidth + delta)
        );
        setCustomWidth(next);
      };

      const onUp = () => {
        draggingRef.current = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    []
  );

  if (!workspace || !workspace.activeTab) {
    return null;
  }

  const {
    chatId,
    activeTab,
    openTab,
    closePanel,
    previewTarget,
    documents,
    isIngesting,
  } = workspace;

  const isPreview = activeTab === "preview";

  return (
    <>
      {/* Mobile backdrop only */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-background/60 backdrop-blur-[1px] md:hidden"
        onClick={closePanel}
      />

      <aside
        aria-label="Document and agent panel"
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex h-dvh w-[min(100vw,520px)] flex-col border-l border-border/60 bg-background shadow-xl",
          "md:relative md:inset-auto md:z-auto md:shrink-0 md:shadow-none",
          !customWidth && "md:w-[46%] md:max-w-[780px] md:min-w-[360px] lg:w-[50%]"
        )}
        data-testid="workspace-panel"
        style={customWidth ? { width: `${customWidth}px` } : undefined}
      >
        {/* Desktop drag-to-resize handle */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize transition-colors hover:bg-foreground/15 md:block"
          onPointerDown={handleResizeStart}
          title="Drag to resize panel"
        />

        {isPreview ? (
          <DocumentPreviewView
            onClose={closePanel}
            onSwitchTab={openTab}
            target={previewTarget}
          />
        ) : (
          <>
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/50 px-3">
              <div className="flex items-center gap-1">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                        isActive
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                      )}
                      data-testid={`workspace-tab-${tab.id}`}
                      key={tab.id}
                      onClick={() => openTab(tab.id)}
                      type="button"
                    >
                      <Icon className="size-3.5" />
                      <span>{tab.label}</span>
                      {tab.id === "documents" && documents.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-background/80 px-1 font-mono text-[10px] text-foreground/75">
                          {isIngesting && (
                            <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
                          )}
                          {documents.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <Button
                aria-label="Close side panel"
                className="size-7"
                onClick={closePanel}
                size="icon-sm"
                variant="ghost"
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              {activeTab === "documents" && <SessionDocumentsPanel />}
              {activeTab === "memory" && (
                <WorkingMemoryPanel sessionId={chatId} />
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}
