-- Equoria-ewzgt: durable idempotency marker for the one-week groom retirement notice,
-- mirroring RiderRetirementSchedule.noticeSentAt.
ALTER TABLE "groom_retirement_schedules" ADD COLUMN "noticeSentAt" TIMESTAMP(3);
