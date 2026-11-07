# Draftwick to-do list

The checklist of work that is left. `.claude/PLAN.md` holds the design and the decisions; this file holds what still has to be done.

**How to use it**
- Ask the agent to do an item (for example "do the status bar") and it ticks the box when it is finished: `- [ ]` becomes `- [x]`.
- An item is ticked only when it is **done and verified**: it builds, the checks pass (`pnpm typecheck`, `pnpm build`, `pnpm test`, `cargo test`), and it was tested. Anything only the real Draftwick window can show is checked by **you**: the agent leaves the box open and writes "built, needs your check" beside it. You tick it, or tell the agent to.
- To add something, write a new `- [ ]` line under the right heading (or ask the agent to). Items under "Decisions needed" are **not built until you say so**.

## Suggested by you

- [x] **Status bar at the bottom of the window.** Shows the draft name, the cursor as `Ln 3, Col 14`, `N characters selected` while text is selected, `Saved` / `Unsaved` (nothing for a blank new draft) and a red `Autosave off` pill when autosave is paused (hover for the reason). Checked by the user on 2026-10-27. Left out on purpose: a file-type label (the file name shows `.md` or `.txt`), word count and line ending (LF or CRLF); add them if wanted.

## To check in the real window (you)

Checked by the user on 2026-10-27: the settings file, error underlines, apply-on-save, sidebar tick and memory, Quit, save on close, About. The app's files now live in `~/.config/draftwick/` (seen there: `config.json`, `settings.json`).

The agent cannot see or click the real window, so these are yours. Everything below is built and tested outside it.

- [x] Settings > Open settings file opens `settings.json` in the editor, with colours (comments grey, names blue, numbers orange).
- [x] Deleting a comma in `settings.json` shows a red underline and a gutter marker with a message; adding it back clears them.
- [x] Saving `settings.json` applies the settings at once (a toast says so); a file with a syntax mistake gives a toast naming the line and keeps your old settings.
- [x] View > Show sidebar: the tick follows `Ctrl+B`, and the sidebar choice survives closing and reopening the app.
- [x] File > Quit (`Ctrl+Q`) quits; with unsaved edits in a file from outside the draft directory it asks first.
- [x] Closing the window right after typing in a normal draft saves it.
- [x] On the welcome screen (reset the throwaway config to see it) the File items are greyed out, Help still works, and "Use ~/Drafts instead" creates the folder only when clicked. Checked by the user on 2026-10-27.
- [x] Help > About is centred in the window.

- [x] **Sidebar: trash icon, right-click menu with Rename and Delete.** Checked by the user on 2026-10-27.  The menu is styled like a rounded popover (draft name as a muted heading, pencil and trash icons, Delete in red below a divider) with separate colours for the dark and light themes; check both. Hovering a draft shows a trash icon (inline SVG) at its right; clicking it asks "Move “name” to the trash?" (Cancel is focused). Right-clicking a draft opens a small menu with **Rename** and **Delete** (Esc, a click elsewhere, scrolling or choosing an item closes it; arrow keys move). Delete asks the same question. Rename opens the rename prompt for that draft, whether or not it is the open one. Check: the file goes to the system trash and can be restored; deleting the open draft leaves a blank draft and the file does not come back after the autosave delay; Cancel and Esc do nothing; renaming a draft that is not open keeps it in the list under the new name and does not change the open draft; renaming the open draft still updates the title.

- [x] **About and Keyboard shortcuts dialogs: header bar with a round cross button.** Checked by the user on 2026-10-27. Each dialog has a title bar (About Draftwick / Keyboard shortcuts) with a round × button at the right, in place of the old blue Close button. `Esc` closes it wherever the focus is, and clicking outside it still closes it; the bar stays in view while the shortcut list scrolls. Check both dialogs in dark and light.

- [x] **Light theme: darker grey text.** Checked by the user on 2026-10-28. The light theme's grey was borderline (4.2 to 4.8 : 1 against the guideline 4.5, and the amber "changed" tag 3.7 : 1). The grey is now `#4b5563` (6.6 to 7.6 : 1), which also darkens the Markdown markers and comments, and the amber tag text is `#8a5200`. Dark theme unchanged. Check the status bar, sidebar hints, tags and dialog small print in the light theme.

- [x] **Settings file: shorter, easier to read comments.** Checked by the user on 2026-10-28. `settings.example.jsonc` (the template for new files) now has one short sentence per setting and a second line with the allowed values and default, no line over 80 characters (a test enforces it); the header no longer tells you to reload (saving applies at once); comments in the settings editor are no longer italic. Your own `~/.config/draftwick/settings.json` was rewritten with the new comments and **your values kept** (a copy of the old file was saved in the session scratch folder). Check it in the editor, in light and dark.

## M6: packaging

- [x] `pnpm tauri build` produces the `.deb` (2.1 MiB) and the AppImage (84.5 MiB); both built on 2026-10-27.
- [x] Install the `.deb` on Ubuntu: Draftwick appears in the launcher and starts; the AppImage also runs. Checked by the user on 2026-10-27 (packages rebuilt from `c288c22`).
- [x] Measure start-up and idle memory; numbers are in `.claude/PLAN.md` (section 7). Start-up about 250 to 280 ms (target under 500 ms: met). Idle memory about 151 MB by proportional set size (target under 150 MB: at the limit, about 1 MB over; mostly the system WebKit). Measured 2026-10-27 under XWayland. Re-measured later on 2026-10-27: about 205 MB by proportional set size with nothing else using WebKit (133 MB private), over the target; the earlier 151 MB was low because shared WebKit pages were split with another running app, not a regression of ours (see `.claude/PLAN.md`).
- [x] Content-security policy is on (own files only; inline styles allowed for CodeMirror; IPC allowed). Checked by the user in a release build and in `pnpm tauri dev` on 2026-10-27.
- [x] Replace the generated placeholder icon with a real one. An original icon (a page with a folded corner, three text lines and a small flame as the "wick"), drawn as `src-tauri/icons/icon.svg` with every size generated from it by `pnpm tauri icon`. Checked by the user in a rebuilt, installed package on 2026-10-27.

## Windows build (asked for on 2026-11-07)

- [x] **Windows installer.** Checked by the user on 2026-11-07: installed on Windows 11 and the app works. `"nsis"` added to `bundle.targets` in `tauri.conf.json` (Linux still builds `.deb` and AppImage; each system only builds its own formats). `pnpm tauri build` on Windows 11 gives `src-tauri\target\release\bundle\nsis\Draftwick_0.1.0_x64-setup.exe` (1.9 MiB), a per-user install with no admin rights needed. On Windows typecheck, build, `pnpm test` (28) and `cargo test` (86; the symlink test is Unix-only) all pass. The installer is unsigned, so SmartScreen warns on first run (More info > Run anyway). Check: install, Start menu entry, the app starts; the menu bar and its shortcuts (each fires once); welcome screen and choosing a draft directory; typing creates and autosaves a draft; Ctrl+O on a file elsewhere asks before leaving; Save as; delete goes to the Recycle Bin; F11; Settings > Open settings file (lives in `%APPDATA%\draftwick\`) with underlines; the font (Windows maps `monospace` to Consolas); uninstall from Settings > Apps.
- [ ] Update `.claude/CLAUDE.md` with the Windows commands (no `XDG_CONFIG_HOME`, `%APPDATA%\draftwick\`, PowerShell). Not done yet.

## Menu items held back (see M7 in `.claude/PLAN.md` for the reasons)

- [x] **File > Save as…** (`Ctrl+Shift+S`). Opens a save dialog (`.md` or `.txt`; a name with neither gets `.md`); the open draft continues as the new file and the old file is left as it was last saved; the new file autosaves only inside the draft directory; cancelling does nothing; the system dialog asks before overwriting; the settings file refuses. Checked by the user on 2026-10-27. Uses the `dialog:allow-save` permission. Known: choosing a different extension reloads the editor to switch the language, which clears undo history.
- [x] **Edit > Undo, Redo.** A new Edit menu with click-only Undo and Redo (no accelerator, so `Ctrl+Z` and `Ctrl+Shift+Z` still go to whatever has focus). Checked by the user on 2026-10-27. Not done: a display-only shortcut hint beside the item.
- [x] ~~Edit > Cut, Copy.~~ Dropped 2026-10-27 at the user's request: the web view may refuse clipboard access from a menu click, and Ctrl+X / Ctrl+C already work in the editor. Reopen it if wanted.
- [x] **File > Export as HTML…** (replaces Copy as HTML, which did not work on Ubuntu or Windows; asked for on 2026-11-07). Checked by the user on 2026-11-07: the menu item, greying out for `settings.json` and `.txt`, the save dialog and the page in a browser. Below Save as… in the File menu, no shortcut. Saves the selection, or the whole draft when nothing is selected, as a complete web page (title from the file name, its own styling, light or dark following the reader's system, no other files) wherever you pick in the save dialog; a name without `.html` gets it. Greyed out in `settings.json` and in `.txt` files; an empty draft says "Nothing to export yet"; cancelling does nothing; the draft itself is not touched. Rust only writes `.html`/`.htm` paths. Clipboard plugin, crate and permission removed. Tested in the browser stand-in (whole draft, selection, cancel, `.txt`, settings file, a non-HTML path refused) and the page checked in Chrome in light and dark. Check in the app: the menu item, that it greys out when you open `settings.json` or a `.txt` and comes back for a `.md`, the save dialog, and the page in your browser.
- [ ] **View > Preview** (`Ctrl+Shift+P`; asked for on 2026-11-07). Built, needs your check. A toggle: the formatted draft replaces the editor, opened where the cursor is; `Esc`, the shortcut or the menu item go back to the editor exactly as it was; the menu item is ticked and the status bar says "Preview · Esc to edit" while it is on. Read-only. Web and mail links open in your browser or mail app, `#heading` links scroll, `.md` links stay plain text, nothing loads inside the window. Greyed out for `.txt` and `settings.json`; closes when another draft opens; Undo/Redo go back to the editor first; always starts off. Needs the new `tauri-plugin-opener` (allowed for web and mail links only). Tested in the browser stand-in (19 checks) and screenshots in light and dark. Check in the app: the menu item and its tick; `Ctrl+Shift+P` toggles exactly once (on Ubuntu too); it opens at the cursor; `Esc`; a web link opens your browser and a mail link your mail app; greyed out in `settings.json` and a `.txt`.
- [x] ~~Edit > Copy as HTML.~~ Replaced by Export as HTML on 2026-11-07 (it did not work in the app on Ubuntu or Windows). It was: Built, needs your check (the clipboard is only real in the app window). Edit > Copy as HTML puts the selection, or the whole draft when nothing is selected, on the clipboard as HTML, with the Markdown as the plain-text version. Click-only, no shortcut. Markdown (`.md`) drafts only; the settings file and `.txt` refuse with a toast. Draft HTML is shown as text and only web, mail and in-page links are kept (tested). Check: copy, then paste into an email or a rich editor (formatting kept) and into a plain text field (Markdown); with a selection only that is copied. Needs: new `marked` package, `tauri-plugin-clipboard-manager` crate, `clipboard-manager:allow-write-html` permission. Single line breaks stay one paragraph (standard Markdown); say if you want each line break kept.
- [x] **View > Toggle wrap.** Checked by the user on 2026-10-27. View > Toggle wrap (ticked while wrapping is on, no shortcut) turns wrapping of long lines off altogether, so they scroll sideways, and back on (then the `wrap_column` setting applies again; its default is 0, the window edge). The choice is remembered in `config.json` like the sidebar; say if you want it to start on every launch instead. Check: the tick matches, a long line stops wrapping, the choice survives a restart, `wrap_column` still works when it is on.
- [x] **View > Enter full screen** (`F11`). Checked by the user on 2026-10-27. The menu text flips to "Exit full screen"; uses the `set-fullscreen` and `is-fullscreen` window permissions. Known gap: if the window manager leaves full screen by itself, the menu text can stay "Exit full screen" until the next toggle.

## Settings (M9): the plumbing exists, each one is a key plus the code that applies it

- [x] Word wrap column (default 0, the window edge; soft wrap, not a line break; changed from 70 on 2026-10-27). Checked by the user on 2026-10-27; `"wrap_column"` in `settings.json` (20 to 300, or 0 for the window edge).
- [x] Font family (default: the system's monospace font). Checked by the user on 2026-10-27; `"font_family": "Fira Code"`; an uninstalled name falls back to monospace.
- [x] Font size (default 14 px; the editor was 15 px before). Checked by the user on 2026-10-27; `"font_size"`, 8 to 48.
- [x] Theme: `system`, `dark` or `light` (default `system`). Checked by the user on 2026-10-27: add `"theme": "light"` (or `"dark"`) to `settings.json`, save with `Ctrl+S`, and the window should switch at once; remove the line (or use `"system"`) and it should follow the operating system again. A wrong value (say `"blue"`) should underline and fall back to `system`. Also use it to check the sidebar right-click menu in light mode.
- [x] Show line numbers (default `false`). Checked by the user on 2026-10-27; `"show_line_numbers": true`.
- [x] Tab size (default 4). Checked by the user on 2026-10-27; `"tab_size"`: only 2, 4 or 8 are allowed; any other value shows a warning and uses 4.
- [x] Translate tabs to spaces (default `true`). Checked by the user on 2026-10-27; Tab now types spaces up to the next tab stop (or a tab character when `false`); with several lines selected it indents them, and Shift+Tab removes an indent. It no longer moves focus out of the editor.
- [x] ~~Auto indent~~ Dropped 2026-10-27: Enter already keeps the indentation and continues Markdown lists, and nobody needs to turn that off.
- [x] A Settings dialog on top of the settings file (phase 2). Built as the **read-only** version the user chose on 2026-10-28, checked by the user on 2026-10-28: Settings > Show settings lists every setting with the value in use, a `default` or `changed` tag, what it does, what is allowed and its default, and an Open settings file button. It writes nothing; the file is still edited by hand, so the rule that the app never rewrites `settings.json` holds. `Esc`, the × and a click outside close it. Check it in dark and light, greyed out on the welcome screen. Tested in the browser stand-in (8 rows, the tags, Esc, the button).
- [x] Reload the settings when the window regains focus (the quiet version, approved by the user 2026-10-27). Checked by the user on 2026-10-27: edit `settings.json` in another editor (say a font size), save it there, click back into Draftwick: a toast says the settings were reloaded and the change shows. Clicking back with no change does nothing; a mistake in the file toasts its line and keeps your old settings. It only reads the file (`settings_modified`), never writes it.

## Decisions needed (do NOT build these unless you say so)

From the consent review. You chose items 1 to 4 of that review and left these.

- [x] A draft file is created on the first keystroke. Decided 2026-10-27: keep it (the user left it to the agent).
- [x] Closing the window saves a normal draft quietly, with no prompt. Decided 2026-10-27: keep it (the user left it to the agent).
- [x] A temporary `<name>.tmp` file appears next to a draft while it saves. Decided 2026-10-27: keep it; it makes a save all-or-nothing.
- [x] `Ctrl+W` and `Ctrl+N` save the current draft and swap in a blank one. Decided 2026-10-27: keep it; files outside the draft directory still ask first.

## Housekeeping

- [x] The browser-test stand-in backend is in the repo (2026-10-27): `pnpm dev:standin` (port 1421), `dev/standin.js`, `dev/actions.mjs`, `vite.standin.config.ts`, documented in `.claude/CLAUDE.md`. Checked by loading it in headless Chrome: the editor with three sample drafts, and the welcome screen with `?welcome`. It does not check `settings.json`.
- [x] Brought `.claude/PLAN.md` sections 3 and 4 up to date with the code, and said "draft" instead of "note" in the older sections (2026-10-27). Internal names (`notes_dir`, `notes.rs`, `NoteMeta`) stay.
- [x] The default autosave delay (5000 ms) is still written in `settings.rs` and `main.ts`, but a test in `tests/jsonc.test.mjs` now fails if the two ever differ (2026-10-27). The frontend needs a number before the settings load, so one copy had to stay.
- [x] The editor keys listed in Help > Keyboard shortcuts now live in `src/editorKeys.ts`, and `tests/editorKeys.test.mjs` fails if a listed key is no longer bound in CodeMirror or `editor.ts` (2026-10-27). It cannot notice a new key that is missing from the list.
