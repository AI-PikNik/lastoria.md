#!/usr/bin/env node
/**
 * Инструмент разработчика: строки, которые админка переводит, и есть ли у них
 * английский перевод в lib/admin-i18n/en.ts.
 *   node scripts/i18n-keys.mjs            — отчёт о недостающих
 *   node scripts/i18n-keys.mjs --missing  — только недостающие (JSON)
 *
 * Источники: tt("…") в админке, русские строки-подписи в файлах админки
 * (константы, которые переводятся при выводе), сообщения server actions и
 * проверки форм, подписи-справочники из lib.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");
const CYR = /[А-Яа-яЁё]/;

/** Файлы с подписями и сообщениями для админки вне app/admin и components/admin */
export const LIB_SOURCES = [
  "lib/constants.ts",
  "lib/roles.ts",
  "lib/permissions.ts",
  "lib/promo-changes.ts",
  "lib/footer-layout.ts",
  "lib/link-visit.ts",
  "lib/promo-link.ts",
  "lib/stock-calc.ts",
  "lib/analytics-period.ts",
  "lib/seo-checklist.ts",
  "lib/audit-labels.ts",
  "lib/promo-showcase-calc.ts",
  "lib/validation.ts",
  "lib/stock-approval.ts",
  "lib/promo-limits.ts",
  "lib/promo-limits-calc.ts",
  "lib/order-edit.ts",
  "lib/uploads/index.ts",
  "lib/page-texts.ts",
  "lib/promo-links-data.ts",
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

/** Строки, которые не показываются в интерфейсе: журнал действий, SQL, комментарии к коду и т. п. */
function skipLiteral(node, sf) {
  if (/\n/.test(node.text)) return true;
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p)) {
      const callee = p.expression.getText(sf);
      if (/^(audit|auditName\.\w+|console\.\w+|notify\w*|sendTelegram\w*|sendEmail\w*)$/.test(callee)) return true;
    }
    if (ts.isTaggedTemplateExpression(p)) return true;
    if (ts.isPropertyAssignment(p) && /^(summary|section)$/.test(p.name.getText(sf))) return true;
    // metadata = { title } — заголовок вкладки браузера
    if (ts.isVariableDeclaration(p) && p.name.getText(sf) === "metadata") return true;
  }
  return false;
}

export function collectKeys(root = process.cwd(), { all = true } = {}) {
  const keys = new Set();
  const adminFiles = ["app/admin", "components/admin"].flatMap((d) => walk(path.join(root, d)));
  const libFiles = all
    ? [...LIB_SOURCES.map((f) => path.join(root, f)), ...walk(path.join(root, "lib/actions"))]
    : [];
  for (const file of [...adminFiles, ...libFiles]) {
    const src = readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n) => {
      if (ts.isCallExpression(n) && n.expression.getText(sf) === "tt" && n.arguments[0]) {
        const a = n.arguments[0];
        if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) keys.add(a.text);
      } else if (all && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && CYR.test(n.text) && !skipLiteral(n, sf)) {
        keys.add(n.text);
      } else if (all && ts.isJsxText(n) && CYR.test(n.text)) {
        keys.add(n.text.replace(/\s+/g, " ").trim());
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return keys;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const src = ["lib/admin-i18n/en.ts", "lib/admin-i18n/en-sections.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
  const missing = [...collectKeys()].filter((k) => !src.includes(`${JSON.stringify(k)}:`));
  console.log(process.argv.includes("--missing") ? JSON.stringify(missing, null, 1) : `не переведено: ${missing.length}`);
}
