import type { ReactNode } from "react";
import { requireModule } from "@/lib/auth-guard";
import type { ModuleKey } from "@/lib/permissions";
import { ReadOnlyArea } from "@/components/admin/read-only-area";

/**
 * Обёртка раздела админки: без доступа — в первый доступный раздел,
 * с правом «Просмотр» — режим только просмотра.
 */
export async function ModuleGate({ module, children }: { module: ModuleKey; children: ReactNode }) {
  const user = await requireModule(module, "VIEW");
  return user.access[module] === "VIEW" && module !== "dashboard" && module !== "analytics" && module !== "export" && module !== "log" ? (
    <ReadOnlyArea>{children}</ReadOnlyArea>
  ) : (
    <>{children}</>
  );
}
