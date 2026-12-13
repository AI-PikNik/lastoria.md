"use client";

import * as React from "react";
import { chisinauMonthDay, inSeason, snowflakeCount, type SnowConfig } from "@/lib/effects";

interface Flake {
  x: number;
  y: number;
  /** Размер снежинки, px */
  size: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  angle: number;
  spin: number;
  /** Номер рисунка; -1 — мелкая круглая снежинка «вдали» */
  sprite: number;
}

const SPRITE = 64;

/**
 * Рисунки снежинок (шестилучевые кристаллы) — рисуются один раз в маленькие
 * холсты, дальше на каждом кадре только копируются (дёшево даже на телефоне).
 * Белый рисунок с тонким серо-голубым контуром виден и на светлом фоне сайта.
 */
function makeSprites(ratio: number): HTMLCanvasElement[] {
  const designs: ((ctx: CanvasRenderingContext2D, r: number) => void)[] = [
    // Ветвистый кристалл: две пары веточек на каждом луче
    (ctx, r) => {
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      for (const [at, len] of [[0.42, 0.3], [0.68, 0.22]] as const) {
        ctx.moveTo(0, -r * at);
        ctx.lineTo(-r * len, -r * (at + len * 0.75));
        ctx.moveTo(0, -r * at);
        ctx.lineTo(r * len, -r * (at + len * 0.75));
      }
    },
    // Звезда с шестиугольником в центре и «пёрышком» на концах
    (ctx, r) => {
      ctx.moveTo(0, -r * 0.3);
      ctx.lineTo(0, -r);
      ctx.moveTo(-r * 0.26, -r * 0.15);
      ctx.lineTo(0, -r * 0.3);
      ctx.lineTo(r * 0.26, -r * 0.15);
      ctx.moveTo(0, -r * 0.78);
      ctx.lineTo(-r * 0.16, -r * 0.92);
      ctx.moveTo(0, -r * 0.78);
      ctx.lineTo(r * 0.16, -r * 0.92);
    },
    // Пластинчатый: веточки-«ёлочка» вдоль луча
    (ctx, r) => {
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      for (const at of [0.3, 0.5, 0.7]) {
        const len = 0.28 * (1 - at) + 0.06;
        ctx.moveTo(-r * len, -r * (at + len * 0.6));
        ctx.lineTo(0, -r * at);
        ctx.lineTo(r * len, -r * (at + len * 0.6));
      }
    },
  ];
  return designs.map((design) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SPRITE * ratio;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.translate(SPRITE / 2, SPRITE / 2);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const r = SPRITE / 2 - 4;
    const path = () => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        design(ctx, r);
        ctx.restore();
      }
    };
    // Контур для светлого фона, затем сам рисунок
    path();
    ctx.strokeStyle = "rgba(80,105,140,0.55)";
    ctx.lineWidth = 6.5;
    ctx.stroke();
    path();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.2;
    ctx.stroke();
    return canvas;
  });
}

/**
 * Падающие снежинки поверх сайта. Лёгкий canvas: запускается после загрузки
 * страницы (не влияет на скорость и PageSpeed), ставится на паузу во
 * фоновой вкладке, не мешает нажатиям, выключается у тех, кто в системе
 * просил «уменьшить движение».
 */
export function Snowfall({ config }: { config: SnowConfig }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const [active, setActive] = React.useState(false);

  React.useEffect(() => {
    if (!config.enabled || !inSeason(chisinauMonthDay(), config.from, config.to)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!config.mobile && window.matchMedia("(max-width: 767px)").matches) return;
    // После загрузки и простоя — чтобы не мешать первой отрисовке
    const start = () => setActive(true);
    const idle = window.requestIdleCallback?.(start, { timeout: 3000 });
    const timer = idle === undefined ? window.setTimeout(start, 1500) : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [config]);

  React.useEffect(() => {
    if (!active) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = performance.now();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    const sprites = makeSprites(ratio);
    const make = (anywhere: boolean): Flake => {
      // Каждая четвёртая — мелкая круглая «вдали», остальные — кристаллы разного размера
      const far = Math.random() < 0.25;
      const size = far ? 2 + Math.random() * 2.5 : 9 + Math.random() * 15;
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -size,
        size,
        // Крупные падают чуть быстрее — так снег выглядит объёмным
        speed: far ? 14 + Math.random() * 16 : 22 + size * 1.6 + Math.random() * 18,
        drift: 8 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        alpha: far ? 0.55 + Math.random() * 0.3 : 0.75 + Math.random() * 0.25,
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 1.2,
        sprite: far ? -1 : Math.floor(Math.random() * sprites.length),
      };
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = snowflakeCount(config.intensity, width);
      flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? make(true));
    };

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt;
        f.angle += f.spin * dt;
        const x = f.x + Math.sin(f.phase) * f.drift;
        if (f.y > height + f.size) Object.assign(f, make(false));
        ctx.globalAlpha = f.alpha;
        if (f.sprite < 0) {
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          ctx.beginPath();
          ctx.arc(x, f.y, f.size / 2, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.lineWidth = 0.75;
          ctx.strokeStyle = "rgba(80,105,140,0.45)";
          ctx.stroke();
        } else {
          // Поворот вокруг центра снежинки без save/restore — быстрее
          const cos = Math.cos(f.angle) * ratio;
          const sin = Math.sin(f.angle) * ratio;
          ctx.setTransform(cos, sin, -sin, cos, x * ratio, f.y * ratio);
          ctx.drawImage(sprites[f.sprite], -f.size / 2, -f.size / 2, f.size, f.size);
        }
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };

    resize();
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, config.intensity]);

  if (!active) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45] size-full" />;
}
