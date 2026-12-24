"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn("fixed inset-0 z-50 bg-black/60", className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/** Перетаскивание окна мышью (компьютер): за заголовок или верхнюю полосу окна */
const DragContext = React.createContext<((e: React.PointerEvent) => void) | null>(null);

const INTERACTIVE = "input, textarea, select, button, a, label, [role=option], [role=combobox], [contenteditable=true]";

/** Мышь и широкий экран: на телефоне и планшете окна не двигаются */
function canDrag(e: React.PointerEvent): boolean {
  return e.pointerType === "mouse" && e.button === 0 && typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    hideClose?: boolean;
    /** false — окно нельзя перетаскивать */
    movable?: boolean;
  }
>(({ className, children, hideClose, movable = true, style, onPointerDown, ...props }, ref) => {
  // Сдвиг от центра; окно закрыли — сдвиг сбрасывается (содержимое размонтируется)
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const box = React.useRef<HTMLDivElement | null>(null);
  const setRefs = (node: HTMLDivElement | null) => {
    box.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const startDrag = React.useCallback(
    (e: React.PointerEvent) => {
      if (!movable || !canDrag(e) || !box.current) return;
      // Без preventDefault: щелчок по заголовку должен снимать фокус с поля (закрывать подсказки);
      // выделение текста при перетаскивании отключается через user-select
      const start = { x: e.clientX, y: e.clientY };
      const from = { ...offset };
      const rect = box.current.getBoundingClientRect();
      const move = (ev: PointerEvent) => {
        let dx = ev.clientX - start.x;
        let dy = ev.clientY - start.y;
        // Заголовок окна остаётся на экране
        dx = Math.max(-rect.left - rect.width + 120, Math.min(window.innerWidth - rect.left - 120, dx));
        dy = Math.max(-rect.top, Math.min(window.innerHeight - rect.top - 60, dy));
        setOffset({ x: from.x + dx, y: from.y + dy });
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        document.body.style.userSelect = "";
      };
      document.body.style.userSelect = "none";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [movable, offset]
  );

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={setRefs}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-lg max-h-[90vh] max-h-[90dvh] overflow-y-auto",
          className
        )}
        // margin сдвигает окно при любом способе позиционирования (по центру, снизу)
        style={offset.x || offset.y ? { ...style, marginLeft: offset.x, marginTop: offset.y } : style}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          // Верхняя полоса окна (над заголовком) — тоже «ручка»
          const target = e.target as HTMLElement;
          if (box.current && !target.closest(INTERACTIVE) && !target.closest("[data-dialog-handle]") && e.clientY - box.current.getBoundingClientRect().top < 28) startDrag(e);
        }}
        {...props}
      >
        <DragContext.Provider value={movable ? startDrag : null}>{children}</DragContext.Provider>
        {!hideClose && (
          <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 focus:outline-none">
            <X className="h-4 w-4" />
            <span className="sr-only">Закрыть</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

/** Заголовок окна; на компьютере за него окно можно перетащить мышью */
const DialogHeader = ({ className, onPointerDown, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
  const startDrag = React.useContext(DragContext);
  return (
    <div
      className={cn("mb-4 flex flex-col gap-1.5", startDrag && "lg:pointer-fine:cursor-move", className)}
      data-dialog-handle={startDrag ? "" : undefined}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        if (startDrag && !(e.target as HTMLElement).closest(INTERACTIVE)) startDrag(e);
      }}
      {...props}
    />
  );
};

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mt-6 flex justify-end gap-2", className)} {...props} />
);

export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
};
