-- Equoria-li9s4.3 (Q-DESK-1213): the coat name and shade a horse was born with, kept from the
-- moment it first wears a bought one. A new, empty table: no row means that the horse wears the
-- shade it was born with. The row goes with its horse.

-- CreateTable
CREATE TABLE "horse_birth_shades" (
    "horseId" INTEGER NOT NULL,
    "colorName" TEXT NOT NULL,
    "shade" TEXT,

    CONSTRAINT "horse_birth_shades_pkey" PRIMARY KEY ("horseId")
);

-- AddForeignKey
ALTER TABLE "horse_birth_shades" ADD CONSTRAINT "horse_birth_shades_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
