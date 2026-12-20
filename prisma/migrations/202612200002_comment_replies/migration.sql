ALTER TABLE "comments" ADD COLUMN "parentId" TEXT;

CREATE INDEX "comments_parentId_createdAt_idx" ON "comments"("parentId", "createdAt");

ALTER TABLE "comments" ADD CONSTRAINT "comments_parentId_fkey"
FOREIGN KEY ("parentId") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
