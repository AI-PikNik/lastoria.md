import "server-only";

import { prisma } from "@/lib/prisma";
import { parseApprovalTypes, type StockPolicy } from "@/lib/stock-calc";

/** Кто отвечает за склад и какие операции требуют подтверждения */
export async function getStockPolicy(): Promise<StockPolicy> {
  const [users, settings] = await Promise.all([
    prisma.user.findMany({
      where: { stockResponsible: true, isActive: true, role: { in: ["ADMIN", "HALL_MANAGER"] } },
      select: { id: true },
    }),
    prisma.settings.findUnique({ where: { id: "main" }, select: { stockApprovalTypes: true } }),
  ]);
  return {
    responsibleIds: users.map((u) => u.id),
    approvalTypes: parseApprovalTypes(settings?.stockApprovalTypes ?? ["WRITE_OFF", "INVENTORY"]),
  };
}
