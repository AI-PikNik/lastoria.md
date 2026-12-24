/**
 * Расчёт расхода склада по заказу (без базы — покрыт тестами).
 * Рецепт товара: строки с variantKey = null — для всех вариантов; если у
 * варианта есть свои строки, они заменяют базовые целиком.
 * Кусок пиццы списывает 1/N рецепта (N — кусков в пицце), по базовому рецепту.
 */

export const STOCK_UNITS = ["KG", "G", "L", "ML", "PCS"] as const;
export type StockUnitCode = (typeof STOCK_UNITS)[number];

export const UNIT_LABELS: Record<StockUnitCode, string> = { KG: "кг", G: "г", L: "л", ML: "мл", PCS: "шт" };

export interface RecipeLineLite {
  productId: string;
  variantKey: string | null;
  stockItemId: string;
  quantity: number;
}

export interface ConsumptionItem {
  productId: string | null;
  variantKey: string | null;
  qty: number;
  isSlice: boolean;
  /** Кусков в пицце (для isSlice) */
  sliceCount?: number | null;
}

/** Округление до 0,001 — точность хранения на складе */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Строки рецепта для товара и варианта (варианта — если есть, иначе базовые) */
export function recipeFor(lines: RecipeLineLite[], productId: string, variantKey: string | null): RecipeLineLite[] {
  const own = lines.filter((l) => l.productId === productId);
  if (variantKey) {
    const variantLines = own.filter((l) => l.variantKey === variantKey);
    if (variantLines.length > 0) return variantLines;
  }
  const base = own.filter((l) => l.variantKey === null);
  if (base.length > 0 || !variantKey) return base;
  return [];
}

/** Сколько каждой позиции склада уходит на заказ: stockItemId → количество */
export function orderConsumption(items: ConsumptionItem[], lines: RecipeLineLite[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const item of items) {
    if (!item.productId || item.qty <= 0) continue;
    let recipe: RecipeLineLite[];
    let factor = item.qty;
    if (item.isSlice) {
      recipe = recipeFor(lines, item.productId, null);
      // У пиццы только с рецептами вариантов — берём первый вариант
      if (recipe.length === 0) {
        const firstVariant = lines.find((l) => l.productId === item.productId)?.variantKey ?? null;
        recipe = firstVariant ? recipeFor(lines, item.productId, firstVariant) : [];
      }
      factor = item.qty / Math.max(item.sliceCount ?? 1, 1);
    } else {
      recipe = recipeFor(lines, item.productId, item.variantKey);
    }
    for (const line of recipe) {
      total.set(line.stockItemId, round3((total.get(line.stockItemId) ?? 0) + line.quantity * factor));
    }
  }
  return total;
}

/**
 * Что нужно провести по складу, чтобы списание по заказу стало равно нужному:
 * already — уже списано по заказу (положительные числа = расход).
 * Ответ: stockItemId → изменение остатка (− списать ещё, + вернуть).
 */
export function stockDiff(desired: Map<string, number>, already: Map<string, number>): Map<string, number> {
  const diff = new Map<string, number>();
  for (const id of new Set([...desired.keys(), ...already.keys()])) {
    const delta = round3((already.get(id) ?? 0) - (desired.get(id) ?? 0));
    if (Math.abs(delta) >= 0.0005) diff.set(id, delta);
  }
  return diff;
}

/** Сколько штук товара можно приготовить из остатков (null — нет рецепта) */
export function portionsAvailable(recipe: RecipeLineLite[], stock: Map<string, number>): number | null {
  if (recipe.length === 0) return null;
  let min = Infinity;
  for (const line of recipe) {
    if (line.quantity <= 0) continue;
    min = Math.min(min, Math.floor((stock.get(line.stockItemId) ?? 0) / line.quantity + 1e-9));
  }
  return min === Infinity ? null : Math.max(min, 0);
}

/** «1,250 кг», «12 шт» */
/** «1,25 кг». translate — перевод единицы для английской админки (tt) */
export function formatQty(value: number, unit: StockUnitCode, translate?: (text: string) => string): string {
  const digits = unit === "PCS" ? 0 : 3;
  const text = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(round3(value));
  return `${text} ${translate ? translate(UNIT_LABELS[unit]) : UNIT_LABELS[unit]}`;
}

/** Сравнение названий без учёта регистра, «ё» и лишних пробелов */
export function normalizeStockName(name: string): string {
  return name.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

export interface StockNameSuggestion<T> {
  /** Уже есть на складе — предложить приход вместо дубля */
  existing: T[];
  /** Названия из каталога (товары для перепродажи), которых на складе ещё нет */
  catalog: string[];
  /** Позиция с точно таким же названием */
  exact: T | null;
}

/** Подсказки при вводе названия новой позиции склада */
export function suggestStockNames<T extends { name: string }>(
  query: string,
  items: T[],
  catalogNames: string[],
  limit = 6
): StockNameSuggestion<T> {
  const q = normalizeStockName(query);
  if (q.length < 2) return { existing: [], catalog: [], exact: null };
  const rank = (name: string) => (normalizeStockName(name).startsWith(q) ? 0 : 1);
  const existing = items
    .filter((i) => normalizeStockName(i.name).includes(q))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "ru"))
    .slice(0, limit);
  const taken = new Set(items.map((i) => normalizeStockName(i.name)));
  const catalog = [...new Set(catalogNames)]
    .filter((n) => normalizeStockName(n).includes(q) && !taken.has(normalizeStockName(n)))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "ru"))
    .slice(0, Math.max(0, limit - existing.length));
  return { existing, catalog, exact: items.find((i) => normalizeStockName(i.name) === q) ?? null };
}

/**
 * Подсказки из ранее введённых значений (поставщики и т. п.). values — по
 * свежести использования; пустой ввод — последние; иначе совпадения по
 * части слова, сначала те, что начинаются с введённого. Точное совпадение
 * не подсказываем — оно уже введено.
 */
export function suggestValues(query: string, values: string[], limit = 8): string[] {
  const q = normalizeStockName(query);
  // Дубли с разным регистром — оставляем самое свежее написание
  const seen = new Map<string, string>();
  for (const v of values) if (v.trim() && !seen.has(normalizeStockName(v))) seen.set(normalizeStockName(v), v.trim());
  const unique = [...seen.values()];
  if (!q) return unique.slice(0, limit);
  const starts = unique.filter((v) => normalizeStockName(v).startsWith(q) && normalizeStockName(v) !== q);
  const contains = unique.filter((v) => !normalizeStockName(v).startsWith(q) && normalizeStockName(v).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/* ─────────────── Подтверждение складских операций ─────────────── */

export type ManualStockOp = "RECEIPT" | "WRITE_OFF" | "INVENTORY";
export const MANUAL_STOCK_OPS: ManualStockOp[] = ["RECEIPT", "WRITE_OFF", "INVENTORY"];

export interface StockPolicy {
  /** Ответственные за складской учёт (активные, с доступом к складу) */
  responsibleIds: string[];
  /** Какие операции остальных идут на подтверждение */
  approvalTypes: ManualStockOp[];
}

/** Из настроек: только известные операции, без повторов */
export function parseApprovalTypes(value: unknown): ManualStockOp[] {
  if (!Array.isArray(value)) return [];
  return MANUAL_STOCK_OPS.filter((op) => value.includes(op));
}

/**
 * Нужна ли заявка: ответственный назначен, операция в списке, а сотрудник —
 * не ответственный. Если ответственных нет, всё проводится сразу, как раньше.
 */
export function needsStockApproval(policy: StockPolicy, userId: string, type: ManualStockOp): boolean {
  return policy.responsibleIds.length > 0 && policy.approvalTypes.includes(type) && !policy.responsibleIds.includes(userId);
}

/* ─────────────── Показ товара на сайте по складу ─────────────── */

export interface AvailabilityProductInput {
  id: string;
  /** «Показывать на сайте без учёта склада» */
  forceShow: boolean;
  /** Ключи вариантов (пусто — товар без вариантов) */
  variantKeys: string[];
}

export interface ProductAvailability {
  visible: boolean;
  /** Почему скрыт: нет рецепта (ни у одного варианта) или не хватает остатков */
  reason: "no-recipe" | "no-stock" | null;
  /** Варианты, которые сейчас не приготовить (на странице товара скрываются) */
  unavailableVariants: string[];
  /** Позиции склада, которых не хватает хотя бы на одну штуку */
  missingStockItemIds: string[];
}

/**
 * Товар виден на сайте, если включён принудительный показ или хотя бы один его
 * вариант (или сам товар без вариантов) имеет рецепт и из остатков можно
 * приготовить минимум одну штуку.
 */
export function productAvailability(
  products: AvailabilityProductInput[],
  lines: RecipeLineLite[],
  stock: Map<string, number>
): Map<string, ProductAvailability> {
  const result = new Map<string, ProductAvailability>();
  for (const product of products) {
    const options: (string | null)[] = product.variantKeys.length ? product.variantKeys : [null];
    const unavailableVariants: string[] = [];
    const missing = new Set<string>();
    let anyRecipe = false;
    let anyAvailable = false;
    for (const key of options) {
      const recipe = recipeFor(lines, product.id, key);
      const portions = portionsAvailable(recipe, stock);
      if (portions === null) {
        if (key) unavailableVariants.push(key);
        continue;
      }
      anyRecipe = true;
      if (portions >= 1) {
        anyAvailable = true;
      } else {
        if (key) unavailableVariants.push(key);
        for (const line of recipe) {
          if (line.quantity > 0 && (stock.get(line.stockItemId) ?? 0) + 1e-9 < line.quantity) missing.add(line.stockItemId);
        }
      }
    }
    if (product.forceShow) {
      result.set(product.id, { visible: true, reason: null, unavailableVariants: [], missingStockItemIds: [] });
      continue;
    }
    result.set(product.id, {
      visible: anyAvailable,
      reason: anyAvailable ? null : anyRecipe ? "no-stock" : "no-recipe",
      unavailableVariants: anyAvailable ? unavailableVariants : [],
      missingStockItemIds: anyAvailable ? [] : [...missing],
    });
  }
  return result;
}

/**
 * Видимость на сайте при нескольких складах: товар виден, если его можно
 * приготовить хотя бы на одном складе; вариант недоступен, только если его нельзя
 * приготовить ни на одном складе, где товар есть.
 */
export function mergeAvailability(perWarehouse: Map<string, ProductAvailability>[]): Map<string, ProductAvailability> {
  if (perWarehouse.length === 1) return perWarehouse[0];
  const result = new Map<string, ProductAvailability>();
  const ids = new Set(perWarehouse.flatMap((m) => [...m.keys()]));
  for (const id of ids) {
    const all = perWarehouse.map((m) => m.get(id)).filter((a): a is ProductAvailability => !!a);
    const visible = all.filter((a) => a.visible);
    if (visible.length === 0) {
      result.set(id, all[0]);
      continue;
    }
    // Вариант недоступен везде, где товар виден
    const unavailable = visible
      .map((a) => new Set(a.unavailableVariants))
      .reduce((acc, set) => new Set([...acc].filter((k) => set.has(k))));
    result.set(id, { visible: true, reason: null, unavailableVariants: [...unavailable], missingStockItemIds: [] });
  }
  return result;
}

/* ─────────────── Смена единицы измерения ─────────────── */

/**
 * Множитель пересчёта количеств при смене единицы: кг ↔ г и л ↔ мл — ×1000 / ÷1000.
 * Для остальных пар (шт ↔ кг, кг ↔ л) — 1: единица была выбрана по ошибке, числа
 * остаются; при необходимости множитель задают вручную (1 шт = 0,5 кг → 0,5).
 */
export function suggestedUnitFactor(from: StockUnitCode, to: StockUnitCode): number {
  const pair = `${from}>${to}`;
  if (pair === "KG>G" || pair === "L>ML") return 1000;
  if (pair === "G>KG" || pair === "ML>L") return 0.001;
  return 1;
}

/** Количество в новой единице (3 знака — как в базе) */
export function convertQty(value: number, factor: number): number {
  return Math.round(value * factor * 1000) / 1000;
}
