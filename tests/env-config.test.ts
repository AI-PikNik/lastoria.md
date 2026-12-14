import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Все исходники, где код может читать переменные окружения */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "generated" || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

describe(".env.example", () => {
  const example = readFileSync(".env.example", "utf8");
  const vars = [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  const code = ["app", "lib", "components", "prisma", "scripts", "i18n"]
    .flatMap((d) => sources(d))
    .concat(["auth.ts", "proxy.ts", "next.config.ts", "prisma.config.ts", "instrumentation.ts"])
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");

  it("каждая переменная используется в коде (нет «мёртвых» настроек)", () => {
    expect(vars.length).toBeGreaterThan(10);
    const unused = vars.filter((v) => !new RegExp(`process\\.env\\.${v}\\b|process\\.env\\[["']${v}["']\\]`).test(code));
    // AUTH_URL читает next-auth сам, без process.env в нашем коде
    expect(unused.filter((v) => v !== "AUTH_URL")).toEqual([]);
  });

  it("каждая переменная описана в README с колонкой «Как применить»", () => {
    const readme = readFileSync("README.md", "utf8");
    const section = readme.slice(readme.indexOf("## 2. Переменные окружения"), readme.indexOf("## 3. "));
    expect(section).toContain("| Переменная | Назначение | Как применить |");
    const missing = vars.filter((v) => !section.includes(v) && !(v.startsWith("S3_") && section.includes("`S3_*`")));
    expect(missing).toEqual([]);
  });

  it("порт читается из .env: запуск через scripts/start.mjs", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts.start).toBe("node scripts/start.mjs");
    expect(readFileSync("scripts/start.mjs", "utf8")).toContain("loadEnvConfig");
  });
});
