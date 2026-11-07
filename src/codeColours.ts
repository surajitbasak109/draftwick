import { highlightCode, tagHighlighter, tags as t, type Tag } from "@lezer/highlight";
import type { Language } from "@codemirror/language";
// With ".ts", so Node's test runner can load this file too (tests/codeColours.test.mjs).
import { codeLanguageFor } from "./codeLanguages.ts";

type Parser = Language["parser"];

/**
 * How code in fenced blocks is coloured, in one table shared by the editor (`editor.ts`) and
 * View > Preview, so both always look the same. Colours are the theme's CSS variables
 * (styles.css), so they follow dark and light, and the `theme` setting. Plain names and
 * punctuation keep the normal text colour, so the colours mark only what helps reading code.
 */
export const CODE_COLOURS: { tags: Tag[]; name: string; colour: string }[] = [
  { name: "keyword", colour: "var(--hl-keyword)", tags: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword, t.self, t.tagName, t.angleBracket] },
  { name: "string", colour: "var(--hl-string)", tags: [t.string, t.special(t.string), t.regexp, t.character, t.docString, t.inserted] },
  { name: "number", colour: "var(--hl-number)", tags: [t.number, t.bool, t.null, t.atom, t.unit, t.special(t.variableName), t.constant(t.variableName), t.changed] },
  { name: "comment", colour: "var(--hl-comment)", tags: [t.comment, t.lineComment, t.blockComment, t.docComment] },
  { name: "function", colour: "var(--hl-function)", tags: [t.function(t.variableName), t.function(t.definition(t.variableName)), t.function(t.propertyName), t.macroName] },
  { name: "type", colour: "var(--hl-type)", tags: [t.typeName, t.className, t.namespace, t.definition(t.typeName), t.standard(t.typeName)] },
  { name: "property", colour: "var(--hl-property)", tags: [t.propertyName, t.attributeName, t.labelName] },
  { name: "meta", colour: "var(--hl-muted)", tags: [t.meta, t.annotation, t.escape] },
  { name: "deleted", colour: "var(--danger)", tags: [t.deleted, t.invalid] },
];

/** For the preview: each token gets a plain class such as "hl-keyword". */
const previewHighlighter = tagHighlighter(CODE_COLOURS.map((c) => ({ tag: c.tags, class: `hl-${c.name}` })));

/** The CSS that colours those classes inside `scope`. */
export function codeColourStyle(scope: string): string {
  return CODE_COLOURS.map((c) => `${scope} .hl-${c.name} { color: ${c.colour}; }`).join("\n");
}

/** Code with its tokens wrapped in coloured spans, built as DOM nodes (never parsed as HTML). */
export function highlightedNodes(code: string, parser: Parser, doc: Document = document): Node[] {
  const nodes: Node[] = [];
  highlightCode(
    code,
    parser.parse(code),
    previewHighlighter,
    (text, classes) => {
      if (!classes) {
        nodes.push(doc.createTextNode(text));
        return;
      }
      const span = doc.createElement("span");
      span.className = classes;
      span.textContent = text;
      nodes.push(span);
    },
    () => nodes.push(doc.createTextNode("\n")),
  );
  return nodes;
}

/**
 * Colours every code block in `container` that names a language (```js ...), the way the editor
 * does. Grammars load on first use, so blocks are coloured a moment after the preview opens;
 * `stillCurrent` says whether the preview is still showing what was rendered, so a slow load never
 * touches a preview that has since closed or changed.
 */
export async function highlightCodeBlocks(container: HTMLElement, stillCurrent: () => boolean): Promise<void> {
  const blocks = [...container.querySelectorAll<HTMLElement>("pre > code[class*='language-']")];
  await Promise.all(
    blocks.map(async (code) => {
      const info = [...code.classList].find((c) => c.startsWith("language-"))?.slice("language-".length) ?? "";
      const description = codeLanguageFor(info);
      if (!description) return;
      try {
        const support = await description.load();
        if (!stillCurrent()) return;
        code.replaceChildren(...highlightedNodes(code.textContent ?? "", support.language.parser));
      } catch {
        // The block stays plain; codeLanguages.ts already reported why in the console.
      }
    }),
  );
}
