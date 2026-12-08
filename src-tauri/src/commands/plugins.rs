use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_PLUGIN_ARCHIVE_BYTES: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginArchive {
    pub id: String,
    pub filename: String,
    pub size_bytes: u64,
    pub imported_at: String,
}

fn library_root() -> Result<PathBuf, String> {
    let base = if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata)
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".local").join("share")
    } else {
        return Err("Could not locate application data storage".into());
    };
    Ok(base.join("AUBOES").join("plugin-library"))
}

fn safe_archive_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 180
        && (id.to_ascii_lowercase().ends_with(".zip") || id.to_ascii_lowercase().ends_with(".rar"))
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !id.contains("..")
}

fn archive_info(path: &Path) -> Result<PluginArchive, String> {
    let metadata = std::fs::metadata(path)
        .map_err(|e| format!("Could not inspect plugin archive: {e}"))?;
    let filename = path.file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "Plugin archive has an invalid filename".to_string())?
        .to_string();
    let modified = metadata.modified().unwrap_or(SystemTime::UNIX_EPOCH);
    let imported_at = modified.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".into());
    Ok(PluginArchive {
        id: filename.clone(),
        filename,
        size_bytes: metadata.len(),
        imported_at,
    })
}

/// Copy a user-selected ZIP or RAR into AUBOES' private plugin library.
/// This stores the archive only; it does not modify the open Essentials project.
#[tauri::command]
pub async fn import_plugin_archive(source_path: String) -> Result<PluginArchive, String> {
    let source = PathBuf::from(&source_path);
    let source_meta = std::fs::symlink_metadata(&source)
        .map_err(|e| format!("Could not access selected archive: {e}"))?;
    if source_meta.file_type().is_symlink() || !source_meta.is_file() {
        return Err("Selected plugin archive must be a regular file".into());
    }
    let extension = source.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    let is_zip = extension.eq_ignore_ascii_case("zip");
    let is_rar = extension.eq_ignore_ascii_case("rar");
    if !is_zip && !is_rar {
        return Err("Please select a .zip or .rar plugin archive".into());
    }
    if source_meta.len() < 7 || source_meta.len() > MAX_PLUGIN_ARCHIVE_BYTES {
        return Err("Plugin archive must be between 7 bytes and 512 MB".into());
    }
    let mut signature = [0u8; 8];
    std::io::Read::read_exact(
        &mut std::fs::File::open(&source)
            .map_err(|e| format!("Could not open selected archive: {e}"))?,
        &mut signature,
    ).map_err(|e| format!("Could not read selected archive: {e}"))?;
    let valid_zip = &signature[..4] == b"PK\x03\x04"
        || &signature[..4] == b"PK\x05\x06"
        || &signature[..4] == b"PK\x07\x08";
    let valid_rar = &signature[..7] == b"Rar!\x1A\x07\x00"
        || &signature[..8] == b"Rar!\x1A\x07\x01\x00";
    if (is_zip && !valid_zip) || (is_rar && !valid_rar) {
        return Err("The selected file does not appear to be a valid ZIP/RAR archive".into());
    }

    let root = library_root()?;
    std::fs::create_dir_all(&root)
        .map_err(|e| format!("Could not create plugin library: {e}"))?;
    let root = std::fs::canonicalize(&root)
        .map_err(|e| format!("Could not resolve plugin library: {e}"))?;

    let original_name = source.file_stem().and_then(|name| name.to_str()).unwrap_or("plugin");
    let clean_name: String = original_name.chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(80)
        .collect();
    let now = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|e| format!("System clock error: {e}"))?;
    let archive_extension = if is_rar { "rar" } else { "zip" };
    let id = format!("{}-{}-{}.{}", clean_name.trim_matches('_'), now.as_secs(), now.subsec_nanos(), archive_extension);
    if !safe_archive_id(&id) {
        return Err("Could not create a safe plugin archive filename".into());
    }
    let destination = root.join(&id);
    std::fs::copy(&source, &destination)
        .map_err(|e| format!("Could not copy plugin archive into the library: {e}"))?;
    archive_info(&destination)
}

/// List ZIP and RAR archives stored in the AUBOES plugin library.
#[tauri::command]
pub async fn list_plugin_archives() -> Result<Vec<PluginArchive>, String> {
    let root = library_root()?;
    if !root.exists() {
        return Ok(Vec::new());
    }
    let root = std::fs::canonicalize(&root)
        .map_err(|e| format!("Could not resolve plugin library: {e}"))?;
    let mut archives = Vec::new();
    for entry in std::fs::read_dir(&root)
        .map_err(|e| format!("Could not read plugin library: {e}"))? {
        let entry = entry.map_err(|e| format!("Could not read plugin library entry: {e}"))?;
        let kind = entry.file_type()
            .map_err(|e| format!("Could not inspect plugin library entry: {e}"))?;
        if !kind.is_file() || kind.is_symlink() { continue; }
        let path = entry.path();
        let canonical = std::fs::canonicalize(&path)
            .map_err(|e| format!("Could not resolve plugin archive: {e}"))?;
        if !canonical.starts_with(&root) { continue; }
        let extension = path.extension().and_then(|ext| ext.to_str()).unwrap_or("");
        if !extension.eq_ignore_ascii_case("zip") && !extension.eq_ignore_ascii_case("rar") { continue; }
        if let Ok(info) = archive_info(&path) {
            archives.push(info);
        }
    }
    archives.sort_by(|a, b| b.imported_at.cmp(&a.imported_at));
    Ok(archives)
}

/// Remove an archive from AUBOES' library. This never deletes files from a game project.
#[tauri::command]
pub async fn delete_plugin_archive(archive_id: String) -> Result<(), String> {
    if !safe_archive_id(&archive_id) {
        return Err("Invalid plugin archive identifier".into());
    }
    let root = std::fs::canonicalize(library_root()?)
        .map_err(|e| format!("Could not resolve plugin library: {e}"))?;
    let path = root.join(&archive_id);
    let metadata = std::fs::symlink_metadata(&path)
        .map_err(|e| format!("Could not find plugin archive: {e}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("Refusing to delete a non-regular plugin library entry".into());
    }
    let canonical = std::fs::canonicalize(&path)
        .map_err(|e| format!("Could not resolve plugin archive: {e}"))?;
    if !canonical.starts_with(&root) {
        return Err("Plugin archive path is outside the library".into());
    }
    std::fs::remove_file(canonical)
        .map_err(|e| format!("Could not remove plugin archive: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn archive_ids_reject_path_traversal() {
        assert!(safe_archive_id("gen9-123-456.zip"));
        assert!(!safe_archive_id("../gen9.zip"));
        assert!(!safe_archive_id("folder/gen9.zip"));
        assert!(!safe_archive_id("gen9.rar"));
    }
}
