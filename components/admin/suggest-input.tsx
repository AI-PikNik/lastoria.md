"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { suggestValues } from "@/lib/stock-calc";

/**
 * Поле с подсказками из ранее введённых значений (поставщики и т. п.):
 * список открывается при фокусе, фильтруется по части слова, выбирается
 * касанием или стрелками + Enter. Работает одинаково на телефоне и ПК.
 */
export function SuggestInput({
  id,
  value,
  onChange,
  values,
  placeholder,
  maxLength = 120,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  values: string[];
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  // Пока не начали печатать — все варианты (кроме текущего): не нужно стирать текст, чтобы увидеть остальные
  const [typed, setTyped] = React.useState(false);
  const hints = open ? (typed ? suggestValues(value, values) : suggestValues("", values.filter((v) => v.trim().toLowerCase() !== value.trim().toLowerCase()))) : [];
  const listId = `${id}-list`;
  // Список открылся — прокрутить его в видимую область (на телефоне снизу клавиатура)
  const listRef = React.useRef<HTMLUListElement | null>(null);
  const shown = hints.length > 0;
  React.useEffect(() => {
    if (!shown) return;
    // после того как клавиатура изменит размер экрана
    const timer = setTimeout(() => listRef.current?.scrollIntoView({ block: "nearest" }), 250);
    return () => clearTimeout(timer);
  }, [shown]);

  const pick = (hint: string) => {
    onChange(hint);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={hints.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => {
          setTyped(false);
          setOpen(true);
        }}
        // задержка — чтобы успел сработать клик по подсказке
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (hints.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % hints.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? hints.length - 1 : i - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(hints[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {hints.length > 0 && (
        // Список в потоке формы, а не поверх: внутри окна (диалога) «висящий» список обрезается
        // краем окна и даёт вторую прокрутку; так окно просто становится выше
        <ul ref={listRef} id={listId} role="listbox" className="mt-1 max-h-48 overflow-y-auto rounded-lg border-2 border-border-strong bg-card py-1 text-sm shadow-sm">
          {hints.map((hint, index) => (
            <li key={hint}>
              <button
                type="button"
                role="option"
                aria-selected={index === active}
                className={`block w-full px-3 py-2 text-left hover:bg-surface ${index === active ? "bg-surface" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(hint)}
              >
                {hint}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
