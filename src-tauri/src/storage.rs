//! An executable with portable.flag beside it keeps all application files in Data/.
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::Manager;

fn root_for_executable(exe: &Path) -> Option<PathBuf> {
    let parent = exe.parent()?;
    parent.join("portable.flag").is_file().then(|| parent.to_path_buf())
}

pub(crate) fn portable_root() -> Option<&'static PathBuf> {
    static ROOT: OnceLock<Option<PathBuf>> = OnceLock::new();
    ROOT.get_or_init(|| std::env::current_exe().ok().and_then(|exe| root_for_executable(&exe))).as_ref()
}

pub(crate) fn data_directory(app: &tauri::AppHandle) -> tauri::Result<PathBuf> {
    if let Some(root) = portable_root() { Ok(root.join("Data")) }
    else { app.path().app_data_dir() }
}

pub(crate) fn log_directory(app: &tauri::AppHandle) -> tauri::Result<PathBuf> {
    if let Some(root) = portable_root() { Ok(root.join("Data/logs")) }
    else { app.path().app_log_dir() }
}

pub(crate) fn webview_directory() -> Option<PathBuf> {
    portable_root().map(|root| root.join("Data/WebView"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn installed_build_without_marker_keeps_system_storage() {
        let dir = tempfile::tempdir().unwrap();
        assert!(root_for_executable(&dir.path().join("memo.exe")).is_none());
    }
    #[test]
    fn portable_storage_follows_the_executable_when_folder_is_moved() {
        let dir = tempfile::tempdir().unwrap();
        let original = dir.path().join("before");
        let moved = dir.path().join("after");
        std::fs::create_dir_all(original.join("Data")).unwrap();
        std::fs::write(original.join("portable.flag"), "").unwrap();
        std::fs::write(original.join("Data/checkit.db"), "existing data").unwrap();
        assert_eq!(root_for_executable(&original.join("memo.exe")), Some(original.clone()));
        std::fs::rename(&original, &moved).unwrap();
        assert_eq!(root_for_executable(&moved.join("memo.exe")), Some(moved.clone()));
        assert_eq!(std::fs::read(moved.join("Data/checkit.db")).unwrap(), b"existing data");
    }
}
