-- Equoria-0p4lt, for Equoria-0npnn.1: a club's crest, null for every club there is.

BEGIN;

-- AlterTable
ALTER TABLE "Club" ADD COLUMN "crest" JSONB;

COMMIT;
