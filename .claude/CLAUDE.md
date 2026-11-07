# Draftwick

A small cross-platform desktop editor for quick drafts (meeting notes, pasted chat or web text), built to replace Sublime Text for that one job. Tauri 2 (Rust) + vanilla TypeScript + CodeMirror 6, bundled with Vite. It edits Markdown and text drafts only (`.md`, `.txt`), with one exception: its own `settings.json`.

`.claude/PLAN.md` is the spec and the history. **Read its "Status and next steps" section first.** `.claude/TODO.md` is the checklist of what is left (see "The task list" below). It was written before the build and updated as decisions were made, so where an older section disagrees with a newer note (M7 to M9, the "Decided" lines), the newer one wins.

## Rules from the user (follow these)

- **Consent: nothing happens unless the user asked for it.** No system dialog on launch; no folder or file created, changed or recreated without an explicit action (a clicked button, menu item or shortcut). If you find or add behaviour that acts on its own, say so and offer alternatives instead of shipping it quietly.
- **Use pnpm**, never npm or npx. There must be no `package-lock.json`; `pnpm-lock.yaml` is the lockfile.
- **Say "draft" and "draft directory"** in anything the user sees, not "note" or "notes folder". Internal names keep the old words on purpose (`notes_dir` in `config.json`, `notes.rs`, `NoteMeta`): renaming them would break existing config files for no benefit.
- **Commit only when asked, and never push** (the user pushes to the GitHub remote themselves). One commit per request, with a message that explains the why; see `git log` for the style.
- Ask rather than guess on product decisions. The plan records the ones already made.

## The task list

`.claude/TODO.md` holds the pending work as checkboxes. When the user asks you to do an item, do it, and tick its box (`- [x]`) **only when it is finished and verified**: it builds, the checks pass, and you tested it. If it can only be confirmed in the real window, leave the box open and write "built, needs your check" next to it; the user ticks it. Add items the user asks for under the right heading, and do not build anything under "Decisions needed" unless they say so. `.claude/PLAN.md` keeps the design and the decisions; `.claude/TODO.md` keeps what remains.

## Commands

- `pnpm install`
- `pnpm tauri dev` runs the app. The dev server port is fixed at 1420. Changing a Rust file rebuilds and restarts the window. To test without touching the user's real settings, give it a throwaway config folder: `XDG_CONFIG_HOME=/tmp/draftwick-xdg pnpm tauri dev` (the app's files then live in `$XDG_CONFIG_HOME/draftwick/`; on a normal run that is `~/.config/draftwick/`).
- `pnpm typecheck`, `pnpm build`, and `pnpm test` (Node's built-in runner over `tests/*.test.mjs`; it imports `src/*.ts` directly).
- `cd src-tauri && cargo test`. If `cargo` is not found, run `source ~/.cargo/env` first.
- Before finishing a change: typecheck, build, `pnpm test` and `cargo test` should all pass.

## How it is put together

**Rust (`src-tauri/src`)**
- `menu.rs` holds **the action table** (`ACTIONS`: id, label, accelerator, menu, needs_folder, check). It is the single source of truth for the native menu, the key bindings and Help > Keyboard shortcuts. Adding a user-facing action means a row there plus a handler in `main.ts` (`handlers`).
- `notes.rs`: draft files (list, read, write, create, rename). Writes are atomic. New drafts are named `YYYY-MM-DD HH-mm.md`, with ` (2)` added on a clash. `write_note` takes `create_if_missing`; a missing file gives `AppError::Missing` (`kind: "missing"`).
- `config.rs`: `config.json`, the app's own state (`notes_dir`, `sidebar_visible`). Change it with `update()`, which keeps the other fields.
- `settings.rs`: `settings.json`, edited by the user and never rewritten by the app. `analyze()` is the one checker behind both the live underlines (`check_settings`) and applying settings (`get_settings`). Adding a setting means a field in `Settings`, a match arm in `analyze`, an entry in `src/settingsInfo.ts` (what the Settings dialog says about it; a test fails if it is missing), a commented-out entry with a short description in `settings.example.jsonc` (project root; it is the template written by Settings > Open settings file, built in with `include_str!`, and a test checks it parses cleanly), and the frontend code that applies it. The app never edits a user's existing `settings.json` to add new entries.
- `export.rs`: File > Export as HTML…; writes the page the frontend builds (`htmlPage` in `src/markdownHtml.ts`) to a `.html`/`.htm` path only.
- `error.rs`: `AppError` serialises as `{ kind, message }`. `lib.rs` registers the plugins, the menu and every command.

**Frontend (`src`)**
- `main.ts`: the open draft (`current`), actions (`handlers`, `runAction`), start-up, the autosave policy, the welcome screen, settings handling.
- `autosave.ts` (debounce, `flush(explicit)`), `editor.ts` (CodeMirror; keeps each file's line endings), `codeLanguages.ts` (which language highlights a fenced code block, with aliases such as `rs` and `py`; grammars load on first use), `codeColours.ts` (the one table of code colours, used by the editor and by View > Preview), `fences.ts` (Enter after an opening fence adds the closing one; a closing fence on an indented line still closes), `findPanel.ts` (the find and replace card, in place of CodeMirror's form; CodeMirror still does the searching), `api.ts` (typed `invoke` wrappers; JS arguments are camelCase, Rust's are snake_case, e.g. `createIfMissing`), `jsonc.ts` (tokenizer for JSON with comments), and small overlays (`choice.ts`, `about.ts`, `shortcutsHelp.ts`, `settingsDialog.ts`, `switcher.ts`, `rename.ts`).

## Behaviour that must not break

- `autosaveOffReason()` in `main.ts` decides what may autosave: only drafts inside the draft directory, with uniform line endings, not emptied, whose file still exists. Everything else saves only on an explicit Save, and leaving it with unsaved edits asks Save / Don't Save / Cancel (`settleCurrent`).
- Saves say whether the user asked for them (`flush(explicit)`). Saves the app starts itself re-check at run time that autosave is still allowed.
- Each shortcut has one owner. Actions with a menu item use the native accelerator, with the frontend fallback `keyForMenuAction` so it fires exactly once either way. The rest are bound by the frontend.
- The one thing the app does on its own is re-read `settings.json` when the window regains focus, and only if the file changed (the user approved this on 2026-10-27). It is read-only and says something only when it applied a change or found a mistake. Do not add other automatic actions without asking.
- `settings.json` is the one non-draft file the app reads or writes, matched by its exact path in `notes.rs`. No other `.json` may be opened. The one other file the app writes is an exported page (File > Export as HTML…, `export.rs`): only where the user picks in the save dialog, and only to a path ending in `.html` or `.htm`, so it can never overwrite a draft or the settings file.
- Nothing ever loads inside the window: View > Preview hands web and mail links to the system (`opener`, scoped to `http`, `https`, `mailto`, `tel`) and handles `#heading` links itself.
- Window and dialog API calls need a permission in `src-tauri/capabilities/default.json`.

## Working notes and pitfalls

- You cannot see or click the real Tauri window. Check frontend logic in a browser with the **stand-in backend kept in the repo**: run `pnpm dev:standin` (a Vite server on port 1421, so it can run beside `pnpm tauri dev`), then open `http://localhost:1421/` in a browser, or take a screenshot headlessly: `google-chrome --headless=new --no-sandbox --window-size=1000,700 --virtual-time-budget=6000 --screenshot=out.png http://localhost:1421/` (add `?welcome` for the welcome screen). `dev/standin.js` fakes `window.__TAURI_INTERNALS__` and every command in memory, with three sample drafts; `vite.standin.config.ts` injects it, so `index.html` is never copied. The action table is read from `menu.rs` (`dev/actions.mjs`, checked by `tests/standin.test.mjs`). Add a command to Rust and the stand-in also needs it, or it answers "no command". It does not check `settings.json` (defaults, no underlines), and the console has `__standin.emit("menu-action", "save_as")`, `__standin.dialog = "<path>"` and `__standin.files`. Whatever only the real window shows (native menu, accelerators, system dialogs, permissions, the window itself) has to be checked by the user; say so plainly instead of claiming it works.
- A debug build prints `[menu] <id>` to the terminal for each native menu event, and the dev log forwards the page's console warnings.
- Vite can serve a **stale transform** when a file is edited twice within milliseconds. If the app seems to run old code, `touch` the file.
- Do not `pkill -f` a pattern that also appears in your own command line.
