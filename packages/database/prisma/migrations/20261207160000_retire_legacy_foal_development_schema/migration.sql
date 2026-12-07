-- Equoria-z4v77.4 (owner rulings 2026-12-03 #1 and #3,
-- .claude/rules/breeding-foals-traits.md): retire the legacy foal schema.
--
-- nightlyTraitRevealJob is the only trait engine, so MilestoneTraitLog has no
-- writer or reader. The day-0-6 foal model is gone: bond is Horse.bondScore,
-- age is Horse.dateOfBirth on the Eastern calendar, and activity history is
-- FoalActivity and GroomInteraction, so FoalTrainingHistory, the AgeStage
-- enum and six FoalDevelopment columns go too.
--
-- Kept: foal_development (its completedMilestones badges, isActive,
-- lastInteractionAt, timestamps), foal_activities and groom_interactions.
--
-- The dropped tables and columns hold only retired data; nothing reads them.

BEGIN;

ALTER TABLE "foal_training_history" DROP CONSTRAINT "foal_training_history_horseId_fkey";
ALTER TABLE "milestone_trait_logs" DROP CONSTRAINT "milestone_trait_logs_horseId_fkey";
ALTER TABLE "milestone_trait_logs" DROP CONSTRAINT "milestone_trait_logs_groomId_fkey";

ALTER TABLE "foal_development"
  DROP COLUMN "ageStage",
  DROP COLUMN "bondScore",
  DROP COLUMN "bondingLevel",
  DROP COLUMN "completedActivities",
  DROP COLUMN "currentDay",
  DROP COLUMN "finalDayEvaluatedAt";

DROP TABLE "foal_training_history";
DROP TABLE "milestone_trait_logs";

DROP TYPE "AgeStage";

COMMIT;
