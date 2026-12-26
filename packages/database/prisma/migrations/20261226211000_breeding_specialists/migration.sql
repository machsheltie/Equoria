-- Equoria-omqzc.4: what a Breeding Specialist asks for a report, and the reports they wrote
-- (Q-DESK-631 to 637). Two new, empty tables; nothing uses them yet.
--
-- The report's keys to "horses" are in the next file on purpose: a show payout writes horses, then
-- "User", so one transaction that locked "User" and then waited for "horses" could deadlock with it.
--
-- "specialistId" and "clientId" are null only when that account is gone: the report stays with the mare.
--
-- The CHECKs are not modeled by Prisma.

BEGIN;

-- CreateTable
CREATE TABLE "breeding_specialists" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "price" INTEGER NOT NULL DEFAULT 0,
    "isOpen" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "breeding_specialists_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "breeding_specialists_price_check" CHECK ("price" >= 0)
);

-- CreateTable
CREATE TABLE "specialist_reports" (
    "id" SERIAL NOT NULL,
    "specialistId" INTEGER,
    "clientId" TEXT,
    "mareId" INTEGER NOT NULL,
    "stallionId" INTEGER,
    "snapshot" JSONB NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "specialist_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "specialist_reports_requestKey_check" CHECK ("requestKey" ~ '[^[:space:]]')
);

-- CreateIndex
CREATE UNIQUE INDEX "breeding_specialists_userId_key" ON "breeding_specialists"("userId");

-- CreateIndex
CREATE INDEX "specialist_reports_specialistId_idx" ON "specialist_reports"("specialistId");

-- CreateIndex
CREATE INDEX "specialist_reports_mareId_createdAt_idx" ON "specialist_reports"("mareId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "specialist_reports_clientId_requestKey_key" ON "specialist_reports"("clientId", "requestKey");

-- AddForeignKey
ALTER TABLE "specialist_reports" ADD CONSTRAINT "specialist_reports_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "breeding_specialists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "breeding_specialists" ADD CONSTRAINT "breeding_specialists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specialist_reports" ADD CONSTRAINT "specialist_reports_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
