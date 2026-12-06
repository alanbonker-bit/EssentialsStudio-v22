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

fn make_snapshot(project_path: &str, relative_files: &[String]) -> Result<Option<BackupInfo>, String> {
    let project = PathBuf::from(project_path);
    if !project.is_dir() {
        return Err("Cannot create a backup because the project folder is unavailable".into());
    }

    let mut existing = Vec::new();
    for relative in relative_files {
        let safe = safe_relative_path(relative)?;
        let source = project.join(&safe);
        if source.is_file() && !existing.iter().any(|(path, _): &(String, PathBuf)| path == relative) {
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
        Ok(read_dir) => read_dir.flatten()
            .filter(|entry| entry.path().join("manifest.json").is_file())
            .collect(),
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
        let manifest_path = entry.path().join("manifest.json");
        if !manifest_path.is_file() { continue; }
        let content = std::fs::read(&manifest_path).map_err(|e| format!("Could not read backup manifest: {e}"))?;
        let manifest: BackupManifest = serde_json::from_slice(&content).map_err(|e| format!("Invalid backup manifest: {e}"))?;
        if manifest.project_path != project_path { continue; }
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
    let snapshot_dir = root.join(&backup_id);
    let manifest_path = snapshot_dir.join("manifest.json");
    let bytes = std::fs::read(&manifest_path).map_err(|e| format!("Could not open recovery point: {e}"))?;
    let manifest: BackupManifest = serde_json::from_slice(&bytes).map_err(|e| format!("Invalid recovery point: {e}"))?;
    if manifest.id != backup_id || manifest.project_path != project_path {
        return Err("This recovery point does not belong to the selected project".into());
    }

    let project = PathBuf::from(&project_path);
    let mut restore_files = Vec::new();
    for relative in &manifest.files {
        let safe = safe_relative_path(relative)?;
        let source = snapshot_dir.join("files").join(&safe);
        if !source.is_file() {
            return Err(format!("Recovery point is missing {relative}; nothing was restored"));
        }
        restore_files.push((relative.clone(), source, project.join(safe)));
    }

    // Preserve the current state as another recovery point before overwriting it.
    let _safety_backup = make_snapshot(&project_path, &manifest.files)?;
    for (relative, source, destination) in restore_files {
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Could not prepare restore folder: {e}"))?;
        }
        std::fs::copy(&source, &destination).map_err(|e| format!("Could not restore {relative}: {e}"))?;
    }

    Ok(BackupInfo {
        id: manifest.id,
        created_at: manifest.created_at,
        file_count: manifest.files.len(),
        files: manifest.files,
    })
}
