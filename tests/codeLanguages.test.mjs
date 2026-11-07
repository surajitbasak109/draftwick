import { test } from "node:test";
import assert from "node:assert/strict";
import { codeLanguageFor } from "../src/codeLanguages.ts";

const nameOf = (info) => codeLanguageFor(info)?.name ?? null;

test("the most used languages are highlighted, by their usual fence names", () => {
  const expected = {
    javascript: "JavaScript", js: "JavaScript", jsx: "JSX", mjs: "JavaScript",
    typescript: "TypeScript", ts: "TypeScript", tsx: "TSX",
    php: "PHP",
    bash: "Shell", sh: "Shell", shell: "Shell", zsh: "Shell", console: "Shell",
    rust: "Rust", rs: "Rust",
    python: "Python", py: "Python",
    json: "JSON", jsonc: "JSON", css: "CSS", scss: "SCSS", html: "HTML", xml: "XML",
    sql: "SQL", yaml: "YAML", yml: "YAML", toml: "TOML",
    go: "Go", golang: "Go", java: "Java", kotlin: "Kotlin", kt: "Kotlin",
    c: "C", cpp: "C++", "c++": "C++", csharp: "C#", cs: "C#",
    ruby: "Ruby", rb: "Ruby", swift: "Swift", lua: "Lua", perl: "Perl",
    powershell: "PowerShell", ps1: "PowerShell", dockerfile: "Dockerfile",
    diff: "diff", patch: "diff", markdown: "Markdown", md: "Markdown",
  };
  const wrong = Object.entries(expected)
    .map(([info, name]) => [info, name, nameOf(info)])
    .filter(([, name, got]) => got !== name);
  assert.deepEqual(wrong, []);
});

test("the fence name is read case-insensitively, and extra words after it are ignored", () => {
  assert.equal(nameOf("JavaScript"), "JavaScript");
  assert.equal(nameOf("  RS  "), "Rust");
  assert.equal(nameOf("ts title=app.ts"), "TypeScript");
  assert.equal(nameOf("{.python}"), "Python");
});

test("no name, or a language with no grammar, stays plain", () => {
  assert.equal(codeLanguageFor(""), null);
  assert.equal(codeLanguageFor("   "), null);
  assert.equal(codeLanguageFor("not-a-language"), null);
});
