-- Equoria-82i2l: a club has a president and members only (Q-DESK-1003, 1008, 1011).
--
-- Safe while the old server still answers: it never writes 'officer' (only 'president' and
-- 'member'), so the check cannot refuse anything it does. The enum keeps the unused value, because
-- dropping it would rebuild the type under that server.

-- Officers become members.
UPDATE "ClubMembership" SET "role" = 'member' WHERE "role" = 'officer';

-- Every vote still open was started by hand, which nobody can do any more (Q-DESK-1002). Each ends
-- now without a result; its candidates and ballots stay. News reads the dates, so the end moves too.
-- The columns hold UTC.
UPDATE "ClubElection"
SET "status" = 'closed', "endsAt" = LEAST("endsAt", now() AT TIME ZONE 'UTC')
WHERE "status" <> 'closed';

-- No officer can be stored again.
ALTER TABLE "ClubMembership"
  ADD CONSTRAINT "ClubMembership_role_president_or_member" CHECK ("role" IN ('president', 'member'));
