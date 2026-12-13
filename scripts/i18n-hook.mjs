#!/usr/bin/env node
/**
 * Инструмент разработчика: добавляет `const tt = useAdminT()` (клиент) или
 * `const tt = await getAdminT()` (сервер) в начало функций, где используется
 * tt(…), но он ещё не объявлен. Использование: node scripts/i18n-hook.mjs <файлы>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");

for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const isClient = /^\s*["']use client["']/.test(src);
  const edits = [];
  const declares = (fn) => fn.body && ts.isBlock(fn.body) && /const tt = /.test(fn.body.getText(sf));
  const visitFns = (node) => {
    if ((ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && node.body && ts.isBlock(node.body)) {
      const name = node.name?.text ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name.getText(sf) : "");
      // Только компоненты (С заглавной) и хуки (use…) верхнего уровня
      if (/^[A-Z]|^use[A-Z]/.test(name) && !declares(node)) {
        let uses = false;
        const find = (n) => {
          if (ts.isCallExpression(n) && n.expression.getText(sf) === "tt") uses = true;
          if (!uses) ts.forEachChild(n, find);
        };
        find(node.body);
        // tt есть, но объявлен ли во внешней функции?
        let outer = node.parent;
        let inherited = false;
        while (outer) {
          if ((ts.isFunctionDeclaration(outer) || ts.isArrowFunction(outer)) && declares(outer)) inherited = true;
          outer = outer.parent;
        }
        if (uses && !inherited) {
          const line = isClient || /^use[A-Z]/.test(name) ? "\n  const tt = useAdminT();" : "\n  const tt = await getAdminT();";
          edits.push({ at: node.body.getStart(sf) + 1, text: line });
          if (!isClient && !/^use/.test(name) && !node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) {
            const at = ts.isFunctionDeclaration(node) ? node.getStart(sf) + node.getText(sf).indexOf("function") : node.getStart(sf);
            edits.push({ at, text: "async " });
          }
        }
      }
    }
    ts.forEachChild(node, visitFns);
  };
  visitFns(sf);
  if (!edits.length) continue;
  let out = src;
  for (const e of edits.sort((a, b) => b.at - a.at)) out = out.slice(0, e.at) + e.text + out.slice(e.at);
  const needClient = edits.some((e) => e.text.includes("useAdminT"));
  const needServer = edits.some((e) => e.text.includes("getAdminT"));
  const add = [];
  if (needClient && !/import \{[^}]*\buseAdminT\b/.test(out)) add.push('import { useAdminT } from "@/components/admin/admin-i18n";\n');
  if (needServer && !/import \{[^}]*\bgetAdminT\b/.test(out)) add.push('import { getAdminT } from "@/lib/admin-i18n/server";\n');
  if (add.length) {
    const last = [...out.matchAll(/^import [^;]+;\n/gm)].pop();
    const at = last ? last.index + last[0].length : 0;
    out = out.slice(0, at) + add.join("") + out.slice(at);
  }
  writeFileSync(file, out);
  console.error(`${file}: +${edits.filter((e) => e.text.includes("tt")).length}`);
}
