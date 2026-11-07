import { syntaxTree } from "@codemirror/language";
import { Prec, type EditorState, type Extension, type TransactionSpec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

/**
 * Typing fenced code blocks. Enter after a new opening fence adds its closing fence
 * (`completeFence`), and a closing fence typed on an auto-indented line still closes the block
 * (`closingFenceIndent`).
 *
 * Why the second is needed:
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

/**
 * Enter at the end of a new opening fence (``` or ```lang) adds the closing fence below and puts
 * the cursor on the empty line between them. Returns the change, or null when Enter should do what
 * it always does: after a closing fence, after the opening fence of a block that is already
 * closed (adding a line at the top of an existing block), with text after the cursor, or with
 * several cursors or a selection.
 */
export function completeFence(state: EditorState): TransactionSpec | null {
  const sel = state.selection;
  if (sel.ranges.length !== 1 || !sel.main.empty) return null;
  const pos = sel.main.head;
  const line = state.doc.lineAt(pos);
  if (pos !== line.to) return null;
  const m = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(line.text);
  if (!m) return null;
  const [, indent, run, info] = m;
  if (run[0] === "`" && info.includes("`")) return null; // not a fence: an inline code span

  // The block this fence belongs to must start on this line (so it is an opening fence) and must
  // not be closed yet.
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(line.from + indent.length, 1);
  while (node && node.name !== "FencedCode") node = node.parent;
  if (!node || state.doc.lineAt(node.from).number !== line.number) return null;
  const last = node.lastChild;
  const closeLine = last && last.name === "CodeMark" ? state.doc.lineAt(last.from).number : line.number;
  if (closeLine !== line.number && !runsIntoNextBlock(state, line.number, closeLine, run)) return null;

  const insert = `${state.lineBreak}${indent}${state.lineBreak}${indent}${run}`;
  return {
    changes: { from: pos, insert },
    selection: { anchor: pos + state.lineBreak.length + indent.length },
    scrollIntoView: true,
    userEvent: "input",
    // Its own undo step: Ctrl+Z takes back only the added lines, not the fence you typed.
    annotations: isolateHistory.of("full"),
  };
}

/**
 * True when a block that looks closed really ran into the next one: a new fence typed above an
 * existing block pairs with that block's closing fence. Then a line between them is another
 * opening fence with a language (```js), which can only start a block, never end one.
 */
function runsIntoNextBlock(state: EditorState, openLine: number, closeLine: number, run: string): boolean {
  const opening = new RegExp(`^[ \\t]*${run[0] === "`" ? "`" : "~"}{${run.length},}[ \\t]*[^\\s${run[0]}]`);
  for (let n = openLine + 1; n < closeLine; n++) {
    if (opening.test(state.doc.line(n).text)) return true;
  }
  return false;
}

/** Enter after a new opening fence: see `completeFence`. Comes before Markdown's own Enter. */
export const fenceOnEnter: Extension = Prec.highest(
  keymap.of([
    {
      key: "Enter",
      run: (view) => {
        const spec = completeFence(view.state);
        if (!spec) return false;
        view.dispatch(spec);
        return true;
      },
    },
  ]),
);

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
