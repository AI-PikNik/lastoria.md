"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { StaffNotifyForm, type StaffNotifyValues } from "./staff-notify-form";
import { createUser, deleteUser, setStockResponsible, updateUser } from "@/lib/actions/users";
import { formatDateTime } from "@/lib/format";
import { ROLE_HINTS, ROLE_LABELS, assignableRoles, canManage, canManageStaff, isSuperAdmin, type StaffRole } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { askConfirm } from "@/components/admin/confirm-dialog";

type Role = StaffRole;

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  notify: StaffNotifyValues;
  stockResponsible: boolean;
}

export function UsersManager({
  users,
  currentUserId,
  currentRole,
  telegramReady,
}: {
  users: StaffRow[];
  currentUserId: string;
  currentRole: Role;
  telegramReady: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<StaffRow | "new" | null>(null);
  const [notifyFor, setNotifyFor] = React.useState<StaffRow | null>(null);

  const remove = async (user: StaffRow) => {
    if (!(await askConfirm(`Удалить сотрудника ${user.name} (${user.email})?`))) return;
    const result = await deleteUser(user.id);
    if (!result.ok) toast.error(result.error);
    else toast.success("Сотрудник удалён");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing("new")}>
        <Plus /> Добавить сотрудника
      </Button>

      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-48 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {user.name}
                {user.id === currentUserId && <Badge variant="secondary">это вы</Badge>}
                <Badge variant={user.role === "ADMIN" ? "default" : user.role === "HALL_MANAGER" ? "secondary" : "outline"}>{ROLE_LABELS[user.role]}</Badge>
                {!user.isActive && <Badge variant="warning">отключён</Badge>}
                {user.stockResponsible && <Badge variant="success">отвечает за склад</Badge>}
              </p>
              <p className="text-xs text-muted-foreground">
                {user.email} · последний вход: {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "ещё не входил"}
              </p>
              <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                {user.notify.telegramChatId && <Badge variant="outline">Telegram</Badge>}
                {user.notify.notifyEmail && <Badge variant="outline">e-mail</Badge>}
                {user.notify.notifyNewOrders && <Badge variant="outline">новые заказы</Badge>}
                {user.notify.notifyCancelled && <Badge variant="outline">отмены</Badge>}
                {user.notify.notifyLowStock && canManage(user.role) && <Badge variant="outline">закупка</Badge>}
              </p>
            </div>
            {!canManageStaff(currentRole, user.role) && user.id !== currentUserId ? (
              <span className="text-xs text-muted-foreground">меняет только администратор</span>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setNotifyFor(user)}>
                  <BellRing /> Уведомления
                </Button>
                <Button variant="outline" size="sm" onClick={() => setEditing(user)}>
                  <Pencil /> Изменить
                </Button>
              </>
            )}
            {isSuperAdmin(currentRole) && canManage(user.role) && (
              <label className="flex items-center gap-2 text-xs" title="Проводит списания и инвентаризацию сам и подтверждает заявки остальных">
                <Switch
                  checked={user.stockResponsible}
                  onCheckedChange={async (on) => {
                    const result = await setStockResponsible(user.id, on);
                    if (!result.ok) toast.error(result.error);
                    else toast.success(on ? `${user.name} отвечает за склад` : `${user.name} больше не отвечает за склад`);
                    router.refresh();
                  }}
                  aria-label={`${user.name}: ответственный за склад`}
                />
                Склад
              </label>
            )}
            {user.id !== currentUserId && canManageStaff(currentRole, user.role) && (
              <Button variant="ghost" size="sm" onClick={() => remove(user)} title="Удалить">
                <Trash2 className="text-destructive" />
              </Button>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={notifyFor !== null} onOpenChange={(open) => !open && setNotifyFor(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          {notifyFor && (
            <>
              <DialogHeader>
                <DialogTitle>Уведомления: {notifyFor.name}</DialogTitle>
              </DialogHeader>
              <StaffNotifyForm
                userId={notifyFor.id}
                initial={notifyFor.notify}
                telegramReady={telegramReady}
                stockAlerts={canManage(notifyFor.role)}
                onSaved={() => setNotifyFor(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg">
          {editing && (
            <UserForm
              user={editing === "new" ? null : editing}
              isSelf={editing !== "new" && editing.id === currentUserId}
              roles={assignableRoles(currentRole)}
              onDone={() => {
                setEditing(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UserForm({ user, isSelf, roles, onDone }: { user: StaffRow | null; isSelf: boolean; roles: Role[]; onDone: () => void }) {
  const [name, setName] = React.useState(user?.name ?? "");
  const [email, setEmail] = React.useState(user?.email ?? "");
  const [role, setRole] = React.useState<Role>(user?.role ?? "MANAGER");
  const [isActive, setIsActive] = React.useState(user?.isActive ?? true);
  const [password, setPassword] = React.useState("");
  const [passwordConfirm, setPasswordConfirm] = React.useState("");
  const mismatch = passwordConfirm !== "" && password !== passwordConfirm;
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password && password !== passwordConfirm) {
      setErrors({ passwordConfirm: "Пароли не совпадают" });
      toast.error("Пароли не совпадают");
      return;
    }
    setPending(true);
    const result = user
      ? await updateUser(user.id, { name, email, role, isActive, password, passwordConfirm })
      : await createUser({ name, email, role, password, passwordConfirm });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(result.error ?? Object.values(result.fieldErrors ?? {})[0] ?? "Ошибка");
      return;
    }
    toast.success(user ? "Сохранено" : "Сотрудник добавлен");
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{user ? "Сотрудник" : "Новый сотрудник"}</DialogTitle>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        Имя
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
        {errors.name && <span className="block text-xs text-destructive">{errors.name}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        Email (логин для входа)
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {errors.email && <span className="block text-xs text-destructive">{errors.email}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        Роль
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
          {/* Своя роль видна всегда, даже если назначать её нельзя */}
          {[...new Set([...roles, role])].map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]} — {ROLE_HINTS[r]}
            </option>
          ))}
        </NativeSelect>
        {errors.role && <span className="block text-xs text-destructive">{errors.role}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        <span className="flex items-center gap-1">
          <KeyRound className="size-4" /> {user ? "Новый пароль (пусто — не менять)" : "Пароль"}
        </span>
        <Input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={user ? undefined : 8}
          required={!user}
          placeholder="минимум 8 символов"
        />
        {errors.password && <span className="block text-xs text-destructive">{errors.password}</span>}
      </label>
      {(!user || password !== "") && (
        <label className="block space-y-1 text-sm font-medium">
          Повторите пароль
          <Input
            type="password"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(e) => setPasswordConfirm(e.target.value)}
            required={!user || password !== ""}
            aria-invalid={mismatch || !!errors.passwordConfirm}
          />
          {(mismatch || errors.passwordConfirm) && (
            <span className="block text-xs text-destructive">{mismatch ? "Пароли не совпадают" : errors.passwordConfirm}</span>
          )}
        </label>
      )}
      {user && (
        <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="font-medium">Может входить в админку</span>
            <span className="block text-xs text-muted-foreground">Отключите вместо удаления, если сотрудник временно не работает</span>
          </span>
          <Switch checked={isActive} onCheckedChange={setIsActive} disabled={isSelf} />
        </label>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Сохранение…" : "Сохранить"}
        </Button>
      </div>
    </form>
  );
}
