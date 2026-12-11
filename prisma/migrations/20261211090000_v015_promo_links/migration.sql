-- CreateEnum
CREATE TYPE "LinkTarget" AS ENUM ('HOME', 'MENU', 'CATEGORY', 'PRODUCT');

-- AlterTable
ALTER TABLE "promos" ADD COLUMN     "maxUses" INTEGER,
ADD COLUMN     "onePerPhone" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "promo_links" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target" "LinkTarget" NOT NULL DEFAULT 'MENU',
    "targetId" TEXT,
    "locale" TEXT,
    "promoId" TEXT,
    "utmSource" TEXT NOT NULL DEFAULT 'qr',
    "utmMedium" TEXT NOT NULL DEFAULT 'offline',
    "utmCampaign" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "lastClickAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promo_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_link_days" (
    "linkId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "promo_link_days_pkey" PRIMARY KEY ("linkId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "promo_links_slug_key" ON "promo_links"("slug");

-- CreateIndex
CREATE INDEX "promo_links_promoId_idx" ON "promo_links"("promoId");

-- CreateIndex
CREATE INDEX "orders_appliedPromos_idx" ON "orders" USING GIN ("appliedPromos" jsonb_path_ops);

-- AddForeignKey
ALTER TABLE "promo_links" ADD CONSTRAINT "promo_links_promoId_fkey" FOREIGN KEY ("promoId") REFERENCES "promos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_link_days" ADD CONSTRAINT "promo_link_days_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "promo_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

