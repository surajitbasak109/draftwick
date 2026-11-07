import { Marked } from "marked";

/**
 * Turns Markdown into HTML for File > Export as HTML… (`markdownToHtml` for the content,
 * `htmlPage` for the complete page around it) and for View > Preview (`previewHtml`). Both use
 * the same converter and the same content styling (`contentStyle`), so the preview looks like the
 * exported page.
 *
 * Drafts often hold pasted web or chat text, so the result is made safe rather than trusted:
 * HTML written inside the draft is shown as text, not passed through, and only web, mail and
 * in-page links are kept (no `javascript:` and the like). Everything else is plain Markdown
 * (GitHub style: tables, task lists, strikethrough).
 */
const SAFE_URL = /^(https?:|mailto:|#)/i;

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const converter = new Marked({ gfm: true, breaks: false });

/** Heading ids already used in the document being converted; reset for each document. */
let usedIds = new Map<string, number>();

/**
 * The id of a heading, GitHub style, so `[see below](#next-steps)` jumps to "## Next steps":
 * lower case, punctuation dropped, spaces as dashes, and "-1", "-2" added to repeats.
 */
export function headingId(text: string): string {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-") || "section";
  const seen = usedIds.get(base);
  usedIds.set(base, (seen ?? -1) + 1);
  return seen === undefined ? base : `${base}-${seen + 1}`;
}

converter.use({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${escapeHtml(headingId(text))}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
    // Raw HTML in the draft (a <script> tag, an <img onerror=...>) becomes visible text.
    html: ({ text }) => escapeHtml(text),
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!SAFE_URL.test(href.trim())) return inner; // keep the words, drop the link
      const t = title ? ` title="${escapeHtml(title)}"` : "";
      return `<a href="${escapeHtml(href.trim())}"${t}>${inner}</a>`;
    },
    // Pictures would point at files or sites the reader can't reach; keep the description.
    image: ({ text }) => escapeHtml(text),
  },
});

export function markdownToHtml(markdown: string): string {
  usedIds = new Map();
  return converter.parse(markdown, { async: false });
}

/**
 * The same HTML as `markdownToHtml`, with each top-level block (heading, paragraph, list...)
 * marked with the draft line it starts on (`data-line`, 1-based), so the preview can open at the
 * cursor. Blocks are converted one at a time; reference links still work because the whole draft
 * is read first.
 */
export function previewHtml(markdown: string): string {
  usedIds = new Map();
  const tokens = converter.lexer(markdown);
  let line = 1;
  let html = "";
  for (const token of tokens) {
    const part = converter.parser([token]);
    // Mark the block's first element; a block with no element of its own (blank lines) is skipped.
    html += part.replace(/^<([a-z][a-z0-9]*)/, `<$1 data-line="${line}"`);
    line += (token.raw.match(/\n/g) ?? []).length;
  }
  return html;
}

/**
 * How converted Markdown looks, for every element inside `scope`: a comfortable line height,
 * headings, lists, quotes, code and tables. Colours come from the variables --text, --muted,
 * --line, --code and --link, which the exported page defines for itself and the preview takes
 * from the app's theme.
 */
export function contentStyle(scope: string): string {
  const s = scope;
  return `
${s} { overflow-wrap: break-word; line-height: 1.6; }
${s} h1, ${s} h2, ${s} h3, ${s} h4, ${s} h5, ${s} h6 { line-height: 1.25; margin: 1.6em 0 0.6em; }
${s} h1 { font-size: 2em; } ${s} h2 { font-size: 1.5em; } ${s} h3 { font-size: 1.25em; }
${s} h1, ${s} h2 { padding-bottom: 0.3em; border-bottom: 1px solid var(--line); }
${s} > :first-child { margin-top: 0; }
${s} p, ${s} ul, ${s} ol, ${s} blockquote, ${s} pre, ${s} table { margin: 0 0 1em; }
${s} ul, ${s} ol { padding-left: 1.6em; }
${s} li + li { margin-top: 0.25em; }
${s} li > input[type="checkbox"] { margin: 0 0.4em 0 -1.3em; vertical-align: middle; }
${s} li:has(> input[type="checkbox"]) { list-style: none; }
${s} a { color: var(--link); }
${s} blockquote { padding: 0 1em; color: var(--muted); border-left: 0.25em solid var(--line); }
${s} code, ${s} pre { font: 0.875em/1.5 ui-monospace, "Cascadia Mono", Consolas, "Ubuntu Mono", "DejaVu Sans Mono", monospace; }
${s} code { padding: 0.15em 0.35em; background: var(--code); border-radius: 4px; }
${s} pre { padding: 0.9em 1em; overflow-x: auto; background: var(--code); border-radius: 6px; }
${s} pre code { padding: 0; background: none; font-size: 1em; }
${s} table { border-collapse: collapse; display: block; overflow-x: auto; }
${s} th, ${s} td { padding: 0.4em 0.8em; border: 1px solid var(--line); }
${s} th { text-align: left; }
${s} hr { height: 0; margin: 1.5em 0; border: 0; border-top: 1px solid var(--line); }
`;
}

/** The font of converted Markdown, in the exported page and in the preview. */
export const CONTENT_FONT = `system-ui, -apple-system, "Segoe UI", Ubuntu, Cantarell, "Noto Sans", sans-serif`;

/**
 * The styling of an exported page: system fonts, a comfortable reading width, and light or dark
 * following the reader's system. Everything is inside the page, so it needs no other files and
 * looks the same wherever it is opened or sent.
 */
const PAGE_STYLE = `
:root { color-scheme: light dark; --text: #1f2328; --muted: #59636e; --line: #d1d9e0; --code: #f3f4f6; --link: #0969da; --bg: #ffffff; }
@media (prefers-color-scheme: dark) {
  :root { --text: #e6e6e6; --muted: #9ba3ad; --line: #3a4048; --code: #23272e; --link: #58a6ff; --bg: #16181c; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 ${CONTENT_FONT}; }
main { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
${contentStyle("main")}
@media print { body { background: #fff; color: #000; } main { max-width: none; padding: 0; } }
`;

/** A complete HTML page with `title` in the browser tab and `markdown` as its content. */
export function htmlPage(title: string, markdown: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Draftwick">
<title>${escapeHtml(title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
${markdownToHtml(markdown)}</main>
</body>
</html>
`;
}
