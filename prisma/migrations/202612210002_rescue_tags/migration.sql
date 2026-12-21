ALTER TABLE "pets" ADD COLUMN "rescueTagCode" TEXT;
ALTER TABLE "pets" ADD COLUMN "rescueTagEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "pets_rescueTagCode_key" ON "pets"("rescueTagCode");

CREATE TABLE "rescue_tag_reports" (
    "id" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rescue_tag_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rescue_tag_reports_petId_createdAt_idx" ON "rescue_tag_reports"("petId", "createdAt");
ALTER TABLE "rescue_tag_reports" ADD CONSTRAINT "rescue_tag_reports_petId_fkey" FOREIGN KEY ("petId") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
