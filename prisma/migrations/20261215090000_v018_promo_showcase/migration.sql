-- Раздел «Акции» на сайте: показ, описание и картинка акции
ALTER TABLE "promos" ADD COLUMN "showOnSite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "promos" ADD COLUMN "descriptions" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "promos" ADD COLUMN "imageUrl" TEXT;
