-- Equoria-0p4lt, for Equoria-8o83w.1 and Equoria-hmm14.1: the shelves where players sell crafted
-- goods, and the ledger of crafting materials. Three new, empty tables; nothing uses them yet.
--
-- "showId" and "horseId" on a material entry have no foreign key on purpose: the entry outlives
-- the show and the horse.

BEGIN;

-- CreateTable
CREATE TABLE "shop_shelves" (
    "goodId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_shelves_pkey" PRIMARY KEY ("goodId")
);

-- CreateTable
CREATE TABLE "shop_shelf_pieces" (
    "id" TEXT NOT NULL,
    "goodId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "origin" TEXT,
    "listedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_shelf_pieces_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shop_shelf_pieces_price_check" CHECK ("price" > 0)
);

-- CreateTable
CREATE TABLE "crafting_material_entries" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "showId" INTEGER,
    "horseId" INTEGER,
    "placement" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crafting_material_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crafting_material_entries_quantity_check" CHECK ("quantity" <> 0),
    CONSTRAINT "crafting_material_entries_source_check" CHECK ("source" IN ('themeShow', 'prestigeRank', 'craft')),
    CONSTRAINT "crafting_material_entries_material_check" CHECK (
      "material" IN (
        'starlightSilver', 'roseRibbon', 'emeraldBraid', 'pearlThread',
        'garlandBrocade', 'goldenBraid', 'sapphireSilk', 'copperStuds',
        'tapestryCloth', 'nightshadeVelvet', 'amberBeads', 'snowflakeLace',
        'laurelGold'
      )
    )
);

-- CreateIndex
CREATE INDEX "shop_shelf_pieces_goodId_price_listedAt_id_idx" ON "shop_shelf_pieces"("goodId", "price", "listedAt", "id");

-- CreateIndex
CREATE INDEX "shop_shelf_pieces_sellerId_goodId_idx" ON "shop_shelf_pieces"("sellerId", "goodId");

-- CreateIndex
CREATE UNIQUE INDEX "crafting_material_entries_sourceKey_key" ON "crafting_material_entries"("sourceKey");

-- CreateIndex
CREATE INDEX "crafting_material_entries_userId_material_idx" ON "crafting_material_entries"("userId", "material");

-- AddForeignKey
ALTER TABLE "shop_shelf_pieces" ADD CONSTRAINT "shop_shelf_pieces_goodId_fkey" FOREIGN KEY ("goodId") REFERENCES "shop_shelves"("goodId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_shelf_pieces" ADD CONSTRAINT "shop_shelf_pieces_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crafting_material_entries" ADD CONSTRAINT "crafting_material_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
