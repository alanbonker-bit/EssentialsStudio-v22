use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Preflight report shown before opening a project.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectValidation {
    pub path: String,
    pub valid: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    pub essentials_version: Option<String>,
    pub version_detection: String,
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

    let mut essentials_version: Option<String> = None;
    let mut version_detection = "unknown".to_string();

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

        // Search embedded Essentials script source for an explicit version marker.
        // Ruby Marshal stores source strings inside Scripts.rxdata; byte scanning is
        // read-only and avoids needing to deserialize the entire script database.
        for relative in ["Data/Scripts.rxdata", "Data/PluginScripts.rxdata"] {
            if let Ok(bytes) = std::fs::read(root.join(relative)) {
                let text = String::from_utf8_lossy(&bytes);
                if let Some(version) = find_essentials_version(&text) {
                    essentials_version = Some(version);
                    version_detection = "confirmed".to_string();
                    break;
                }
            }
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

            // Fallback inference from evolution field syntax. This is not treated
            // as a definitive version because projects can contain mixed PBS data.
            if essentials_version.is_none() {
                let mut saw_v22 = false;
                let mut saw_legacy = false;
                if let Ok(entries) = root.join("PBS").read_dir() {
                    for entry in entries.flatten() {
                        let file = entry.path();
                        if file.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("txt")) {
                            if let Ok(data) = std::fs::read_to_string(file) {
                                saw_v22 |= data.lines().any(|line| line.trim_start().starts_with("Evolution ="));
                                saw_legacy |= data.lines().any(|line| line.trim_start().starts_with("Evolutions ="));
                            }
                        }
                    }
                }
                if saw_v22 && !saw_legacy {
                    essentials_version = Some("22.x".to_string());
                    version_detection = "inferred".to_string();
                } else if saw_legacy && !saw_v22 {
                    essentials_version = Some("21.1 or earlier".to_string());
                    version_detection = "inferred".to_string();
                }
            }
        }

        match essentials_version.as_deref() {
            Some("21.1") | Some("22") | Some("22.0") | Some("22.x") => {
                if version_detection == "inferred" {
                    warnings.push("The project appears to use v22-era PBS formatting. This is an estimate; verify the Essentials version before saving.".to_string());
                }
            }
            Some("21.1 or earlier") => warnings.push("The project appears to use a legacy Essentials PBS format. AUBOES targets v21.1 and v22; older releases may not be fully compatible.".to_string()),
            Some(version) => {
                let major = version.split('.').next().and_then(|part| part.parse::<u32>().ok());
                if major.is_some_and(|value| value < 21 || value > 22) {
                    warnings.push(format!("Detected Pokémon Essentials {}. AUBOES officially targets v21.1 and v22. Compatibility is not guaranteed.", version));
                } else if version_detection == "inferred" {
                    warnings.push(format!("The Essentials version could only be estimated as {}. Verify it before editing.", version));
                }
            }
            None => warnings.push("Could not reliably identify the Pokémon Essentials version. AUBOES supports v21.1 and v22; check your version before editing.".to_string()),
        }
    }

    Ok(ProjectValidation {
        path,
        valid: errors.is_empty(),
        errors,
        warnings,
        essentials_version,
        version_detection,
    })
}

/// Find a version marker embedded in Essentials script source.
fn find_essentials_version(text: &str) -> Option<String> {
    let lower = text.to_lowercase();
    for marker in ["pokemon essentials", "pokémon essentials"] {
        let mut offset = 0;
        while let Some(found) = lower[offset..].find(marker) {
            let end = offset + found + marker.len();
            let tail = &lower[end..];
            let version_start = tail.char_indices().find_map(|(index, ch)| {
                if ch == 'v' && tail[index + 1..].chars().next().is_some_and(|next| next.is_ascii_digit()) {
                    Some(index + 1)
                } else if ch.is_ascii_digit() {
                    Some(index)
                } else {
                    None
                }
            });
            if let Some(pos) = version_start {
                let version: String = tail[pos..].chars()
                    .take_while(|ch| ch.is_ascii_digit() || *ch == '.')
                    .collect();
                if version.contains('.') && version.chars().any(|ch| ch.is_ascii_digit()) {
                    return Some(version);
                }
            }
            offset = end;
            if offset >= lower.len() { break; }
        }
    }
    None
}
