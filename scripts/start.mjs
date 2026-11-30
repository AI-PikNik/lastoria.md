#!/usr/bin/env node
/**
 * Запуск готового сайта: `npm start` / `yarn start` (поле «Run opt» в aaPanel).
 *
 * Зачем отдельный скрипт: в команде `next start -p ${PORT:-3000}` порт
 * подставляет оболочка ДО того, как Next.js прочитает .env, поэтому PORT из
 * .env не действовал. Здесь .env читается заранее.
 *
 * Откуда берётся порт (по порядку):
 *   1. переменная окружения PORT (если её задала панель или вы в Terminal);
 *   2. PORT из .env;
 *   3. 3000.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const fromEnvironment = process.env.PORT;
// @next/env — тот же загрузчик .env, что у Next.js; уже заданные переменные он не перезаписывает
const { loadEnvConfig } = require(require.resolve("@next/env", { paths: [require.resolve("next/package.json")] }));
loadEnvConfig(root, false, { info: () => {}, error: console.error });

const raw = (process.env.PORT ?? "").trim() || "3000";
const port = Number(raw);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Неверный PORT="${raw}": нужно целое число от 1 до 65535 (.env или переменная окружения).`);
  process.exit(1);
}
const source = fromEnvironment?.trim() ? "переменная окружения PORT" : process.env.PORT ? "PORT из .env" : "по умолчанию";
console.log(`La Storia: запуск на порту ${port} (${source})`);

const next = require.resolve("next/dist/bin/next", { paths: [root] });
const child = spawn(process.execPath, [next, "start", "-p", String(port), ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});

// Restart/Stop в панели присылают сигнал — передаём его сайту и выходим вместе с ним
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
