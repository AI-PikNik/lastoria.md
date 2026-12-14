ALTER TABLE "settings" ADD COLUMN "faviconSmallUrl" TEXT;
ALTER TABLE "settings" ADD COLUMN "receiptClientCopy" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "settings" ADD COLUMN "orderHours" JSONB NOT NULL DEFAULT '{}';
