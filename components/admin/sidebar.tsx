"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BellRing,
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
  Percent,
  Pizza,
  QrCode,
  Settings,
  Store,
  Tags,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CURRENT_RELEASE } from "@/lib/releases";
import { canManage, isSuperAdmin, type StaffRole } from "@/lib/roles";

type Role = StaffRole;

/** staff: true — пункт виден и оператору; superAdmin: true — только администратору; остальное — администратору и менеджеру зала */
const NAV = [
  { href: "/admin", label: "Дашборд", icon: LayoutDashboard, exact: true, staff: true },
  { href: "/admin/orders", label: "Заказы", icon: ClipboardList, staff: true },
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
  { href: "/admin/profile", label: "Мои уведомления", icon: BellRing, staff: true },
];

function navFor(role: Role) {
  return NAV.filter((item) => (item.superAdmin ? isSuperAdmin(role) : item.staff || canManage(role)));
}

function useActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
}

export function AdminSidebar({ role }: { role: Role }) {
  const isActive = useActive();
  return (
    <nav className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-card p-3 lg:flex">
      <Link href="/admin" className="mb-3 px-2 font-display text-xl font-bold italic text-primary">
        La Storia
        <span className="block font-sans text-xs font-normal not-italic text-muted-foreground">админ-панель</span>
      </Link>
      {navFor(role).map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
              isActive(item.href, item.exact) ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-secondary"
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
      <a
        href="/"
        target="_blank"
        className="mt-auto flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
      >
        <ExternalLink className="size-4" /> Открыть сайт
      </a>
      <Link
        href="/admin/version"
        className="rounded-md px-3 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
        title="Что нового в этой версии"
      >
        ver: {CURRENT_RELEASE.version}
      </Link>
    </nav>
  );
}

/** Навигация админки на телефоне/планшете — горизонтальная лента */
export function AdminMobileNav({ role }: { role: Role }) {
  const isActive = useActive();
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto border-b border-border bg-card px-3 py-2 lg:hidden">
      {navFor(role).map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            "whitespace-nowrap rounded-full px-3 py-1.5 text-sm",
            isActive(item.href, item.exact) ? "bg-primary text-primary-foreground" : "bg-secondary"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
