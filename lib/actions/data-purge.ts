"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { isLimited, recordFailure, resetLimit } from "@/lib/rate-limit";
import { flattenZodError, purgeSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";

const MAX_PASSWORD_TRIES = 5;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * Очистка данных — только администратор, с паролем и словом-подтверждением.
 * - orders: удаляются все заказы (с позициями и историей) и журнал отправленных
 *   уведомлений; клиенты исчезают вместе с заказами. Остатки на складе не
 *   меняются, движения склада остаются (без ссылки на заказ).
 * - customers (если заказы не удаляются): из завершённых и отменённых заказов
 *   стираются имя, телефон, e-mail, адрес и комментарий; суммы остаются для
 *   аналитики. Незавершённые заказы не трогаются — их ещё нужно доставить.
 * - staff: удаляются все сотрудники, кроме администраторов.
 */
export async function purgeData(raw: unknown): Promise<ActionResult & { summary?: string }> {
  const me = await requireSuperAdmin();
  const parsed = purgeSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = flattenZodError(parsed.error);
    return { ok: false, error: fieldErrors.form ?? "Проверьте поля", fieldErrors };
  }
  const d = parsed.data;

  const key = `purge:${me.id}`;
  if (isLimited(key, MAX_PASSWORD_TRIES)) return { ok: false, error: "Слишком много неверных паролей. Подождите 15 минут." };
  const user = await prisma.user.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
  if (!user || !(await bcrypt.compare(d.password, user.passwordHash))) {
    recordFailure(key, WINDOW_MS);
    return { ok: false, fieldErrors: { password: "Неверный пароль" }, error: "Неверный пароль" };
  }
  resetLimit(key);

  const done: string[] = [];
  try {
    await prisma.$transaction(
      async (tx) => {
        if (d.orders) {
          await tx.stockMovement.updateMany({ where: { orderId: { not: null } }, data: { orderId: null } });
          const orders = await tx.order.deleteMany({});
          const logs = await tx.notificationLog.deleteMany({});
          done.push(`заказы: ${orders.count} (вместе с клиентами), журнал уведомлений: ${logs.count}`);
        } else if (d.customers) {
          // Своя заглушка телефона у каждого заказа — чтобы обезличенные не склеивались в одного «клиента»
          const count = await tx.$executeRaw`
            UPDATE "orders" SET
              "customerName" = 'Клиент удалён',
              "phone" = 'deleted-' || right("id", 8),
              "email" = NULL, "comment" = NULL, "address" = NULL,
              "addressStreet" = NULL, "addressHouse" = NULL, "addressApartment" = NULL,
              "addressEntrance" = NULL, "addressFloor" = NULL, "addressIntercom" = NULL
            WHERE "status" IN ('COMPLETED', 'CANCELLED') AND "phone" NOT LIKE 'deleted-%'`;
          const active = await tx.order.count({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } } });
          const logs = await tx.notificationLog.deleteMany({});
          done.push(`обезличено заказов: ${count}${active ? ` (незавершённые не тронуты: ${active})` : ""}, журнал уведомлений: ${logs.count}`);
        }
        if (d.staff) {
          const staff = await tx.user.deleteMany({ where: { role: { not: "ADMIN" } } });
          done.push(`сотрудники (кроме администраторов): ${staff.count}`);
        }
      },
      { maxWait: 10_000, timeout: 120_000 }
    );
  } catch (error) {
    console.error("[purge] failed:", error);
    const message = error instanceof Error ? error.message.split("\n").filter(Boolean).pop() : String(error);
    return { ok: false, error: `Очистка не выполнена, данные не изменены: ${message ?? "ошибка базы данных"}` };
  }

  const summary = `Очистка данных — ${done.join("; ")}`;
  await audit(me, { section: "settings", action: "purge", summary });
  revalidatePath("/admin", "layout");
  return { ok: true, summary };
}
