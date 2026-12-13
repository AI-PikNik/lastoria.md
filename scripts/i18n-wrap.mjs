#!/usr/bin/env node
/**
 * Инструмент разработчика: оборачивает русские тексты интерфейса админки в
 * функцию перевода tt("…") (см. lib/admin-i18n). Использование:
 *   node scripts/i18n-wrap.mjs <файлы.tsx…>
 * Что оборачивается: текст в JSX, строковые атрибуты (placeholder, title,
 * aria-label…), аргументы toast/askConfirm/setError и строки-шаблоны внутри
 * JSX. Строки вне компонентов (константы модуля) не трогаются — их
 * переводят при выводе. В начало компонента добавляется
 * const tt = useAdminT() (клиент) или await getAdminT() (сервер).
 * Печатает найденные строки — их нужно добавить в lib/admin-i18n/en.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");

const CYR = /[А-Яа-яЁё]/;
const ATTRS = new Set(["placeholder", "title", "aria-label", "label", "hint", "description", "confirmText", "alt", "emptyText", "searchPlaceholder"]);
const CALLS = new Set(["toast.success", "toast.error", "toast.info", "toast.warning", "toast", "askConfirm", "setError", "setFormError", "alert"]);
const PROPS = new Set(["label", "title", "description", "hint", "placeholder", "name", "text", "error"]);
const keys = new Set();

function isComponentFn(node) {
  const name = node.name?.text ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name.text : null);
  return !!name && /^[A-Z]/.test(name);
}

function enclosingComponent(node) {
  let cur = node.parent;
  let found = null;
  while (cur) {
    if ((ts.isFunctionDeclaration(cur) || ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) && isComponentFn(cur)) found = cur;
    cur = cur.parent;
  }
  return found;
}

function templateToCall(node, sf) {
  // `Заказ №${n} готов` → tt("Заказ №{0} готов", { 0: n })
  let text = node.head.text;
  const values = [];
  node.templateSpans.forEach((span, i) => {
    text += `{${i}}` + span.literal.text;
    values.push(`${i}: ${span.expression.getText(sf)}`);
  });
  keys.add(text);
  return `tt(${JSON.stringify(text)}, { ${values.join(", ")} })`;
}

for (const file of process.argv.slice(2)) {
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const isClient = /^\s*["']use client["']/.test(source);
  const edits = [];
  const components = new Set();
  const skipped = [];

  const add = (node, replacement) => {
    const comp = enclosingComponent(node);
    if (!comp) {
      skipped.push(node.getText(sf).slice(0, 60));
      return;
    }
    components.add(comp);
    edits.push({ start: node.getStart(sf), end: node.getEnd(), text: replacement });
  };

  const isTt = (n) => ts.isCallExpression(n) && n.expression.getText(sf) === "tt";
  const visit = (node) => {
    // Сообщения с сервера (result.error и т. п.) — переводятся по словарю при показе
    if (ts.isCallExpression(node) && CALLS.has(node.expression.getText(sf)) && node.arguments[0]) {
      const a = node.arguments[0];
      const literal = ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a) || ts.isTemplateExpression(a);
      const empty = a.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(a) && a.text === "undefined");
      if (!literal && !empty && !isTt(a) && !ts.isObjectLiteralExpression(a) && !ts.isArrowFunction(a)) {
        add(a, `tt(${a.getText(sf)})`);
        return;
      }
    }
    // {error} / {formError} / {errors.name} в JSX — текст ошибки с сервера
    if (ts.isJsxExpression(node) && node.expression && ts.isJsxElement(node.parent)) {
      const e = node.expression;
      const text = e.getText(sf);
      if (/^(error|formError|message|errors\.\w+|fieldErrors\.\w+|errors\[[^\]]+\]|state\.error|result\.error)$/.test(text)) {
        add(e, `tt(${text})`);
        return;
      }
    }
    if (ts.isJsxText(node) && CYR.test(node.text)) {
      const raw = node.getText(sf);
      const trimmed = raw.replace(/\s+/g, " ").trim();
      if (trimmed) {
        const lead = raw.match(/^\s*/)[0];
        const trail = raw.match(/\s*$/)[0];
        keys.add(trimmed);
        const comp = enclosingComponent(node);
        if (comp) {
          components.add(comp);
          // Пробелы внутри строки JSX значимы — сохраняем их как {" "}
          const pre = lead && !lead.includes("\n") ? '{" "}' : lead;
          const post = trail && !trail.includes("\n") ? '{" "}' : trail;
          edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `${pre}{tt(${JSON.stringify(trimmed)})}${post}` });
        } else skipped.push(trimmed.slice(0, 60));
      }
      return;
    }
    if (ts.isStringLiteral(node) && CYR.test(node.text)) {
      const p = node.parent;
      if (ts.isJsxAttribute(p) && ATTRS.has(p.name.getText(sf))) {
        keys.add(node.text);
        add(node, `{tt(${JSON.stringify(node.text)})}`);
        return;
      }
      if (ts.isCallExpression(p) && CALLS.has(p.expression.getText(sf))) {
        keys.add(node.text);
        add(node, `tt(${JSON.stringify(node.text)})`);
        return;
      }
      if (ts.isPropertyAssignment(p) && PROPS.has(p.name.getText(sf)) && enclosingComponent(node)) {
        keys.add(node.text);
        add(node, `tt(${JSON.stringify(node.text)})`);
        return;
      }
      if (ts.isJsxExpression(p) || ts.isConditionalExpression(p) || (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
        // {cond ? "Да" : "Нет"} внутри JSX
        let q = p;
        while (q && !ts.isJsxExpression(q) && !ts.isBlock(q) && !ts.isSourceFile(q)) q = q.parent;
        if (q && ts.isJsxExpression(q)) {
          keys.add(node.text);
          add(node, `tt(${JSON.stringify(node.text)})`);
          return;
        }
      }
    }
    if (ts.isNoSubstitutionTemplateLiteral(node) && CYR.test(node.text)) {
      let q = node.parent;
      while (q && !ts.isJsxExpression(q) && !ts.isCallExpression(q) && !ts.isBlock(q)) q = q.parent;
      if (q && (ts.isJsxExpression(q) || (ts.isCallExpression(q) && CALLS.has(q.expression.getText(sf))))) {
        keys.add(node.text);
        add(node, `tt(${JSON.stringify(node.text)})`);
        return;
      }
    }
    if (ts.isTemplateExpression(node) && CYR.test(node.getText(sf))) {
      let q = node.parent;
      while (q && !ts.isJsxExpression(q) && !ts.isCallExpression(q) && !ts.isBlock(q) && !ts.isJsxAttribute(q)) q = q.parent;
      const inJsx = q && (ts.isJsxExpression(q) || ts.isJsxAttribute(q));
      const inCall = q && ts.isCallExpression(q) && CALLS.has(q.expression.getText(sf));
      // Вложенные шаблоны не трогаем — их переводят вручную
      if ((inJsx || inCall) && !node.templateSpans.some((s) => ts.isTemplateExpression(s.expression))) {
        add(node, templateToCall(node, sf));
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (edits.length === 0) {
    console.error(`${file}: нечего переводить${skipped.length ? ` (вне компонентов: ${skipped.length})` : ""}`);
    continue;
  }

  // Хук/вызов перевода в начало каждого компонента
  for (const comp of components) {
    const body = comp.body;
    if (!body || !ts.isBlock(body)) {
      // Стрелка без тела: () => (<div/>) → () => { const tt = …; return (<div/>); }
      const expr = body.getText(sf);
      const line = isClient ? "const tt = useAdminT();" : "const tt = await getAdminT();";
      edits.push({ start: body.getStart(sf), end: body.getEnd(), text: `{ ${line} return ${expr}; }`, wrapsBody: true });
      continue;
    }
    if (body.getText(sf).includes("const tt =")) continue;
    const line = isClient ? "\n  const tt = useAdminT();" : "\n  const tt = await getAdminT();";
    edits.push({ start: body.getStart(sf) + 1, end: body.getStart(sf) + 1, text: line });
    if (!isClient && !comp.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      // async — перед словом function (после export/default) или перед параметрами стрелки
      const at = ts.isFunctionDeclaration(comp) || ts.isFunctionExpression(comp)
        ? comp.getStart(sf) + comp.getText(sf).indexOf("function")
        : comp.getStart(sf);
      edits.push({ start: at, end: at, text: "async " });
    }
  }

  // Применяем с конца; правки внутри тела-стрелки уже не применить — такие стрелки переводим вручную
  const wraps = edits.filter((e) => e.wrapsBody);
  let out = source;
  const ordered = edits
    .filter((e) => !e.wrapsBody && !wraps.some((w) => e.start >= w.start && e.end <= w.end))
    .sort((a, b) => b.start - a.start || b.end - a.end);
  for (const e of ordered) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (wraps.length) console.error(`${file}: стрелки без тела (${wraps.length}) — переведите вручную`);

  const importLine = isClient
    ? 'import { useAdminT } from "@/components/admin/admin-i18n";\n'
    : 'import { getAdminT } from "@/lib/admin-i18n/server";\n';
  if (!out.includes(importLine.trim())) {
    const lastImport = [...out.matchAll(/^import [^;]+;\n/gm)].pop();
    const at = lastImport ? lastImport.index + lastImport[0].length : 0;
    out = out.slice(0, at) + importLine + out.slice(at);
  }
  writeFileSync(file, out);
  console.error(`${file}: строк ${edits.length}${skipped.length ? `, вне компонентов: ${skipped.join(" | ")}` : ""}`);
}
console.log(JSON.stringify([...keys], null, 0));
