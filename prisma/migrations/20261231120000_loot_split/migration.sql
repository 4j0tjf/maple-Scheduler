-- AlterTable
ALTER TABLE "loot_records" ADD COLUMN     "amount" BIGINT,
ADD COLUMN     "raid_amount" BIGINT,
ADD COLUMN     "raid_version" INTEGER;

-- CreateTable
CREATE TABLE "loot_ignores" (
    "character_id" TEXT NOT NULL,
    "raid_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loot_ignores_pkey" PRIMARY KEY ("character_id","raid_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "loot_records_character_id_raid_id_key" ON "loot_records"("character_id", "raid_id");

-- AddForeignKey
ALTER TABLE "loot_ignores" ADD CONSTRAINT "loot_ignores_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
