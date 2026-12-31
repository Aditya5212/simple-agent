-- Rename Prisma tables and enum to simple, traditional names without data loss.
-- AIAgentConversation -> Conversation
-- UploadedDocument    -> Document
-- UploadedDocumentStatus -> DocumentStatus

ALTER TABLE "AIAgentConversation" RENAME TO "Conversation";
ALTER TABLE "UploadedDocument" RENAME TO "Document";
ALTER TYPE "UploadedDocumentStatus" RENAME TO "DocumentStatus";
