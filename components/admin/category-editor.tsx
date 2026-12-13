"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT, type AppLocale } from "@/lib/i18n/locales";
import { CATEGORY_KIND_LABELS } from "@/lib/constants";
import { createCategory, updateCategory } from "@/lib/actions/categories";
import { slugify } from "@/lib/slug";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ImageUploadField } from "./image-upload-field";
import { MissingBadge } from "./localized-fields";
import { useAdminT } from "@/components/admin/admin-i18n";

type Kind = keyof typeof CATEGORY_KIND_LABELS;
type Tr = { name: string; description: string; seoTitle: string; seoDescription: string };

export interface CategoryEditorData {
  id: string;
  slug: string;
  kind: Kind;
  /** Своя группа для аналитики (kind = CUSTOM) */
  analyticsLabel: string;
  isActive: boolean;
  showOnHome: boolean;
  isSystem: boolean;
  requiresAgeConfirm: boolean;
  imageUrl: string | null;
  translations: Record<AppLocale, Tr>;
}

const EMPTY_TR: Tr = { name: "", description: "", seoTitle: "", seoDescription: "" };

export function CategoryEditor({
  category,
  trigger,
  labelSuggestions = [],
}: {
  category?: CategoryEditorData;
  trigger: React.ReactNode;
  /** Названия своих групп, уже заданные в других группах */
  labelSuggestions?: string[];
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [lang, setLang] = React.useState<AppLocale>("ro");
  const [slug, setSlug] = React.useState(category?.slug ?? "");
  const [kind, setKind] = React.useState<Kind>(category?.kind ?? "CUSTOM");
  const [analyticsLabel, setAnalyticsLabel] = React.useState(category?.analyticsLabel ?? "");
  const [isActive, setIsActive] = React.useState(category?.isActive ?? true);
  const [showOnHome, setShowOnHome] = React.useState(category?.showOnHome ?? true);
  const [age, setAge] = React.useState(category?.requiresAgeConfirm ?? false);
  const [imageUrl, setImageUrl] = React.useState<string | null>(category?.imageUrl ?? null);
  const [tr, setTr] = React.useState<Record<AppLocale, Tr>>(
    category?.translations ?? { ro: { ...EMPTY_TR }, ru: { ...EMPTY_TR }, en: { ...EMPTY_TR }, it: { ...EMPTY_TR } }
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const setField = (field: keyof Tr, value: string) =>
    setTr((prev) => ({ ...prev, [lang]: { ...prev[lang], [field]: value } }));

  const submit = async () => {
    setPending(true);
    const payload = { slug, kind, analyticsLabel, isActive, showOnHome, requiresAgeConfirm: age, imageUrl, translations: tr };
    const result = category ? await updateCategory(category.id, payload) : await createCategory(payload);
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error ?? Object.values(result.fieldErrors ?? {})[0] ?? "Ошибка"));
      return;
    }
    toast.success(tt(category ? "Группа сохранена" : "Группа создана"));
    setOpen(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{category ? tt("Группа товаров") : tt("Новая группа товаров")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div role="tablist" aria-label={tt("Язык")} className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
            {LOCALES.map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={lang === l}
                onClick={() => setLang(l)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium",
                  lang === l ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {LOCALE_SHORT[l]}
                {!tr[l].name.trim() && <MissingBadge />}
              </button>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{tt("Язык:")}{" "}{LOCALE_LABELS[lang]}</p>
            <label className="block space-y-1 text-sm font-medium">
              {tt("Название")}
              <Input
                value={tr[lang].name}
                onChange={(e) => {
                  setField("name", e.target.value);
                  if (!category && lang === "ro" && !slug) setSlug(slugify(e.target.value));
                }}
                onBlur={() => !category && !slug && setSlug(slugify(tr.ro.name || tr[lang].name))}
              />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              {tt("Описание (показывается на странице группы)")}
              <Textarea rows={2} value={tr[lang].description} onChange={(e) => setField("description", e.target.value)} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium">
                {tt("SEO-заголовок")}
                <Input value={tr[lang].seoTitle} onChange={(e) => setField("seoTitle", e.target.value)} maxLength={200} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                {tt("SEO-описание")}
                <Input value={tr[lang].seoDescription} onChange={(e) => setField("seoDescription", e.target.value)} maxLength={500} />
              </label>
            </div>
            {errors.translations && <p className="text-xs text-destructive">{tt(errors.translations)}</p>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm font-medium">
              {tt("Адрес (slug)")}
              <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="pizza" />
              <span className="block text-xs font-normal text-muted-foreground">/menu/group/{slug || "…"}</span>
              {errors.slug && <span className="block text-xs text-destructive">{tt(errors.slug)}</span>}
            </label>
            <label className="block space-y-1 text-sm font-medium">
              {tt("Тип группы")}
              <NativeSelect
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as Kind;
                  setKind(next);
                  if (next === "ALCOHOL") setAge(true);
                }}
              >
                {Object.entries(CATEGORY_KIND_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {value === "CUSTOM" ? tt("{0} — своё название в аналитике", { 0: tt(label) }) : tt(label)}
                  </option>
                ))}
              </NativeSelect>
              <span className="block text-xs font-normal text-muted-foreground">{tt("Нужен для промо «по типу» и аналитики")}</span>
            </label>
          </div>

          {kind === "CUSTOM" && (
            <label className="block space-y-1 rounded-lg border-2 border-border-strong p-3 text-sm font-medium">
              {tt("Своя группа для аналитики")}
              <Input
                value={analyticsLabel}
                onChange={(e) => setAnalyticsLabel(e.target.value)}
                list="analytics-labels"
                maxLength={60}
                placeholder={tr.ru.name || tr.ro.name || tt("Например: Десерты")}
              />
              <datalist id="analytics-labels">
                {labelSuggestions.map((label) => (
                  <option key={label} value={label} />
                ))}
              </datalist>
              <span className="block text-xs font-normal text-muted-foreground">
                {tt("Под этим названием группа видна в «Аналитика → По типам групп». Группы с одинаковым названием считаются вместе (можно выбрать уже созданное из списка). Пусто — используется название группы.")}
              </span>
              {errors.analyticsLabel && <span className="block text-xs text-destructive">{tt(errors.analyticsLabel)}</span>}
            </label>
          )}

          <ImageUploadField
            value={imageUrl}
            onChange={setImageUrl}
            folder="categories"
            label={tt("Картинка группы — маленький значок слева от названия на главной (квадратная; без картинки — иконка по типу группы)")}
          />

          <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-medium">{tt("Показывать на сайте")}</span>
                <span className="block text-xs text-muted-foreground">{tt("Скрытая группа и её товары не видны покупателям")}</span>
              </span>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-medium">{tt("Показывать на главной")}</span>
                <span className="block text-xs text-muted-foreground">{tt("Плитка группы в блоке «Что мы готовим». В меню группа видна всегда, если включена выше")}</span>
              </span>
              <Switch checked={showOnHome} onCheckedChange={setShowOnHome} />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-medium">{tt("Товары 18+")}</span>
                <span className="block text-xs text-muted-foreground">{tt("Бейдж 18+ и подтверждение возраста при заказе (для алкоголя — всегда)")}</span>
              </span>
              <Switch checked={age || kind === "ALCOHOL"} disabled={kind === "ALCOHOL"} onCheckedChange={setAge} />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tt("Отмена")}
            </Button>
            <Button type="button" onClick={submit} disabled={pending}>
              {pending ? tt("Сохранение…") : tt("Сохранить")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
