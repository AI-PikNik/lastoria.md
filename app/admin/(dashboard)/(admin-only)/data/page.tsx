import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth-guard";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { PurgeForm } from "@/components/admin/purge-form";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Очистка данных" };

export default async function DataPurgePage() {
  const tt = await getAdminT();
  await requireSuperAdmin();
  const [orders, active, phones, staff] = await Promise.all([
    prisma.order.count(),
    prisma.order.count({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
    prisma.order.findMany({ distinct: ["phone"], select: { phone: true } }),
    prisma.user.count({ where: { role: { not: "ADMIN" } } }),
  ]);
  const customers = phones.filter((p) => !isPlaceholderPhone(p.phone)).length;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Очистка данных")}</h1>
        <p className="text-sm text-muted-foreground">
          {tt("Полное удаление истории заказов, данных клиентов или сотрудников — например, перед запуском сайта после тестовых заказов. Доступно только администратору.")}{" "}<strong>{tt("Отменить удаление нельзя")}</strong> {tt("— при необходимости сначала сделайте резервную копию базы (aaPanel → Databases → Backup).")}
        </p>
      </div>
      <PurgeForm stats={{ orders, active, customers, staff }} />
    </div>
  );
}
