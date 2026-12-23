#!/usr/bin/env node
/**
 * Проверка скорости и качества страниц (тот же движок, что у PageSpeed Insights —
 * Lighthouse) для сайта И админки, на телефоне и компьютере.
 *
 *   npm run build && npx next start -p 3000      # в другом окне
 *   node scripts/lighthouse.mjs                  # все страницы, телефон + компьютер
 *   node scripts/lighthouse.mjs --only=public    # только сайт (или --only=admin)
 *   node scripts/lighthouse.mjs --base=https://lastoria.md --only=public
 *   node scripts/lighthouse.mjs --pages=/ru/contacts,/admin/orders   # выборочно
 *
 * Админка: вход по ADMIN_EMAIL / ADMIN_PASSWORD из .env (или переменных окружения).
 * Браузер: CHROME_PATH или Chromium из Playwright. Отчёты JSON — в .lighthouse/.
 *
 * Пороги (правила проекта, CLAUDE.md): производительность — цель 100, не ниже 90 на
 * телефоне и 95 на компьютере; доступность и практики — 100; SEO — 100 на
 * индексируемых страницах сайта (у админки и служебных страниц noindex — SEO не
 * считается). Код выхода 1, если хоть одна страница ниже порога.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  })
);
const BASE = (args.base ?? "http://localhost:3000").replace(/\/$/, "");
const ONLY = args.only ?? "all";
const DEVICES = (args.devices ?? "mobile,desktop").split(",");
const LIGHTHOUSE = "lighthouse@13.9.1";
const OUT = path.resolve(".lighthouse");
mkdirSync(OUT, { recursive: true });

const THRESHOLDS = {
  mobile: { performance: 90, accessibility: 100, "best-practices": 100, seo: 100 },
  desktop: { performance: 95, accessibility: 100, "best-practices": 100, seo: 100 },
};

function env(key) {
  if (process.env[key]) return process.env[key];
  try {
    const m = readFileSync(".env", "utf8").match(new RegExp(`^${key}="?([^"\\n]*)"?`, "m"));
    return m?.[1];
  } catch {
    return undefined;
  }
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = "/opt/pw-browsers";
  if (existsSync(root)) {
    for (const dir of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      const p = path.join(root, dir, "chrome-linux64", "chrome");
      if (existsSync(p)) return p;
    }
  }
  return undefined; // Lighthouse найдёт установленный Chrome сам
}

/** Вход в админку через Auth.js: cookie сессии для Lighthouse */
async function adminCookie() {
  const email = env("ADMIN_EMAIL");
  const password = env("ADMIN_PASSWORD");
  if (!email || !password) throw new Error("Нет ADMIN_EMAIL / ADMIN_PASSWORD для проверки админки");
  const jar = new Map();
  const keep = (res) => {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  keep(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie() },
    body: new URLSearchParams({ csrfToken, email, password, callbackUrl: `${BASE}/admin` }),
  });
  keep(res);
  if (![...jar.keys()].some((k) => k.includes("session-token"))) throw new Error("Вход в админку не удался — проверьте ADMIN_EMAIL / ADMIN_PASSWORD");
  return cookie();
}

/** Первая страница товара — из карты сайта */
async function productPath() {
  try {
    const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
    const url = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).find((u) => /\/ru\/menu\/(?!group\/)[^/]+$/.test(u));
    return url ? new URL(url).pathname : null;
  } catch {
    return null;
  }
}

const PUBLIC = [
  { path: "/", seo: true },
  { path: "/ru", seo: true },
  { path: "/ru/menu", seo: true },
  { path: "/ru/promotions", seo: true },
  { path: "/ru/about", seo: true },
  { path: "/ru/delivery", seo: true },
  { path: "/ru/contacts", seo: true },
  { path: "/ru/cart", seo: false },
  { path: "/ru/checkout", seo: false },
];
const ADMIN = [
  "/admin",
  "/admin/orders",
  "/admin/orders/new",
  "/admin/products",
  "/admin/stock",
  "/admin/promos",
  "/admin/links",
  "/admin/analytics",
  "/admin/export",
  "/admin/users",
  "/admin/settings",
  "/admin/guide",
].map((p) => ({ path: p, seo: false, admin: true }));

const pages = [];
const FILTER = args.pages ? args.pages.split(",") : null;
if (ONLY !== "admin") {
  pages.push(...PUBLIC);
  const product = await productPath();
  if (product) pages.push({ path: product, seo: true });
}
if (ONLY !== "public") pages.push(...ADMIN);

if (FILTER) pages.splice(0, pages.length, ...pages.filter((p) => FILTER.includes(p.path)));
const cookie = pages.some((p) => p.admin) ? await adminCookie() : null;
const chrome = chromePath();
const results = [];

for (const page of pages) {
  for (const device of DEVICES) {
    const name = `${page.path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "root"}-${device}`;
    const file = path.join(OUT, `${name}.json`);
    const categories = page.seo ? "performance,accessibility,best-practices,seo" : "performance,accessibility,best-practices";
    const cmd = [
      "-y",
      LIGHTHOUSE,
      BASE + page.path,
      `--only-categories=${categories}`,
      "--quiet",
      "--output=json",
      `--output-path=${file}`,
      '--chrome-flags=--headless=new --no-sandbox',
      ...(device === "desktop" ? ["--preset=desktop"] : []),
      ...(page.admin ? [`--extra-headers=${JSON.stringify({ Cookie: cookie })}`] : []),
    ];
    try {
      execFileSync("npx", cmd, { stdio: "ignore", env: { ...process.env, ...(chrome ? { CHROME_PATH: chrome } : {}) }, timeout: 180_000 });
      const report = JSON.parse(readFileSync(file, "utf8"));
      if (page.admin && new URL(report.finalDisplayedUrl ?? report.finalUrl).pathname.startsWith("/admin/login")) throw new Error("перенаправило на вход");
      const score = (k) => (report.categories[k] ? Math.round(report.categories[k].score * 100) : null);
      const row = {
        page: page.path,
        device,
        performance: score("performance"),
        accessibility: score("accessibility"),
        "best-practices": score("best-practices"),
        seo: score("seo"),
        lcp: report.audits["largest-contentful-paint"].displayValue,
        tbt: report.audits["total-blocking-time"].displayValue,
        cls: report.audits["cumulative-layout-shift"].displayValue,
      };
      const t = THRESHOLDS[device] ?? THRESHOLDS.mobile;
      row.fail = Object.keys(t).filter((k) => row[k] != null && row[k] < t[k]);
      results.push(row);
      console.log(
        `${row.fail.length ? "✗" : "✓"} ${device.padEnd(7)} ${page.path.padEnd(28)} perf ${String(row.performance).padStart(3)}  a11y ${String(row.accessibility).padStart(3)}  bp ${String(row["best-practices"]).padStart(3)}  seo ${String(row.seo ?? "—").padStart(3)} | LCP ${row.lcp} TBT ${row.tbt} CLS ${row.cls}${row.fail.length ? `  ← ниже порога: ${row.fail.join(", ")}` : ""}`
      );
    } catch (error) {
      results.push({ page: page.path, device, fail: ["error"] });
      console.log(`✗ ${device.padEnd(7)} ${page.path.padEnd(28)} ошибка: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
  }
}

const failed = results.filter((r) => r.fail.length);
console.log(`\nСтраниц: ${pages.length}, проверок: ${results.length}, ниже порога: ${failed.length}. Отчёты: ${path.relative(process.cwd(), OUT)}/`);
process.exit(failed.length ? 1 : 0);
