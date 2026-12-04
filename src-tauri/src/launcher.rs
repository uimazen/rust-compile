use crate::models::{GameLifecycleEvent, GameSource, LaunchResult};
use crate::state::SharedState;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn split_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;

    for ch in input.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            c if c.is_whitespace() && !in_quotes => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            c => current.push(c),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

pub async fn launch_game_entry(
    app: AppHandle,
    state: SharedState,
    game_id: String,
) -> Result<LaunchResult, String> {
    let game = {
        let mut guard = state.write().await;
        let idx = guard
            .games
            .iter()
            .position(|g| g.id == game_id)
            .ok_or_else(|| format!("Game not found: {game_id}"))?;
        guard.games[idx].last_played_at = Some(now_epoch_secs());
        guard.active_game_id = Some(game_id.clone());
        guard.persist_library()?;
        guard.games[idx].clone()
    };

    let display_title = game
        .custom_overrides
        .title
        .clone()
        .unwrap_or_else(|| game.title.clone());

    let effective_args = game
        .custom_overrides
        .launch_args
        .clone()
        .or_else(|| game.launch_args.clone());

    match game.source {
        GameSource::Steam => {
            let uri = format!("steam://rungameid/{}", game.app_id_or_uri);
            opener::open(&uri).map_err(|e| format!("Failed launching Steam URI: {e}"))?;
            let _ = app.emit(
                "game-started",
                GameLifecycleEvent {
                    game_id: game.id.clone(),
                    title: display_title,
                    playtime_minutes: game.playtime_minutes,
                },
            );
            Ok(LaunchResult {
                game_id: game.id,
                pid: None,
                mode: "steam-uri".to_string(),
            })
        }
        GameSource::Epic => {
            let uri = format!(
                "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                game.app_id_or_uri
            );
            opener::open(&uri).map_err(|e| format!("Failed launching Epic URI: {e}"))?;
            let _ = app.emit(
                "game-started",
                GameLifecycleEvent {
                    game_id: game.id.clone(),
                    title: display_title,
                    playtime_minutes: game.playtime_minutes,
                },
            );
            Ok(LaunchResult {
                game_id: game.id,
                pid: None,
                mode: "epic-uri".to_string(),
            })
        }
        GameSource::Gog | GameSource::Emulator | GameSource::Custom => {
            let exe = game
                .executable_path
                .clone()
                .ok_or_else(|| "No executable path configured for this title".to_string())?;
            let exe_path = PathBuf::from(&exe);
            if !exe_path.exists() {
                return Err(format!("Executable does not exist: {exe}"));
            }

            let mut cmd = Command::new(&exe_path);
            if let Some(work_dir) = game
                .install_dir
                .as_ref()
                .map(PathBuf::from)
                .filter(|p| p.exists())
                .or_else(|| exe_path.parent().map(PathBuf::from))
            {
                cmd.current_dir(work_dir);
            }
            if let Some(raw_args) = effective_args {
                cmd.args(split_args(&raw_args));
            }

            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed starting process '{exe}': {e}"))?;
            let pid = child.id();

            let _ = app.emit(
                "game-started",
                GameLifecycleEvent {
                    game_id: game.id.clone(),
                    title: display_title.clone(),
                    playtime_minutes: game.playtime_minutes,
                },
            );

            let state_clone = state.clone();
            let app_clone = app.clone();
            let id_clone = game.id.clone();

            tokio::spawn(async move {
                let started = Instant::now();
                let _ = tokio::task::spawn_blocking(move || child.wait()).await;
                let elapsed_mins = (started.elapsed().as_secs() / 60).max(1);

                let updated_playtime = {
                    let mut guard = state_clone.write().await;
                    if guard.active_game_id.as_deref() == Some(&id_clone) {
                        guard.active_game_id = None;
                    }
                    let mut total = 0;
                    if let Some(entry) = guard.games.iter_mut().find(|g| g.id == id_clone) {
                        entry.playtime_minutes += elapsed_mins;
                        total = entry.playtime_minutes;
                    }
                    let _ = guard.persist_library();
                    total
                };

                let _ = app_clone.emit(
                    "game-exited",
                    GameLifecycleEvent {
                        game_id: id_clone,
                        title: display_title,
                        playtime_minutes: updated_playtime,
                    },
                );
            });

            Ok(LaunchResult {
                game_id: game.id,
                pid: Some(pid),
                mode: "direct-process".to_string(),
            })
        }
    }
}