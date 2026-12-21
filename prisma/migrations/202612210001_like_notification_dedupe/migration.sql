ALTER TABLE "app_notifications" ADD COLUMN "actorId" TEXT;
ALTER TABLE "app_notifications" ADD COLUMN "subjectId" TEXT;

CREATE INDEX "app_notifications_userId_kind_actorId_subjectId_createdAt_idx"
ON "app_notifications"("userId", "kind", "actorId", "subjectId", "createdAt");
