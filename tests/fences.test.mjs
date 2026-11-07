import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { closingFenceIndent, completeFence } from "../src/fences.ts";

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

/** Presses Enter at "|" and returns the document with the cursor as "|", or null for a plain Enter. */
function enterAt(doc) {
  const pos = doc.indexOf("|");
  let state = EditorState.create({
    doc: doc.replace("|", ""),
    selection: { anchor: pos },
    extensions: markdown({ base: markdownLanguage }),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  const spec = completeFence(state);
  if (!spec) return null;
  state = state.update(spec).state;
  const head = state.selection.main.head;
  const text = state.doc.toString();
  return text.slice(0, head) + "|" + text.slice(head);
}

test("Enter after a new opening fence adds the closing fence, cursor in between", () => {
  assert.equal(enterAt("```|"), "```\n|\n```");
  assert.equal(enterAt("```python|"), "```python\n|\n```");
  assert.equal(enterAt("Notes\n\n```js|\n\nMore text"), "Notes\n\n```js\n|\n```\n\nMore text");
  assert.equal(enterAt("~~~sh|"), "~~~sh\n|\n~~~");
  assert.equal(enterAt("````md|"), "````md\n|\n````");
  assert.equal(enterAt("  ```ts|"), "  ```ts\n  |\n  ```");
});

test("a new fence above an existing block still gets its own closing fence", () => {
  // The existing block's opening fence has a language, so it cannot close the new one.
  assert.equal(enterAt("```py|\n\n```js\nx\n```"), "```py\n|\n```\n\n```js\nx\n```");
});

test("Enter is unchanged everywhere else", () => {
  assert.equal(enterAt("```js\nx();\n```|"), null, "after a closing fence");
  assert.equal(enterAt("```js|\nx();\n```"), null, "at the top of a block that is already closed");
  assert.equal(enterAt("```js|x"), null, "text after the cursor");
  assert.equal(enterAt("``|"), null, "only two backticks");
  assert.equal(enterAt("```a`b|"), null, "a backtick in the info: inline code, not a fence");
  assert.equal(enterAt("text ```|"), null, "not at the start of the line");
  assert.equal(enterAt("```md\n```js|"), null, "a fence typed inside a code block is its content or its end");
});

test("Enter at the top of an existing block that contains fence-like text is unchanged", () => {
  // A plain ``` or a shorter fence inside is ordinary content: the block is really closed.
  assert.equal(enterAt("````md|\n```js\nx\n```\n````"), null);
  assert.equal(enterAt("```sh|\necho '```'\n```"), null);
});
