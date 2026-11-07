import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";

/**
 * Which language highlights a fenced code block in the editor, from the word after the opening
 * fence (```js, ```php, ```bash...). CodeMirror's language set covers about 140 languages; each
 * grammar is loaded only the first time a block uses it, so drafts without code cost nothing.
 *
 * Its names and aliases miss some short forms people often type, so these map to the full name.
 */
const ALIASES: Record<string, string> = {
  rs: "rust",
  py: "python",
  md: "markdown",
  kt: "kotlin",
  kts: "kotlin",
  mjs: "javascript",
  cjs: "javascript",
  golang: "go",
  h: "c",
  hpp: "c++",
  cc: "c++",
  cxx: "c++",
  pl: "perl",
  ps1: "powershell",
  pwsh: "powershell",
  patch: "diff",
  svg: "xml",
  console: "shell",
  shellsession: "shell",
  "shell-session": "shell",
  docker: "dockerfile",
  htm: "html",
  json5: "json",
  jsonc: "json",
};

/**
 * The same languages, but a grammar that fails to load says so in the console (the dev log shows
 * it) instead of leaving the block silently plain.
 */
const reporting = languages.map((d) =>
  LanguageDescription.of({
    name: d.name,
    alias: d.alias,
    extensions: d.extensions,
    load: () =>
      d.load().catch((e: unknown) => {
        console.warn(`Couldn't load the ${d.name} highlighting:`, e);
        throw e;
      }),
  }),
);

/** The language for a code block's info string ("js", "Rust", "ts title=x"), or null if unknown. */
export function codeLanguageFor(info: string): LanguageDescription | null {
  const word = info.trim().split(/\s+/)[0]?.toLowerCase().replace(/^\{?\.?/, "").replace(/\}$/, "") ?? "";
  if (word === "") return null;
  const name = ALIASES[word] ?? word;
  return LanguageDescription.matchLanguageName(reporting, name, false);
}
