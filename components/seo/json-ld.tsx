/**
 * Разметка schema.org. «<», «>» и «&» экранируются: текст из каталога не может
 * закрыть тег <script> и выполнить свой код.
 */
export function JsonLd({ data }: { data: object }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
