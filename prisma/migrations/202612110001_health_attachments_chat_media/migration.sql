-- Store uploaded receipts in health records and an optional image in chat messages.
ALTER TABLE "medical_logs" ADD COLUMN "attachmentUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "chat_messages" ADD COLUMN "mediaUrl" TEXT;
