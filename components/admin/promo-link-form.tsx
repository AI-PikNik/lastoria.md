"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { checkLinkSlug, createPromoLink, updatePromoLink, type SlugCheck } from "@/lib/actions/promo-links";
import { LINK_TARGET_LABELS, type LinkTargetValue } from "@/lib/promo-link";
import { slugify } from "@/lib/slug";
import { useAdminT } from "@/components/admin/admin-i18n";
import { CircleCheck, Lock, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";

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
  /** Сколько раз ссылку уже открывали: после первых переходов адрес блокируется */
  clicks: number;
}

const SOURCE_PRESETS = ["qr", "instagram", "facebook", "tiktok", "google", "telegram", "viber"];
const MEDIUM_PRESETS = ["offline", "social", "paid", "story", "email", "sms"];

/**
 * Поле метки с кнопками-вариантами. Варианты видны всегда, что бы ни было
 * в поле (подсказки браузера в datalist после ввода прятали остальные).
 */
function PresetInput({
  id,
  value,
  onChange,
  presets,
  required,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  presets: string[];
  required?: boolean;
  placeholder?: string;
}) {
  const tt = useAdminT();
  return (
    <>
      <div className="relative">
        <Input
          id={id}
          name={id}
          required={required}
          maxLength={50}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          className="pr-8"
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
            aria-label={tt("Очистить")}
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {presets.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={tt("Готовые значения")}>
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(preset)}
              aria-pressed={value === preset}
              className={cn(
                "rounded-full border px-2 py-0.5 text-xs",
                value === preset ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card hover:border-primary"
              )}
            >
              {preset}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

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
  const used = (link?.clicks ?? 0) > 0;
  // Адрес ссылки, по которой уже переходили, напечатан или опубликован: меняется только явно
  const [slugUnlocked, setSlugUnlocked] = React.useState(!used);
  const [isActive, setIsActive] = React.useState(link?.isActive ?? true);
  const [utmSource, setUtmSource] = React.useState(link?.utmSource ?? "qr");
  const [utmMedium, setUtmMedium] = React.useState(link?.utmMedium ?? "offline");
  const [utmCampaign, setUtmCampaign] = React.useState(link?.utmCampaign ?? "");
  const utmChanged =
    !!link && used && (utmSource !== link.utmSource || utmMedium !== link.utmMedium || utmCampaign !== (link.utmCampaign ?? ""));

  // Проверка адреса при вводе (с паузой 400 мс): занят ли, был ли раньше чужой ссылкой
  const [slugCheck, setSlugCheck] = React.useState<SlugCheck | null>(null);
  React.useEffect(() => {
    if (!slug || (link && slug === link.slug)) {
      queueMicrotask(() => setSlugCheck(null));
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await checkLinkSlug(slug, link?.id);
        if (!cancelled) setSlugCheck(result);
      } catch {
        // проверка — подсказка; сервер всё равно проверит при сохранении
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [slug, link]);
  const slugTaken = slugCheck?.status === "taken";

  const unlockSlug = () => {
    const ok = window.confirm(
      tt(
        "По этой ссылке уже {0} переходов: адрес /go/{1} напечатан в QR-кодах или опубликован в рекламе. После смены адреса все напечатанные QR-коды и опубликованные ссылки будут вести на главную страницу без акции. Изменить адрес всё равно?",
        { 0: link?.clicks ?? 0, 1: link?.slug ?? "" }
      )
    );
    if (ok) setSlugUnlocked(true);
  };
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const targetOptions = target === "CATEGORY" ? categories : target === "PRODUCT" ? products : [];

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors({});
    const formData = new FormData(event.currentTarget);
    if (link && used && slug !== link.slug) formData.set("confirmSlugChange", "1");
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
              {link && !used && tt(" Не меняйте после печати QR-кода — напечатанные коды перестанут работать.")}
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
              readOnly={!slugUnlocked}
              aria-describedby={used ? "slug-lock" : undefined}
              className={cn(!slugUnlocked && "bg-muted text-muted-foreground")}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              placeholder="insta-dec"
              autoComplete="off"
            />
            {!slugUnlocked && (
              <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={unlockSlug}>
                <Lock className="size-4" /> {tt("Изменить")}
              </Button>
            )}
          </div>
          {slugCheck?.status === "taken" && (
            <p className="mt-2 flex gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-2 text-xs text-destructive" role="alert">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <span>
                {tt("Адрес уже занят ссылкой «{0}». Придумайте другой.", { 0: slugCheck.name })}
              </span>
            </p>
          )}
          {slugCheck?.status === "former" && (
            <p className="mt-2 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <span>
                {slugCheck.kind === "deleted"
                  ? tt("Этот адрес раньше был у ссылки, удалённой {0}.", { 0: formatDate(slugCheck.at) })
                  : tt("С этого адреса ссылку переименовали {0} в /go/{1}.", { 0: formatDate(slugCheck.at), 1: slugCheck.to ?? "" })}{" "}
                {tt("Напечатанные со старым адресом QR-коды начнут вести на эту ссылку.")}
                {slugCheck.misses > 0 && <> {tt("За 30 дней по нему было переходов: {0}.", { 0: slugCheck.misses })}</>}
              </span>
            </p>
          )}
          {slugCheck?.status === "free" && (
            <p className="mt-1 flex items-center gap-1 text-xs text-success">
              <CircleCheck className="size-3.5" aria-hidden /> {tt("Адрес свободен")}
            </p>
          )}
          {used && (
            <p
              id="slug-lock"
              className={cn(
                "mt-2 flex gap-2 rounded-lg border p-2 text-xs",
                slugUnlocked && slug !== link?.slug
                  ? "border-destructive/50 bg-destructive/10 text-destructive"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              )}
            >
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <span>
                {slugUnlocked && slug !== link?.slug
                  ? tt("Адрес будет изменён: QR-коды и ссылки с /go/{0} перестанут вести на эту ссылку. Переходы по старому адресу будут видны в «Ссылки и QR → Переходы по удалённым и выключенным ссылкам».", { 0: link?.slug ?? "" })
                  : tt("Адрес заблокирован: по ссылке уже {0} переходов, она напечатана или опубликована. Всё остальное — куда ведёт, акцию, язык, метки — можно менять без перепечатки QR-кода.", { 0: link?.clicks ?? 0 })}
              </span>
            </p>
          )}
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
              <PresetInput id="utmSource" required value={utmSource} onChange={setUtmSource} presets={SOURCE_PRESETS} />
            </Field>
            <Field id="utmMedium" label={tt("Тип")} error={errors.utmMedium}>
              <PresetInput id="utmMedium" required value={utmMedium} onChange={setUtmMedium} presets={MEDIUM_PRESETS} />
            </Field>
            <Field id="utmCampaign" label={tt("Кампания")} error={errors.utmCampaign}>
              <PresetInput id="utmCampaign" value={utmCampaign} onChange={setUtmCampaign} presets={[]} placeholder={tt("= адрес ссылки")} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            {tt("Нажмите вариант под полем или впишите своё значение (латиница, цифры, «.», «-», «_»). Наклейка на столе: qr / offline. Реклама в Instagram: instagram / paid. В GA4 переходы видны в «Привлечение трафика» по источнику и кампании (после согласия посетителя на cookie).")}
          </p>
          {utmChanged && (
            <p className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-2 text-xs">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              {tt("QR-код от смены меток не сломается. Но в Google Analytics новые переходы попадут в отчёт под новыми метками, отдельно от прежних.")}
            </p>
          )}
        </fieldset>

        <div className="flex items-center justify-between">
          <Label htmlFor="isActive" className="font-normal">
            {tt("Ссылка работает")}
            <span className="block text-xs text-muted-foreground">{tt("Выключенная ведёт на главную страницу, без акции")}</span>
          </Label>
          <Switch id="isActive" name="isActive" checked={isActive} onCheckedChange={setIsActive} />
        </div>
        {used && link?.isActive && !isActive && (
          <p className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-2 text-xs">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {tt("После выключения напечатанные QR-коды и ссылки в рекламе будут вести на главную страницу без акции. Такие переходы видны в «Ссылки и QR → Переходы по удалённым и выключенным ссылкам».")}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" disabled={pending || slugTaken}>
        {pending ? tt("Сохранение…") : link ? tt("Сохранить") : tt("Создать ссылку")}
      </Button>
    </form>
  );
}
