import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { Pencil } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatDateTime } from "@/lib/format";
import { REVENUE_STATUSES } from "@/lib/constants";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Клиенты" };

export default async function AdminCustomersPage() {
  await requireModule("customers");
  const tt = await getAdminT();
  const orders = await prisma.order.findMany({
    select: {
      phone: true,
      customerName: true,
      email: true,
      total: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const byPhone = new Map<
    string,
    { name: string; email: string | null; ordersCount: number; totalSpent: number; lastOrderAt: Date }
  >();

  for (const order of orders) {
    if (isPlaceholderPhone(order.phone)) continue; // обезличенные заказы и гости в зале без телефона
    const entry = byPhone.get(order.phone) ?? {
      name: order.customerName,
      email: order.email,
      ordersCount: 0,
      totalSpent: 0,
      lastOrderAt: order.createdAt,
    };
    entry.ordersCount += 1;
    if (REVENUE_STATUSES.includes(order.status)) {
      entry.totalSpent += Number(order.total);
    }
    if (order.createdAt > entry.lastOrderAt) entry.lastOrderAt = order.createdAt;
    byPhone.set(order.phone, entry);
  }

  const customers = Array.from(byPhone.entries())
    .map(([phone, data]) => ({ phone, ...data }))
    .sort((a, b) => b.lastOrderAt.getTime() - a.lastOrderAt.getTime());

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{tt("Клиенты")}</h1>
      <p className="text-sm text-muted-foreground">
        {tt("Список формируется автоматически из заказов (клиент = номер телефона). Нажмите на клиента, чтобы увидеть его заказы, исправить имя/телефон/email или удалить его персональные данные.")}
      </p>

      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tt("Имя")}</TableHead>
              <TableHead>{tt("Телефон")}</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="text-right">{tt("Заказов")}</TableHead>
              <TableHead className="text-right">{tt("Сумма покупок")}</TableHead>
              <TableHead>{tt("Последний заказ")}</TableHead>
              <TableHead className="text-right">{tt("Действия")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((c) => (
              <TableRow key={c.phone}>
                <TableCell className="font-medium">
                  <Link href={`/admin/customers/${encodeURIComponent(c.phone)}`} className="text-primary hover:underline">
                    {c.name}
                  </Link>
                </TableCell>
                <TableCell>{c.phone}</TableCell>
                <TableCell className="text-muted-foreground">{c.email ?? "—"}</TableCell>
                <TableCell className="text-right">{c.ordersCount}</TableCell>
                <TableCell className="text-right">{formatMoney(c.totalSpent, "admin")}</TableCell>
                <TableCell>{formatDateTime(c.lastOrderAt)}</TableCell>
                <TableCell className="text-right">
                  <Link
                    href={`/admin/customers/${encodeURIComponent(c.phone)}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Pencil aria-hidden="true" /> {tt("Открыть / изменить")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
