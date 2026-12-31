"use client";

import { BrainIcon, FileTextIcon, EyeIcon, XIcon } from "lucide-react";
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

export function WorkspacePanel() {
  const workspace = useWorkspacePanel();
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

  return (
    <>
      {/* Mobile backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-background/60 backdrop-blur-[1px] lg:hidden"
        onClick={closePanel}
      />

      <aside
        aria-label="Workspace side panel"
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex w-[min(100vw,460px)] flex-col border-l border-border/60 bg-background shadow-xl",
          "lg:static lg:z-auto lg:h-full lg:w-[440px] lg:shrink-0 lg:shadow-none xl:w-[500px]"
        )}
        data-testid="workspace-panel"
      >
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border/50 px-2.5">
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
          {activeTab === "preview" && (
            <DocumentPreviewView target={previewTarget} />
          )}
          {activeTab === "documents" && <SessionDocumentsPanel />}
          {activeTab === "memory" && <WorkingMemoryPanel sessionId={chatId} />}
        </div>
      </aside>
    </>
  );
}
