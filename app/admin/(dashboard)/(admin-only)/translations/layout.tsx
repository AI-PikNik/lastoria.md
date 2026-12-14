import type { ReactNode } from "react";
import { ModuleGate } from "@/components/admin/module-gate";

export default function Layout({ children }: { children: ReactNode }) {
  return <ModuleGate module="translations">{children}</ModuleGate>;
}
