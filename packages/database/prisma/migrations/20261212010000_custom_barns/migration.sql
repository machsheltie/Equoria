-- Equoria-zo8qx: permanent reusable custom-barn slots, owner-private roster grouping,
-- and one optional Active barn per player. This is additive; the retired Stable model
-- and its legacy database objects are not reused.
ALTER TABLE "User"
ADD COLUMN "customBarnSlots" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "User"
ADD CONSTRAINT "User_customBarnSlots_nonnegative" CHECK ("customBarnSlots" >= 0);

CREATE TABLE "CustomBarn" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomBarn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomBarn_id_userId_key" ON "CustomBarn"("id", "userId");
CREATE INDEX "CustomBarn_userId_createdAt_id_idx" ON "CustomBarn"("userId", "createdAt", "id");
CREATE UNIQUE INDEX "CustomBarn_one_active_per_user_idx"
ON "CustomBarn"("userId") WHERE "isActive" = true;

ALTER TABLE "CustomBarn"
ADD CONSTRAINT "CustomBarn_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "horses"
ADD COLUMN "customBarnId" INTEGER;

ALTER TABLE "horses"
ADD CONSTRAINT "horses_customBarn_owner_required"
CHECK ("customBarnId" IS NULL OR "userId" IS NOT NULL);

CREATE INDEX "horses_customBarnId_idx" ON "horses"("customBarnId");

ALTER TABLE "horses"
ADD CONSTRAINT "horses_customBarnId_userId_fkey"
FOREIGN KEY ("customBarnId", "userId") REFERENCES "CustomBarn"("id", "userId")
ON DELETE RESTRICT ON UPDATE RESTRICT;
