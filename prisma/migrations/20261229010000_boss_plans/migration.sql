-- CreateTable
CREATE TABLE "boss_plans" (
    "character_id" TEXT NOT NULL,
    "boss" TEXT NOT NULL,
    "day" INTEGER,
    "time" TEXT,
    "week" TEXT,
    "week_day" INTEGER,
    "week_time" TEXT,
    "memo" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "boss_plans_pkey" PRIMARY KEY ("character_id","boss")
);

-- AddForeignKey
ALTER TABLE "boss_plans" ADD CONSTRAINT "boss_plans_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
