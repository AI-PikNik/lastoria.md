-- Политика возврата в разметке товаров для Google
ALTER TABLE "settings" ADD COLUMN "returnPolicy" TEXT NOT NULL DEFAULT 'NONE';
