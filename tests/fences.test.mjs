import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { closingFenceIndent } from "../src/fences.ts";

/** A Markdown document with the cursor at "|": what indentation typing `char` there would give. */
function indentFor(doc, char = "`") {
  const pos = doc.indexOf("|");
  const state = EditorState.create({
    doc: doc.replace("|", ""),
    extensions: markdown({ base: markdownLanguage }),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return closingFenceIndent(state, pos, char);
}

test("an auto-indented closing fence moves back to the opening fence's indentation", () => {
  assert.equal(indentFor("```python\ndef f():\n    return 1\n    ``|"), "");
  assert.equal(indentFor("```php\n<?php\n\t``|"), "");
  assert.equal(indentFor("~~~sh\n  echo hi\n  ~~|", "~"), "");
});

test("inside a list the opening fence's own indentation is kept", () => {
  assert.equal(indentFor("- item\n\n  ```js\n  x();\n      ``|"), "  ");
});

test("nothing changes when the fence is already where it belongs", () => {
  assert.equal(indentFor("```js\nx();\n``|"), null);
  assert.equal(indentFor("- item\n\n  ```js\n  x();\n  ``|"), null);
});

test("only a fence that really closes the block is moved", () => {
  // Not the closing kind: a different character, or fewer than the opening fence has.
  assert.equal(indentFor("```js\n    ~~|", "~"), null);
  assert.equal(indentFor("````md\n    ``|"), null);
  // Text after the cursor, or other text before the backticks on the line.
  assert.equal(indentFor("```js\n    ``|x"), null);
  assert.equal(indentFor("```js\n    a ``|"), null);
  // Not inside a code block at all (an indented code block stays as it is).
  assert.equal(indentFor("Some text\n\n    ``|"), null);
  // The opening fence itself.
  assert.equal(indentFor("    ``|"), null);
  // Any other key.
  assert.equal(indentFor("```js\n    ``|", "x"), null);
});
