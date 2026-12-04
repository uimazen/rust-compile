mod input;
mod launcher;
mod models;
mod scanners;
mod state;
mod vdf;

use crate::input::spawn_gamepad_daemon;
use crate::launcher::launch_game_entry;
use crate::models::{
    AddCustomGameRequest, EmulatorPreset, GameEntry, GameOverrides, GameSource, LaunchResult,
    ScanEmulatorRequest, SystemStatus, ThemeProfile, UpdateGameOverrideRequest,
};
use crate::scanners::{default_emulator_presets, scan_all_installed, scan_emulator_directory};
use crate::state::{SharedState, VesperaState};
use std::path::PathBuf;
use std::sync::Arc;
use sysinfo::System;
use tauri::{AppHandle, Manager, State};
use tokio::sync::RwLock;

#[tauri::command]
async fn get_library(state: State<'_, SharedState>) -> Result<Vec<GameEntry>, String> {
    let guard = state.read().await;
    Ok(guard
        .games
        .iter()
        .filter(|g| !g.custom_overrides.hidden)
        .cloned()
        .collect())
}

#[tauri::command]
async fn scan_library(state: State<'_, SharedState>) -> Result<Vec<GameEntry>, String> {
    let scanned = tokio::task::spawn_blocking(scan_all_installed)
        .await
        .map_err(|e| format!("Library scan task failed: {e}"))?;

    let mut guard = state.write().await;
    guard.merge_scanned_games(scanned);
    guard.persist_library()?;

    Ok(guard
        .games
        .iter()
        .filter(|g| !g.custom_overrides.hidden)
        .cloned()
        .collect())
}

#[tauri::command]
async fn launch_game(
    app: AppHandle,
    state: State<'_, SharedState>,
    game_id: String,
) -> Result<LaunchResult, String> {
    launch_game_entry(app, state.inner().clone(), game_id).await
}

#[tauri::command]
async fn add_custom_game(
    state: State<'_, SharedState>,
    req: AddCustomGameRequest,
) -> Result<GameEntry, String> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err("Game title cannot be empty".into());
    }
    let exe_path = PathBuf::from(req.executable_path.trim());
    if !exe_path.exists() {
        return Err(format!("Executable path not found: {}", req.executable_path));
    }

    let id = format!(
        "custom:{}",
        title
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
    );

    let entry = GameEntry {
        id: id.clone(),
        source: GameSource::Custom,
        title,
        subtitle: Some("Custom Executable".to_string()),
        app_id_or_uri: req.executable_path.clone(),
        executable_path: Some(req.executable_path),
        launch_args: req.launch_args.filter(|s| !s.trim().is_empty()),
        install_dir: exe_path.parent().map(|p| p.to_string_lossy().to_string()),
        hero_image_url: req.hero_image_url.filter(|s| !s.trim().is_empty()),
        tile_image_url: req.tile_image_url.filter(|s| !s.trim().is_empty()),
        playtime_minutes: 0,
        last_played_at: None,
        size_bytes: None,
        favorite: false,
        has_anti_cheat: false,
        anti_cheat_provider: None,
        emulator_name: None,
        custom_overrides: GameOverrides::default(),
    };

    let mut guard = state.write().await;
    guard.games.retain(|g| g.id != id);
    guard.games.push(entry.clone());
    guard.games.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    guard.persist_library()?;

    Ok(entry)
}

#[tauri::command]
async fn scan_emulator_folder(
    state: State<'_, SharedState>,
    req: ScanEmulatorRequest,
) -> Result<Vec<GameEntry>, String> {
    let scanned = tokio::task::spawn_blocking(move || scan_emulator_directory(&req))
        .await
        .map_err(|e| format!("Emulator scan panicked: {e}"))??;

    let mut guard = state.write().await;
    for rom in &scanned {
        if !guard.games.iter().any(|existing| existing.id == rom.id) {
            guard.games.push(rom.clone());
        }
    }
    guard.games.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    guard.persist_library()?;

    Ok(scanned)
}

#[tauri::command]
fn get_emulator_presets() -> Vec<EmulatorPreset> {
    default_emulator_presets()
}

#[tauri::command]
async fn update_game_overrides(
    state: State<'_, SharedState>,
    req: UpdateGameOverrideRequest,
) -> Result<GameEntry, String> {
    let mut guard = state.write().await;
    let idx = guard
        .games
        .iter()
        .position(|g| g.id == req.game_id)
        .ok_or_else(|| format!("Game not found: {}", req.game_id))?;

    {
        let game = &mut guard.games[idx];
        if let Some(fav) = req.favorite {
            game.favorite = fav;
        }
        if let Some(t) = req.title {
            game.custom_overrides.title = if t.trim().is_empty() { None } else { Some(t) };
        }
        if let Some(hero) = req.hero_image_url {
            game.custom_overrides.hero_image_url =
                if hero.trim().is_empty() { None } else { Some(hero) };
        }
        if let Some(tile) = req.tile_image_url {
            game.custom_overrides.tile_image_url =
                if tile.trim().is_empty() { None } else { Some(tile) };
        }
        if let Some(args) = req.launch_args {
            game.custom_overrides.launch_args =
                if args.trim().is_empty() { None } else { Some(args) };
        }
    }

    let updated = guard.games[idx].clone();
    guard.persist_library()?;
    Ok(updated)
}

#[tauri::command]
async fn remove_game(state: State<'_, SharedState>, game_id: String) -> Result<(), String> {
    let mut guard = state.write().await;
    if let Some(game) = guard.games.iter_mut().find(|g| g.id == game_id) {
        match game.source {
            GameSource::Custom | GameSource::Emulator => {
                guard.games.retain(|g| g.id != game_id);
            }
            _ => {
                game.custom_overrides.hidden = true;
            }
        }
        guard.persist_library()?;
    }
    Ok(())
}

#[tauri::command]
async fn get_theme_profile(state: State<'_, SharedState>) -> Result<ThemeProfile, String> {
    let guard = state.read().await;
    Ok(guard.theme.clone())
}

#[tauri::command]
async fn save_theme_profile(
    state: State<'_, SharedState>,
    profile: ThemeProfile,
) -> Result<ThemeProfile, String> {
    let mut guard = state.write().await;
    guard.theme = profile.clone();
    guard.persist_theme()?;
    Ok(profile)
}

#[tauri::command]
async fn get_system_status(
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<SystemStatus, String> {
    let mut sys = System::new();
    sys.refresh_memory();
    let total_ram_mb = sys.total_memory() / (1024 * 1024);
    let used_ram_mb = sys.used_memory() / (1024 * 1024);
    let is_fullscreen = app
        .get_webview_window("main")
        .and_then(|w| w.is_fullscreen().ok())
        .unwrap_or(false);

    let guard = state.read().await;
    Ok(SystemStatus {
        total_ram_mb,
        used_ram_mb,
        controller: guard.controller.clone(),
        active_game_id: guard.active_game_id.clone(),
        is_fullscreen,
    })
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) -> Result<bool, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let next = !window.is_fullscreen().unwrap_or(false);
    window
        .set_fullscreen(next)
        .map_err(|e| format!("Failed toggling fullscreen: {e}"))?;
    Ok(next)
}

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared_state: SharedState = Arc::new(RwLock::new(VesperaState::load_or_init()));

    tauri::Builder::default()
        .manage(shared_state.clone())
        .setup(move |app| {
            spawn_gamepad_daemon(app.handle().clone(), shared_state.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_library,
            scan_library,
            launch_game,
            add_custom_game,
            scan_emulator_folder,
            get_emulator_presets,
            update_game_overrides,
            remove_game,
            get_theme_profile,
            save_theme_profile,
            get_system_status,
            toggle_fullscreen,
            exit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vespera Launcher");
}