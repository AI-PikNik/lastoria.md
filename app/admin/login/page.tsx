import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getStaffUser } from "@/lib/auth-guard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";
import { getAdminT } from "@/lib/admin-i18n/server";

export default async function AdminLoginPage() {
  const tt = await getAdminT();
  // Вошедшего сотрудника — в админку. Если cookie есть, но сеанс истёк (срок,
  // «Завершить все сеансы», отключённая учётка) — показываем форму входа
  const [session, staff] = await Promise.all([auth(), getStaffUser()]);
  if (staff) redirect("/admin");
  const expired = !!session?.user;

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-primary">{tt("La Storia — Админка")}</CardTitle>
        </CardHeader>
        <CardContent>
          {expired && (
            <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900" role="status">
              {tt("Сеанс завершён — войдите снова.")}
            </p>
          )}
          <LoginForm />
        </CardContent>
      </Card>
    </div>
  );
}
