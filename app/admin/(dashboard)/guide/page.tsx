import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { ArrowUp } from "lucide-react";
import { getAdminLocale, getAdminT } from "@/lib/admin-i18n/server";
import { isAdminLocale } from "@/lib/admin-i18n/core";
import { headingSlug } from "@/lib/guide";
import { cn } from "@/lib/utils";

export const metadata = { title: "Руководство" };

const REPO = "https://github.com/AI-PikNik/lastoria.md/blob/claude/confident-goldberg-578xog";

function textOf(children: React.ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textOf).join("");
  if (children && typeof children === "object" && "props" in children) return textOf((children as { props: { children?: React.ReactNode } }).props.children);
  return "";
}

/** Руководство пользователя (docs/user-guide.*.md) прямо в админке, на языке админки */
export default async function GuidePage({ searchParams }: PageProps<"/admin/guide">) {
  const query = await searchParams;
  const locale = isAdminLocale(query.lang) ? query.lang : await getAdminLocale();
  const tt = await getAdminT();
  const markdown = await readFile(path.join(process.cwd(), "docs", `user-guide.${locale}.md`), "utf8");
  // Первая строка-ссылка на другую версию и README — заменяется переключателем ниже
  const body = markdown.replace(/^.*(user-guide\.(ru|en)\.md).*\n/m, "");

  const seen = new Map<string, number>();
  const heading = (Tag: "h1" | "h2" | "h3") =>
    function Heading({ children }: { children?: React.ReactNode }) {
      const base = headingSlug(textOf(children));
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      const id = n ? `${base}-${n}` : base;
      return (
        <Tag id={id} className={cn("scroll-mt-20 font-display font-bold", Tag === "h1" ? "text-3xl" : Tag === "h2" ? "mt-10 border-b border-border pb-1 text-2xl" : "mt-6 text-lg")}>
          {children}
        </Tag>
      );
    };

  const components: Components = {
    h1: heading("h1"),
    h2: heading("h2"),
    h3: heading("h3"),
    a: ({ href = "", children }) => {
      if (href.startsWith("#")) return <a href={href} className="text-primary underline underline-offset-2">{children}</a>;
      const guide = href.match(/^user-guide\.(ru|en)\.md(#.*)?$/);
      if (guide) return <Link href={`/admin/guide?lang=${guide[1]}${guide[2] ?? ""}`} className="text-primary underline">{children}</Link>;
      const target = href.startsWith("../") ? `${REPO}/${href.slice(3)}` : href;
      return <a href={target} target="_blank" rel="noopener noreferrer" className="text-primary underline">{children}</a>;
    },
    // eslint-disable-next-line @next/next/no-img-element -- скриншоты руководства отдаёт маршрут /admin/guide/img
    img: ({ src = "", alt = "" }) => <img src={String(src).replace(/^images\//, "/admin/guide/img/")} alt={alt} loading="lazy" className="my-3 rounded-lg border border-border shadow-sm" />,
    table: ({ children }) => (
      <div className="my-3 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className="border-b border-border bg-surface px-3 py-2 text-left font-semibold">{children}</th>,
    td: ({ children }) => <td className="border-b border-border px-3 py-2 align-top">{children}</td>,
    ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-6">{children}</ul>,
    ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-6">{children}</ol>,
    p: ({ children }) => <p className="my-2 leading-relaxed">{children}</p>,
    code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{children}</code>,
    hr: () => <hr className="my-8 border-border" />,
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2 text-sm">
        <span className="text-muted-foreground">{tt("Язык руководства:")}</span>
        <Link href="/admin/guide?lang=ru" className={cn("rounded-md border px-2 py-1", locale === "ru" ? "border-primary bg-primary text-primary-foreground" : "border-border")}>Русский</Link>
        <Link href="/admin/guide?lang=en" className={cn("rounded-md border px-2 py-1", locale === "en" ? "border-primary bg-primary text-primary-foreground" : "border-border")}>English</Link>
      </div>
      <article className="rounded-xl border border-border bg-card p-5 md:p-8">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {body}
        </ReactMarkdown>
      </article>
      <a href="#" className="fixed bottom-5 right-5 flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg" title={tt("К оглавлению")} aria-label={tt("К оглавлению")}>
        <ArrowUp className="size-5" />
      </a>
    </div>
  );
}
