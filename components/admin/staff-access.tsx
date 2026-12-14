"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { endUserSessions, saveRolePermissions, setUserAccess } from "@/lib/actions/users";
import {
  ACCESS_LABELS,
  ACCESS_LEVELS,
  CONFIGURABLE_ROLES,
  MODULES,
  SESSION_LABELS,
  SESSION_POLICIES,
  atLeast,
  builtinAccess,
  type AccessLevel,
  type AccessOverrides,
  type ConfigurableRole,
  type ModuleKey,
  type SessionPolicy,
} from "@/lib/permissions";
import { ROLE_LABELS, type StaffRole } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";
import { cn } from "@/lib/utils";

export type RoleDefaults = Partial<Record<ConfigurableRole, AccessOverrides>>;

/** Уровни, доступные для раздела (не выше возможного) */
function levelsFor(key: ModuleKey): AccessLevel[] {
  const max = MODULES.find((m) => m.key === key)!.max;
  return ACCESS_LEVELS.filter((l) => atLeast(max, l));
}

function roleLevel(defaults: RoleDefaults, role: ConfigurableRole, key: ModuleKey): AccessLevel {
  return defaults[role]?.[key] ?? builtinAccess(role, key);
}

const LEVEL_TONE: Record<AccessLevel, string> = {
  NONE: "text-muted-foreground",
  VIEW: "text-amber-800",
  EDIT: "text-success",
};

/** Диалог «Доступ»: срок сеанса, личные права по разделам, завершение сеансов */
export function UserAccessForm({
  user,
  roleDefaults,
  onDone,
}: {
  user: { id: string; name: string; role: StaffRole; sessionPolicy: SessionPolicy; permissions: AccessOverrides };
  roleDefaults: RoleDefaults;
  onDone: () => void;
}) {
  const tt = useAdminT();
  const [policy, setPolicy] = React.useState<SessionPolicy>(user.sessionPolicy);
  const [personal, setPersonal] = React.useState<AccessOverrides>(user.permissions);
  const [pending, setPending] = React.useState(false);
  const isAdmin = user.role === "ADMIN";

  const save = async () => {
    setPending(true);
    const result = await setUserAccess(user.id, { sessionPolicy: policy, permissions: personal });
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Ошибка"));
      return;
    }
    toast.success(tt("Сохранено"));
    onDone();
  };

  const endSessions = async () => {
    if (!(await askConfirm(tt("Завершить все сеансы {0}? Войти придётся заново на всех устройствах.", { 0: user.name })))) return;
    const result = await endUserSessions(user.id);
    if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
    else toast.success(tt("Сеансы завершены"));
  };

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>{tt("Доступ:")}{" "}{user.name}</DialogTitle>
      </DialogHeader>

      <label className="block space-y-1 text-sm font-medium">
        {tt("Срок сеанса после входа")}
        <NativeSelect value={policy} onChange={(e) => setPolicy(e.target.value as SessionPolicy)}>
          {SESSION_POLICIES.map((p) => (
            <option key={p} value={p}>
              {tt(SESSION_LABELS[p])}
            </option>
          ))}
        </NativeSelect>
        <span className="block text-xs font-normal text-muted-foreground">
          {tt("По истечении срока админка попросит войти заново. «До полуночи» — сеанс заканчивается в 00:00 по Кишинёву, удобно для посменной работы. Новый срок действует и для уже открытых сеансов.")}
        </span>
      </label>

      <div className="space-y-2">
        <p className="text-sm font-medium">{tt("Права по разделам")}</p>
        {isAdmin ? (
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{tt("У администратора всегда полный доступ ко всем разделам.")}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {tt("«Как у роли» — права из таблицы «Права ролей». Личное значение действует только для этого сотрудника.")}
            </p>
            <div className="max-h-[45vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {MODULES.map((m) => {
                const base = roleLevel(roleDefaults, user.role as ConfigurableRole, m.key);
                const value = personal[m.key] ?? "";
                return (
                  <label key={m.key} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                    <span className={cn(value && "font-semibold")}>{tt(m.label)}</span>
                    <NativeSelect
                      className="w-56 shrink-0"
                      value={value}
                      aria-label={tt(m.label)}
                      onChange={(e) => {
                        const next = { ...personal };
                        if (e.target.value) next[m.key] = e.target.value as AccessLevel;
                        else delete next[m.key];
                        setPersonal(next);
                      }}
                    >
                      <option value="">
                        {tt("Как у роли")} ({tt(ACCESS_LABELS[base]).toLowerCase()})
                      </option>
                      {levelsFor(m.key).map((l) => (
                        <option key={l} value={l}>
                          {tt(ACCESS_LABELS[l])}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={endSessions}>
          <LogOut /> {tt("Завершить все сеансы")}
        </Button>
        <Button type="button" onClick={save} disabled={pending}>
          {pending ? tt("Сохранение…") : tt("Сохранить")}
        </Button>
      </div>
    </div>
  );
}

/** Таблица «Права ролей»: что по умолчанию доступно менеджеру зала и оператору */
export function RolePermissionsForm({ roleDefaults }: { roleDefaults: RoleDefaults }) {
  const tt = useAdminT();
  const router = useRouter();
  const initial = React.useMemo(() => {
    const out = {} as Record<ConfigurableRole, Record<ModuleKey, AccessLevel>>;
    for (const r of CONFIGURABLE_ROLES) {
      out[r] = {} as Record<ModuleKey, AccessLevel>;
      for (const m of MODULES) out[r][m.key] = roleLevel(roleDefaults, r, m.key);
    }
    return out;
  }, [roleDefaults]);
  const [levels, setLevels] = React.useState(initial);
  const [pending, setPending] = React.useState(false);
  const dirty = CONFIGURABLE_ROLES.some((r) => MODULES.some((m) => levels[r][m.key] !== initial[r][m.key]));

  const save = async () => {
    setPending(true);
    for (const r of CONFIGURABLE_ROLES) {
      const result = await saveRolePermissions(r, levels[r]);
      if (!result.ok) {
        setPending(false);
        toast.error(tt(result.error ?? "Ошибка"));
        return;
      }
    }
    setPending(false);
    toast.success(tt("Права ролей сохранены"));
    router.refresh();
  };

  const reset = () => {
    const out = {} as typeof levels;
    for (const r of CONFIGURABLE_ROLES) {
      out[r] = {} as Record<ModuleKey, AccessLevel>;
      for (const m of MODULES) out[r][m.key] = builtinAccess(r, m.key);
    }
    setLevels(out);
  };

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="role-perms">
      <div>
        <h2 id="role-perms" className="font-semibold">{tt("Права ролей")}</h2>
        <p className="text-xs text-muted-foreground">
          {tt("Что видит и может менять каждая роль. «Скрыто» — раздела нет в меню, «Просмотр» — можно смотреть без изменений, «Изменение» — полный доступ к разделу. Отдельному сотруднику можно задать свои права кнопкой «Доступ». Администратор всегда видит всё; «Очистка данных» — только администратор.")}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1.5 font-normal">{tt("Раздел")}</th>
              <th className="py-1.5 font-normal">{tt("Администратор")}</th>
              {CONFIGURABLE_ROLES.map((r) => (
                <th key={r} className="py-1.5 font-normal">
                  {tt(ROLE_LABELS[r])}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULES.map((m) => (
              <tr key={m.key} className="border-t border-border">
                <td className="py-1.5 pr-2">{tt(m.label)}</td>
                <td className="py-1.5 pr-2 text-success">{tt(ACCESS_LABELS[m.max])}</td>
                {CONFIGURABLE_ROLES.map((r) => (
                  <td key={r} className="py-1 pr-2">
                    <NativeSelect
                      className={cn("w-40", LEVEL_TONE[levels[r][m.key]])}
                      value={levels[r][m.key]}
                      aria-label={`${tt(ROLE_LABELS[r])}: ${tt(m.label)}`}
                      onChange={(e) => setLevels({ ...levels, [r]: { ...levels[r], [m.key]: e.target.value as AccessLevel } })}
                    >
                      {levelsFor(m.key).map((l) => (
                        <option key={l} value={l}>
                          {tt(ACCESS_LABELS[l])}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={reset}>
          {tt("Как было изначально")}
        </Button>
        <Button type="button" onClick={save} disabled={pending || !dirty}>
          {pending ? tt("Сохранение…") : tt("Сохранить права ролей")}
        </Button>
      </div>
    </section>
  );
}
