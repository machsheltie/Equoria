-- Equoria-yaagy.7: the career earnings board adds up every owner's horses; with this index it need not read the horses
-- themselves. On its own, so that the new tables are in place whatever becomes of it.

-- CreateIndex
CREATE INDEX "horses_userId_id_totalEarnings_idx" ON "horses"("userId", "id", "totalEarnings");
