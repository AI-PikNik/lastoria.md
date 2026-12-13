import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-guard";
import { telegramConfigured } from "@/lib/telegram";
import { canManage } from "@/lib/roles";
import { StaffNotifyForm } from "@/components/admin/staff-notify-form";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Мои уведомления" };

export default async function ProfilePage() {
  const tt = await getAdminT();
  const me = await requireStaff();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Мои уведомления")}</h1>
        <p className="text-sm text-muted-foreground">
          {user.name} · {user.email}{tt(". Сообщения о заказах в ваш Telegram и на e-mail — независимо от общего чата.")}
        </p>
      </div>
      <StaffNotifyForm
        // После привязки через бота («Обновить») форма перечитывает данные
        key={user.updatedAt.toISOString()}
        userId={null}
        telegramReady={telegramConfigured()}
        stockAlerts={canManage(me.role)}
        initial={{
          telegramChatId: user.telegramChatId ?? "",
          notifyEmail: user.notifyEmail ?? "",
          notifyNewOrders: user.notifyNewOrders,
          notifyCancelled: user.notifyCancelled,
          notifyLowStock: user.notifyLowStock,
        }}
      />
    </div>
  );
}
