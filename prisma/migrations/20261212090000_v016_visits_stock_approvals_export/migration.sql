-- CreateEnum
CREATE TYPE "LinkVisitStatus" AS ENUM ('ACTIVE', 'CONVERTED');

-- CreateEnum
CREATE TYPE "StockRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "promos" ADD COLUMN     "linkOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "stockApprovalTypes" JSONB NOT NULL DEFAULT '["WRITE_OFF","INVENTORY"]';

-- AlterTable
ALTER TABLE "stock_items" ADD COLUMN     "externalCode" TEXT;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "supplier" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "stockResponsible" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "promo_link_visits" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "clickKey" TEXT,
    "platform" TEXT NOT NULL,
    "country" TEXT,
    "device" TEXT NOT NULL,
    "os" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 1,
    "status" "LinkVisitStatus" NOT NULL DEFAULT 'ACTIVE',
    "orderId" TEXT,
    "convertedAt" TIMESTAMP(3),
    "reusedClicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promo_link_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_requests" (
    "id" TEXT NOT NULL,
    "stockItemId" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "amount" DECIMAL(12,3) NOT NULL,
    "quantityAtRequest" DECIMAL(12,3) NOT NULL,
    "comment" TEXT,
    "supplier" TEXT,
    "status" "StockRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT,
    "requestedByName" TEXT NOT NULL,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "promo_link_visits_orderId_key" ON "promo_link_visits"("orderId");

-- CreateIndex
CREATE INDEX "promo_link_visits_linkId_createdAt_idx" ON "promo_link_visits"("linkId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "promo_link_visits_linkId_clickKey_key" ON "promo_link_visits"("linkId", "clickKey");

-- CreateIndex
CREATE INDEX "stock_requests_status_createdAt_idx" ON "stock_requests"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "promo_link_visits" ADD CONSTRAINT "promo_link_visits_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "promo_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_link_visits" ADD CONSTRAINT "promo_link_visits_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_requests" ADD CONSTRAINT "stock_requests_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

