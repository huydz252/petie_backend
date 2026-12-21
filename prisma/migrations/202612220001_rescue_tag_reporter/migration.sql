ALTER TABLE "rescue_tag_reports" ADD COLUMN "reporterId" TEXT;

ALTER TABLE "rescue_tag_reports"
ADD CONSTRAINT "rescue_tag_reports_reporterId_fkey"
FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "rescue_tag_reports_reporterId_idx" ON "rescue_tag_reports"("reporterId");
