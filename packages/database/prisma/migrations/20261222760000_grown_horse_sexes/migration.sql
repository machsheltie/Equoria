-- Equoria-wa1ze: a filly becomes a mare and a colt becomes a stallion at 3 game-years.
--
-- Foaling stores every newborn as 'Filly' or 'Colt' and nothing ever changed it, so no horse
-- born in the game could breed or stand at stud. From this release the nightly aging pass
-- stores the grown sex; this corrects, once, the horses that are already 3 or older.
--
-- 1 game-year = 7 days on the US Eastern calendar, so 3 years old = born 21 or more Eastern
-- calendar days ago ("dateOfBirth" is a date-only column).
--
-- Data only: writes "sex" and no other column. Repeatable: a corrected row no longer matches.
-- Safe while the previous server still runs: it already reads 'Mare' and 'Stallion'.
UPDATE "horses"
SET "sex" = CASE "sex" WHEN 'Filly' THEN 'Mare' ELSE 'Stallion' END
WHERE "sex" IN ('Filly', 'Colt')
  AND "dateOfBirth" <= (now() AT TIME ZONE 'America/New_York')::date - 21;
