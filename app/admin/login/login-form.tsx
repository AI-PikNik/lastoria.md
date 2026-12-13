"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { loginAction, type LoginActionState } from "@/lib/actions/auth";
import { useAdminT } from "@/components/admin/admin-i18n";

const initialState: LoginActionState = {};

export function LoginForm() {
  const tt = useAdminT();
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div>
        <Label htmlFor="password">{tt("Пароль")}</Label>
        <Input id="password" name="password" type="password" required autoComplete="current-password" />
      </div>
      {state.error && <p className="text-sm text-destructive">{tt(state.error)}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? tt("Вход…") : tt("Войти")}
      </Button>
    </form>
  );
}
