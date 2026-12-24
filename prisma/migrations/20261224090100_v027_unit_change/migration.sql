-- Заявка на смену единицы измерения: была → станет и множитель пересчёта
ALTER TABLE "stock_requests" ADD COLUMN "oldUnit" "StockUnit",
ADD COLUMN "newUnit" "StockUnit",
ADD COLUMN "unitFactor" DECIMAL(14,6);
