import Link from "next/link";
import { signOutAction } from "@/lib/actions/auth";
import { CURRENT_RELEASE } from "@/lib/releases";
import { ROLE_LABELS, type StaffRole } from "@/lib/roles";
import { AdminAlerts } from "./admin-alerts";
import { Button } from "@/components/ui/button";

export function AdminTopbar({ name, email, role }: { name: string; email: string; role: StaffRole }) {
  return (
    <header className="flex h-14 items-center gap-2 border-b border-border bg-card px-4 md:gap-3 md:px-6">
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
        {name} · {email} ·{" "}
        <span className="font-medium text-foreground">{ROLE_LABELS[role]}</span>
      </span>
      <Link href="/admin/version" className="shrink-0 text-xs text-muted-foreground hover:text-foreground lg:hidden">
        ver: {CURRENT_RELEASE.version}
      </Link>
      <AdminAlerts />
      <form action={signOutAction}>
        <Button type="submit" variant="outline" size="sm">
          Выйти
        </Button>
      </form>
    </header>
  );
}
