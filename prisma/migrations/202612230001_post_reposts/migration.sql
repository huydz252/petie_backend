ALTER TABLE "posts"
  ADD COLUMN "originalPostId" TEXT,
  ADD COLUMN "reposterId" TEXT;

CREATE INDEX "posts_originalPostId_idx" ON "posts"("originalPostId");
CREATE INDEX "posts_reposterId_createdAt_idx" ON "posts"("reposterId", "createdAt");

ALTER TABLE "posts"
  ADD CONSTRAINT "posts_originalPostId_fkey"
    FOREIGN KEY ("originalPostId") REFERENCES "posts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "posts_reposterId_fkey"
    FOREIGN KEY ("reposterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;