-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderSource" ADD VALUE 'PHONE';
ALTER TYPE "OrderSource" ADD VALUE 'IN_STORE';

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "isSlice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "addressApartment" TEXT,
ADD COLUMN     "addressEntrance" TEXT,
ADD COLUMN     "addressFloor" TEXT,
ADD COLUMN     "addressHouse" TEXT,
ADD COLUMN     "addressIntercom" TEXT,
ADD COLUMN     "addressStreet" TEXT,
ADD COLUMN     "createdByName" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "sellBySlice" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showOnSite" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sliceCount" INTEGER,
ADD COLUMN     "slicePrice" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "receiptFooter" TEXT,
ADD COLUMN     "receiptWidth" INTEGER NOT NULL DEFAULT 80;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "notifyCancelled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifyEmail" TEXT,
ADD COLUMN     "notifyNewOrders" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "telegramChatId" TEXT,
ADD COLUMN     "telegramLinkExpires" TIMESTAMP(3),
ADD COLUMN     "telegramLinkToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_telegramLinkToken_key" ON "users"("telegramLinkToken");

