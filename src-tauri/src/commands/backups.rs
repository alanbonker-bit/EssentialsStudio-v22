use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BACKUPS_PER_PROJECT: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupInfo {
    pub id: String,
    pub created_at: String,
    pub file_count: usize,
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BackupManifest {
    id: String,
    created_at: String,
    project_path: String,
    files: Vec<String>,
}

fn backup_root(project_path: &str) -> Result<PathBuf, String> {
    let base = if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata)
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".local").join("share")
    } else {
        return Err("Could not locate the application data directory for backups".into());
    };
    Ok(base.join("AUBOES").join("backups").join(format!("{:016x}", stable_hash(project_path.as_bytes()))))
}

fn stable_hash(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325u64, |hash, byte| {
        (hash ^ (*byte as u64)).wrapping_mul(0x100000001b3)
    })
}

fn safe_relative_path(value: &str) -> Result<PathBuf, String> {
    let path = Path::new(value);
    if path.as_os_str().is_empty() || path.components().any(|part| !matches!(part, Component::Normal(_))) {
        return Err(format!("Invalid project-relative backup path: {value}"));
    }
    Ok(path.to_path_buf())
}

/// Resolve a project-relative path while rejecting symlinks in every existing
/// component. This prevents backup/restore operations from escaping the project
/// through a linked directory or file.
fn checked_path_without_symlinks(root: &Path, relative: &Path) -> Result<PathBuf, String> {
    let canonical_root = std::fs::canonicalize(root)
        .map_err(|e| format!("Could not resolve project folder: {e}"))?;
    let mut candidate = canonical_root;
    for component in relative.components() {
        let Component::Normal(name) = component else {
            return Err("Invalid project-relative path component".into());
        };
        candidate.push(name);
        match std::fs::symlink_metadata(&candidate) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err(format!("Backup operation refused a symbolic link: {}", candidate.display()));
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("Could not inspect project path {}: {error}", candidate.display())),
        }
    }
    Ok(candidate)
}

fn make_snapshot(project_path: &str, relative_files: &[String]) -> Result<Option<BackupInfo>, String> {
    let project = PathBuf::from(project_path);
    if !project.is_dir() {
        return Err("Cannot create a backup because the project folder is unavailable".into());
    }
    let project = std::fs::canonicalize(&project)
        .map_err(|e| format!("Could not resolve project folder: {e}"))?;

    let mut existing = Vec::new();
    for relative in relative_files {
        let safe = safe_relative_path(relative)?;
        let source = checked_path_without_symlinks(&project, &safe)?;
        let is_file = std::fs::symlink_metadata(&source)
            .map(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
            .unwrap_or(false);
        if is_file && !existing.iter().any(|(path, _): &(String, PathBuf)| path == relative) {
            existing.push((relative.clone(), source));
        }
    }
    if existing.is_empty() {
        return Ok(None);
    }

    let root = backup_root(project_path)?;
    std::fs::create_dir_all(&root).map_err(|e| format!("Could not create backup storage: {e}"))?;

    let now = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|e| format!("System clock error: {e}"))?;
    let id = format!("{}-{}", now.as_secs(), now.subsec_nanos());
    let created_at = format!("{}", now.as_secs());
    let snapshot_dir = root.join(&id);
    let files_dir = snapshot_dir.join("files");
    std::fs::create_dir_all(&files_dir).map_err(|e| format!("Could not create backup snapshot: {e}"))?;

    let mut backed_up = Vec::new();
    for (relative, source) in existing {
        let safe = safe_relative_path(&relative)?;
        let destination = files_dir.join(&safe);
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Could not create backup folder: {e}"))?;
        }
        if let Err(error) = std::fs::copy(&source, &destination) {
            let _ = std::fs::remove_dir_all(&snapshot_dir);
            return Err(format!("Could not back up {relative}: {error}"));
        }
        backed_up.push(relative);
    }

    let manifest = BackupManifest {
        id: id.clone(),
        created_at: created_at.clone(),
        project_path: project_path.to_string(),
        files: backed_up.clone(),
    };
    let manifest_json = serde_json::to_vec_pretty(&manifest)
        .map_err(|e| format!("Could not encode backup manifest: {e}"))?;
    std::fs::write(snapshot_dir.join("manifest.json"), manifest_json)
        .map_err(|e| format!("Could not save backup manifest: {e}"))?;

    prune_old_backups(&root);
    Ok(Some(BackupInfo { id, created_at, file_count: backed_up.len(), files: backed_up }))
}

fn prune_old_backups(root: &Path) {
    let mut entries: Vec<_> = match std::fs::read_dir(root) {
        Ok(read_dir) => read_dir.filter_map(|entry| {
            let entry = entry.ok()?;
            let entry_type = entry.file_type().ok()?;
            if !entry_type.is_dir() || entry_type.is_symlink() {
                return None;
            }
            let manifest_path = entry.path().join("manifest.json");
            match std::fs::symlink_metadata(manifest_path) {
                Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => Some(entry),
                _ => None,
            }
        }).collect(),
        Err(_) => return,
    };
    entries.sort_by_key(|entry| entry.file_name());
    let excess = entries.len().saturating_sub(MAX_BACKUPS_PER_PROJECT);
    for entry in entries.into_iter().take(excess) {
        let _ = std::fs::remove_dir_all(entry.path());
    }
}

/// Create a recovery point containing only the project files about to change.
#[tauri::command]
pub async fn backup_project_files(project_path: String, files: Vec<String>) -> Result<Option<BackupInfo>, String> {
    make_snapshot(&project_path, &files)
}

/// List available recovery points for a project.
#[tauri::command]
pub async fn list_project_backups(project_path: String) -> Result<Vec<BackupInfo>, String> {
    let root = backup_root(&project_path)?;
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut backups = Vec::new();
    for entry in std::fs::read_dir(&root).map_err(|e| format!("Could not list backups: {e}"))? {
        let entry = entry.map_err(|e| format!("Could not read backup entry: {e}"))?;
        let entry_type = entry.file_type().map_err(|e| format!("Could not inspect backup entry: {e}"))?;
        if !entry_type.is_dir() || entry_type.is_symlink() { continue; }

        let manifest_path = entry.path().join("manifest.json");
        match std::fs::symlink_metadata(&manifest_path) {
            Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => {}
            _ => continue,
        }
        let content = match std::fs::read(&manifest_path) {
            Ok(content) => content,
            Err(_) => continue,
        };
        let manifest: BackupManifest = match serde_json::from_slice(&content) {
            Ok(manifest) => manifest,
            Err(_) => continue,
        };
        if manifest.project_path != project_path
            || manifest.id != entry.file_name().to_string_lossy().to_string()
            || !manifest.id.chars().all(|c| c.is_ascii_digit() || c == '-') {
            continue;
        }
        backups.push(BackupInfo {
            id: manifest.id,
            created_at: manifest.created_at,
            file_count: manifest.files.len(),
            files: manifest.files,
        });
    }
    backups.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(backups)
}

/// Restore one recovery point. The current versions are backed up first.
#[tauri::command]
pub async fn restore_project_backup(project_path: String, backup_id: String) -> Result<BackupInfo, String> {
    if !backup_id.chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err("Invalid backup identifier".into());
    }
    let root = backup_root(&project_path)?;
    let canonical_root = std::fs::canonicalize(&root)
        .map_err(|e| format!("Could not resolve recovery storage: {e}"))?;
    let snapshot_dir = root.join(&backup_id);
    let snapshot_metadata = std::fs::symlink_metadata(&snapshot_dir)
        .map_err(|e| format!("Could not open recovery point: {e}"))?;
    if snapshot_metadata.file_type().is_symlink() || !snapshot_metadata.is_dir() {
        return Err("Recovery point folder is not a safe directory".into());
    }
    let snapshot_dir = std::fs::canonicalize(&snapshot_dir)
        .map_err(|e| format!("Could not resolve recovery point: {e}"))?;
    if !snapshot_dir.starts_with(&canonical_root) {
        return Err("Recovery point resolves outside the backup storage folder".into());
    }
    let manifest_path = checked_path_without_symlinks(&snapshot_dir, Path::new("manifest.json"))?;
    let manifest_metadata = std::fs::symlink_metadata(&manifest_path)
        .map_err(|e| format!("Could not open recovery point manifest: {e}"))?;
    if manifest_metadata.file_type().is_symlink() || !manifest_metadata.is_file() {
        return Err("Recovery point manifest is not a safe file".into());
    }
    let bytes = std::fs::read(&manifest_path).map_err(|e| format!("Could not open recovery point: {e}"))?;
    let manifest: BackupManifest = serde_json::from_slice(&bytes).map_err(|e| format!("Invalid recovery point: {e}"))?;
    if manifest.id != backup_id || manifest.project_path != project_path {
        return Err("This recovery point does not belong to the selected project".into());
    }

    let project = std::fs::canonicalize(PathBuf::from(&project_path))
        .map_err(|e| format!("Could not resolve project folder: {e}"))?;
    let snapshot_files_path = snapshot_dir.join("files");
    let files_metadata = std::fs::symlink_metadata(&snapshot_files_path)
        .map_err(|e| format!("Recovery point files are unavailable: {e}"))?;
    if files_metadata.file_type().is_symlink() || !files_metadata.is_dir() {
        return Err("Recovery point files folder is not a safe directory".into());
    }
    let snapshot_files = std::fs::canonicalize(&snapshot_files_path)
        .map_err(|e| format!("Recovery point files are unavailable: {e}"))?;
    if !snapshot_files.starts_with(&snapshot_dir) {
        return Err("Recovery point files resolve outside the selected snapshot".into());
    }
    let mut restore_files = Vec::new();
    for relative in &manifest.files {
        let safe = safe_relative_path(relative)?;
        let source = checked_path_without_symlinks(&snapshot_files, &safe)?;
        let source_is_file = std::fs::symlink_metadata(&source)
            .map(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
            .unwrap_or(false);
        if !source_is_file {
            return Err(format!("Recovery point is missing or has an unsafe copy of {relative}; nothing was restored"));
        }
        let destination = checked_path_without_symlinks(&project, &safe)?;
        restore_files.push((relative.clone(), source, destination, safe));
    }

    // Preserve the current state as another recovery point before overwriting it.
    let _safety_backup = make_snapshot(&project_path, &manifest.files)?;
    for (relative, source, destination, safe) in restore_files {
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Could not prepare restore folder: {e}"))?;
        }
        // Recheck after directory creation so a newly introduced symlink cannot
        // redirect the restore outside the selected project.
        let destination = checked_path_without_symlinks(&project, &safe)?;
        std::fs::copy(&source, &destination).map_err(|e| format!("Could not restore {relative}: {e}"))?;
    }

    Ok(BackupInfo {
        id: manifest.id,
        created_at: manifest.created_at,
        file_count: manifest.files.len(),
        files: manifest.files,
    })
}

/// Permanently delete one recovery point belonging to the selected project.
#[tauri::command]
pub async fn delete_project_backup(project_path: String, backup_id: String) -> Result<(), String> {
    if !backup_id.chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err("Invalid backup identifier".into());
    }
    let root = backup_root(&project_path)?;
    let canonical_root = std::fs::canonicalize(&root)
        .map_err(|e| format!("Could not resolve recovery storage: {e}"))?;
    let snapshot_path = root.join(&backup_id);
    let metadata = std::fs::symlink_metadata(&snapshot_path)
        .map_err(|e| format!("Could not find recovery point: {e}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Recovery point is not a safe directory".into());
    }
    let snapshot = std::fs::canonicalize(&snapshot_path)
        .map_err(|e| format!("Could not resolve recovery point: {e}"))?;
    if !snapshot.starts_with(&canonical_root) {
        return Err("Recovery point resolves outside the backup storage folder".into());
    }

    let manifest_path = checked_path_without_symlinks(&snapshot, Path::new("manifest.json"))?;
    let manifest_metadata = std::fs::symlink_metadata(&manifest_path)
        .map_err(|e| format!("Could not read recovery point manifest: {e}"))?;
    if manifest_metadata.file_type().is_symlink() || !manifest_metadata.is_file() {
        return Err("Recovery point manifest is not a safe file".into());
    }
    let bytes = std::fs::read(&manifest_path)
        .map_err(|e| format!("Could not read recovery point manifest: {e}"))?;
    let manifest: BackupManifest = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Invalid recovery point manifest: {e}"))?;
    if manifest.id != backup_id || manifest.project_path != project_path {
        return Err("This recovery point does not belong to the selected project".into());
    }

    std::fs::remove_dir_all(&snapshot)
        .map_err(|e| format!("Could not delete recovery point: {e}"))
}

#[cfg(test)]
mod backup_path_tests {
    use super::*;

    #[test]
    fn rejects_parent_and_rooted_paths() {
        for path in ["../outside.txt", "folder/../../outside.txt", "/outside.txt", ""] {
            assert!(safe_relative_path(path).is_err(), "accepted unsafe path: {path}");
        }
        assert!(safe_relative_path("Data/Actors.rxdata").is_ok());
    }

    #[test]
    fn rejects_symlinked_project_components() {
        let unique = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let base = std::env::temp_dir().join(format!("auboes-backup-path-test-{unique}"));
        let project = base.join("project");
        let outside = base.join("outside");
        std::fs::create_dir_all(&project).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("secret.txt"), "outside").unwrap();

        #[cfg(unix)]
        std::os::unix::fs::symlink(&outside, project.join("linked")).unwrap();

        #[cfg(windows)]
        {
            let _ = std::os::windows::fs::symlink_dir(&outside, project.join("linked"));
        }

        let result = checked_path_without_symlinks(&project, Path::new("linked/secret.txt"));
        #[cfg(unix)]
        assert!(result.is_err());
        #[cfg(windows)]
        if project.join("linked").exists() {
            assert!(result.is_err());
        }

        let _ = std::fs::remove_dir_all(base);
    }
}
