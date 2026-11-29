import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { UsersManager } from "@/components/admin/users-manager";
import { telegramConfigured } from "@/lib/telegram";

export const metadata = { title: "Сотрудники" };

export default async function AdminUsersPage() {
  const me = await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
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
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold">Сотрудники</h1>
        <p className="text-sm text-muted-foreground">
          <strong>Администратор</strong> — полный доступ. <strong>Оператор</strong> — только дашборд и заказы:
          видит новые заказы, меняет статусы и редактирует состав заказа; каталог, цены, настройки ему недоступны.
        </p>
      </div>
      <UsersManager
        currentUserId={me.id}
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
