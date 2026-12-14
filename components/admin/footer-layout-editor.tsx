"use client";

import { ArrowLeftRight } from "lucide-react";
import { FOOTER_PAGE_LABELS, defaultFooterLayout, type FooterLayout } from "@/lib/footer-layout";
import { LOCALES } from "@/lib/i18n/locales";
import type { LocalizedValue } from "@/lib/admin-forms";
import { SortableList } from "@/components/admin/sortable-list";
import { LocalizedFields } from "@/components/admin/localized-fields";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAdminT } from "@/components/admin/admin-i18n";
import { cn } from "@/lib/utils";

const DEFAULT_TITLES = ["Информация", "Документы"];

/**
 * Подвал сайта: две колонки ссылок. Порядок — перетаскиванием или ↑/↓,
 * «⇄» переносит страницу в другую колонку, переключатель скрывает её из подвала
 * (страница при этом открывается по прямой ссылке).
 */
export function FooterLayoutEditor({ value, onChange }: { value: FooterLayout; onChange: (value: FooterLayout) => void }) {
  const tt = useAdminT();
  const setColumn = (i: 0 | 1, patch: Partial<FooterLayout["columns"][0]>) => {
    const columns = [...value.columns] as FooterLayout["columns"];
    columns[i] = { ...columns[i], ...patch };
    onChange({ columns });
  };
  const moveToOther = (from: 0 | 1, key: string) => {
    const to = from === 0 ? 1 : 0;
    const link = value.columns[from].links.find((l) => l.key === key)!;
    const columns = [...value.columns] as FooterLayout["columns"];
    columns[from] = { ...columns[from], links: columns[from].links.filter((l) => l.key !== key) };
    columns[to] = { ...columns[to], links: [...columns[to].links, link] };
    onChange({ columns });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-2">
        {([0, 1] as const).map((i) => {
          const col = value.columns[i];
          const title = Object.fromEntries(LOCALES.map((l) => [l, col.title[l] ?? ""])) as LocalizedValue;
          return (
            <section key={i} className="space-y-3 rounded-lg border border-border p-3" aria-label={tt("Колонка {0}", { 0: i + 1 })}>
              <LocalizedFields
                id={`footer-col-${i}`}
                label={tt("Заголовок колонки {0}", { 0: i + 1 })}
                hint={tt("Пусто — стандартный: «{0}» на языке сайта.", { 0: tt(DEFAULT_TITLES[i]) })}
                value={title}
                maxLength={40}
                optional
                placeholder={tt(DEFAULT_TITLES[i])}
                onChange={(next) => setColumn(i, { title: Object.fromEntries(Object.entries(next).filter(([, v]) => v.trim())) })}
              />
              {col.links.length === 0 ? (
                <p className="rounded-md bg-muted/60 p-3 text-center text-xs text-muted-foreground">
                  {tt("Пусто — колонка на сайте не показывается")}
                </p>
              ) : (
                <SortableList
                  className="rounded-md border border-border"
                  items={col.links.map((l) => ({ ...l, id: l.key }))}
                  onReorder={(ids) => setColumn(i, { links: ids.map((id) => col.links.find((l) => l.key === id)!) })}
                  renderItem={(link) => (
                    <div className="flex items-center gap-2">
                      <span className={cn("min-w-0 flex-1 text-sm", !link.visible && "text-muted-foreground line-through")}>
                        {tt(FOOTER_PAGE_LABELS[link.key])}
                        {link.key === "agePolicy" && (
                          <Badge variant="outline" className="ml-2 align-middle text-[11px] font-normal">
                            {tt("скрывается сама без товаров 18+")}
                          </Badge>
                        )}
                      </span>
                      <Switch
                        checked={link.visible}
                        onCheckedChange={(visible) =>
                          setColumn(i, { links: col.links.map((l) => (l.key === link.key ? { ...l, visible } : l)) })
                        }
                        aria-label={tt("{0}: показывать в подвале", { 0: tt(FOOTER_PAGE_LABELS[link.key]) })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => moveToOther(i, link.key)}
                        title={tt("В другую колонку")}
                        aria-label={tt("{0}: в другую колонку", { 0: tt(FOOTER_PAGE_LABELS[link.key]) })}
                      >
                        <ArrowLeftRight />
                      </Button>
                    </div>
                  )}
                />
              )}
            </section>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {tt("Порядок — перетаскиванием или стрелками ↑/↓; ⇄ — в другую колонку. Выключенная страница не показывается в подвале, но открывается по прямой ссылке. Сохраняется кнопкой «Сохранить настройки».")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(defaultFooterLayout())}>
          {tt("Как было изначально")}
        </Button>
      </div>
    </div>
  );
}
