use crate::models::{ControllerKind, ControllerStatusPayload, GameEntry, ThemeProfile};
use crate::scanners::scan_all_installed;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

pub type SharedState = Arc<RwLock<VesperaState>>;

pub struct VesperaState {
    pub data_dir: PathBuf,
    pub games: Vec<GameEntry>,
    pub theme: ThemeProfile,
    pub controller: ControllerStatusPayload,
    pub active_game_id: Option<String>,
}

impl VesperaState {
    pub fn load_or_init() -> Self {
        let data_dir = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Vespera");
        let _ = fs::create_dir_all(&data_dir);

        let library_path = data_dir.join("library.json");
        let theme_path = data_dir.join("theme.json");

        let games: Vec<GameEntry> = if library_path.exists() {
            fs::read_to_string(&library_path)
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or_default()
        } else {
            let scanned = scan_all_installed();
            if let Ok(json) = serde_json::to_string_pretty(&scanned) {
                let _ = fs::write(&library_path, json);
            }
            scanned
        };

        let theme: ThemeProfile = if theme_path.exists() {
            fs::read_to_string(&theme_path)
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or_default()
        } else {
            let def = ThemeProfile::default();
            if let Ok(json) = serde_json::to_string_pretty(&def) {
                let _ = fs::write(&theme_path, json);
            }
            def
        };

        Self {
            data_dir,
            games,
            theme,
            controller: ControllerStatusPayload {
                kind: ControllerKind::Keyboard,
                name: None,
                connected: false,
            },
            active_game_id: None,
        }
    }

    pub fn persist_library(&self) -> Result<(), String> {
        let path = self.data_dir.join("library.json");
        let json = serde_json::to_string_pretty(&self.games)
            .map_err(|e| format!("Failed serializing library: {e}"))?;
        fs::write(path, json).map_err(|e| format!("Failed writing library.json: {e}"))
    }

    pub fn persist_theme(&self) -> Result<(), String> {
        let path = self.data_dir.join("theme.json");
        let json = serde_json::to_string_pretty(&self.theme)
            .map_err(|e| format!("Failed serializing theme: {e}"))?;
        fs::write(path, json).map_err(|e| format!("Failed writing theme.json: {e}"))
    }

    pub fn merge_scanned_games(&mut self, incoming: Vec<GameEntry>) {
        let existing_by_id: HashMap<String, GameEntry> = self
            .games
            .drain(..)
            .map(|g| (g.id.clone(), g))
            .collect();

        let mut merged = Vec::new();
        let mut seen_ids = std::collections::HashSet::new();

        for mut fresh in incoming {
            seen_ids.insert(fresh.id.clone());
            if let Some(prev) = existing_by_id.get(&fresh.id) {
                fresh.playtime_minutes = prev.playtime_minutes;
                fresh.last_played_at = fresh.last_played_at.or(prev.last_played_at);
                fresh.favorite = prev.favorite;
                fresh.custom_overrides = prev.custom_overrides.clone();
            }
            merged.push(fresh);
        }

        for (id, prev) in existing_by_id {
            if !seen_ids.contains(&id)
                && matches!(
                    prev.source,
                    crate::models::GameSource::Custom | crate::models::GameSource::Emulator
                )
            {
                merged.push(prev);
            }
        }

        merged.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
        self.games = merged;
    }
}