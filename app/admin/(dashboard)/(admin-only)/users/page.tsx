import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { UsersManager } from "@/components/admin/users-manager";
import { telegramConfigured } from "@/lib/telegram";
import { ROLE_ORDER } from "@/lib/roles";
import { getAdminT } from "@/lib/admin-i18n/server";
import { accessOf, getRoleDefaults } from "@/lib/auth-guard";
import { chisinauDayStart } from "@/lib/audit-labels";
import { chisinauToday } from "@/lib/promo-link";
import { isOnline, isSessionPolicy, parseOverrides } from "@/lib/permissions";
import { isSuperAdmin } from "@/lib/roles";
import { RolePermissionsForm } from "@/components/admin/staff-access";
import { pickLocalized } from "@/lib/i18n/translate";

export const metadata = { title: "Сотрудники" };

export default async function AdminUsersPage() {
  const tt = await getAdminT();
  const me = await requireModule("users");
  const rows = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      telegramChatId: true,
      notifyEmail: true,
      notifyNewOrders: true,
      notifyCancelled: true,
      notifyLowStock: true,
      stockResponsible: true,
      lastSeenAt: true,
      sessionPolicy: true,
      permissions: true,
      locationId: true,
    },
  });
  const dayStart = chisinauDayStart(chisinauToday()) ?? new Date();
  const [roleDefaults, today, lastActions, locationRows] = await Promise.all([
    getRoleDefaults(),
    prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { not: null }, createdAt: { gte: dayStart } }, _count: { _all: true } }),
    // Последнее действие — без записей о входе
    prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { not: null }, action: { notIn: ["login", "login_failed"] } }, _max: { createdAt: true } }),
    prisma.location.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, address: true } }),
  ]);
  const stockAccess = new Map(await Promise.all(rows.map(async (u) => [u.id, (await accessOf(u, roleDefaults)).stock] as const)));

  // От старшей роли к младшей (порядок значений enum в базе другой)
  const users = rows.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Сотрудники")}</h1>
        <p className="text-sm text-muted-foreground">
          <strong>{tt("Администратор")}</strong> {tt("— полный доступ, очистка данных и учётки других администраторов.")}{" "}
          <strong>{tt("Менеджер зала")}</strong> {tt("— всё остальное: каталог, цены, склад, промо, настройки, сотрудники (кроме администраторов).")}{" "}<strong>{tt("Оператор")}</strong> {tt("— дашборд и заказы; склад ему недоступен, расход списывается автоматически по рецептам. Переключатель")}{" "}<strong>{tt("«Склад»")}</strong> {tt("(назначает администратор) — ответственный за складской учёт: списания и инвентаризацию остальных он подтверждает.")}
        </p>
      </div>
      <UsersManager
        currentUserId={me.id}
        currentRole={me.role}
        telegramReady={telegramConfigured()}
        roleDefaults={roleDefaults}
        locations={locationRows.map((l) => ({ id: l.id, name: pickLocalized(l.name, "ru") || l.address || l.id }))}
        users={users.map(({ telegramChatId, notifyEmail, notifyNewOrders, notifyCancelled, notifyLowStock, lastSeenAt, sessionPolicy, permissions, locationId, ...u }) => ({
          ...u,
          locationId: locationId ?? "",
          lastSeenAt: lastSeenAt?.toISOString() ?? null,
          online: isOnline(lastSeenAt),
          actionsToday: today.find((t) => t.userId === u.id)?._count._all ?? 0,
          lastActionAt: lastActions.find((t) => t.userId === u.id)?._max.createdAt?.toISOString() ?? null,
          sessionPolicy: isSessionPolicy(sessionPolicy) ? sessionPolicy : "D30",
          permissions: parseOverrides(permissions),
          stockAccess: stockAccess.get(u.id) ?? "NONE",
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
          createdAt: u.createdAt.toISOString(),
          notify: {
            telegramChatId: telegramChatId ?? "",
            notifyEmail: notifyEmail ?? "",
            notifyNewOrders,
            notifyCancelled,
            notifyLowStock,
          },
        }))}
      />
      {isSuperAdmin(me.role) && <RolePermissionsForm roleDefaults={roleDefaults} />}
    </div>
  );
}
