-- Equoria-km1aw: every profile answer says whether the scene of a horse's first Championship win
-- is waiting for the player (modules/competition/services/championshipScene.mjs). It looks up that
-- player's own Championship results, never every result of the game. One new index; no row changes.

-- CreateIndex
CREATE INDEX "horse_prestige_events_runOwnerId_eventClass_idx" ON "horse_prestige_events"("runOwnerId", "eventClass");
