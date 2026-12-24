-- Своя выборка позиций на каждом складе: позиция «есть на складе», если у неё
-- есть строка остатка на нём. Позиции, у которых строки нет ни на одном складе,
-- закрепляются за основным складом, чтобы не потеряться.
INSERT INTO "warehouse_stock" ("warehouseId", "stockItemId", "quantity")
SELECT w."id", si."id", 0
FROM "stock_items" si
CROSS JOIN LATERAL (
  SELECT "id" FROM "warehouses" ORDER BY "isDefault" DESC, "sortOrder" ASC, "createdAt" ASC LIMIT 1
) w
WHERE NOT EXISTS (SELECT 1 FROM "warehouse_stock" ws WHERE ws."stockItemId" = si."id");
