"use client";

import * as React from "react";
import { Eye } from "lucide-react";
import { useAdminT } from "@/components/admin/admin-i18n";

/**
 * Режим «только просмотр»: выключает кнопки и поля раздела. Работают ссылки,
 * поиск и фильтры (GET-формы, role="search") и элементы с
 * data-view-ok (копировать ссылку, скачать QR). Сервер всё равно отклоняет
 * изменения без права «Изменение» — это лишь понятный интерфейс.
 */
const CONTROLS = "button, input, select, textarea";
// Формы поиска и фильтров — GET на адрес страницы (action="/admin/…"), они ничего не меняют
const ALLOWED = 'form[method="get" i], form[action^="/"]:not([method="post" i]), [role="search"], [data-view-ok]';

function lock(root: HTMLElement) {
  // Кнопки «Новый товар», «Новая ссылка»… — это ссылки на /new; создавать нельзя — прячем
  root.querySelectorAll<HTMLAnchorElement>('a[href$="/new"]').forEach((a) => {
    if (!a.closest("[data-view-ok]")) a.hidden = true;
  });
  root.querySelectorAll<HTMLElement>(CONTROLS).forEach((el) => {
    if (el.closest(ALLOWED)) return;
    if (el instanceof HTMLInputElement && el.type === "hidden") return;
    if (!(el as HTMLButtonElement).disabled) {
      (el as HTMLButtonElement).disabled = true;
      el.setAttribute("data-view-locked", "");
    }
  });
}

export function ReadOnlyArea({ children }: { children: React.ReactNode }) {
  const tt = useAdminT();
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const root = ref.current;
    if (!root) return;
    lock(root);
    // Содержимое может появиться позже (вкладки, подгрузка) — следим за изменениями
    const observer = new MutationObserver(() => lock(root));
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref}>
      <p className="mb-4 flex items-center gap-2 rounded-lg border border-border-strong bg-muted/60 px-3 py-2 text-sm" role="status">
        <Eye className="size-4 shrink-0" aria-hidden /> {tt("Только просмотр: менять данные в этом разделе вам не разрешено.")}
      </p>
      {children}
    </div>
  );
}
