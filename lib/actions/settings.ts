"use server";

import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { checkIconUpload } from "@/lib/favicon";
import { parseOrderHours } from "@/lib/order-hours";
import { parseFooterLayout } from "@/lib/footer-layout";
import { flattenZodError, settingsSchema } from "@/lib/validation";
import { uploadBrandFile, uploadImage, UploadValidationError } from "@/lib/uploads";
import { revalidatePublicSite } from "@/lib/admin-data";
import type { ActionResult } from "@/lib/action-result";
import type { Prisma } from "@/lib/generated/prisma/client";

const json = (value: unknown) => value as Prisma.InputJsonValue;

export async function updateSettings(raw: unknown): Promise<ActionResult> {
  const me = await requireModule("settings", "EDIT");
  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля формы", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;

  const data = {
    restaurantName: d.restaurantName,
    restaurantPhone: d.restaurantPhone,
    restaurantAddress: d.restaurantAddress,
    restaurantEmail: d.restaurantEmail || null,
    workingHours: json(d.workingHours),
    minOrderAmount: d.minOrderAmount,
    orderHours: JSON.parse(JSON.stringify(parseOrderHours(d.orderHours))),
    footerLayout: JSON.parse(JSON.stringify(parseFooterLayout(d.footerLayout))),
    seoTitles: json(d.seoTitles),
    seoDescriptions: json(d.seoDescriptions),
    shortAnswers: json(d.shortAnswers),
    telegramChatId: d.telegramChatId || null,
    telegramThreadId: d.telegramThreadId || null,
    telegramStockThreadId: d.telegramStockThreadId || null,
    logoUrl: d.logoUrl || null,
    faviconUrl: d.faviconUrl || null,
    faviconSmallUrl: d.faviconSmallUrl || null,
    heroImageUrl: d.heroImageUrl || null,
    geoLat: d.geoLat ?? null,
    geoLng: d.geoLng ?? null,
    cookieBannerEnabled: d.cookieBannerEnabled,
    ageGateOnEnter: d.ageGateOnEnter,
    homeShowShortAnswer: d.homeShowShortAnswer,
    homeShowStory: d.homeShowStory,
    homeShowInfo: d.homeShowInfo,
    receiptWidth: d.receiptWidth,
    receiptFooter: d.receiptFooter || null,
    receiptShiftMm: d.receiptShiftMm,
    receiptClientCopy: d.receiptClientCopy,
    analyticsId: d.analyticsId || null,
    returnPolicy: d.returnPolicy,
    copyright: json(d.copyright),
  };
  await prisma.settings.upsert({ where: { id: "main" }, update: data, create: { id: "main", ...data } });

  revalidatePath("/admin/settings");
  revalidatePublicSite();
  await audit(me, { section: "settings", action: "update", summary: "Сохранены настройки сайта" });
  return { ok: true };
}

/** Логотип / favicon (JPG, PNG, WEBP, SVG, ICO) или картинка героя главной */
export async function uploadBrandAsset(formData: FormData): Promise<ActionResult> {
  const me = await requireModule("settings", "EDIT");
  const file = formData.get("file");
  const kind = formData.get("kind");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Файл не выбран" };
  try {
    // Иконку нарезаем на размеры — она должна читаться как картинка и быть достаточно большой
    if (kind === "favicon" || kind === "faviconSmall") {
      const problem = await checkIconUpload(Buffer.from(await file.arrayBuffer()), kind);
      if (problem) return { ok: false, error: problem };
    }
    const result = kind === "hero" ? await uploadImage(file, "brand") : await uploadBrandFile(file);
    const what = kind === "hero" ? "картинка главной" : kind === "favicon" ? "иконка сайта" : kind === "faviconSmall" ? "иконка вкладки" : "логотип";
    await audit(me, { section: "media", action: "upload", summary: `Загружен файл бренда (${what})` });
    revalidatePath("/admin/media");
    return { ok: true, url: result.url };
  } catch (error) {
    if (error instanceof UploadValidationError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Модули оформления сайта (снежинки и т. п.) — отдельно от основной формы настроек */
export async function saveEffects(raw: unknown): Promise<ActionResult> {
  const me = await requireModule("appearance", "EDIT");
  const { parseEffects, isMonthDay } = await import("@/lib/effects");
  const input = (raw && typeof raw === "object" ? raw : {}) as { snow?: { from?: unknown; to?: unknown } };
  if (input.snow && (!isMonthDay(input.snow.from) || !isMonthDay(input.snow.to))) {
    return { ok: false, error: "Период: дата в формате ДД.ММ", fieldErrors: { period: "Укажите даты начала и окончания" } };
  }
  const effects = parseEffects(raw);
  await prisma.settings.upsert({
    where: { id: "main" },
    update: { effects: json(effects) },
    create: { id: "main", effects: json(effects) },
  });
  revalidatePath("/admin/appearance");
  revalidatePublicSite();
  const s = effects.snow;
  await audit(me, {
    section: "settings",
    action: "update",
    summary: `Оформление: снежинки ${s.enabled ? `включены (${s.from.split("-").reverse().join(".")} — ${s.to.split("-").reverse().join(".")}, ${s.intensity}${s.mobile ? "" : ", без телефонов"})` : "выключены"}`,
  });
  return { ok: true };
}
