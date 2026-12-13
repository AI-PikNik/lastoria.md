"use client";

import * as React from "react";
import Image from "@/components/ui/safe-image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { deleteCategory, reorderCategories, setCategoryActive, setCategoryOnHome } from "@/lib/actions/categories";
import { Switch } from "@/components/ui/switch";
import { CATEGORY_KIND_LABELS } from "@/lib/constants";
import type { AppLocale } from "@/lib/i18n/locales";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CategoryEditor, type CategoryEditorData } from "./category-editor";
import { MissingBadge } from "./localized-fields";
import { SortableList } from "./sortable-list";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface CategoryRow extends CategoryEditorData {
  name: string;
  productCount: number;
  missing: AppLocale[];
}

export function CategoryList({ categories, labelSuggestions }: { categories: CategoryRow[]; labelSuggestions: string[] }) {
  const tt = useAdminT();
  const router = useRouter();
  const [items, setItems] = React.useState(categories);
  const [source, setSource] = React.useState(categories);
  if (source !== categories) {
    // новые данные с сервера (после router.refresh) — сбрасываем локальный порядок
    setSource(categories);
    setItems(categories);
  }

  const reorder = async (ids: string[]) => {
    const previous = items;
    setItems(ids.map((id) => items.find((c) => c.id === id)!));
    const result = await reorderCategories(ids);
    if (!result.ok) {
      setItems(previous);
      toast.error(tt(result.error ?? "Не удалось сохранить порядок"));
    } else {
      toast.success(tt("Порядок групп сохранён"));
    }
  };

  const toggle = async (category: CategoryRow) => {
    const result = await setCategoryActive(category.id, !category.isActive);
    if (!result.ok) toast.error(tt(result.error));
    router.refresh();
  };

  const remove = async (category: CategoryRow) => {
    if (!(await askConfirm(tt("Удалить группу «{0}»?", { 0: category.name })))) return;
    const result = await deleteCategory(category.id);
    if (!result.ok) toast.error(tt(result.error));
    else toast.success(tt("Группа удалена"));
    router.refresh();
  };

  return (
    <SortableList
      items={items}
      onReorder={reorder}
      className="overflow-hidden rounded-xl border border-border"
      renderItem={(category) => (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative size-10 shrink-0 overflow-hidden rounded bg-muted">
            {category.imageUrl && <Image src={category.imageUrl} alt="" fill sizes="40px" className="object-cover" />}
          </div>
          <div className="min-w-40 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {category.name}
              {!category.isActive && <Badge variant="outline">{tt("скрыта")}</Badge>}
              {category.isSystem && <Badge variant="secondary">{tt("стартовая")}</Badge>}
              {category.showOnHome && category.isActive && <Badge variant="success">{tt("на главной")}</Badge>}
              {category.requiresAgeConfirm && <Badge variant="dark">18+</Badge>}
            </p>
            <p className="text-xs text-muted-foreground">
              /menu/group/{category.slug} {tt("· аналитика:")}{" "}{category.kind === "CUSTOM" ? category.analyticsLabel || category.name : CATEGORY_KIND_LABELS[category.kind]} {tt("· товаров:")}{" "}{category.productCount}
            </p>
            {category.missing.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {category.missing.map((l) => (
                  <MissingBadge key={l} locale={l} />
                ))}
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs font-medium" title={tt("Показывать плитку группы на главной странице")}>
            <Switch
              checked={category.showOnHome}
              onCheckedChange={async (value) => {
                const result = await setCategoryOnHome(category.id, value);
                if (!result.ok) toast.error(tt(result.error));
                else toast.success(tt(value ? "Группа показана на главной" : "Группа убрана с главной"));
                router.refresh();
              }}
            />
            {tt("На главной")}
          </label>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => toggle(category)}
              title={category.isActive ? tt("Скрыть с сайта") : tt("Показать на сайте")}
            >
              {category.isActive ? <EyeOff /> : <Eye />}
              <span className="hidden sm:inline">{category.isActive ? tt("Скрыть") : tt("Показать")}</span>
            </Button>
            <CategoryEditor
              category={category}
              labelSuggestions={labelSuggestions}
              trigger={
                <Button type="button" variant="outline" size="sm">
                  <Pencil /> {tt("Изменить")}
                </Button>
              }
            />
            {!category.isSystem && category.productCount === 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => remove(category)} title={tt("Удалить")}>
                <Trash2 className="text-destructive" />
              </Button>
            )}
          </div>
        </div>
      )}
    />
  );
}
