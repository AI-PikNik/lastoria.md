-- Смена единицы измерения позиции склада: запись в журнале
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'UNIT_CHANGE';
