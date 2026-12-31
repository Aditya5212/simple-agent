"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/utils";

export type WorkspaceTab = "preview" | "documents" | "memory";

export type IngestionPhase = "upload" | "parse" | "chunk" | "embed" | "index";

export type SessionDocumentSummary = {
  id: string;
  sessionId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: "queued" | "processing" | "ready" | "failed";
  errorMessage: string | null;
  pageCount: number | null;
  createdAt: string;
  updatedAt: string;
  latestJob: {
    id: string;
    status: "queued" | "processing" | "completed" | "failed";
    phase: IngestionPhase;
    attempt: number;
    errorMessage: string | null;
    startedAt: string | null;
    completedAt: string | null;
    updatedAt: string;
  } | null;
};

export type DocumentPreviewTarget = {
  documentId: string;
  filename: string;
  pageNumber?: number | null;
  mimeType?: string | null;
  snippet?: string | null;
};

type WorkspacePanelContextValue = {
  chatId: string;
  activeTab: WorkspaceTab | null;
  previewTarget: DocumentPreviewTarget | null;
  documents: SessionDocumentSummary[];
  documentsLoading: boolean;
  documentsError: unknown;
  isIngesting: boolean;
  openDocumentPreview: (target: DocumentPreviewTarget) => void;
  openTab: (tab: WorkspaceTab) => void;
  toggleTab: (tab: WorkspaceTab) => void;
  closePanel: () => void;
  refreshDocuments: () => Promise<unknown>;
  setDocumentsOptimistic: (
    updater: (docs: SessionDocumentSummary[]) => SessionDocumentSummary[]
  ) => Promise<unknown>;
};

const WorkspacePanelContext = createContext<WorkspacePanelContextValue | null>(
  null
);

type DocumentsApiResponse = {
  documents: SessionDocumentSummary[];
};

export function WorkspacePanelProvider({
  chatId,
  enabled,
  children,
}: {
  chatId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const [rawTab, setActiveTab] = useState<WorkspaceTab | null>(null);
  const [scopedPreview, setScopedPreview] = useState<{
    chatId: string;
    target: DocumentPreviewTarget;
  } | null>(null);

  const previewTarget =
    scopedPreview && scopedPreview.chatId === chatId
      ? scopedPreview.target
      : null;
  const activeTab: WorkspaceTab | null =
    rawTab === "preview" && !previewTarget ? null : rawTab;

  const swrKey = enabled
    ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/documents?sessionId=${encodeURIComponent(chatId)}`
    : null;

  const { data, error, isLoading, mutate } = useSWR<DocumentsApiResponse>(
    swrKey,
    fetcher,
    {
      revalidateOnFocus: false,
      refreshInterval: (latestData) => {
        const docs = latestData?.documents ?? [];
        const hasActiveJob = docs.some(
          (doc) =>
            doc.status === "queued" ||
            doc.status === "processing" ||
            doc.latestJob?.status === "queued" ||
            doc.latestJob?.status === "processing"
        );
        return hasActiveJob ? 3000 : 0;
      },
    }
  );

  const documents = useMemo(() => data?.documents ?? [], [data?.documents]);
  const isIngesting = documents.some(
    (doc) =>
      doc.status === "queued" ||
      doc.status === "processing" ||
      doc.latestJob?.status === "queued" ||
      doc.latestJob?.status === "processing"
  );

  const openDocumentPreview = useCallback(
    (target: DocumentPreviewTarget) => {
      setScopedPreview({ chatId, target });
      setActiveTab("preview");
    },
    [chatId]
  );

  const openTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
  }, []);

  const toggleTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  }, []);

  const closePanel = useCallback(() => {
    setActiveTab(null);
  }, []);

  const refreshDocuments = useCallback(() => mutate(), [mutate]);

  const setDocumentsOptimistic = useCallback(
    (updater: (docs: SessionDocumentSummary[]) => SessionDocumentSummary[]) =>
      mutate(
        (current) => ({
          documents: updater(current?.documents ?? []),
        }),
        { revalidate: false }
      ),
    [mutate]
  );

  const value = useMemo<WorkspacePanelContextValue>(
    () => ({
      chatId,
      activeTab,
      previewTarget,
      documents,
      documentsLoading: isLoading,
      documentsError: error,
      isIngesting,
      openDocumentPreview,
      openTab,
      toggleTab,
      closePanel,
      refreshDocuments,
      setDocumentsOptimistic,
    }),
    [
      chatId,
      activeTab,
      previewTarget,
      documents,
      isLoading,
      error,
      isIngesting,
      openDocumentPreview,
      openTab,
      toggleTab,
      closePanel,
      refreshDocuments,
      setDocumentsOptimistic,
    ]
  );

  return (
    <WorkspacePanelContext.Provider value={value}>
      {children}
    </WorkspacePanelContext.Provider>
  );
}

export function useWorkspacePanel() {
  return useContext(WorkspacePanelContext);
}
