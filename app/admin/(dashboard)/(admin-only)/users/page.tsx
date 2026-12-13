import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { UsersManager } from "@/components/admin/users-manager";
import { telegramConfigured } from "@/lib/telegram";
import { ROLE_ORDER } from "@/lib/roles";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Сотрудники" };

export default async function AdminUsersPage() {
  const tt = await getAdminT();
  const me = await requireAdmin();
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
    },
  });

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
        users={users.map(({ telegramChatId, notifyEmail, notifyNewOrders, notifyCancelled, notifyLowStock, ...u }) => ({
          ...u,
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
    </div>
  );
}
