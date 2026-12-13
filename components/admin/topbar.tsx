import Link from "next/link";
import { signOutAction } from "@/lib/actions/auth";
import { CURRENT_RELEASE } from "@/lib/releases";
import { ROLE_LABELS, type StaffRole } from "@/lib/roles";
import { AdminAlerts } from "./admin-alerts";
import { GuideHelpLink } from "./guide-help-link";
import { AdminLocaleSwitch } from "./admin-locale-switch";
import { Button } from "@/components/ui/button";
import { getAdminT } from "@/lib/admin-i18n/server";

export async function AdminTopbar({ name, email, role }: { name: string; email: string; role: StaffRole }) {
  const tt = await getAdminT();
  return (
    <header className="flex h-14 items-center gap-2 border-b border-border bg-card px-4 md:gap-3 md:px-6">
      {/* На телефоне в шапке только кнопки — имя и роль не помещаются */}
      <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground sm:block">
        {name} · {email} ·{" "}
        <span className="font-medium text-foreground">{tt(ROLE_LABELS[role])}</span>
      </span>
      <Link href="/admin/version" className="mr-auto shrink-0 text-xs text-muted-foreground hover:text-foreground sm:mr-0 md:hidden">
        ver: {CURRENT_RELEASE.version}
      </Link>
      <GuideHelpLink />
      <AdminLocaleSwitch />
      <AdminAlerts />
      <form action={signOutAction}>
        <Button type="submit" variant="outline" size="sm">
          {tt("Выйти")}
        </Button>
      </form>
    </header>
  );
}
