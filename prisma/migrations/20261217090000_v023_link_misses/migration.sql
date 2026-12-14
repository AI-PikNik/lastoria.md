-- Переходы по удалённым, выключенным и неизвестным ссылкам /go/<slug>
CREATE TABLE "promo_link_misses" (
    "slug" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_link_misses_pkey" PRIMARY KEY ("slug","day")
);
CREATE INDEX "promo_link_misses_day_idx" ON "promo_link_misses"("day");
