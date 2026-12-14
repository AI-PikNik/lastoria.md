"use client";

import * as React from "react";
import { chisinauMonthDay, inSeason, snowflakeCount, type SnowConfig } from "@/lib/effects";

/**
 * Рисунки снежинок — шестилучевые кристаллы трёх видов (SVG). Один луч
 * описан путём, остальные пять — тот же путь, повёрнутый на 60°. Белый
 * рисунок с тонким серо-голубым контуром виден и на светлом фоне сайта.
 */
const ARMS = [
  // Ветвистый: две пары веточек на луче
  "M0 0V-28M0-12l-9-7M0-12l9-7M0-19l-6-5M0-19l6-5",
  // Звезда с шестиугольником в центре и «пёрышком» на концах
  "M0-9V-28M-7-4l7-5 7 5M0-22l-5 4M0-22l5 4",
  // «Ёлочка»: веточки вдоль луча
  "M0 0V-28M-7-11l7 3 7-3M-5-17l5 3 5-3M-3-23l3 3 3-3",
];

function crystalUrl(arm: string): string {
  const arms = Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${i * 60})" d="${arm}"/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -32 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="rgba(80,105,140,0.55)" stroke-width="6.5">${arms}</g><g stroke="#fff" stroke-width="3.2">${arms}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

interface Flake {
  left: number;
  size: number;
  /** Сколько секунд снежинка падает через весь экран */
  fall: number;
  /** Отрицательная задержка — на старте снежинки уже на разной высоте */
  delay: number;
  /** Амплитуда покачивания: 0, 1, 2 (ключевые кадры snow-sway-N в theme/decor.css) */
  sway: number;
  swayTime: number;
  opacity: number;
  /** Номер рисунка; -1 — мелкая круглая снежинка «вдали» */
  sprite: number;
}

function makeFlakes(count: number): Flake[] {
  return Array.from({ length: count }, () => {
    // Каждая четвёртая — мелкая круглая «вдали», остальные — кристаллы разного размера
    const far = Math.random() < 0.25;
    const size = far ? 2 + Math.random() * 2.5 : 9 + Math.random() * 15;
    // Крупные падают чуть быстрее — так снег выглядит объёмным
    const fall = far ? 16 + Math.random() * 10 : 7 + (24 - size) * 0.35 + Math.random() * 5;
    return {
      left: Math.random() * 100,
      size,
      fall,
      delay: -Math.random() * fall,
      sway: Math.floor(Math.random() * 3),
      swayTime: 3 + Math.random() * 4,
      opacity: far ? 0.55 + Math.random() * 0.3 : 0.75 + Math.random() * 0.25,
      sprite: far ? -1 : Math.floor(Math.random() * ARMS.length),
    };
  });
}

/**
 * Падающие снежинки поверх сайта. Только CSS-анимации transform: их считает
 * видеоподсистема, а не основной поток браузера — снег не тормозит прокрутку
 * и нажатия (раньше рисовали скриптом на canvas: на телефоне это добавляло
 * ~2 с работы основного потока в PageSpeed). Запускается после загрузки
 * страницы, не мешает нажатиям, выключается у тех, кто в системе просил
 * «уменьшить движение». В фоновой вкладке браузер сам ставит анимации на паузу.
 */
export function Snowfall({ config }: { config: SnowConfig }) {
  const [flakes, setFlakes] = React.useState<Flake[] | null>(null);

  React.useEffect(() => {
    if (!config.enabled || !inSeason(chisinauMonthDay(), config.from, config.to)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!config.mobile && window.matchMedia("(max-width: 767px)").matches) return;
    // После загрузки и простоя — чтобы не мешать первой отрисовке
    const start = () => setFlakes(makeFlakes(snowflakeCount(config.intensity, window.innerWidth)));
    const idle = window.requestIdleCallback?.(start, { timeout: 3000 });
    const timer = idle === undefined ? window.setTimeout(start, 1500) : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [config]);

  const sprites = React.useMemo(() => ARMS.map(crystalUrl), []);
  if (!flakes) return null;
  return (
    <div aria-hidden="true" className="snowfall pointer-events-none fixed inset-0 z-[45] overflow-hidden">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="snow-fall"
          style={{ left: `${f.left}%`, width: f.size, height: f.size, opacity: f.opacity, animationDuration: `${f.fall}s`, animationDelay: `${f.delay}s` }}
        >
          <span
            className={f.sprite < 0 ? "snow-flake snow-dot" : "snow-flake"}
            style={{
              backgroundImage: f.sprite < 0 ? undefined : sprites[f.sprite],
              animationName: `snow-sway-${f.sway}`,
              animationDuration: `${f.swayTime}s`,
            }}
          />
        </span>
      ))}
    </div>
  );
}
