"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { createPromoLink, updatePromoLink } from "@/lib/actions/promo-links";
import { LINK_TARGET_LABELS, type LinkTargetValue } from "@/lib/promo-link";
import { slugify } from "@/lib/slug";
import { useAdminT } from "@/components/admin/admin-i18n";

interface Option {
  id: string;
  name: string;
}

export interface PromoOption extends Option {
  code: string;
  /** «действует», «лимит исчерпан», «истекла», «выключена» */
  status: string;
  statusValues?: Record<string, number>;
}

export interface PromoLinkData {
  id: string;
  name: string;
  slug: string;
  target: LinkTargetValue;
  targetId: string | null;
  locale: string | null;
  promoId: string | null;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string | null;
  isActive: boolean;
}

const SOURCE_PRESETS = ["qr", "instagram", "facebook", "tiktok", "google", "telegram", "viber"];
const MEDIUM_PRESETS = ["offline", "social", "paid", "story", "email", "sms"];

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode }) {
  const tt = useAdminT();
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="mt-1 text-xs text-destructive">{tt(error)}</p>}
    </div>
  );
}

export function PromoLinkForm({
  link,
  siteUrl,
  categories,
  products,
  promos,
}: {
  link?: PromoLinkData;
  siteUrl: string;
  categories: Option[];
  products: Option[];
  promos: PromoOption[];
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [name, setName] = React.useState(link?.name ?? "");
  const [slug, setSlug] = React.useState(link?.slug ?? "");
  const [slugTouched, setSlugTouched] = React.useState(!!link);
  const [target, setTarget] = React.useState<LinkTargetValue>(link?.target ?? "MENU");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const targetOptions = target === "CATEGORY" ? categories : target === "PRODUCT" ? products : [];

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors({});
    const formData = new FormData(event.currentTarget);
    const result = link ? await updatePromoLink(link.id, formData) : await createPromoLink(formData);
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error ?? "Проверьте форму"));
      return;
    }
    toast.success(tt(link ? "Ссылка сохранена" : "Ссылка создана"));
    router.push(`/admin/links/${result.id}`);
    router.refresh();
  };

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-6">
      <div className="space-y-4 rounded-xl border border-border bg-card p-6">
        <Field id="name" label={tt("Название (видно только в админке)")} error={errors.name}>
          <Input
            id="name"
            name="name"
            required
            maxLength={120}
            value={name}
            placeholder={tt("Instagram, декабрь — пицца −20 %")}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value).slice(0, 40).replace(/-+$/, ""));
            }}
          />
        </Field>

        <Field
          id="slug"
          label={tt("Адрес ссылки")}
          error={errors.slug}
          hint={
            <>
              {tt("Полный адрес:")}{" "}<b className="break-all">{siteUrl}/go/{slug || "…"}</b>{tt(". Чем короче, тем проще QR-код.")}
              {link && tt(" Не меняйте после печати QR-кода — напечатанные коды перестанут работать.")}
            </>
          }
        >
          <div className="flex items-center gap-1">
            <span className="shrink-0 text-sm text-muted-foreground">/go/</span>
            <Input
              id="slug"
              name="slug"
              required
              maxLength={40}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              placeholder="insta-dec"
              autoComplete="off"
            />
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="target" label={tt("Куда ведёт")}>
            <NativeSelect id="target" name="target" value={target} onChange={(e) => setTarget(e.target.value as LinkTargetValue)}>
              {(Object.keys(LINK_TARGET_LABELS) as LinkTargetValue[]).map((key) => (
                <option key={key} value={key}>
                  {tt(LINK_TARGET_LABELS[key])}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="locale" label={tt("Язык сайта")} hint={tt("«По браузеру»: язык телефона посетителя; ro и ru важнее английского.")}>
            <NativeSelect id="locale" name="locale" defaultValue={link?.locale ?? ""}>
              <option value="">{tt("По браузеру посетителя")}</option>
              <option value="ro">{tt("Румынский")}</option>
              <option value="ru">{tt("Русский")}</option>
              <option value="en">{tt("Английский")}</option>
              <option value="it">{tt("Итальянский")}</option>
            </NativeSelect>
          </Field>
        </div>

        {(target === "CATEGORY" || target === "PRODUCT") && (
          <Field id="targetId" label={target === "CATEGORY" ? tt("Группа товаров") : tt("Товар")} error={errors.targetId}>
            <NativeSelect id="targetId" name="targetId" defaultValue={link?.targetId ?? ""} key={target}>
              <option value="">{tt("— выберите —")}</option>
              {targetOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}

        <Field
          id="promoId"
          label={tt("Акция (необязательно)")}
          error={errors.promoId}
          hint={tt("Промокод акции подставится в корзину сам, а на сайте появится плашка «Акция активирована». В списке — акции с промокодом, которые действуют на сайте. Лимит участников задаётся в самой акции.")}
        >
          <NativeSelect id="promoId" name="promoId" defaultValue={link?.promoId ?? ""}>
            <option value="">{tt("Без акции — просто переход")}</option>
            {promos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {tt("· код")}{" "}{p.code} · {tt(p.status, p.statusValues)}
              </option>
            ))}
          </NativeSelect>
        </Field>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">{tt("Метки для Google Analytics (UTM)")}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="utmSource" label={tt("Источник")} error={errors.utmSource}>
              <Input id="utmSource" name="utmSource" list="utm-sources" required maxLength={50} defaultValue={link?.utmSource ?? "qr"} />
            </Field>
            <Field id="utmMedium" label={tt("Тип")} error={errors.utmMedium}>
              <Input id="utmMedium" name="utmMedium" list="utm-mediums" required maxLength={50} defaultValue={link?.utmMedium ?? "offline"} />
            </Field>
            <Field id="utmCampaign" label={tt("Кампания")} error={errors.utmCampaign}>
              <Input id="utmCampaign" name="utmCampaign" maxLength={50} defaultValue={link?.utmCampaign ?? ""} placeholder={tt("= адрес ссылки")} />
            </Field>
          </div>
          <datalist id="utm-sources">{SOURCE_PRESETS.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="utm-mediums">{MEDIUM_PRESETS.map((v) => <option key={v} value={v} />)}</datalist>
          <p className="text-xs text-muted-foreground">
            {tt("Наклейка на столе: qr / offline. Реклама в Instagram: instagram / paid. В GA4 переходы видны в «Привлечение трафика» по источнику и кампании (после согласия посетителя на cookie).")}
          </p>
        </fieldset>

        <div className="flex items-center justify-between">
          <Label htmlFor="isActive" className="font-normal">
            {tt("Ссылка работает")}
            <span className="block text-xs text-muted-foreground">{tt("Выключенная ведёт на главную страницу, без акции")}</span>
          </Label>
          <Switch id="isActive" name="isActive" defaultChecked={link?.isActive ?? true} />
        </div>
      </div>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? tt("Сохранение…") : link ? tt("Сохранить") : tt("Создать ссылку")}
      </Button>
    </form>
  );
}
