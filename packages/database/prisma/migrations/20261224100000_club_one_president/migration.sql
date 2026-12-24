-- Equoria-eg6wa.1: a club has one president, and the database keeps it so.
--
-- Safe while the old server still answers: handing a club over already makes the old president a
-- member before the new one is president.

-- Keep one president where a club has more than one: the one leaderId names, else the oldest row.
UPDATE "ClubMembership" m SET "role" = 'member'
FROM "Club" c
WHERE c."id" = m."clubId" AND m."role" = 'president' AND m."id" <> (
  SELECT p."id" FROM "ClubMembership" p
  WHERE p."clubId" = m."clubId" AND p."role" = 'president'
  ORDER BY (p."userId" = c."leaderId") DESC, p."id" LIMIT 1);

CREATE UNIQUE INDEX "ClubMembership_one_president_per_club"
  ON "ClubMembership"("clubId") WHERE "role" = 'president';
