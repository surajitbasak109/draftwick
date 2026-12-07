import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { toCombo } from "./accelerators";
import { createAboutDialog } from "./about";
import * as api from "./api";
import { createAutosave } from "./autosave";
import { createChoicePrompt, type Choice, type ChoiceOptions } from "./choice";
import { createEditor } from "./editor";
import { detectEol, eolName } from "./lineEndings";
import { codeColourStyle, highlightCodeBlocks } from "./codeColours";
import { contentStyle, htmlPage, previewHtml } from "./markdownHtml";
import { createRenamePrompt } from "./rename";
import { createShortcutsHelp } from "./shortcutsHelp";
import { createSettingsDialog } from "./settingsDialog";
import { createSidebar } from "./sidebar";
import { createSwitcher } from "./switcher";
import { installShortcuts } from "./shortcuts";
import "./styles.css";

const APP_NAME = "Draftwick";

interface Current {
  /** null until the first keystroke creates the file on disk. */
  path: string | null;
  name: string;
  ext: string;
  /**
   * True for notes inside the notes folder, which are autosaved. A file opened from anywhere
   * else is only saved when the user asks (Ctrl+S).
   */
  managed: boolean;
  /**
   * True when the file mixes line endings (say CRLF and LF). Saving has to convert them all to
   * one, which only happens when the user saves explicitly, so it is not autosaved either.
   */
  mixedEol: boolean;
  /** Whether the file on disk currently has any text. */
  hasText: boolean;
  /**
   * The file was deleted or moved while open and the user chose to keep editing. Autosave stays
   * off, so the file is not silently recreated; an explicit Ctrl+S recreates it.
   */
  missing: boolean;
}

const NEW_NOTE: Current = {
  path: null,
  name: "",
  ext: "md",
  managed: true,
  mixedEol: false,
  hasText: false,
  missing: false,
};

const EMPTY_REASON = "it is empty, which would erase the text in the saved file";

/**
 * Why the current document is not autosaved, phrased to follow "because"; null when it is.
 * Anything that would change a file the user did not edit that way must wait for Ctrl+S.
 */
function autosaveOffReason(c: Current): string | null {
  if (c.missing) return "its file was deleted or moved";
  if (c.path !== null && c.path === settingsPath) {
    return "it is the settings file, which is only saved when you choose to save it";
  }
  if (!c.managed) return "it is outside your draft directory";
  if (c.mixedEol) return "it mixes line endings";
  // Clearing a note must not wipe its file behind the user's back; only Ctrl+S may do that.
  if (c.hasText && editor.isEmpty()) return EMPTY_REASON;
  return null;
}

let current: Current = NEW_NOTE;
/** False while the welcome screen is up (no draft directory yet): actions that need one do nothing. */
let ready = false;
let notes: api.NoteMeta[] = [];
/** Path of settings.json, known once the user has opened it from the Settings menu. */
let settingsPath: string | null = null;

// ---------- small UI helpers ----------

const toastEl = document.querySelector<HTMLElement>("#toast")!;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function toast(message: string, stayMs = 4000) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), stayMs);
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// The autosave state last shown in the title, so we notice when typing changes it.
let shownReason: string | null = null;
let shownTitle = "";

const statusName = document.querySelector<HTMLElement>("#status-name")!;
const statusSelection = document.querySelector<HTMLElement>("#status-selection")!;
const statusPosition = document.querySelector<HTMLElement>("#status-position")!;
const statusState = document.querySelector<HTMLElement>("#status-state")!;
const statusAutosave = document.querySelector<HTMLElement>("#status-autosave")!;

/** The bar under the editor: draft name, cursor position, saved or not, and whether autosave is off. */
function updateStatus(name: string) {
  statusName.textContent = name;
  // A blank new draft has no file yet, so it is neither saved nor unsaved.
  statusState.textContent = autosave.dirty ? "Unsaved" : current.path ? "Saved" : "";
  statusState.classList.toggle("unsaved", autosave.dirty);
  statusAutosave.hidden = shownReason === null;
  statusAutosave.title = shownReason ? `Autosave is off because ${shownReason}` : "";
}

function updateTitle() {
  shownReason = autosaveOffReason(current);
  const base = current.path ? current.name : "Untitled";
  updateStatus(base);
  syncMarkdownItems();
  const note = shownReason ? " (autosave off)" : "";
  const title = `${autosave.dirty ? "• " : ""}${base}${note} — ${APP_NAME}`;
  if (title === shownTitle) return;
  shownTitle = title;
  document.title = title;
  getCurrentWindow()
    .setTitle(title)
    .catch(() => {});
}

/** Called after every edit: autosave can switch on or off as the text changes (e.g. cleared). */
function onEdited() {
  // Read this first: touch() can itself refresh the title (when the note turns dirty).
  const before = shownReason;
  autosave.touch();
  updateTitle();
  if (shownReason === EMPTY_REASON && before !== EMPTY_REASON) {
    toast("Autosave is paused because the draft is empty. Press Ctrl+S to save it that way.");
  }
}

// ---------- editor, autosave, sidebar ----------

// Replaced at startup by the autosave_delay_ms setting (default 5 seconds, see settings.rs).
const DEFAULT_AUTOSAVE_DELAY_MS = 5000;

const autosave = createAutosave({
  delayMs: DEFAULT_AUTOSAVE_DELAY_MS,
  isEnabled: () => autosaveOffReason(current) === null,
  save: saveCurrent,
  onDirtyChange: updateTitle,
  onError: (e) => toast(`Couldn't save: ${errorMessage(e)}`),
});

const editor = createEditor(document.querySelector<HTMLElement>("#editor")!, {
  onChange: onEdited,
  onCursor: (line, column, selected) => {
    statusPosition.textContent = `Ln ${line}, Col ${column}`;
    statusSelection.hidden = selected === 0;
    statusSelection.textContent = `${selected.toLocaleString()} character${selected === 1 ? "" : "s"} selected`;
  },
  // Losing focus only saves what is allowed to autosave.
  onBlur: () => {
    if (autosaveOffReason(current) === null) void autosave.flush(false);
  },
  // Mistakes in the settings file are underlined as you type.
  lint: (text) => api.checkSettings(text),
});

const choicePrompt = createChoicePrompt();
let promptOpen = false;

/** Shows the choice prompt. Shortcuts are ignored while it waits for an answer. */
async function ask(options: ChoiceOptions): Promise<Choice> {
  promptOpen = true;
  try {
    return await choicePrompt.ask(options);
  } finally {
    promptOpen = false;
  }
}

const sidebar = createSidebar(
  document.querySelector<HTMLElement>("#sidebar")!,
  document.querySelector<HTMLElement>("#app")!,
  (note) => void openPath(note.path),
  (note) => void trashDraft(note),
  (note) => startRenameOf(note),
);

const switcher = createSwitcher(
  (note) => void openPath(note.path),
  () => editor.focus(),
);

const renamePrompt = createRenamePrompt(renameChosen, () => editor.focus());

const shortcutsHelp = createShortcutsHelp(() => editor.focus());
const aboutDialog = createAboutDialog(() => editor.focus());
const settingsDialog = createSettingsDialog(
  () => void openSettingsFile(),
  () => editor.focus(),
);

async function refreshSidebar() {
  try {
    notes = await api.listNotes();
  } catch (e) {
    toast(`Couldn't list drafts: ${errorMessage(e)}`);
    notes = [];
  }
  sidebar.render(notes, current.path);
}

/**
 * Saves the current document. Resolves true when it is saved (or there was nothing to save),
 * and false when it was not, so it must stay marked as unsaved. `explicit` is true when the
 * user asked for the save; otherwise it only goes ahead if autosave is still allowed now.
 */
async function saveCurrent(explicit: boolean): Promise<boolean> {
  // Queued saves can run after the situation changed (the user chose Keep editing, cleared
  // the note...), so an implicit save checks again rather than trusting when it was scheduled.
  if (!explicit && autosaveOffReason(current) !== null) return false;
  const content = editor.getDoc();
  if (current.path === null) {
    // Don't create empty files: wait until there is something to write.
    if (content === "") return true;
    const meta = await api.createNote(content);
    current = {
      path: meta.path,
      name: meta.name,
      ext: meta.ext,
      managed: true,
      mixedEol: false,
      hasText: true,
      missing: false,
    };
  } else {
    const outcome = await writeExisting(current.path, content, explicit);
    if (outcome === "kept") return false;
    if (outcome === "closed") return true; // the note was closed; nothing is left to save
  }
  updateTitle();
  await refreshSidebar();
  // Saving the settings file is the user's go-ahead to apply it; no separate reload needed.
  if (current.path !== null && current.path === settingsPath) void applySettings(true);
  return true;
}

type WriteOutcome = "saved" | "closed" | "kept";

/**
 * Saves over an existing note's file. If that file was deleted or moved since it was opened,
 * nothing is recreated until the user says so.
 */
async function writeExisting(
  path: string,
  content: string,
  explicit: boolean,
): Promise<WriteOutcome> {
  try {
    // After the user chose Keep editing, their own Ctrl+S is the go-ahead to recreate it.
    await api.writeNote(path, content, explicit && current.missing);
  } catch (e) {
    if (!(e instanceof api.ApiError && e.kind === "missing")) throw e;
    // This can pop up while the user is typing, so a stray Enter or Space must be harmless.
    const picked = await ask({
      message: `“${current.name}” was deleted or moved outside Draftwick. Save it again?`,
      primary: "Save again",
      secondary: "Close without saving",
      cancel: "Keep editing",
      focus: "cancel",
    });
    if (picked === "cancel") {
      current = { ...current, missing: true };
      updateTitle();
      toast("Autosave is off because the file is gone. Press Ctrl+S to save it again.");
      return "kept";
    }
    if (picked === "secondary") {
      resetToBlank();
      return "closed";
    }
    await api.writeNote(path, content, true);
  }
  // The file exists again with a single line ending, so earlier cautions no longer apply.
  current = { ...current, mixedEol: false, hasText: content !== "", missing: false };
  return "saved";
}

function describe(path: string, managed: boolean, mixedEol: boolean, hasText: boolean): Current {
  const name = path.split(/[\\/]/).pop() ?? path;
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "md";
  return { path, name, ext, managed, mixedEol, hasText, missing: false };
}

// ---------- actions ----------

/**
 * Makes the current document safe to leave (switch away from, or close). Documents that may
 * autosave are simply saved. Anything else is never saved without asking, so with unsaved edits
 * the user chooses Save / Don't Save / Cancel. Returns false when the caller must stay on this
 * document (the user cancelled, or an explicit save failed).
 */
async function settleCurrent(): Promise<boolean> {
  const reason = autosaveOffReason(current);
  if (!autosave.dirty || reason === null) {
    await autosave.flush(false);
    // The save may have found the file gone, and the user chose to keep editing: stay here.
    return !(autosave.dirty && current.missing);
  }
  const picked = await ask({
    message: `Save changes to “${current.name}”? It isn't autosaved because ${reason}.`,
    primary: "Save",
    secondary: "Don't Save",
    cancel: "Cancel",
  });
  if (picked === "cancel") return false;
  if (picked === "primary") {
    await autosave.flush(true);
    return !autosave.dirty;
  }
  autosave.markClean();
  return true;
}

/** Replaces whatever is open with a new, empty note. Callers settle the old document first. */
function resetToBlank() {
  closePreview(false); // the preview belongs to the draft that was open
  current = NEW_NOTE;
  editor.setDoc("", "md", "\n");
  autosave.markClean();
  updateTitle();
  sidebar.render(notes, null);
  editor.focus();
}

async function newNote() {
  if (!(await settleCurrent())) return;
  resetToBlank();
}

async function openPath(path: string) {
  try {
    if (!(await settleCurrent())) return;
    const [text, managed] = await Promise.all([api.readNote(path), api.isInNotesDir(path)]);
    const { eol, mixed } = detectEol(text);
    closePreview(false); // the preview belongs to the draft that was open
    current = describe(path, managed, mixed, text !== "");
    editor.setDoc(text, current.ext, eol);
    autosave.markClean();
    updateTitle();
    sidebar.render(notes, current.path);
    editor.focus();
    const reason = autosaveOffReason(current);
    if (path === settingsPath) {
      toast("Editing your settings. Press Ctrl+S to save; they apply as soon as you save.", 7000);
    } else if (reason !== null) {
      const convert = mixed ? ` Saving converts every line ending to ${eolName(eol)}.` : "";
      toast(`Autosave is off for this file because ${reason}. Press Ctrl+S to save.${convert}`);
    }
  } catch (e) {
    toast(`Couldn't open draft: ${errorMessage(e)}`);
  }
}

async function openWithDialog() {
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Drafts", extensions: ["md", "txt"] }],
  });
  if (typeof picked === "string") await openPath(picked);
}

/**
 * Export as HTML and Preview apply to Markdown drafts only: not to .txt files or the settings
 * file.
 */
function canExport(c: Current): boolean {
  return c.ext === "md" && !(c.path !== null && c.path === settingsPath);
}

/** Whether the Markdown-only menu items were last enabled, so the menu is only changed when needed. */
let markdownItemsShown: boolean | null = null;

/**
 * Greys File > Export as HTML… and View > Preview out for files they do not apply to, and closes
 * the preview if the open file stopped being Markdown (Save as a .txt). Called with every title
 * change.
 */
function syncMarkdownItems(force = false) {
  if (!ready) return; // the welcome screen keeps every File item greyed out
  const can = canExport(current);
  if (!can && previewOpen) closePreview(false);
  if (can === markdownItemsShown && !force) return;
  markdownItemsShown = can;
  for (const id of ["export_html", "toggle_preview"]) {
    void api
      .setMenuItemEnabled(id, can)
      .catch((e) => toast(`Couldn't update the menu: ${errorMessage(e)}`));
  }
}

// ---------- View > Preview ----------

const previewEl = document.querySelector<HTMLElement>("#preview")!;
const previewBody = document.querySelector<HTMLElement>("#preview-body")!;
/** True while the preview is showing in place of the editor. */
let previewOpen = false;

// The same content styling as an exported page, with the app's theme colours (styles.css).
const previewStyle = document.createElement("style");
// Code blocks use the editor's colours too (codeColours.ts).
previewStyle.textContent = contentStyle("#preview-body") + codeColourStyle("#preview-body");
/** Counts preview renders, so code colours that arrive late only go into the preview they were for. */
let previewRender = 0;
document.head.append(previewStyle);

/**
 * View > Preview (Ctrl+Shift+P): shows the draft as formatted text in place of the editor, opened
 * at the part the cursor is in. It is read-only: typing does nothing, and the shortcut, the menu
 * item or Esc go back to the editor exactly where it was.
 */
function togglePreview() {
  if (previewOpen) {
    closePreview(true);
    return;
  }
  if (!canExport(current)) {
    toast("Preview works on Markdown (.md) drafts");
    return;
  }
  previewBody.innerHTML = previewHtml(editor.getDoc().replace(/\r\n?/g, "\n"));
  previewEl.hidden = false;
  previewOpen = true;
  const render = ++previewRender;
  void highlightCodeBlocks(previewBody, () => previewOpen && render === previewRender);
  syncPreviewTick();
  // Open at the block the cursor is in: the last one starting on or before the cursor's line.
  // In the first block, stay at the very top.
  const line = editor.cursorLine();
  const blocks = [...previewBody.querySelectorAll<HTMLElement>("[data-line]")];
  let target: HTMLElement | null = null;
  for (const el of blocks) {
    if (Number(el.dataset.line) > line) break;
    target = el;
  }
  previewEl.scrollTop = target && target !== blocks[0] ? Math.max(0, target.offsetTop - 16) : 0;
  // Focus the preview so the arrow and page keys scroll it.
  previewEl.focus({ preventScroll: true });
}

/** Back to the editor, which was left untouched underneath, so its scroll and cursor are as they were. */
function closePreview(focusEditor: boolean) {
  if (!previewOpen) return;
  previewOpen = false;
  previewRender++;
  previewEl.hidden = true;
  previewBody.replaceChildren();
  syncPreviewTick();
  if (focusEditor) editor.focus();
}

const statusPreview = document.querySelector<HTMLElement>("#status-preview")!;

/** The View > Preview tick, and the "Preview · Esc to edit" note in the status bar. */
function syncPreviewTick() {
  statusPreview.hidden = !previewOpen;
  void api
    .setMenuChecked("toggle_preview", previewOpen)
    .catch((e) => toast(`Couldn't update the menu: ${errorMessage(e)}`));
}

previewEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    closePreview(true);
  }
});

// Links never load inside the Draftwick window. Web and mail links open in the system's browser
// or mail app; a link to a heading scrolls the preview to it. The converter keeps no other kind.
previewEl.addEventListener("click", (e) => {
  const link = (e.target as Element).closest?.("a");
  if (!link) return;
  e.preventDefault();
  const href = link.getAttribute("href") ?? "";
  if (href.startsWith("#")) {
    const id = decodeURIComponent(href.slice(1));
    previewBody.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "start" });
  } else if (/^(https?:|mailto:)/i.test(href)) {
    openUrl(href).catch((err) => toast(`Couldn't open the link: ${errorMessage(err)}`));
  }
});

/** The folder part of a path, whichever separator the system uses. */
function folderOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
}

/** A file name without its folder and extension: "C:\a\Standup.html" gives "Standup". */
function stemOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * File > Export as HTML…: saves the selection (or, with nothing selected, the whole draft) as a
 * complete HTML page, wherever the user chooses in the save dialog. The draft itself is not
 * changed and stays open; the page is a separate file the app never touches again.
 */
async function exportAsHtml() {
  if (!canExport(current)) {
    toast("Export as HTML works on Markdown (.md) drafts");
    return;
  }
  const selected = editor.getSelection();
  const source = (selected !== "" ? selected : editor.getDoc()).replace(/\r\n?/g, "\n");
  if (source.trim() === "") {
    toast("Nothing to export yet");
    return;
  }
  try {
    // Suggest the draft's own name and folder; a new draft suggests the draft directory.
    let defaultPath: string | undefined;
    if (current.path !== null) {
      const sep = current.path.includes("\\") ? "\\" : "/";
      defaultPath = `${folderOf(current.path)}${sep}${stemOf(current.path)}.html`;
    } else {
      const dir = (await api.getConfig()).notes_dir;
      if (dir) defaultPath = `${dir}${dir.includes("\\") ? "\\" : "/"}Untitled.html`;
    }
    const picked = await save({
      title: selected !== "" ? "Export the selection as HTML" : "Export as HTML",
      defaultPath,
      filters: [{ name: "Web page", extensions: ["html", "htm"] }],
    });
    if (!picked) return; // cancelled: nothing happens
    const path = /\.html?$/i.test(picked) ? picked : `${picked}.html`;
    await api.exportHtml(path, htmlPage(stemOf(path), source));
    const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
    toast(selected !== "" ? `Exported the selection to “${name}”` : `Exported “${name}”`);
  } catch (e) {
    toast(`Couldn't export: ${errorMessage(e)}`);
  }
  editor.focus();
}

/**
 * File > Save as…: asks where to save, writes the text there, and the open draft carries on as
 * that file. The old file is left exactly as it was last saved. The system dialog asks before
 * overwriting. Only .md and .txt are allowed; a name without one gets .md.
 */
async function saveAs() {
  if (current.path !== null && current.path === settingsPath) {
    toast("The settings file can't be saved under another name");
    return;
  }
  try {
    const config = await api.getConfig();
    const defaultPath =
      current.path ?? (config.notes_dir ? `${config.notes_dir}/Untitled.md` : undefined);
    const picked = await save({
      defaultPath,
      filters: [{ name: "Drafts", extensions: ["md", "txt"] }],
    });
    if (!picked) return; // cancelled: nothing happens
    const path = /\.(md|txt)$/i.test(picked) ? picked : `${picked}.md`;
    if (path === current.path) {
      await autosave.flush(true); // the same file: this is just Save
      return;
    }
    const content = editor.getDoc();
    const meta = await api.writeNote(path, content, true);
    const managed = await api.isInNotesDir(meta.path);
    const before = current.ext;
    // Saving converts any mixed line endings to one, so the new file is uniform.
    current = describe(meta.path, managed, false, content !== "");
    if (current.ext !== before) {
      // A different extension means a different language (Markdown or plain text).
      editor.setDoc(content, current.ext, detectEol(content).eol);
    }
    autosave.markClean();
    updateTitle();
    sidebar.render(notes, current.path);
    await refreshSidebar();
    toast(`Saved as “${meta.name}”`);
  } catch (e) {
    toast(`Couldn't save: ${errorMessage(e)}`);
  }
}

async function pickFolder(): Promise<string | null> {
  const picked = await open({
    directory: true,
    multiple: false,
    title: "Choose a directory for your drafts",
  });
  return typeof picked === "string" ? picked : null;
}

async function changeNotesDir() {
  try {
    const picked = await pickFolder();
    if (!picked) return;
    if (!(await settleCurrent())) return;
    await api.setNotesDir(picked);
    toast(`Draft directory: ${picked}`);
    await newNote();
    await refreshSidebar();
  } catch (e) {
    toast(`Couldn't change the draft directory: ${errorMessage(e)}`);
  }
}

/**
 * Moves a draft to the system trash after asking. If it is the open draft, pending edits are
 * saved first (so the trashed copy is the latest text) and the editor is replaced by a blank
 * draft; the file is never written again, so it can't come back.
 */
async function trashDraft(note: api.NoteMeta) {
  if (note.path === settingsPath) return;
  const picked = await ask({
    message: `Move “${note.name}” to the trash?`,
    primary: "Move to trash",
    cancel: "Cancel",
    focus: "cancel",
  });
  if (picked !== "primary") return;
  try {
    const isOpen = note.path === current.path;
    if (isOpen) await autosave.flush(false);
    await api.trashNote(note.path);
    if (isOpen) resetToBlank();
    await refreshSidebar();
    toast(`Moved “${note.name}” to the trash`);
  } catch (e) {
    toast(`Couldn't move it to the trash: ${errorMessage(e)}`);
  }
}

/** A draft chosen in the sidebar that is not the open one; null means "the open draft". */
let renameTarget: api.NoteMeta | null = null;

/** Renames the draft the prompt was opened for. */
async function renameChosen(stem: string) {
  if (renameTarget === null) return renameCurrent(stem);
  await api.renameNote(renameTarget.path, stem);
  await refreshSidebar();
}

async function renameCurrent(stem: string) {
  if (current.path === null) throw new Error("Nothing to rename yet");
  await autosave.flush(false);
  const meta = await api.renameNote(current.path, stem);
  current = describe(meta.path, current.managed, current.mixedEol, current.hasText);
  updateTitle();
  await refreshSidebar();
}

/** Rename from the sidebar menu: the open draft takes the normal path, any other is renamed as is. */
function startRenameOf(note: api.NoteMeta) {
  if (note.path === current.path) return startRename();
  renameTarget = note;
  const dot = note.name.lastIndexOf(".");
  renamePrompt.open(dot > 0 ? note.name.slice(0, dot) : note.name);
}

function startRename() {
  renameTarget = null;
  if (current.path !== null && current.path === settingsPath) {
    toast("The settings file can't be renamed");
    return;
  }
  if (current.path === null) {
    toast("Type something first; the draft is created on the first keystroke");
    return;
  }
  // Renaming flushes pending edits, which must not happen silently for an outside file.
  if (autosaveOffReason(current) !== null && autosave.dirty) {
    toast("Save the file first (Ctrl+S), then rename it");
    return;
  }
  const dot = current.name.lastIndexOf(".");
  renamePrompt.open(dot > 0 ? current.name.slice(0, dot) : current.name);
}

/**
 * First launch: show a welcome screen and do nothing until the user clicks a button.
 * No system dialog opens by itself, and no folder is created unless the user asks for it.
 * Resolves once a notes folder has been saved; cancelling the folder dialog just leaves
 * the welcome screen up.
 */
function runWelcome(): Promise<void> {
  const welcome = document.querySelector<HTMLElement>("#welcome")!;
  const choose = document.querySelector<HTMLButtonElement>("#welcome-choose")!;
  const useDefault = document.querySelector<HTMLButtonElement>("#welcome-default")!;
  const error = document.querySelector<HTMLElement>("#welcome-error")!;
  welcome.hidden = false;
  choose.focus();

  return new Promise((resolve) => {
    async function complete(pick: () => Promise<string | null>) {
      choose.disabled = useDefault.disabled = true;
      error.hidden = true;
      try {
        const dir = await pick();
        if (!dir) return;
        await api.setNotesDir(dir);
        welcome.hidden = true;
        resolve();
      } catch (e) {
        error.textContent = `Couldn't set the draft directory: ${errorMessage(e)}`;
        error.hidden = false;
      } finally {
        choose.disabled = useDefault.disabled = false;
      }
    }
    choose.addEventListener("click", () => void complete(pickFolder));
    useDefault.addEventListener("click", () => void complete(api.defaultNotesDir));
  });
}

// ---------- boot ----------

/** The action table kept in Rust (menu.rs): what the menu and the shortcuts are built from. */
let actionTable: api.ActionInfo[] = [];

/** What each action in the table does. Menu clicks and keyboard shortcuts both end up here. */
const handlers: Record<string, () => void> = {
  new: () => void newNote(),
  open: () => void openWithDialog(),
  save: () => void autosave.flush(),
  save_as: () => void saveAs(),
  close: () => void newNote(), // closes the note and shows a blank one; the window stays open
  // Closing the window goes through the normal close path, which asks about unsaved work.
  quit: () => void getCurrentWindow().close(),
  quick_switcher: () => switcher.open(notes),
  toggle_sidebar: () => toggleSidebar(),
  change_folder: () => void changeNotesDir(),
  rename: () => startRename(),
  rename_selected: () => {
    const note = sidebar.focusedNote();
    if (note) startRenameOf(note);
    else if (current.path !== null) startRename();
  },
  about: () =>
    void api
      .getAbout()
      .then((info) => aboutDialog.open(info))
      .catch((e) => toast(`Couldn't open About: ${errorMessage(e)}`)),
  shortcuts: () => shortcutsHelp.open(actionTable),
  show_settings: () => settingsDialog.open(appliedSettings),
  open_settings: () => void openSettingsFile(),
  reload_settings: () => void applySettings(true),
  toggle_wrap: () => toggleWrap(),
  fullscreen: () => void toggleFullscreen(),
  // Undo and Redo change the text, so they go back to the editor first to show what changed.
  undo: () => {
    closePreview(false);
    editor.undo();
  },
  redo: () => {
    closePreview(false);
    editor.redo();
  },
  toggle_preview: () => togglePreview(),
  export_html: () => void exportAsHtml(),
};

/** F11 and View > Enter full screen. The menu text follows what the window really did. */
async function toggleFullscreen() {
  try {
    const win = getCurrentWindow();
    await win.setFullscreen(!(await win.isFullscreen()));
    const now = await win.isFullscreen();
    await api.setMenuText("fullscreen", now ? "Exit full screen" : "Enter full screen");
  } catch (e) {
    toast(`Couldn't change full screen: ${errorMessage(e)}`);
  }
}

/** Keeps the tick on View > Show sidebar in step with the sidebar. */
function syncSidebarTick() {
  void api
    .setMenuChecked("toggle_sidebar", sidebar.isVisible())
    .catch((e) => toast(`Couldn't update the menu: ${errorMessage(e)}`));
}

/**
 * Opens settings.json in Draftwick's own editor, creating it first if this is the first time.
 * (Handing it to the system would open whatever the OS associates with .json, often a browser.)
 */
async function openSettingsFile() {
  try {
    settingsPath = await api.prepareSettingsFile();
    await rememberSettingsStamp(); // creating the file ourselves is not an outside edit
    await openPath(settingsPath);
  } catch (e) {
    toast(`Couldn't open settings: ${errorMessage(e)}`);
  }
}

/** "5 seconds", "2.5 seconds", "500 milliseconds"... */
function describeDelay(ms: number): string {
  if (ms < 1000) return `${ms} milliseconds`;
  const seconds = ms / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} second${seconds === 1 ? "" : "s"}`;
}

/**
 * Reads settings.json (a missing file just means the defaults) and applies it. Anything in the
 * file that had to be ignored or adjusted is shown, so a typo doesn't pass silently. `announce`
 * is true when the user asked for the reload, so they get confirmation.
 */
/**
 * "system" removes the override so the stylesheet follows the operating system (and keeps
 * following it); "dark" and "light" set it. See the theme blocks at the top of styles.css.
 */
function applyTheme(theme: api.Settings["theme"]) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

/** Whether long lines wrap (View > Toggle wrap). Not a setting: it is remembered in config.json. */
let wrapOn = true;
/** The settings last applied, so the wrap toggle can redo the layout without re-reading the file. */
let appliedSettings: api.Settings | null = null;

/** Font and wrap width: the editor reads these CSS variables (see styles.css and editor.ts). */
function applyAppearance(settings: api.Settings) {
  appliedSettings = settings;
  const style = document.documentElement.style;
  style.setProperty("--editor-font-size", `${settings.font_size}px`);
  // The name was checked in Rust (letters, digits, spaces and . _ - only), so quoting it is safe.
  style.setProperty("--mono", settings.font_family ? `"${settings.font_family}", monospace` : "monospace");
  style.setProperty(
    "--editor-max-width",
    // With wrapping off, lines scroll sideways, so there is no column to keep them in.
    !wrapOn || settings.wrap_column === 0 ? "none" : `calc(${settings.wrap_column}ch + 48px)`,
  );
  editor.setOptions({
    lineNumbers: settings.show_line_numbers,
    tabSize: settings.tab_size,
    tabsToSpaces: settings.translate_tabs_to_spaces,
    wrap: wrapOn,
  });
  editor.refreshLayout();
}

/** When settings.json was last changed, as of the last time it was read (see reloadIfChanged). */
let settingsStamp: number | null = null;

async function rememberSettingsStamp() {
  try {
    settingsStamp = await api.settingsModified();
  } catch {
    /* without a stamp, the next focus simply reloads once */
  }
}

/**
 * When the window regains focus, re-reads settings.json only if it changed since it was last read
 * (say it was edited in another editor). Quiet: nothing happens when the file is unchanged, and it
 * never writes. A change or a mistake is reported by applySettings, like Settings > Reload.
 */
async function reloadIfChanged() {
  if (!ready) return;
  try {
    if ((await api.settingsModified()) === settingsStamp) return;
  } catch {
    return;
  }
  await applySettings(true);
}

async function applySettings(announce: boolean) {
  // Stamp first: an edit made while this runs is then noticed on the next focus.
  await rememberSettingsStamp();
  try {
    const { settings, problems, valid } = await api.getSettings();
    if (!valid && announce) {
      // The user just saved a file with a mistake in it: say where, and keep what was working.
      toast(`Settings not applied. ${problems.join(" ")} Your previous settings are still in use.`, 12000);
      return;
    }
    autosave.setDelay(settings.autosave_delay_ms);
    applyTheme(settings.theme);
    applyAppearance(settings);
    if (problems.length > 0) {
      const lead = valid ? "" : "settings.json has a mistake, so the defaults are in use. ";
      toast(lead + problems.join(" "), 12000);
    } else if (announce) {
      toast(`Settings reloaded. Drafts save ${describeDelay(settings.autosave_delay_ms)} after you stop typing.`);
    }
  } catch (e) {
    toast(`Couldn't load settings: ${errorMessage(e)}`);
  }
}

/** View > Toggle wrap: long lines wrap or scroll sideways. The choice is remembered. */
function toggleWrap() {
  wrapOn = !wrapOn;
  if (appliedSettings) applyAppearance(appliedSettings);
  syncWrapTick();
  void api
    .setWordWrap(wrapOn)
    .catch((e) => toast(`Couldn't remember the wrap choice: ${errorMessage(e)}`));
  editor.focus();
}

/** Keeps the tick on View > Toggle wrap in step with the wrapping. */
function syncWrapTick() {
  void api
    .setMenuChecked("toggle_wrap", wrapOn)
    .catch((e) => toast(`Couldn't update the menu: ${errorMessage(e)}`));
}

/** Shows or hides the sidebar, and remembers the choice for the next launch. */
function toggleSidebar() {
  sidebar.toggle();
  syncSidebarTick();
  void api
    .setSidebarVisible(sidebar.isVisible())
    .catch((e) => toast(`Couldn't remember the sidebar choice: ${errorMessage(e)}`));
  editor.focus();
}

/**
 * Runs an action by id. Ignored while a prompt waits for an answer, and, for actions that need
 * a notes folder, while the welcome screen is up.
 */
function runAction(id: string) {
  const action = handlers[id];
  const info = actionTable.find((a) => a.id === id);
  if (!action || !info || promptOpen) return;
  if (info.needs_folder && !ready) return;
  action();
}

/** When each action last arrived from the native menu (click or accelerator). */
const lastFromMenu = new Map<string, number>();
const MENU_WINDOW_MS = 150;

/**
 * A key press for an action that lives in the native menu. Normally the menu's accelerator takes
 * the key first and this is never reached. If the press does reach the page, either the menu
 * is about to report it too (so do nothing) or it never will (so run it ourselves). Waiting a
 * moment for the menu's event keeps the action from running twice, or not at all.
 */
function keyForMenuAction(id: string) {
  const fresh = (t: number | undefined, since: number) => t !== undefined && t >= since;
  if (fresh(lastFromMenu.get(id), performance.now() - MENU_WINDOW_MS)) return;
  const pressedAt = performance.now();
  setTimeout(() => {
    if (!fresh(lastFromMenu.get(id), pressedAt)) runAction(id);
  }, MENU_WINDOW_MS);
}

async function boot() {
  actionTable = await api.getActions();
  await applySettings(false);

  // Every shortcut is bound here. Those whose action has a native menu item are normally taken
  // by that item's accelerator before they reach the page; see keyForMenuAction.
  const keys: Record<string, () => void> = {};
  for (const action of actionTable) {
    if (action.accelerator === null) continue;
    keys[toCombo(action.accelerator)] =
      action.menu === null ? () => runAction(action.id) : () => keyForMenuAction(action.id);
  }
  installShortcuts(keys);
  window.addEventListener("focus", () => void reloadIfChanged());

  try {
    await listen<string>("menu-action", (event) => {
      lastFromMenu.set(event.payload, performance.now());
      runAction(event.payload);
    });
  } catch (e) {
    toast(`The menu is unavailable: ${errorMessage(e)}`);
  }

  // Save notes (or ask about outside files) before the window goes away. Cancelling the prompt
  // keeps the window open. A failure to register this hook must not stop the app starting.
  try {
    await getCurrentWindow().onCloseRequested(async (event) => {
      try {
        if (!(await settleCurrent())) event.preventDefault();
      } catch {
        /* the save error was already reported by autosave */
      }
    });
  } catch (e) {
    toast(`Autosave on close is unavailable: ${errorMessage(e)}`);
  }

  let configured = false;
  let savedSidebar: boolean | null = null;
  let savedWrap: boolean | null = null;
  try {
    const config = await api.getConfig();
    configured = Boolean(config.notes_dir);
    savedSidebar = config.sidebar_visible;
    savedWrap = config.word_wrap;
  } catch (e) {
    toast(`Couldn't read settings: ${errorMessage(e)}`);
  }
  if (!configured) await runWelcome();

  document.querySelector<HTMLElement>("#app")!.hidden = false;
  ready = true;
  // The menu items that need a notes folder start greyed out; switch them on now there is one.
  await api.setMenuEnabled(true).catch((e) => toast(`Couldn't enable the menu: ${errorMessage(e)}`));
  // That switched Export as HTML and Preview on with the rest; grey them out if they do not apply.
  syncMarkdownItems(true);
  // Restore the sidebar as the user left it. Nothing is written back: this is not a new choice.
  if (savedSidebar === false && sidebar.isVisible()) sidebar.toggle();
  syncSidebarTick();
  // Likewise the wrapping: restored, not written back.
  if (savedWrap === false) {
    wrapOn = false;
    if (appliedSettings) applyAppearance(appliedSettings);
  }
  syncWrapTick();
  await refreshSidebar();
  await newNote();
}

boot().catch((e) => toast(`Startup failed: ${errorMessage(e)}`));
