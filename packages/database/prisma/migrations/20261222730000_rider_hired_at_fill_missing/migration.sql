-- Equoria-cs5sh.4 (shared rider pool, owner ruling Q-DESK-873): "never hired" (hiredAt NULL)
-- is about to mean a new rider waiting in the pool, so no rider a player ever hired may
-- still hold NULL.
--
-- A server from before 20261222590000_rider_hired_at, still running while that migration
-- deployed, made riders without a date. Each was created by its own hire, so its creation
-- date is that hire's date; the roster and the weekly pay already read it that way. If such
-- a rider has been hired again since, the weekly hire-date repair moves the date forward to
-- the ledger's. Data only, and it changes nothing when there are none.
--
-- Safe in the same deploy as the code that creates new riders: it runs before that code
-- starts. NEVER run it by hand afterwards: it would mark every new rider waiting in the
-- pool as already hired.

UPDATE "riders" SET "hiredAt" = "createdAt" WHERE "hiredAt" IS NULL;
