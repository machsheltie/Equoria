-- Equoria-tosyd (2026-12-03): an index for the time-back's already-given-back
-- lookup, which finds the marks on one row (tableName, field, rowId) across
-- every time-back. The only index before led with timeBackId. Additive only.

-- CreateIndex
CREATE INDEX "time_back_changes_tableName_field_rowId_idx" ON "time_back_changes"("tableName", "field", "rowId");
