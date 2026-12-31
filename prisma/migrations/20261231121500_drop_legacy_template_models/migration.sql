-- Drop unused legacy chat template tables and enums (0 rows in all tables).
-- Active models are User, Session, AIAgentConversation, UploadedDocument, and IngestionJob.

DROP TABLE IF EXISTS "Suggestion";
DROP TABLE IF EXISTS "Document";
DROP TABLE IF EXISTS "Vote_v2";
DROP TABLE IF EXISTS "Message_v2";
DROP TABLE IF EXISTS "Stream";
DROP TABLE IF EXISTS "Chat";

DROP TYPE IF EXISTS "DocumentKind";
DROP TYPE IF EXISTS "Visibility";
