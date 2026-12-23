-- Мультисклад: склады, остатки по складам, заведения у заказов, районов и сотрудников.
-- Текущие остатки, минимумы, журнал и заявки переносятся в «Основной склад»,
-- все заведения привязываются к нему — пока не создан второй склад, всё как раньше.

-- 1. Склады
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);
INSERT INTO "warehouses" ("id", "name", "isDefault", "isActive", "sortOrder", "updatedAt")
VALUES ('wh_main', 'Основной склад', true, true, 0, CURRENT_TIMESTAMP);

-- 2. Остатки по складам: переносим из позиций склада
CREATE TABLE "warehouse_stock" (
    "warehouseId" TEXT NOT NULL,
    "stockItemId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "minQuantity" DECIMAL(12,3),
    "lowNotifiedAt" TIMESTAMP(3),
    CONSTRAINT "warehouse_stock_pkey" PRIMARY KEY ("warehouseId","stockItemId")
);
INSERT INTO "warehouse_stock" ("warehouseId", "stockItemId", "quantity", "minQuantity", "lowNotifiedAt")
SELECT 'wh_main', "id", "quantity", "minQuantity", "lowNotifiedAt" FROM "stock_items";
CREATE INDEX "warehouse_stock_stockItemId_idx" ON "warehouse_stock"("stockItemId");

ALTER TABLE "stock_items" DROP COLUMN "lowNotifiedAt",
DROP COLUMN "minQuantity",
DROP COLUMN "quantity";

-- 3. Журнал и заявки — к основному складу
ALTER TABLE "stock_movements" ADD COLUMN "warehouseId" TEXT;
UPDATE "stock_movements" SET "warehouseId" = 'wh_main';
ALTER TABLE "stock_movements" ALTER COLUMN "warehouseId" SET NOT NULL;
CREATE INDEX "stock_movements_warehouseId_createdAt_idx" ON "stock_movements"("warehouseId", "createdAt");

ALTER TABLE "stock_requests" ADD COLUMN "warehouseId" TEXT;
UPDATE "stock_requests" SET "warehouseId" = 'wh_main';
ALTER TABLE "stock_requests" ALTER COLUMN "warehouseId" SET NOT NULL;

-- 4. Заведения: склад и точка самовывоза
ALTER TABLE "locations" ADD COLUMN "pickupEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "warehouseId" TEXT;
UPDATE "locations" SET "warehouseId" = 'wh_main';

-- 5. Заведение у заказа, района доставки и сотрудника
ALTER TABLE "orders" ADD COLUMN "locationId" TEXT;
CREATE INDEX "orders_locationId_createdAt_idx" ON "orders"("locationId", "createdAt");
ALTER TABLE "delivery_zones" ADD COLUMN "locationId" TEXT;
ALTER TABLE "users" ADD COLUMN "locationId" TEXT;

-- 6. Связи
ALTER TABLE "users" ADD CONSTRAINT "users_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "locations" ADD CONSTRAINT "locations_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_requests" ADD CONSTRAINT "stock_requests_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
