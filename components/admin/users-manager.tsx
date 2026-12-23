"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, History, KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { UserAccessForm, type RoleDefaults } from "./staff-access";
import { SESSION_LABELS, type AccessOverrides, type SessionPolicy } from "@/lib/permissions";
import { StaffNotifyForm, type StaffNotifyValues } from "./staff-notify-form";
import { createUser, deleteUser, setStockResponsible, setUserLocation, updateUser } from "@/lib/actions/users";
import { formatDateTime } from "@/lib/format";
import { ROLE_HINTS, ROLE_LABELS, assignableRoles, canManageStaff, isSuperAdmin, type StaffRole } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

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
  /** Активность: последний запрос в админке, «в сети», действия сегодня, последнее действие */
  lastSeenAt: string | null;
  online: boolean;
  actionsToday: number;
  lastActionAt: string | null;
  sessionPolicy: SessionPolicy;
  permissions: AccessOverrides;
  /** Склад виден / можно менять — для уведомлений «Пора закупить» и ответственного */
  stockAccess: "NONE" | "VIEW" | "EDIT";
  /** Заведение сотрудника (пусто — не выбрано) */
  locationId: string;
}

export function UsersManager({
  users,
  currentUserId,
  currentRole,
  telegramReady,
  roleDefaults,
  locations = [],
}: {
  /** Заведения: выбор виден, если их больше одного */
  locations?: { id: string; name: string }[];
  users: StaffRow[];
  currentUserId: string;
  currentRole: Role;
  telegramReady: boolean;
  roleDefaults: RoleDefaults;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [editing, setEditing] = React.useState<StaffRow | "new" | null>(null);
  const [notifyFor, setNotifyFor] = React.useState<StaffRow | null>(null);
  const [accessFor, setAccessFor] = React.useState<StaffRow | null>(null);

  const remove = async (user: StaffRow) => {
    if (!(await askConfirm(tt("Удалить сотрудника {0} ({1})?", { 0: user.name, 1: user.email })))) return;
    const result = await deleteUser(user.id);
    if (!result.ok) toast.error(tt(result.error));
    else toast.success(tt("Сотрудник удалён"));
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing("new")}>
        <Plus /> {tt("Добавить сотрудника")}
      </Button>

      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-48 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {user.name}
                {user.id === currentUserId && <Badge variant="secondary">{tt("это вы")}</Badge>}
                <Badge variant={user.role === "ADMIN" ? "default" : user.role === "HALL_MANAGER" ? "secondary" : "outline"}>{tt(ROLE_LABELS[user.role])}</Badge>
                {!user.isActive && <Badge variant="warning">{tt("отключён")}</Badge>}
                {user.stockResponsible && <Badge variant="success">{tt("отвечает за склад")}</Badge>}
              </p>
              <p className="text-xs text-muted-foreground">
                {user.email} {tt("· последний вход:")}{" "}{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : tt("ещё не входил")}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {user.online ? (
                  <span className="inline-flex items-center gap-1 font-medium text-success">
                    <span className="size-2 rounded-full bg-success" aria-hidden /> {tt("в сети")}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {tt("был в админке:")}{" "}{user.lastSeenAt ? formatDateTime(user.lastSeenAt) : "—"}
                  </span>
                )}
                <span className="text-muted-foreground">
                  {tt("· действий сегодня:")}{" "}<b className="text-foreground">{user.actionsToday}</b>
                </span>
                {user.lastActionAt && (
                  <span className="text-muted-foreground">
                    {tt("· последнее действие:")}{" "}{formatDateTime(user.lastActionAt)}
                  </span>
                )}
                <Link href={`/admin/log?user=${user.id}`} className="inline-flex items-center gap-0.5 text-primary hover:underline">
                  <History className="size-3" aria-hidden /> {tt("журнал")}
                </Link>
                <span className="text-muted-foreground">
                  {tt("· сеанс:")}{" "}{tt(SESSION_LABELS[user.sessionPolicy]).toLowerCase()}
                </span>
                {Object.keys(user.permissions).length > 0 && <Badge variant="outline">{tt("личные права")}</Badge>}
              </p>
              <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                {user.notify.telegramChatId && <Badge variant="outline">Telegram</Badge>}
                {user.notify.notifyEmail && <Badge variant="outline">e-mail</Badge>}
                {user.notify.notifyNewOrders && <Badge variant="outline">{tt("новые заказы")}</Badge>}
                {user.notify.notifyCancelled && <Badge variant="outline">{tt("отмены")}</Badge>}
                {user.notify.notifyLowStock && user.stockAccess !== "NONE" && <Badge variant="outline">{tt("закупка")}</Badge>}
              </p>
            </div>
            {!canManageStaff(currentRole, user.role) && user.id !== currentUserId ? (
              <span className="text-xs text-muted-foreground">{tt("меняет только администратор")}</span>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setNotifyFor(user)}>
                  <BellRing /> {tt("Уведомления")}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setEditing(user)}>
                  <Pencil /> {tt("Изменить")}
                </Button>
              </>
            )}
            {locations.length > 1 && (canManageStaff(currentRole, user.role) || user.id === currentUserId) && (
              <NativeSelect
                aria-label={tt("Заведение")}
                title={tt("Заведение: подставляется в «Новый заказ» и открывает склад этого заведения")}
                className="h-8 w-auto max-w-48 text-xs"
                value={user.locationId}
                onChange={async (e) => {
                  const result = await setUserLocation(user.id, e.target.value);
                  if (!result.ok) toast.error(tt(result.error));
                  else toast.success(tt("Заведение сохранено"));
                  router.refresh();
                }}
              >
                <option value="">{tt("— заведение не выбрано —")}</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </NativeSelect>
            )}
            {isSuperAdmin(currentRole) && (
              <Button variant="outline" size="sm" onClick={() => setAccessFor(user)}>
                <ShieldCheck /> {tt("Доступ")}
              </Button>
            )}
            {isSuperAdmin(currentRole) && user.stockAccess === "EDIT" && (
              <label className="flex items-center gap-2 text-xs" title={tt("Проводит списания и инвентаризацию сам и подтверждает заявки остальных")}>
                <Switch
                  checked={user.stockResponsible}
                  onCheckedChange={async (on) => {
                    const result = await setStockResponsible(user.id, on);
                    if (!result.ok) toast.error(tt(result.error));
                    else toast.success(tt(on ? `${user.name} отвечает за склад` : `${user.name} больше не отвечает за склад`));
                    router.refresh();
                  }}
                  aria-label={tt("{0}: ответственный за склад", { 0: user.name })}
                />
                {tt("Склад")}
              </label>
            )}
            {user.id !== currentUserId && canManageStaff(currentRole, user.role) && (
              <Button variant="ghost" size="sm" onClick={() => remove(user)} title={tt("Удалить")}>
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
                <DialogTitle>{tt("Уведомления:")}{" "}{notifyFor.name}</DialogTitle>
              </DialogHeader>
              <StaffNotifyForm
                userId={notifyFor.id}
                initial={notifyFor.notify}
                telegramReady={telegramReady}
                stockAlerts={notifyFor.stockAccess !== "NONE"}
                onSaved={() => setNotifyFor(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={accessFor !== null} onOpenChange={(open) => !open && setAccessFor(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          {accessFor && (
            <UserAccessForm
              user={accessFor}
              roleDefaults={roleDefaults}
              onDone={() => {
                setAccessFor(null);
                router.refresh();
              }}
            />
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
  const tt = useAdminT();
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
      toast.error(tt("Пароли не совпадают"));
      return;
    }
    setPending(true);
    const result = user
      ? await updateUser(user.id, { name, email, role, isActive, password, passwordConfirm })
      : await createUser({ name, email, role, password, passwordConfirm });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error ?? Object.values(result.fieldErrors ?? {})[0] ?? "Ошибка"));
      return;
    }
    toast.success(tt(user ? "Сохранено" : "Сотрудник добавлен"));
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{user ? tt("Сотрудник") : tt("Новый сотрудник")}</DialogTitle>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Имя")}
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
        {errors.name && <span className="block text-xs text-destructive">{tt(errors.name)}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Email (логин для входа)")}
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {errors.email && <span className="block text-xs text-destructive">{tt(errors.email)}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Роль")}
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
          {/* Своя роль видна всегда, даже если назначать её нельзя */}
          {[...new Set([...roles, role])].map((r) => (
            <option key={r} value={r}>
              {tt(ROLE_LABELS[r])} — {tt(ROLE_HINTS[r])}
            </option>
          ))}
        </NativeSelect>
        {errors.role && <span className="block text-xs text-destructive">{tt(errors.role)}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        <span className="flex items-center gap-1">
          <KeyRound className="size-4" /> {user ? tt("Новый пароль (пусто — не менять)") : tt("Пароль")}
        </span>
        <Input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={user ? undefined : 8}
          required={!user}
          placeholder={tt("минимум 8 символов")}
        />
        {errors.password && <span className="block text-xs text-destructive">{tt(errors.password)}</span>}
      </label>
      {(!user || password !== "") && (
        <label className="block space-y-1 text-sm font-medium">
          {tt("Повторите пароль")}
          <Input
            type="password"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(e) => setPasswordConfirm(e.target.value)}
            required={!user || password !== ""}
            aria-invalid={mismatch || !!errors.passwordConfirm}
          />
          {(mismatch || errors.passwordConfirm) && (
            <span className="block text-xs text-destructive">{mismatch ? tt("Пароли не совпадают") : tt(errors.passwordConfirm)}</span>
          )}
        </label>
      )}
      {user && (
        <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="font-medium">{tt("Может входить в админку")}</span>
            <span className="block text-xs text-muted-foreground">{tt("Отключите вместо удаления, если сотрудник временно не работает")}</span>
          </span>
          <Switch checked={isActive} onCheckedChange={setIsActive} disabled={isSelf} />
        </label>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? tt("Сохранение…") : tt("Сохранить")}
        </Button>
      </div>
    </form>
  );
}
