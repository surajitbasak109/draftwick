import { EditorSelection, type EditorState, type SelectionRange } from "@codemirror/state";
import { EditorView, runScopeHandlers, type Panel, type ViewUpdate } from "@codemirror/view";
import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  selectMatches,
  setSearchQuery,
} from "@codemirror/search";

/**
 * The find and replace panel (Ctrl+F, Ctrl+H), in place of CodeMirror's plain form. It is styled
 * after the find widget of the popular editors: a small card floating at the top right of the
 * editor, with the options as toggles inside the find box, a match count ("3 of 12"), arrows for
 * the previous and next match, and a replace row that folds away. CodeMirror still does the
 * searching, the highlighting of matches and the replacing; this is only the form around it.
 *
 * Keys inside the panel: Enter / Shift+Enter next and previous match, Alt+Enter select all
 * matches, Enter in the replace box replaces, Ctrl+Alt+Enter replaces all, Alt+C / Alt+W / Alt+R
 * toggle match case, whole word and regular expression, Esc closes.
 */

/** Matches counted at most, so a huge document never stalls typing in the find box. */
const COUNT_LIMIT = 9999;

const ICONS = {
  chevron: `<path d="M6 4l4 4-4 4"/>`,
  up: `<path d="M8 13V3M3.5 7.5L8 3l4.5 4.5"/>`,
  down: `<path d="M8 3v10M3.5 8.5L8 13l4.5-4.5"/>`,
  close: `<path d="M4 4l8 8M12 4l-8 8"/>`,
  replace: `<path d="M3 3v4a2 2 0 0 0 2 2h8"/><path d="M10 6l3 3-3 3"/>`,
  replaceAll: `<path d="M2 1.5v2.5a1.5 1.5 0 0 0 1.5 1.5H9"/><path d="M7 3.5l2 2-2 2"/><path d="M5 7.5v3a1.5 1.5 0 0 0 1.5 1.5H13"/><path d="M11 10l2 2-2 2"/>`,
};

function icon(name: keyof typeof ICONS): string {
  return `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  html = "",
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  if (html) el.innerHTML = html; // only our own icons and labels, never document text
  return el;
}

/** How many matches the query has, and which one the selection is on (1-based; 0 when none). */
export function countMatches(state: EditorState, query: SearchQuery): { total: number; current: number; capped: boolean } {
  if (!query.valid) return { total: 0, current: 0, capped: false };
  const sel = state.selection.main;
  const cursor = query.getCursor(state);
  let total = 0;
  let current = 0;
  for (let m = cursor.next(); !m.done; m = cursor.next()) {
    total++;
    if (m.value.from === sel.from && m.value.to === sel.to) current = total;
    if (total >= COUNT_LIMIT) return { total, current, capped: true };
  }
  return { total, current, capped: false };
}

/** The text for the match count. */
export function countLabel(query: SearchQuery, count: ReturnType<typeof countMatches>): string {
  if (query.search === "") return "";
  if (!query.valid) return "Invalid pattern";
  if (count.total === 0) return "No results";
  const total = `${count.total}${count.capped ? "+" : ""}`;
  if (count.current > 0) return `${count.current} of ${total}`;
  return count.total === 1 ? "1 result" : `${total} results`;
}

/** The first match at or after `from`, wrapping round to the start of the document. */
function firstMatchFrom(state: EditorState, query: SearchQuery, from: number): SelectionRange | null {
  const after = query.getCursor(state, from).next();
  if (!after.done) return EditorSelection.range(after.value.from, after.value.to);
  const wrapped = query.getCursor(state, 0, from).next();
  return wrapped.done ? null : EditorSelection.range(wrapped.value.from, wrapped.value.to);
}

const panels = new WeakMap<EditorView, FindPanel>();

class FindPanel implements Panel {
  readonly dom: HTMLElement;
  readonly top = true;
  private readonly findInput: HTMLInputElement;
  private readonly replaceInput: HTMLInputElement;
  private readonly findField: HTMLElement;
  private readonly count: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly replaceRow: HTMLElement;
  private readonly options: Record<"caseSensitive" | "wholeWord" | "regexp", HTMLButtonElement>;
  private readonly needMatches: HTMLButtonElement[];
  private query: SearchQuery;
  /** Where find-as-you-type starts looking: the cursor when the panel opened, or after a jump. */
  private origin: number;
  private replaceShown = false;
  private readonly view: EditorView;

  constructor(view: EditorView) {
    this.view = view;
    this.query = getSearchQuery(view.state);
    this.origin = view.state.selection.main.from;

    this.dom = element("div", { class: "dw-find", role: "search", "aria-label": "Find and replace" });
    this.toggle = element("button", { type: "button", class: "dw-find-toggle dw-find-icon", title: "Show replace (Ctrl+H)", "aria-expanded": "false" }, icon("chevron"));

    this.findInput = element("input", {
      type: "text",
      class: "dw-find-input",
      placeholder: "Find",
      "aria-label": "Find",
      "main-field": "true",
      spellcheck: "false",
      autocomplete: "off",
    });
    const option = (label: string, title: string, cls: string) =>
      element("button", { type: "button", class: `dw-find-opt ${cls}`, title, "aria-label": title, "aria-pressed": "false" }, label);
    this.options = {
      caseSensitive: option("Aa", "Match case (Alt+C)", "case"),
      wholeWord: option("ab", "Match whole word (Alt+W)", "word"),
      regexp: option(".*", "Use regular expression (Alt+R)", "regexp"),
    };
    this.findField = element("div", { class: "dw-find-field" });
    this.findField.append(this.findInput, this.options.caseSensitive, this.options.wholeWord, this.options.regexp);

    this.count = element("span", { class: "dw-find-count", "aria-live": "polite" });
    const prev = element("button", { type: "button", class: "dw-find-icon", title: "Previous match (Shift+Enter)", "aria-label": "Previous match" }, icon("up"));
    const next = element("button", { type: "button", class: "dw-find-icon", title: "Next match (Enter)", "aria-label": "Next match" }, icon("down"));
    const close = element("button", { type: "button", class: "dw-find-icon", title: "Close (Esc)", "aria-label": "Close" }, icon("close"));
    const findRow = element("div", { class: "dw-find-row" });
    findRow.append(this.findField, this.count, prev, next, close);

    this.replaceInput = element("input", {
      type: "text",
      class: "dw-find-input",
      placeholder: "Replace",
      "aria-label": "Replace",
      spellcheck: "false",
      autocomplete: "off",
    });
    const replaceField = element("div", { class: "dw-find-field" });
    replaceField.append(this.replaceInput);
    const replaceOne = element("button", { type: "button", class: "dw-find-icon", title: "Replace (Enter)", "aria-label": "Replace" }, icon("replace"));
    const replaceEvery = element("button", { type: "button", class: "dw-find-icon", title: "Replace all (Ctrl+Alt+Enter)", "aria-label": "Replace all" }, icon("replaceAll"));
    this.replaceRow = element("div", { class: "dw-find-row dw-find-replace" });
    // The spacer stands in for the count, so the replace buttons sit under the arrows.
    this.replaceRow.append(replaceField, element("span", { class: "dw-find-spacer" }), replaceOne, replaceEvery);
    this.replaceRow.hidden = true;

    const rows = element("div", { class: "dw-find-rows" });
    rows.append(findRow, this.replaceRow);
    this.dom.append(this.toggle, rows);
    this.needMatches = [prev, next, replaceOne, replaceEvery];

    // ---- wiring ----
    this.findInput.addEventListener("input", () => this.commit(true));
    this.replaceInput.addEventListener("input", () => this.commit(false));
    for (const [key, button] of Object.entries(this.options) as [keyof FindPanel["options"], HTMLButtonElement][]) {
      button.addEventListener("click", () => this.flip(key));
    }
    prev.addEventListener("click", () => this.run(findPrevious));
    next.addEventListener("click", () => this.run(findNext));
    close.addEventListener("click", () => closeSearchPanel(view));
    replaceOne.addEventListener("click", () => this.run(replaceNext));
    replaceEvery.addEventListener("click", () => this.run(replaceAll));
    this.toggle.addEventListener("click", () => {
      this.showReplace(!this.replaceShown);
      (this.replaceShown ? this.replaceInput : this.findInput).focus();
    });
    // Buttons should not take the focus from the box being typed in.
    this.dom.addEventListener("mousedown", (e) => {
      if ((e.target as Element).closest("button")) e.preventDefault();
    });
    this.dom.addEventListener("keydown", (e) => this.onKey(e));

    this.fill(this.query);
    this.refreshCount(view.state);
  }

  // ---- Panel interface ----

  /** Opening the panel puts the cursor in the find box, with its text selected to type over. */
  mount() {
    this.findInput.focus();
    this.findInput.select();
  }

  update(u: ViewUpdate) {
    const query = getSearchQuery(u.state);
    for (const tr of u.transactions) {
      for (const effect of tr.effects) {
        // Changed from outside the form (Ctrl+F with text selected): show it.
        if (effect.is(setSearchQuery) && !effect.value.eq(this.query)) this.fill(effect.value);
      }
    }
    this.query = query;
    if (u.docChanged || u.selectionSet || u.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))) {
      this.refreshCount(u.state);
    }
  }

  destroy() {
    panels.delete(this.view);
  }

  // ---- behaviour ----

  /** Shows or hides the replace row; Ctrl+H shows it. */
  showReplace(show: boolean) {
    this.replaceShown = show;
    this.replaceRow.hidden = !show;
    this.toggle.setAttribute("aria-expanded", String(show));
    this.toggle.title = show ? "Hide replace" : "Show replace (Ctrl+H)";
    this.dom.classList.toggle("with-replace", show);
  }

  focusReplace() {
    (this.findInput.value === "" ? this.findInput : this.replaceInput).focus();
  }

  /** Puts a query into the form. */
  private fill(query: SearchQuery) {
    this.query = query;
    if (this.findInput.value !== query.search) this.findInput.value = query.search;
    if (this.replaceInput.value !== query.replace) this.replaceInput.value = query.replace;
    for (const [key, button] of Object.entries(this.options) as [keyof FindPanel["options"], HTMLButtonElement][]) {
      button.setAttribute("aria-pressed", String(query[key]));
    }
  }

  /** Sends the form's query to the editor; while typing in the find box, jumps to the nearest match. */
  private commit(jump: boolean) {
    const query = new SearchQuery({
      search: this.findInput.value,
      replace: this.replaceInput.value,
      caseSensitive: this.options.caseSensitive.getAttribute("aria-pressed") === "true",
      wholeWord: this.options.wholeWord.getAttribute("aria-pressed") === "true",
      regexp: this.options.regexp.getAttribute("aria-pressed") === "true",
    });
    if (query.eq(this.query)) return;
    this.query = query;
    const state = this.view.state;
    const match = jump && query.valid ? firstMatchFrom(state, query, this.origin) : null;
    this.view.dispatch({
      effects: [
        setSearchQuery.of(query),
        ...(match ? [EditorView.scrollIntoView(match, { y: "nearest", yMargin: 96 })] : []),
      ],
      ...(match ? { selection: EditorSelection.create([match]) } : {}),
    });
  }

  private flip(key: keyof FindPanel["options"]) {
    const button = this.options[key];
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
    this.commit(true);
  }

  /** Runs a search command; later typing in the find box starts from where it landed. */
  private run(command: (view: EditorView) => boolean) {
    command(this.view);
    this.origin = this.view.state.selection.main.from;
  }

  private refreshCount(state: EditorState) {
    const query = getSearchQuery(state);
    const count = countMatches(state, query);
    this.count.textContent = countLabel(query, count);
    const none = query.search !== "" && count.total === 0;
    this.count.classList.toggle("none", none);
    this.findField.classList.toggle("invalid", query.search !== "" && !query.valid);
    for (const button of this.needMatches) button.disabled = count.total === 0;
  }

  private onKey(e: KeyboardEvent) {
    // CodeMirror's own panel keys: Esc, F3 / Shift+F3, Ctrl+F, Ctrl+G.
    if (runScopeHandlers(this.view, e, "search-panel")) {
      e.preventDefault();
      return;
    }
    // Ctrl+H while typing in the panel (the editor's own binding only works in the text).
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "h") {
      e.preventDefault();
      this.showReplace(true);
      this.focusReplace();
      return;
    }
    const inFind = e.target === this.findInput;
    const inReplace = e.target === this.replaceInput;
    if (e.key === "Enter" && (inFind || inReplace)) {
      e.preventDefault();
      if (e.altKey && !e.ctrlKey && inFind) {
        selectMatches(this.view); // Alt+Enter: every match becomes a cursor
        this.view.focus();
      } else if (inReplace && e.ctrlKey && e.altKey) this.run(replaceAll);
      else if (inReplace) this.run(replaceNext);
      else this.run(e.shiftKey ? findPrevious : findNext);
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const key = ({ KeyC: "caseSensitive", KeyW: "wholeWord", KeyR: "regexp" } as const)[e.code as "KeyC" | "KeyW" | "KeyR"];
      if (key) {
        e.preventDefault();
        this.flip(key);
      }
    }
  }
}

/** CodeMirror calls this to build the panel (search({ createPanel })). */
export function createFindPanel(view: EditorView): Panel {
  const panel = new FindPanel(view);
  panels.set(view, panel);
  return panel;
}

/** Ctrl+H: opens the panel with the replace row showing. */
export function openReplacePanel(view: EditorView): boolean {
  openSearchPanel(view);
  const panel = panels.get(view);
  if (!panel) return false;
  panel.showReplace(true);
  panel.focusReplace();
  return true;
}
