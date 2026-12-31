-- CreateTable
CREATE TABLE "loot_records" (
    "id" TEXT NOT NULL,
    "character_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "boss" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "party_size" INTEGER NOT NULL,
    "price" BIGINT,
    "fee" INTEGER NOT NULL,
    "raid_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loot_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loot_records_character_id_period_idx" ON "loot_records"("character_id", "period");

-- AddForeignKey
ALTER TABLE "loot_records" ADD CONSTRAINT "loot_records_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
