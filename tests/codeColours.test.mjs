import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE_COLOURS, codeColourStyle, highlightedNodes } from "../src/codeColours.ts";
import { codeLanguageFor } from "../src/codeLanguages.ts";

// Just enough of a document for highlightedNodes: text nodes and spans.
const fakeDoc = {
  createTextNode: (text) => ({ text }),
  createElement: () => ({ className: "", textContent: "" }),
};

/** Colours `code` as the preview does, as [text, class] pairs for the coloured tokens. */
async function colour(lang, code) {
  const support = await codeLanguageFor(lang).load();
  const nodes = highlightedNodes(code, support.language.parser, fakeDoc);
  const text = nodes.map((n) => n.text ?? n.textContent).join("");
  assert.equal(text, code, "the text itself is unchanged");
  return nodes.filter((n) => n.className).map((n) => [n.textContent, n.className]);
}

test("the preview colours code in the block's language", async () => {
  const py = await colour("py", 'def greet(name):\n    return "hi"  # note\n');
  assert.deepEqual(py.find(([s]) => s === "def"), ["def", "hl-keyword"]);
  assert.deepEqual(py.find(([s]) => s === '"hi"'), ['"hi"', "hl-string"]);
  assert.deepEqual(py.find(([s]) => s === "# note"), ["# note", "hl-comment"]);

  const php = await colour("php", "<?php\nfunction total($a) { return 42; }\n");
  assert.deepEqual(php.find(([s]) => s === "function"), ["function", "hl-keyword"]);
  assert.deepEqual(php.find(([s]) => s === "42"), ["42", "hl-number"]);

  const rs = await colour("rs", "fn main() { let v: Vec<i32> = vec![1]; }");
  assert.deepEqual(rs.find(([s]) => s === "Vec"), ["Vec", "hl-type"]);

  const sh = await colour("bash", 'echo "hi" # say it');
  assert.deepEqual(sh.find(([s]) => s === "# say it"), ["# say it", "hl-comment"]);
});

test("every colour class has a rule, using the theme's variables", () => {
  const css = codeColourStyle("#preview-body");
  for (const c of CODE_COLOURS) {
    assert.ok(css.includes(`#preview-body .hl-${c.name} { color: ${c.colour}; }`), c.name);
    assert.match(c.colour, /^var\(--[a-z-]+\)$/, `${c.name} follows the theme`);
  }
});
