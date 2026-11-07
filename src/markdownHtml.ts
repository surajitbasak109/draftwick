import { Marked } from "marked";

/**
 * Turns Markdown into HTML for File > Export as HTML… (`markdownToHtml` for the content,
 * `htmlPage` for the complete page around it).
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

converter.use({
  renderer: {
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
  return converter.parse(markdown, { async: false });
}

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
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Ubuntu, Cantarell, "Noto Sans", sans-serif; }
main { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; overflow-wrap: break-word; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.6em 0 0.6em; }
h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
h1, h2 { padding-bottom: 0.3em; border-bottom: 1px solid var(--line); }
main > :first-child { margin-top: 0; }
p, ul, ol, blockquote, pre, table { margin: 0 0 1em; }
ul, ol { padding-left: 1.6em; }
li + li { margin-top: 0.25em; }
li > input[type="checkbox"] { margin: 0 0.4em 0 -1.3em; vertical-align: middle; }
li:has(> input[type="checkbox"]) { list-style: none; }
a { color: var(--link); }
blockquote { padding: 0 1em; color: var(--muted); border-left: 0.25em solid var(--line); }
code, pre { font: 0.875em/1.5 ui-monospace, "Cascadia Mono", Consolas, "Ubuntu Mono", "DejaVu Sans Mono", monospace; }
code { padding: 0.15em 0.35em; background: var(--code); border-radius: 4px; }
pre { padding: 0.9em 1em; overflow-x: auto; background: var(--code); border-radius: 6px; }
pre code { padding: 0; background: none; font-size: 1em; }
table { border-collapse: collapse; display: block; overflow-x: auto; }
th, td { padding: 0.4em 0.8em; border: 1px solid var(--line); }
th { text-align: left; }
hr { height: 0; margin: 1.5em 0; border: 0; border-top: 1px solid var(--line); }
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
