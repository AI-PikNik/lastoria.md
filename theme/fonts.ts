/**
 * ШРИФТЫ ТЕМЫ
 * Чтобы сменить шрифт сайта — поменяйте импорт здесь; остальной код
 * использует только CSS-переменные --ff-display / --ff-accent / --ff-body.
 */
import { Cormorant_Garamond, Playfair_Display, Source_Sans_3 } from "next/font/google";

/*
 * Заранее (preload) грузится только основной шрифт текста. Заголовочный и
 * курсивный — по мере надобности: иначе браузер с первых миллисекунд качал
 * ~15 файлов шрифтов (~500 КБ) с тем же приоритетом, что и главная картинка,
 * и на телефоне/планшете она появлялась на 1–1,5 с позже (LCP). Пока шрифт
 * грузится, виден запасной с подогнанными размерами — текст не прыгает.
 */

/** Заголовки и логотип — выразительная антиква, как на вывеске постера */
export const displayFont = Playfair_Display({
  variable: "--ff-display",
  subsets: ["latin", "latin-ext", "cyrillic"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});

/** Подзаголовки и слоганы — курсивная антиква ("Pizzeria tradizionale italiana") */
export const accentFont = Cormorant_Garamond({
  variable: "--ff-accent",
  subsets: ["latin", "latin-ext", "cyrillic"],
  // На сайте только курсив (обычный и полужирный) — прямое начертание и 700 не грузим
  weight: ["500", "600"],
  style: ["italic"],
  display: "swap",
  preload: false,
});

/** Основной текст — гуманистический гротеск, хорошо читается на телефоне */
export const bodyFont = Source_Sans_3({
  variable: "--ff-body",
  subsets: ["latin", "latin-ext", "cyrillic"],
  display: "swap",
});

export const fontVariables = `${displayFont.variable} ${accentFont.variable} ${bodyFont.variable}`;
