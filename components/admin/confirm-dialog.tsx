"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

/**
 * Подтверждение действия внутри страницы — вместо window.confirm.
 * Системное окно браузер может молча заблокировать (галочка «Запретить
 * диалоги», встроенные браузеры), и тогда кнопка «ничего не делает».
 *
 *   if (!(await askConfirm("Удалить группу?"))) return;
 */
interface Request {
  message: string;
  confirmLabel: string;
  resolve: (ok: boolean) => void;
}

let show: ((req: Request) => void) | null = null;

export function askConfirm(message: string, confirmLabel = "Да, выполнить"): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) show({ message, confirmLabel, resolve });
    // Окно не подключено (не должно случаться) — запасной вариант
    else resolve(typeof window !== "undefined" && window.confirm(message));
  });
}

/** Подключается один раз в layout админки */
export function ConfirmHost() {
  const tt = useAdminT();
  const [request, setRequest] = React.useState<Request | null>(null);

  React.useEffect(() => {
    show = (req) =>
      setRequest((prev) => {
        prev?.resolve(false);
        return req;
      });
    return () => {
      show = null;
    };
  }, []);

  const close = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tt("Подтвердите действие")}</DialogTitle>
          <DialogDescription className="whitespace-pre-line text-base text-foreground">{tt(request?.message)}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => close(false)}>
            {tt("Отмена")}
          </Button>
          <Button type="button" variant="danger" onClick={() => close(true)} autoFocus>
            {tt(request?.confirmLabel)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
