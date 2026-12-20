CREATE TABLE "sos_sightings" (
    "id" TEXT NOT NULL,
    "sosId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "note" TEXT NOT NULL,
    "photoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sos_sightings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sos_sightings_sosId_createdAt_idx" ON "sos_sightings"("sosId", "createdAt");
ALTER TABLE "sos_sightings" ADD CONSTRAINT "sos_sightings_sosId_fkey" FOREIGN KEY ("sosId") REFERENCES "sos_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sos_sightings" ADD CONSTRAINT "sos_sightings_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
