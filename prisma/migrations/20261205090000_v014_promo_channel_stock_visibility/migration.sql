-- CreateEnum
CREATE TYPE "PromoChannel" AS ENUM ('ALL', 'SITE', 'STAFF');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "forceShowOnSite" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "promos" ADD COLUMN     "channel" "PromoChannel" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "staffRoles" JSONB NOT NULL DEFAULT '["ADMIN","HALL_MANAGER","MANAGER"]';

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "stockHiddenProducts" JSONB NOT NULL DEFAULT '[]';

