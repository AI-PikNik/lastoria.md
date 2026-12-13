-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "effects" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "adminLocale" TEXT NOT NULL DEFAULT 'ru';

