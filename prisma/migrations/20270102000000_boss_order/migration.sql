-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "boss_order" TEXT[] DEFAULT ARRAY[]::TEXT[];
