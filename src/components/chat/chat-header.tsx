"use client";

import { BrainIcon, FileTextIcon, PanelLeftIcon } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { VisibilitySelector, type VisibilityType } from "./visibility-selector";
import { useWorkspacePanel } from "./workspace-panel-provider";

function PureChatHeader({
  chatId,
  selectedVisibilityType,
  isReadonly,
}: {
  chatId: string;
  selectedVisibilityType: VisibilityType;
  isReadonly: boolean;
}) {
  const { state, toggleSidebar, isMobile } = useSidebar();
  const workspace = useWorkspacePanel();
  const isCollapsedDesktop = state === "collapsed" && !isMobile;

  return (
    <header className="sticky top-0 flex h-14 items-center gap-2 bg-sidebar px-3">
      {(isMobile || isCollapsedDesktop) && (
        <Button
          aria-label="Toggle sidebar"
          onClick={toggleSidebar}
          size="icon-sm"
          variant="ghost"
        >
          <PanelLeftIcon className="size-4" />
        </Button>
      )}

      {!isCollapsedDesktop && (
        <Link
          className="flex shrink-0 items-center gap-2 rounded-lg px-2 py-1"
          href="/"
        >
          <span className="whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.32em] text-sidebar-foreground/70">
            Simple Agent
          </span>
        </Link>
      )}

      {!isReadonly && !isCollapsedDesktop && (
        <VisibilitySelector
          chatId={chatId}
          selectedVisibilityType={selectedVisibilityType}
        />
      )}

      {!isReadonly && workspace && (
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-medium",
              workspace.activeTab === "documents" &&
                "bg-background text-foreground shadow-xs"
            )}
            data-testid="header-docs-toggle"
            onClick={() => workspace.toggleTab("documents")}
            size="sm"
            variant="ghost"
          >
            <FileTextIcon className="size-3.5" />
            <span className="hidden lg:inline">Docs</span>
            {workspace.documents.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground/80">
                {workspace.isIngesting && (
                  <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
                )}
                {workspace.documents.length}
              </span>
            )}
          </Button>
          <Button
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-medium",
              workspace.activeTab === "memory" &&
                "bg-background text-foreground shadow-xs"
            )}
            data-testid="header-memory-toggle"
            onClick={() => workspace.toggleTab("memory")}
            size="sm"
            variant="ghost"
          >
            <BrainIcon className="size-3.5" />
            <span className="hidden lg:inline">Memory</span>
          </Button>
        </div>
      )}
    </header>
  );
}

export const ChatHeader = memo(PureChatHeader, (prevProps, nextProps) => {
  return (
    prevProps.chatId === nextProps.chatId &&
    prevProps.selectedVisibilityType === nextProps.selectedVisibilityType &&
    prevProps.isReadonly === nextProps.isReadonly
  );
});
