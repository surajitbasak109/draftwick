import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState, EditorSelection } from "@codemirror/state";
import { SearchQuery } from "@codemirror/search";
import { countLabel, countMatches } from "../src/findPanel.ts";

const label = (doc, spec, selection) => {
  const state = EditorState.create({ doc, selection });
  const query = new SearchQuery(spec);
  return countLabel(query, countMatches(state, query));
};

test("the match count says which match is selected, out of how many", () => {
  const doc = "cat dog cat bird cat";
  assert.equal(label(doc, { search: "cat" }, EditorSelection.single(8, 11)), "2 of 3");
  assert.equal(label(doc, { search: "cat" }, EditorSelection.single(0)), "3 results");
  assert.equal(label(doc, { search: "bird" }, EditorSelection.single(0)), "1 result");
  assert.equal(label(doc, { search: "fish" }), "No results");
  assert.equal(label(doc, { search: "" }), "");
});

test("the options change what counts as a match", () => {
  const doc = "Cat cat category";
  assert.equal(label(doc, { search: "cat" }), "3 results");
  assert.equal(label(doc, { search: "cat", caseSensitive: true }), "2 results");
  assert.equal(label(doc, { search: "cat", wholeWord: true }), "2 results");
  assert.equal(label(doc, { search: "c.t", regexp: true }), "3 results");
});

test("a broken regular expression says so instead of counting", () => {
  assert.equal(label("abc", { search: "(", regexp: true }), "Invalid pattern");
});

test("counting stops at a limit on huge documents", () => {
  const doc = "a".repeat(20000);
  assert.equal(label(doc, { search: "a" }), "9999+ results");
});
