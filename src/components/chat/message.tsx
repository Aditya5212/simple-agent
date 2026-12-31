"use client";
import type { UseChatHelpers } from "@ai-sdk/react";
import { FileTextIcon } from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { cn, sanitizeText } from "@/lib/utils";
import { MessageContent, MessageResponse } from "../ai-elements/message";
import { Shimmer } from "../ai-elements/shimmer";
import {
  Tool,
  ToolContent,
  ToolHeader,
} from "../ai-elements/tool";
import { useDataStream } from "./data-stream-provider";
import { SparklesIcon } from "./icons";
import { MessageActions } from "./message-actions";
import { MessageReasoning } from "./message-reasoning";
import { PreviewAttachment } from "./preview-attachment";
import {
  type DocumentPreviewTarget,
  useWorkspacePanel,
} from "./workspace-panel-provider";

const TOOL_LABELS: Record<string, string> = {
  similaritySearchDocuments: "Searched documents",
  readDocumentPages: "Read document pages",
  fetchWebPage: "Read webpage",
  deleteDocument: "Delete document",
  updateWorkingMemory: "Updated memory",
};

function ToolApprovalBar({
  toolName,
  input,
  approvalId,
  onRespond,
}: {
  toolName: string;
  input: unknown;
  approvalId: string;
  onRespond: UseChatHelpers<ChatMessage>["addToolApprovalResponse"];
}) {
  const inputObj =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const targetLabel =
    toolName === "deleteDocument"
      ? typeof inputObj.filename === "string" && inputObj.filename.trim().length > 0
        ? `Permanently delete "${inputObj.filename}"?`
        : "Permanently delete this document from the session?"
      : `Approve running ${TOOL_LABELS[toolName] ?? toolName}?`;

  return (
    <div
      className="flex flex-col gap-3 rounded border border-border bg-muted/35 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
      data-testid="tool-approval-card"
    >
      <div className="space-y-0.5">
        <p className="font-medium text-foreground">Approval required</p>
        <p className="text-muted-foreground">{targetLabel}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          className="inline-flex h-8 items-center border border-border bg-background px-3 font-medium text-foreground transition-colors hover:bg-muted"
          data-testid="tool-approval-deny"
          onClick={() =>
            onRespond({
              id: approvalId,
              approved: false,
              reason: "User denied this action.",
            })
          }
          type="button"
        >
          Deny
        </button>
        <button
          className="inline-flex h-8 items-center border border-foreground bg-foreground px-3 font-medium text-background transition-opacity hover:opacity-90"
          data-testid="tool-approval-allow"
          onClick={() =>
            onRespond({
              id: approvalId,
              approved: true,
            })
          }
          type="button"
        >
          Allow
        </button>
      </div>
    </div>
  );
}

function formatPageSelection(input: Record<string, unknown>): string | null {
  if (typeof input.page === "number") {
    return `p. ${input.page}`;
  }
  if (Array.isArray(input.pages) && input.pages.length > 0) {
    return `pp. ${input.pages.join(", ")}`;
  }
  if (typeof input.startPage === "number" || typeof input.endPage === "number") {
    const start = input.startPage ?? input.endPage;
    const end = input.endPage ?? input.startPage;
    return start === end ? `p. ${start}` : `pp. ${start}–${end}`;
  }
  return null;
}

type ExtractedCitation = {
  documentId: string;
  filename: string;
  pageNumber: number | null;
  score: number | null;
};

function getFirstRequestedPage(input: Record<string, unknown>): number | null {
  if (typeof input.page === "number" && input.page > 0) return input.page;
  if (typeof input.startPage === "number" && input.startPage > 0) {
    return input.startPage;
  }
  if (Array.isArray(input.pages)) {
    const first = input.pages.find((p): p is number => typeof p === "number" && p > 0);
    if (first !== undefined) return first;
  }
  return null;
}

function extractMessageCitations(parts: ChatMessage["parts"]): ExtractedCitation[] {
  if (!Array.isArray(parts)) return [];
  const seen = new Set<string>();
  const collected: ExtractedCitation[] = [];

  for (const part of parts) {
    if (typeof part.type !== "string" || !part.type.startsWith("tool-")) {
      continue;
    }
    const toolName = part.type.slice("tool-".length);
    const toolPart = part as { input?: unknown; output?: unknown };
    const outputObj =
      toolPart.output && typeof toolPart.output === "object"
        ? (toolPart.output as Record<string, unknown>)
        : {};
    const inputObj =
      toolPart.input && typeof toolPart.input === "object"
        ? (toolPart.input as Record<string, unknown>)
        : {};

    if (toolName === "similaritySearchDocuments" && Array.isArray(outputObj.citations)) {
      for (const raw of outputObj.citations as Array<{
        documentId?: string | null;
        filename?: string | null;
        pageNumber?: number | null;
        score?: number | null;
      }>) {
        if (!raw.documentId) continue;
        const page = typeof raw.pageNumber === "number" ? raw.pageNumber : null;
        const key = `${raw.documentId}:${page ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        collected.push({
          documentId: raw.documentId,
          filename: raw.filename ?? "Document",
          pageNumber: page,
          score: typeof raw.score === "number" ? raw.score : null,
        });
      }
    }

    if (toolName === "readDocumentPages" && typeof outputObj.documentId === "string") {
      const page = getFirstRequestedPage(inputObj);
      const key = `${outputObj.documentId}:${page ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push({
        documentId: outputObj.documentId,
        filename:
          typeof outputObj.filename === "string" ? outputObj.filename : "Document",
        pageNumber: page,
        score: null,
      });
    }
  }

  return collected.slice(0, 8);
}

function CitationChip({
  citation,
  onOpen,
}: {
  citation: {
    documentId?: string | null;
    filename?: string | null;
    pageNumber?: number | null;
    score?: number | null;
  };
  onOpen?: (target: DocumentPreviewTarget) => void;
}) {
  const label = (
    <>
      <FileTextIcon className="size-3 shrink-0 opacity-70" />
      <span className="max-w-[180px] truncate">
        {citation.filename ?? "Document"}
      </span>
      {typeof citation.pageNumber === "number" && (
        <span className="text-muted-foreground">p.{citation.pageNumber}</span>
      )}
      {typeof citation.score === "number" && (
        <span className="text-muted-foreground">
          {Math.round(citation.score * 100)}%
        </span>
      )}
    </>
  );

  if (citation.documentId && onOpen) {
    return (
      <button
        className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-foreground/85 transition-colors hover:border-foreground/40 hover:bg-muted hover:text-foreground"
        data-testid="citation-chip"
        onClick={() =>
          onOpen({
            documentId: citation.documentId as string,
            filename: citation.filename ?? "Document",
            pageNumber: citation.pageNumber ?? 1,
          })
        }
        title={`Open ${citation.filename ?? "document"}${citation.pageNumber ? ` at page ${citation.pageNumber}` : ""}`}
        type="button"
      >
        {label}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-foreground/80">
      {label}
    </span>
  );
}

function renderCleanToolBody(
  toolName: string,
  input: unknown,
  output: unknown,
  errorText?: string,
  onOpenDocument?: (target: DocumentPreviewTarget) => void
) {
  if (errorText) {
    return (
      <p className="text-xs text-destructive">
        {errorText}
      </p>
    );
  }

  const inputObj =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const outputObj =
    output && typeof output === "object" ? (output as Record<string, unknown>) : {};

  if (toolName === "similaritySearchDocuments") {
    const query = typeof inputObj.query === "string" ? inputObj.query : null;
    const count = typeof outputObj.count === "number" ? outputObj.count : null;
    const message = typeof outputObj.message === "string" ? outputObj.message : null;
    const citations = Array.isArray(outputObj.citations)
      ? (outputObj.citations as Array<{
          documentId?: string | null;
          filename?: string | null;
          pageNumber?: number | null;
          score?: number | null;
        }>)
      : [];

    const seen = new Set<string>();
    const uniqueCitations = citations.filter((c) => {
      const key = `${c.documentId ?? c.filename ?? "doc"}:${c.pageNumber ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return (
      <div className="space-y-2.5 text-xs">
        {query && (
          <p className="text-muted-foreground">
            Query: <span className="text-foreground">{query}</span>
          </p>
        )}
        {count !== null && (
          <p className="text-muted-foreground">
            {count === 0
              ? message ?? "No matching passages found."
              : `${count} relevant ${count === 1 ? "passage" : "passages"} found`}
          </p>
        )}
        {uniqueCitations.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {uniqueCitations.slice(0, 6).map((c, idx) => (
              <CitationChip
                citation={c}
                key={`${c.documentId ?? c.filename ?? "doc"}-${c.pageNumber ?? idx}`}
                onOpen={onOpenDocument}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (toolName === "readDocumentPages") {
    const requested = formatPageSelection(inputObj);
    const documentId =
      typeof outputObj.documentId === "string"
        ? outputObj.documentId
        : typeof inputObj.documentId === "string"
          ? inputObj.documentId
          : null;
    const filename =
      typeof outputObj.filename === "string" ? outputObj.filename : null;
    const returned =
      typeof outputObj.returnedPages === "number"
        ? outputObj.returnedPages
        : null;
    const total =
      typeof outputObj.totalPages === "number" ? outputObj.totalPages : null;
    const message =
      typeof outputObj.message === "string" ? outputObj.message : null;
    const firstPage = getFirstRequestedPage(inputObj) ?? 1;

    return (
      <div className="space-y-1.5 text-xs">
        {filename &&
          (documentId && onOpenDocument ? (
            <button
              className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline"
              onClick={() =>
                onOpenDocument({
                  documentId,
                  filename,
                  pageNumber: firstPage,
                })
              }
              type="button"
            >
              <FileTextIcon className="size-3.5 opacity-70" />
              <span>{filename}</span>
            </button>
          ) : (
            <p className="font-medium text-foreground">{filename}</p>
          ))}
        <p className="text-muted-foreground">
          {requested ? `Requested ${requested}` : "Requested document pages"}
          {returned !== null && total
            ? ` · Read ${returned} of ${total} ${total === 1 ? "page" : "pages"}`
            : ""}
        </p>
        {message && <p className="text-muted-foreground">{message}</p>}
      </div>
    );
  }

  if (toolName === "fetchWebPage") {
    const rawUrl =
      typeof outputObj.finalUrl === "string"
        ? outputObj.finalUrl
        : typeof inputObj.url === "string"
          ? inputObj.url
          : null;
    const title = typeof outputObj.title === "string" ? outputObj.title : null;
    const charCount =
      typeof outputObj.charCount === "number" ? outputObj.charCount : null;
    const truncated = outputObj.truncated === true;
    const message =
      typeof outputObj.message === "string" ? outputObj.message : null;

    let hostname: string | null = null;
    if (rawUrl) {
      try {
        hostname = new URL(rawUrl).hostname;
      } catch {
        hostname = rawUrl;
      }
    }

    return (
      <div className="space-y-1.5 text-xs">
        {title && <p className="font-medium text-foreground">{title}</p>}
        {rawUrl && (
          <a
            className="inline-block max-w-full truncate font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            href={rawUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            {hostname ?? rawUrl}
          </a>
        )}
        {charCount !== null && charCount > 0 && (
          <p className="text-muted-foreground">
            Extracted {charCount.toLocaleString()} characters
            {truncated ? " (truncated)" : ""}
          </p>
        )}
        {message && <p className="text-muted-foreground">{message}</p>}
      </div>
    );
  }

  if (toolName === "deleteDocument") {
    const filename =
      typeof outputObj.filename === "string"
        ? outputObj.filename
        : typeof inputObj.filename === "string"
          ? inputObj.filename
          : null;
    const message =
      typeof outputObj.message === "string" ? outputObj.message : null;
    return (
      <p className="text-xs text-muted-foreground">
        {message ?? (filename ? `Deleted ${filename}.` : "Deletion processed.")}
      </p>
    );
  }

  if (toolName === "updateWorkingMemory") {
    return (
      <p className="text-xs text-muted-foreground">
        Updated session memory context.
      </p>
    );
  }

  return (
    <p className="text-xs text-muted-foreground">
      {typeof outputObj.message === "string"
        ? outputObj.message
        : output !== undefined
          ? "Completed."
          : "Running…"}
    </p>
  );
}

const PurePreviewMessage = ({
  addToolApprovalResponse,
  message,
  isLoading,
  setMessages: _setMessages,
  regenerate: _regenerate,
  isReadonly,
  requiresScrollPadding: _requiresScrollPadding,
  onEdit,
}: {
  addToolApprovalResponse: UseChatHelpers<ChatMessage>["addToolApprovalResponse"];
  message: ChatMessage;
  isLoading: boolean;
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  isReadonly: boolean;
  requiresScrollPadding: boolean;
  onEdit?: (message: ChatMessage) => void;
}) => {
  const attachmentsFromMessage = (message.parts ?? []).filter(
    (part) => part.type === "file"
  );

  useDataStream();
  const workspace = useWorkspacePanel();
  const onOpenDocument = workspace?.openDocumentPreview;

  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const messageCitations = isAssistant
    ? extractMessageCitations(message.parts)
    : [];

  const hasAnyContent = message.parts?.some((part) => {
    const rawPart = part as Record<string, unknown>;
    if (part.type === "text" && typeof rawPart.text === "string") {
      return rawPart.text.trim().length > 0;
    }
    if (part.type === "reasoning" && typeof rawPart.text === "string") {
      return rawPart.text.trim().length > 0;
    }
    if (typeof part.type === "string" && part.type.startsWith("tool-")) {
      return true;
    }
    return false;
  });
  const isThinking = isAssistant && isLoading && !hasAnyContent;

  const attachments = attachmentsFromMessage.length > 0 && (
    <div
      className="flex flex-row justify-end gap-2"
      data-testid={"message-attachments"}
    >
      {attachmentsFromMessage.map((attachment, idx) => {
        const raw = attachment as Record<string, unknown>;
        const url = String(raw.url ?? raw.signedUrl ?? raw.previewUrl ?? "");
        const mediaType = String(
          raw.mediaType ?? raw.contentType ?? raw.mimeType ?? ""
        );
        const filename = String(
          raw.filename ?? raw.name ?? raw.originalName ?? "file"
        );

        return (
          <PreviewAttachment
            attachment={{ name: filename, contentType: mediaType, url }}
            key={`${message.id}-attachment-${idx}-${filename}`}
          />
        );
      })}
    </div>
  );

  const mergedReasoning =
    message.parts?.reduce(
      (acc, part) => {
        const raw = part as Record<string, unknown>;
        if (
          part.type === "reasoning" &&
          typeof raw.text === "string" &&
          raw.text.trim().length > 0
        ) {
          return {
            text: acc.text ? `${acc.text}\n\n${raw.text}` : raw.text,
            isStreaming:
              typeof raw.state === "string" ? raw.state === "streaming" : false,
            rendered: false,
          };
        }
        return acc;
      },
      { text: "", isStreaming: false, rendered: false }
    ) ?? { text: "", isStreaming: false, rendered: false };

  const parts = message.parts?.map((part, index) => {
    const { type } = part;
    const key = `message-${message.id}-part-${index}`;

    if (type === "reasoning") {
      if (!mergedReasoning.rendered && mergedReasoning.text) {
        mergedReasoning.rendered = true;
        return (
          <MessageReasoning
            isLoading={isLoading || mergedReasoning.isStreaming}
            key={key}
            reasoning={mergedReasoning.text}
          />
        );
      }
      return null;
    }

    if (type === "text") {
      return (
        <MessageContent
          className={cn("text-[13px] leading-[1.65]", {
            "w-fit max-w-[min(80%,56ch)] overflow-hidden break-words rounded-2xl rounded-br-lg border border-border/30 bg-gradient-to-br from-secondary to-muted px-3.5 py-2 shadow-[var(--shadow-card)]":
              message.role === "user",
          })}
          data-testid="message-content"
          key={key}
        >
          <MessageResponse>{sanitizeText(part.text)}</MessageResponse>
        </MessageContent>
      );
    }

    if (typeof type === "string" && type.startsWith("tool-")) {
      const toolPart = part as {
        toolCallId?: string;
        state?:
          | "input-streaming"
          | "input-available"
          | "approval-requested"
          | "approval-responded"
          | "output-available"
          | "output-denied"
          | "output-error";
        input?: unknown;
        output?: unknown;
        errorText?: string;
        approval?: { id?: string; approved?: boolean };
      };
      const toolName = type.slice("tool-".length);
      const toolCallId = toolPart.toolCallId ?? key;
      const state = toolPart.state ?? "output-available";
      const title = TOOL_LABELS[toolName] ?? toolName;
      const approvalId = toolPart.approval?.id;
      const isDenied =
        state === "output-denied" ||
        (state === "approval-responded" &&
          toolPart.approval?.approved === false);

      const keepOpen =
        state === "approval-requested" ||
        state === "approval-responded" ||
        state === "output-denied";

      return (
        <div className="w-[min(100%,520px)]" key={toolCallId}>
          <Tool
            className="mb-1 w-full bg-card/60"
            defaultOpen={keepOpen}
            key={`${toolCallId}-${keepOpen ? "open" : "closed"}`}
          >
            <ToolHeader
              state={state}
              title={title}
              type={type as `tool-${string}`}
            />
            <ToolContent className="border-t border-border/50 px-3.5 py-3">
              {state === "approval-requested" && approvalId ? (
                <ToolApprovalBar
                  approvalId={approvalId}
                  input={toolPart.input}
                  onRespond={addToolApprovalResponse}
                  toolName={toolName}
                />
              ) : isDenied ? (
                <p className="text-xs text-muted-foreground">
                  Action cancelled by user.
                </p>
              ) : state === "approval-responded" ? (
                <p className="text-xs text-muted-foreground">
                  Approved — executing…
                </p>
              ) : (
                renderCleanToolBody(
                  toolName,
                  toolPart.input,
                  toolPart.output,
                  toolPart.errorText,
                  onOpenDocument
                )
              )}
            </ToolContent>
          </Tool>
        </div>
      );
    }

    return null;
  });

  const sourcesStrip = isAssistant && messageCitations.length > 0 && (
    <div
      className="flex flex-wrap items-center gap-1.5 pt-0.5"
      data-testid="message-sources"
    >
      <span className="mr-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        Sources
      </span>
      {messageCitations.map((citation) => (
        <CitationChip
          citation={citation}
          key={`${citation.documentId}-${citation.pageNumber ?? "doc"}`}
          onOpen={onOpenDocument}
        />
      ))}
    </div>
  );

  const actions = !isReadonly && (
    <MessageActions
      isLoading={isLoading}
      key={`action-${message.id}`}
      message={message}
      onEdit={onEdit ? () => onEdit(message) : undefined}
    />
  );

  const content = isThinking ? (
    <div className="flex h-[calc(13px*1.65)] items-center text-[13px] leading-[1.65]">
      <Shimmer className="font-medium" duration={1}>
        Thinking...
      </Shimmer>
    </div>
  ) : (
    <>
      {attachments}
      {parts}
      {sourcesStrip}
      {actions}
    </>
  );

  return (
    <div
      className={cn(
        "group/message w-full",
        !isAssistant && "animate-[fade-up_0.25s_cubic-bezier(0.22,1,0.36,1)]"
      )}
      data-role={message.role}
      data-testid={`message-${message.role}`}
    >
      <div
        className={cn(
          isUser ? "flex flex-col items-end gap-2" : "flex items-start gap-3"
        )}
      >
        {isAssistant && (
          <div className="flex h-[calc(13px*1.65)] shrink-0 items-center">
            <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
              <SparklesIcon size={13} />
            </div>
          </div>
        )}
        {isAssistant ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">{content}</div>
        ) : (
          content
        )}
      </div>
    </div>
  );
};

export const PreviewMessage = PurePreviewMessage;

export const ThinkingMessage = () => {
  return (
    <div
      className="group/message w-full"
      data-role="assistant"
      data-testid="message-assistant-loading"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-[calc(13px*1.65)] shrink-0 items-center">
          <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
            <SparklesIcon size={13} />
          </div>
        </div>

        <div className="flex h-[calc(13px*1.65)] items-center text-[13px] leading-[1.65]">
          <Shimmer className="font-medium" duration={1}>
            Thinking...
          </Shimmer>
        </div>
      </div>
    </div>
  );
};
