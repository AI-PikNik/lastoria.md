#!/usr/bin/env node
/**
 * Проверка вёрстки форм: поля, стоящие в одной строке, должны быть на одной высоте
 * (подпись в две строки не должна сдвигать поле вниз), и страница не должна
 * прокручиваться вбок. Страницы и окна (диалоги) — на телефоне (390 px), планшете
 * (820 px) и компьютере (1280 px).
 *
 *   npm run build && npx next start -p 3000     # в другом окне
 *   node scripts/layout-check.mjs               # или npm run check:layout
 *
 * Нужен Playwright (в среде разработки он есть; на сервере не нужен).
 * Админка — вход по ADMIN_EMAIL / ADMIN_PASSWORD из .env. Код выхода 1 при ошибках.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("Нет Playwright: npm i -g playwright (только для проверки, сайту не нужен)");
  process.exit(2);
}

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const BASE = (args.base ?? "http://localhost:3000").replace(/\/$/, "");
const env = (k) => process.env[k] ?? readFileSync(".env", "utf8").match(new RegExp(`^${k}="?([^"\\n]*)"?`, "m"))?.[1];

const WIDTHS = [390, 820, 1280];

/** Страницы и окна: { path, open?: [текст кнопки, …] } — окно открывается нажатием кнопок по очереди */
const CHECKS = [
  { path: "/ru/contacts" },
  { path: "/ru/checkout", cart: true },
  { path: "/admin/orders" },
  { path: "/admin/orders/new" },
  { path: "/admin/products/new" },
  { path: "/admin/categories" },
  { path: "/admin/stock", open: ["Добавить позицию"] },
  { path: "/admin/stock", open: [{ row: true, button: "Изменить" }] },
  { path: "/admin/stock", open: [{ row: true, button: "Приход" }] },
  { path: "/admin/stock", open: ["Изменить раздел"] },
  { path: "/admin/stock?tab=warehouses" },
  { path: "/admin/promos/new" },
  { path: "/admin/links/new" },
  { path: "/admin/delivery" },
  { path: "/admin/locations" },
  { path: "/admin/users", open: ["Добавить сотрудника"] },
  { path: "/admin/settings" },
  { path: "/admin/appearance" },
  { path: "/admin/export" },
];

/** В браузере: поля одной строки на разной высоте и горизонтальная прокрутка */
function inspect() {
  const problems = [];
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const CONTROL = "input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), select, textarea, button[role=combobox]";
  const scope = document.querySelector("[role=dialog]") ?? document.body;
  for (const grid of scope.querySelectorAll("*")) {
    const style = getComputedStyle(grid);
    if (style.display !== "grid" && style.display !== "inline-grid") continue;
    const cells = [...grid.children].filter(visible);
    if (cells.length < 2) continue;
    // Ячейка с полем: первое поле внутри (не во вложенной сетке)
    const withControl = cells
      .map((cell) => {
        const control = cell.matches(CONTROL) ? cell : cell.querySelector(CONTROL);
        if (!control || !visible(control)) return null;
        const top = Math.round(cell.getBoundingClientRect().top);
        const ctop = Math.round(control.getBoundingClientRect().top);
        // Поле с подписью: поле близко к верху ячейки. Иначе это колонки раскладки (список товаров | корзина)
        if (ctop - top > 90) return null;
        return { cell, control, top, ctop };
      })
      .filter(Boolean);
    if (withControl.length < 2) continue;
    // Строки сетки — по верхнему краю ячеек
    const rows = new Map();
    for (const c of withControl) {
      const key = [...rows.keys()].find((k) => Math.abs(k - c.top) <= 2) ?? c.top;
      rows.set(key, [...(rows.get(key) ?? []), c]);
    }
    for (const row of rows.values()) {
      if (row.length < 2) continue;
      const tops = row.map((c) => c.ctop);
      if (Math.max(...tops) - Math.min(...tops) > 2) {
        const label = (c) => (c.cell.innerText || "").trim().split("\n")[0].slice(0, 40);
        problems.push(`поля в строке на разной высоте (${Math.max(...tops) - Math.min(...tops)} px): ${row.map(label).join(" | ")}`);
      }
    }
  }
  const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (overflow > 1) problems.push(`страница шире экрана на ${overflow} px (горизонтальная прокрутка)`);
  return [...new Set(problems)];
}

const browser = await chromium.launch();
let failed = 0;
for (const width of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  // Вход в админку
  await page.goto(`${BASE}/admin/login`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.fill("#email", env("ADMIN_EMAIL"));
  await page.fill("#password", env("ADMIN_PASSWORD"));
  await page.locator("form").filter({ has: page.locator("#password") }).locator("button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15_000 });
  for (const check of CHECKS) {
    const name = `${String(width).padStart(4)}px ${check.path}${check.open ? ` → ${check.open.map((o) => (typeof o === "string" ? o : o.button)).join(" → ")}` : ""}`;
    try {
      if (check.cart) {
        await page.goto(`${BASE}/ru/menu`);
        await page.locator("button").filter({ hasText: /В корзину|Добавить/ }).first().click({ timeout: 5000 }).catch(() => {});
      }
      await page.goto(BASE + check.path);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(400);
      for (const step of check.open ?? []) {
        if (typeof step === "string") await page.getByRole("button", { name: step }).first().click({ timeout: 5000 });
        else await page.locator("li").filter({ has: page.getByRole("button", { name: step.button }) }).first().getByRole("button", { name: step.button }).first().click({ timeout: 5000 });
        await page.waitForTimeout(400);
      }
      const problems = await page.evaluate(inspect);
      if (problems.length) {
        failed++;
        console.log(`✗ ${name}`);
        for (const p of problems) console.log(`    ${p}`);
      } else console.log(`✓ ${name}`);
    } catch (error) {
      failed++;
      console.log(`✗ ${name}: не удалось открыть — ${String(error).split("\n")[0].slice(0, 120)}`);
    }
  }
  await ctx.close();
}
await browser.close();
console.log(failed ? `\nОшибок: ${failed}` : "\nВёрстка форм в порядке");
process.exit(failed ? 1 : 0);
