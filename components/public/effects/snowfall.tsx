"use client";

import * as React from "react";
import { chisinauMonthDay, inSeason, snowflakeCount, type SnowConfig } from "@/lib/effects";

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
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

    const make = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r: 1 + Math.random() * 2.6,
      speed: 18 + Math.random() * 42,
      drift: 8 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.55 + Math.random() * 0.4,
    });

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
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt;
        const x = f.x + Math.sin(f.phase) * f.drift;
        if (f.y > height + 10) Object.assign(f, make(false));
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
        ctx.shadowColor = "rgba(90,110,140,0.7)";
        ctx.shadowBlur = 3;
        ctx.fill();
      }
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
