-- Equoria-0p4lt, for Equoria-3siaj.2: one Qualifier, one Championship or one Invitational per
-- event and level, a cancelled one included. Regular, Seasonal and Registry shows are not covered.
-- Not modeled by Prisma.

BEGIN;

-- CreateIndex
CREATE UNIQUE INDEX "shows_major_event_once_key" ON "shows"("prestigeOccurrenceKey", "levelMin")
  WHERE "prestigeEventClass" IN ('qualifier', 'championship', 'prestigeInvitational');

COMMIT;
