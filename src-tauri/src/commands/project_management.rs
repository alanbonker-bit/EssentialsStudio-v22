use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Preflight report shown before opening a project.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectValidation {
    pub path: String,
    pub valid: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

/// Inspect the project layout without modifying any files.
#[tauri::command]
pub async fn validate_project(path: String) -> Result<ProjectValidation, String> {
    let root = PathBuf::from(&path);
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    if !root.exists() {
        errors.push("The selected folder does not exist.".to_string());
    } else if !root.is_dir() {
        errors.push("The selected path is not a folder.".to_string());
    }

    if errors.is_empty() {
        let required_files = [
            ("Game.rxproj", "RPG Maker XP project file"),
            ("Data/MapInfos.rxdata", "map information database"),
            ("Data/System.rxdata", "system database"),
            ("Data/Tilesets.rxdata", "tileset database"),
        ];

        for (relative, description) in required_files {
            if !root.join(relative).is_file() {
                errors.push(format!("Missing {} ({}).", relative, description));
            }
        }

        if !root.join("Data").is_dir() {
            errors.push("Missing Data/ directory.".to_string());
        }

        if !root.join("Game.ini").is_file() {
            warnings.push("Game.ini is missing; the project may open with a generic name.".to_string());
        }

        for directory in ["PBS", "Graphics", "Audio"] {
            if !root.join(directory).is_dir() {
                warnings.push(format!("{} directory is missing.", directory));
            }
        }

        let has_map_file = root.join("Data").read_dir().ok().map(|entries| {
            entries.flatten().any(|entry| {
                let name = entry.file_name();
                let name = name.to_string_lossy();
                name.starts_with("Map") && name.ends_with(".rxdata") && entry.path().is_file()
            })
        }).unwrap_or(false);

        if root.join("Data").is_dir() && !has_map_file {
            warnings.push("No MapNNN.rxdata files were found in Data/.".to_string());
        }

        if root.join("PBS").is_dir() {
            let has_pbs = root.join("PBS").read_dir().ok().map(|entries| {
                entries.flatten().any(|entry| {
                    entry.path().is_file()
                        && entry.path().extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("txt"))
                })
            }).unwrap_or(false);
            if !has_pbs {
                warnings.push("PBS/ exists but contains no .txt files.".to_string());
            }
        }
    }

    Ok(ProjectValidation {
        path,
        valid: errors.is_empty(),
        errors,
        warnings,
    })
}
