import { syntaxTree } from "@codemirror/language";
import type { EditorState, Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

/**
 * Closing a fenced code block by typing ``` must work even when the line was auto-indented.
 *
 * Inside a block, Enter keeps the indentation of the line above (and Python adds some after a
 * colon), so the closing ``` easily lands 4 spaces in. Markdown only accepts a closing fence
 * indented by up to 3 spaces, so the block would not close, and everything after it, the next
 * code block included, would become part of it. So when the typed fence would close the open
 * block, its line takes the opening fence's indentation.
 */

/**
 * The indentation the line at `pos` should have, if typing `char` there completes a fence that
 * closes the code block around it, and that indentation differs from the line's; otherwise null.
 */
export function closingFenceIndent(state: EditorState, pos: number, char: string): string | null {
  if (char !== "`" && char !== "~") return null;
  const line = state.doc.lineAt(pos);
  const typed = line.text.slice(0, pos - line.from) + char;
  const after = line.text.slice(pos - line.from);
  const m = /^([ \t]*)(`{3,}|~{3,})$/.exec(typed);
  if (!m || after.trim() !== "") return null;
  const [, indent, run] = m;

  // The fenced block the cursor is in (looking through any language parsed inside it).
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node && node.name !== "FencedCode") node = node.parent;
  if (!node) return null;
  const open = state.doc.lineAt(node.from);
  if (open.number === line.number) return null; // this is the opening fence itself
  const fence = /^([ \t]*)(`{3,}|~{3,})/.exec(open.text);
  if (!fence) return null;
  const [, openIndent, openRun] = fence;
  // It closes the block only with the same character and at least as many of them.
  if (run[0] !== openRun[0] || run.length < openRun.length) return null;
  return indent === openIndent ? null : openIndent;
}

/** Applies `closingFenceIndent` while typing. */
export const closingFences: Extension = EditorView.inputHandler.of((view, from, to, text) => {
  if (from !== to) return false;
  const indent = closingFenceIndent(view.state, from, text);
  if (indent === null) return false;
  const line = view.state.doc.lineAt(from);
  const current = /^[ \t]*/.exec(line.text)![0];
  view.dispatch({
    changes: [
      { from: line.from, to: line.from + current.length, insert: indent },
      { from, insert: text },
    ],
    selection: { anchor: from + text.length + indent.length - current.length },
    userEvent: "input.type",
  });
  return true;
});
