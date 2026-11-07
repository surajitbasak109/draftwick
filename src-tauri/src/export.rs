//! File > Export as HTML…: writes a finished HTML page where the user chose in the save dialog.
//!
//! This is the only file the app writes that is neither a draft nor `settings.json`, and it only
//! happens when the user picks Export and a place to save. To keep it from becoming a way to write
//! anything else, the target must end in `.html` or `.htm`: it can never overwrite a draft, the
//! settings file or any other kind of file. The page itself is built by the frontend.

use std::path::Path;

use crate::error::{AppError, AppResult};
use crate::notes::atomic_write;

fn is_html_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("html") || e.eq_ignore_ascii_case("htm"))
}

pub fn export_to(path: &Path, html: &str) -> AppResult<()> {
    if !is_html_path(path) {
        return Err(AppError::msg("An export must be saved as a .html file"));
    }
    // All or nothing, like drafts: an existing page is only replaced once the new one is written.
    atomic_write(path, html.as_bytes())
}

#[tauri::command]
pub fn export_html(path: String, html: String) -> AppResult<()> {
    export_to(Path::new(&path), &html)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn writes_and_replaces_html_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Standup.html");
        export_to(&path, "<p>one</p>").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "<p>one</p>");
        export_to(&path, "<p>two</p>").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "<p>two</p>");
        // No temporary file is left behind.
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn accepts_htm_and_any_letter_case() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["a.htm", "b.HTML", "c.Htm"] {
            export_to(&dir.path().join(name), "x").unwrap();
        }
    }

    #[test]
    fn refuses_anything_that_is_not_html() {
        let dir = tempfile::tempdir().unwrap();
        let draft = dir.path().join("draft.md");
        fs::write(&draft, "keep me").unwrap();
        for name in ["draft.md", "notes.txt", "settings.json", "page", "page.html.md"] {
            assert!(export_to(&dir.path().join(name), "<p>x</p>").is_err(), "{name}");
        }
        assert_eq!(fs::read_to_string(&draft).unwrap(), "keep me");
    }
}
