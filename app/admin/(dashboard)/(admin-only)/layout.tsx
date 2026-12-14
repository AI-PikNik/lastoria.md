import type { ReactNode } from "react";
import { requireStaff } from "@/lib/auth-guard";

/**
 * Разделы управления. Доступ к каждому проверяет его layout (ModuleGate) по
 * правам сотрудника; «Очистка данных» — только администратор (в самой странице).
 */
export default async function AdminOnlyLayout({ children }: { children: ReactNode }) {
  await requireStaff();
  return <>{children}</>;
}
