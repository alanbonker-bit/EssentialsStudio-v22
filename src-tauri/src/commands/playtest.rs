use std::path::PathBuf;
#[cfg(target_os = "windows")]
use std::process::Command;

#[tauri::command]
pub async fn launch_game(project_path: String) -> Result<(), String> {
    // Only launch a verified RMXP project directory. Never pass user input
    // through a shell; invoke the project's executable directly.
    let requested_root = PathBuf::from(&project_path);
    let root = requested_root
        .canonicalize()
        .map_err(|e| format!("Could not access project folder: {e}"))?;

    if !root.is_dir() {
        return Err("The selected project path is not a folder.".to_string());
    }

    if !root.join("Game.rxproj").is_file() {
        return Err("This folder is missing Game.rxproj and is not a valid RPG Maker XP project.".to_string());
    }

    let executable = root.join("Game.exe");
    if !executable.is_file() {
        return Err(
            "Game.exe was not found in this project folder. Make sure the RPG Maker XP game runtime is present before playtesting."
                .to_string(),
        );
    }

    let executable = executable
        .canonicalize()
        .map_err(|e| format!("Could not access Game.exe: {e}"))?;

    // Ensure the executable resolves inside the selected project directory.
    if !executable.starts_with(&root) {
        return Err("Game.exe resolves outside the selected project folder; launch was blocked.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new(&executable)
            .current_dir(&root)
            .spawn()
            .map_err(|e| format!("Failed to start Game.exe: {e}"))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = executable;
        Err("Playtesting RMXP projects is currently supported on Windows only.".to_string())
    }
}
