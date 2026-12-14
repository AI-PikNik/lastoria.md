"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BellRing,
  BookOpen,
  ClipboardList,
  Eraser,
  ExternalLink,
  Image as ImageIcon,
  FileText,
  FileSpreadsheet,
  History,
  CircleHelp,
  Languages,
  LayoutDashboard,
  UserCog,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Pizza,
  QrCode,
  Settings,
  Sparkles,
  Store,
  Tags,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CURRENT_RELEASE } from "@/lib/releases";
import { isSuperAdmin, type StaffRole } from "@/lib/roles";
import { moduleForPath, type AccessMap } from "@/lib/permissions";
import { useAdminT } from "@/components/admin/admin-i18n";

type Role = StaffRole;

/**
 * Пункты меню. Видимость — по правам сотрудника на раздел (см. lib/permissions.ts);
 * superAdmin — только администратору; always — всем (профиль, руководство).
 */
const NAV = [
  { href: "/admin", label: "Дашборд", icon: LayoutDashboard, exact: true },
  { href: "/admin/orders", label: "Заказы", icon: ClipboardList },
  { href: "/admin/products", label: "Товары", icon: Pizza },
  { href: "/admin/stock", label: "Склад", icon: Warehouse },
  { href: "/admin/categories", label: "Группы товаров", icon: Tags },
  { href: "/admin/promos", label: "Промо и скидки", icon: Percent },
  { href: "/admin/links", label: "Ссылки и QR", icon: QrCode },
  { href: "/admin/delivery", label: "Доставка", icon: Truck },
  { href: "/admin/pages", label: "Тексты страниц", icon: FileText },
  { href: "/admin/faq", label: "Вопросы и ответы", icon: CircleHelp },
  { href: "/admin/locations", label: "Заведения", icon: Store },
  { href: "/admin/translations", label: "Переводы", icon: Languages },
  { href: "/admin/analytics", label: "Аналитика", icon: BarChart3 },
  { href: "/admin/export", label: "Выгрузка в 1С", icon: FileSpreadsheet },
  { href: "/admin/customers", label: "Клиенты", icon: Users },
  { href: "/admin/media", label: "Медиатека", icon: ImageIcon },
  { href: "/admin/users", label: "Сотрудники", icon: UserCog },
  { href: "/admin/log", label: "Журнал действий", icon: History },
  { href: "/admin/data", label: "Очистка данных", icon: Eraser, superAdmin: true },
  { href: "/admin/settings", label: "Настройки", icon: Settings },
  { href: "/admin/appearance", label: "Оформление", icon: Sparkles },
  { href: "/admin/profile", label: "Мои уведомления", icon: BellRing, always: true },
  { href: "/admin/guide", label: "Руководство", icon: BookOpen, always: true },
];

function navFor(role: Role, access: AccessMap) {
  return NAV.filter((item) => {
    if (item.superAdmin) return isSuperAdmin(role);
    if (item.always) return true;
    const key = moduleForPath(item.href);
    return key ? access[key] !== "NONE" : true;
  });
}

function useActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
}

type SidebarMode = "auto" | "open" | "closed";
const SIDEBAR_KEY = "lastoria:admin-sidebar";

/**
 * Боковое меню. На планшете (768–1279 px) по умолчанию свёрнуто до иконок —
 * больше места под таблицы и формы; на широком экране развёрнуто. Кнопка
 * вверху меню закрепляет выбор (запоминается в браузере).
 */
export function AdminSidebar({ role, access }: { role: Role; access: AccessMap }) {
  const tt = useAdminT();
  const isActive = useActive();
  const [mode, setMode] = React.useState<SidebarMode>("auto");

  React.useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = window.localStorage.getItem(SIDEBAR_KEY);
        if (saved === "open" || saved === "closed") setMode(saved);
      } catch {
        // localStorage недоступен — остаётся «авто»
      }
    });
  }, []);

  const toggle = () => {
    // Что видно сейчас: в «авто» на экране уже 1280+ меню развёрнуто
    const expandedNow = mode === "open" || (mode === "auto" && window.matchMedia("(min-width: 1280px)").matches);
    const next: SidebarMode = expandedNow ? "closed" : "open";
    setMode(next);
    try {
      window.localStorage.setItem(SIDEBAR_KEY, next);
    } catch {
      // не страшно — выбор действует до перезагрузки
    }
  };

  // Видимость подписей: «авто» — только на 1280+, иначе по выбору
  const label = mode === "auto" ? "hidden xl:inline" : mode === "open" ? "inline" : "hidden";
  const width = mode === "auto" ? "w-14 xl:w-56" : mode === "open" ? "w-56" : "w-14";
  const ToggleIcon = mode === "open" ? PanelLeftClose : mode === "closed" ? PanelLeftOpen : null;

  return (
    <nav
      className={cn("no-scrollbar sticky top-0 hidden h-screen shrink-0 flex-col gap-0.5 overflow-y-auto overflow-x-hidden border-r border-border bg-card p-2 transition-[width] duration-200 md:flex", width)}
      aria-label={tt("Разделы админки")}
    >
      <div className="mb-3 flex items-center justify-between gap-1">
        <Link href="/admin" className={cn("px-2 font-display text-xl font-bold italic text-primary", label)}>
          La Storia
          <span className="block font-sans text-xs font-normal not-italic text-muted-foreground">{tt("админ-панель")}</span>
        </Link>
        <button
          type="button"
          onClick={toggle}
          className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          title={tt("Свернуть / развернуть меню")}
          aria-label={tt("Свернуть или развернуть меню")}
        >
          {ToggleIcon ? (
            <ToggleIcon className="size-5" />
          ) : (
            <>
              <PanelLeftOpen className="size-5 xl:hidden" />
              <PanelLeftClose className="hidden size-5 xl:block" />
            </>
          )}
        </button>
      </div>
      {navFor(role, access).map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            title={tt(item.label)}
            className={cn(
              "flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
              isActive(item.href, item.exact) ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-secondary"
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className={cn("truncate", label)}>{tt(item.label)}</span>
          </Link>
        );
      })}
      <a
        href="/"
        target="_blank"
        title={tt("Открыть сайт")}
        className="mt-auto flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
      >
        <ExternalLink className="size-4 shrink-0" /> <span className={label}>{tt("Открыть сайт")}</span>
      </a>
      <Link
        href="/admin/version"
        className="rounded-md px-3 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
        title={tt("Что нового в этой версии")}
      >
        <span className={label}>ver: </span>
        {CURRENT_RELEASE.version}
      </Link>
    </nav>
  );
}

/** Навигация админки на телефоне — горизонтальная лента (с 768 px — боковое меню) */
export function AdminMobileNav({ role, access }: { role: Role; access: AccessMap }) {
  const isActive = useActive();
  const tt = useAdminT();
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto border-b border-border bg-card px-3 py-2 md:hidden">
      {navFor(role, access).map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            "whitespace-nowrap rounded-full px-3 py-1.5 text-sm",
            isActive(item.href, item.exact) ? "bg-primary text-primary-foreground" : "bg-secondary"
          )}
        >
          {tt(item.label)}
        </Link>
      ))}
    </nav>
  );
}
