use crate::models::{EmulatorPreset, GameEntry, GameOverrides, GameSource, ScanEmulatorRequest};
use crate::vdf::parse_vdf;
use serde::Deserialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Deserialize)]
struct EpicManifestItem {
    #[serde(rename = "DisplayName")]
    display_name: Option<String>,
    #[serde(rename = "AppName")]
    app_name: Option<String>,
    #[serde(rename = "InstallLocation")]
    install_location: Option<String>,
    #[serde(rename = "LaunchExecutable")]
    launch_executable: Option<String>,
    #[serde(rename = "InstallSize")]
    install_size: Option<u64>,
    #[serde(rename = "bIsIncompleteInstall")]
    is_incomplete: Option<bool>,
    #[serde(rename = "AppCategories")]
    app_categories: Option<Vec<String>>,
}

pub fn default_emulator_presets() -> Vec<EmulatorPreset> {
    vec![
        EmulatorPreset {
            id: "retroarch".into(),
            name: "RetroArch".into(),
            platform: "Multi-System".into(),
            extensions: vec!["sfc", "smc", "gba", "gb", "gbc", "nes", "n64", "z64", "md", "bin", "cue", "chd", "zip"]
                .into_iter().map(String::from).collect(),
            default_args: "-L cores/snes9x_libretro.dll \"{rom}\"".into(),
        },
        EmulatorPreset {
            id: "dolphin".into(),
            name: "Dolphin".into(),
            platform: "GameCube / Wii".into(),
            extensions: vec!["iso", "rvz", "gcm", "wbfs", "ciso"]
                .into_iter().map(String::from).collect(),
            default_args: "-b -e \"{rom}\"".into(),
        },
        EmulatorPreset {
            id: "pcsx2".into(),
            name: "PCSX2".into(),
            platform: "PlayStation 2".into(),
            extensions: vec!["iso", "chd", "cso", "bin"]
                .into_iter().map(String::from).collect(),
            default_args: "-fullscreen -- \"{rom}\"".into(),
        },
        EmulatorPreset {
            id: "duckstation".into(),
            name: "DuckStation".into(),
            platform: "PlayStation 1".into(),
            extensions: vec!["chd", "cue", "bin", "pbp", "iso"]
                .into_iter().map(String::from).collect(),
            default_args: "-fullscreen -- \"{rom}\"".into(),
        },
        EmulatorPreset {
            id: "rpcs3".into(),
            name: "RPCS3".into(),
            platform: "PlayStation 3".into(),
            extensions: vec!["bin", "eboot"]
                .into_iter().map(String::from).collect(),
            default_args: "--no-gui \"{rom}\"".into(),
        },
    ]
}

fn find_steam_root() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;

        if let Ok(hkcu) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(path) = hkcu.get_value::<String, _>("SteamPath") {
                let pb = PathBuf::from(path);
                if pb.exists() {
                    return Some(pb);
                }
            }
        }
        if let Ok(hklm) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\WOW6432Node\\Valve\\Steam") {
            if let Ok(path) = hklm.get_value::<String, _>("InstallPath") {
                let pb = PathBuf::from(path);
                if pb.exists() {
                    return Some(pb);
                }
            }
        }
        let default_win = PathBuf::from(r"C:\Program Files (x86)\Steam");
        if default_win.exists() {
            return Some(default_win);
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Some(home) = dirs::home_dir() {
            for candidate in [
                home.join(".local/share/Steam"),
                home.join(".steam/steam"),
                home.join("Library/Application Support/Steam"),
            ] {
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }
    }

    None
}

fn resolve_steam_art(steam_root: &Path, appid: &str) -> (Option<String>, Option<String>) {
    let cache = steam_root.join("appcache").join("librarycache");
    let local_hero_candidates = [
        cache.join(format!("{appid}_library_hero.jpg")),
        cache.join(appid).join("library_hero.jpg"),
    ];
    let local_tile_candidates = [
        cache.join(format!("{appid}_header.jpg")),
        cache.join(format!("{appid}_library_600x900.jpg")),
        cache.join(appid).join("header.jpg"),
    ];

    let hero = local_hero_candidates
        .into_iter()
        .find(|p| p.exists())
        .map(|p| p.to_string_lossy().to_string())
        .or_else(|| {
            Some(format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/library_hero.jpg"
            ))
        });

    let tile = local_tile_candidates
        .into_iter()
        .find(|p| p.exists())
        .map(|p| p.to_string_lossy().to_string())
        .or_else(|| {
            Some(format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg"
            ))
        });

    (hero, tile)
}

fn detect_anti_cheat(install_dir: Option<&Path>) -> (bool, Option<String>) {
    let Some(dir) = install_dir else {
        return (false, None);
    };
    if !dir.exists() {
        return (false, None);
    }

    let markers: [(&str, &str); 4] = [
        ("EasyAntiCheat", "Easy Anti-Cheat"),
        ("BattlEye", "BattlEye"),
        ("vgk.sys", "Riot Vanguard"),
        ("GameGuard", "nProtect GameGuard"),
    ];

    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            for (needle, label) in markers {
                if name.eq_ignore_ascii_case(needle) || name.contains(needle) {
                    return (true, Some(label.to_string()));
                }
            }
        }
    }

    (false, None)
}

pub fn scan_steam() -> Vec<GameEntry> {
    let mut results = Vec::new();
    let Some(steam_root) = find_steam_root() else {
        return results;
    };

    let mut library_paths: Vec<PathBuf> = vec![steam_root.clone()];
    for vdf_candidate in [
        steam_root.join("steamapps").join("libraryfolders.vdf"),
        steam_root.join("config").join("libraryfolders.vdf"),
    ] {
        if let Ok(raw) = fs::read_to_string(&vdf_candidate) {
            if let Ok(parsed) = parse_vdf(&raw) {
                if let Some(folders) = parsed.get_ci("libraryfolders").and_then(|v| v.as_map()) {
                    for (_, folder_val) in folders {
                        if let Some(path_str) = folder_val.get_str_ci("path") {
                            let pb = PathBuf::from(path_str);
                            if pb.exists() && !library_paths.contains(&pb) {
                                library_paths.push(pb);
                            }
                        }
                    }
                }
            }
            break;
        }
    }

    let mut seen_appids = HashSet::new();
    for lib_root in library_paths {
        let steamapps = lib_root.join("steamapps");
        let Ok(entries) = fs::read_dir(&steamapps) else {
            continue;
        };

        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if !(file_name.starts_with("appmanifest_") && file_name.ends_with(".acf")) {
                continue;
            }
            let Ok(raw_acf) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let Ok(parsed) = parse_vdf(&raw_acf) else {
                continue;
            };
            let Some(app_state) = parsed.get_ci("AppState") else {
                continue;
            };
            let Some(appid) = app_state.get_str_ci("appid") else {
                continue;
            };
            if appid == "228980" || !seen_appids.insert(appid.to_string()) {
                continue;
            }
            let title = app_state
                .get_str_ci("name")
                .unwrap_or("Unknown Steam Title")
                .to_string();
            let install_folder_name = app_state.get_str_ci("installdir").unwrap_or("");
            let install_path = if install_folder_name.is_empty() {
                None
            } else {
                Some(steamapps.join("common").join(install_folder_name))
            };
            let size_bytes = app_state
                .get_str_ci("SizeOnDisk")
                .and_then(|s| s.parse::<u64>().ok());
            let last_played_at = app_state
                .get_str_ci("LastPlayed")
                .and_then(|s| s.parse::<u64>().ok())
                .filter(|&v| v > 0);

            let (hero, tile) = resolve_steam_art(&steam_root, appid);
            let (has_ac, ac_provider) = detect_anti_cheat(install_path.as_deref());

            results.push(GameEntry {
                id: format!("steam:{appid}"),
                source: GameSource::Steam,
                title,
                subtitle: Some("Steam Library".to_string()),
                app_id_or_uri: appid.to_string(),
                executable_path: None,
                launch_args: None,
                install_dir: install_path.map(|p| p.to_string_lossy().to_string()),
                hero_image_url: hero,
                tile_image_url: tile,
                playtime_minutes: 0,
                last_played_at,
                size_bytes,
                favorite: false,
                has_anti_cheat: has_ac,
                anti_cheat_provider: ac_provider,
                emulator_name: None,
                custom_overrides: GameOverrides::default(),
            });
        }
    }

    results
}

pub fn scan_epic() -> Vec<GameEntry> {
    let mut results = Vec::new();
    let program_data = std::env::var("ProgramData")
        .unwrap_or_else(|_| r"C:\ProgramData".to_string());
    let manifests_dir = PathBuf::from(program_data)
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");

    let Ok(entries) = fs::read_dir(manifests_dir) else {
        return results;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("item") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(item) = serde_json::from_str::<EpicManifestItem>(&raw) else {
            continue;
        };
        if item.is_incomplete.unwrap_or(false) {
            continue;
        }
        if let Some(cats) = &item.app_categories {
            let is_game = cats.iter().any(|c| c.eq_ignore_ascii_case("games"));
            if !cats.is_empty() && !is_game {
                continue;
            }
        }
        let (Some(title), Some(app_name)) = (item.display_name, item.app_name) else {
            continue;
        };

        let install_path = item.install_location.as_deref().map(PathBuf::from);
        let exe_path = match (&install_path, &item.launch_executable) {
            (Some(dir), Some(exe)) if !exe.is_empty() => {
                Some(dir.join(exe).to_string_lossy().to_string())
            }
            _ => None,
        };
        let (has_ac, ac_provider) = detect_anti_cheat(install_path.as_deref());

        results.push(GameEntry {
            id: format!("epic:{app_name}"),
            source: GameSource::Epic,
            title,
            subtitle: Some("Epic Games".to_string()),
            app_id_or_uri: app_name,
            executable_path: exe_path,
            launch_args: None,
            install_dir: item.install_location,
            hero_image_url: None,
            tile_image_url: None,
            playtime_minutes: 0,
            last_played_at: None,
            size_bytes: item.install_size,
            favorite: false,
            has_anti_cheat: has_ac,
            anti_cheat_provider: ac_provider,
            emulator_name: None,
            custom_overrides: GameOverrides::default(),
        });
    }

    results
}

pub fn scan_gog() -> Vec<GameEntry> {
    let mut results = Vec::new();

    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        if let Ok(gog_root) = hklm.open_subkey("SOFTWARE\\WOW6432Node\\GOG.com\\Games") {
            for key_name in gog_root.enum_keys().flatten() {
                if let Ok(sub) = gog_root.open_subkey(&key_name) {
                    let title: String = match sub.get_value("gameName") {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    let exe: Option<String> = sub.get_value("exe").ok();
                    let working_dir: Option<String> = sub.get_value("workingDir").ok();
                    let game_id: String = sub.get_value("gameID").unwrap_or_else(|_| key_name.clone());

                    results.push(GameEntry {
                        id: format!("gog:{game_id}"),
                        source: GameSource::Gog,
                        title,
                        subtitle: Some("GOG Galaxy".to_string()),
                        app_id_or_uri: game_id,
                        executable_path: exe,
                        launch_args: None,
                        install_dir: working_dir,
                        hero_image_url: None,
                        tile_image_url: None,
                        playtime_minutes: 0,
                        last_played_at: None,
                        size_bytes: None,
                        favorite: false,
                        has_anti_cheat: false,
                        anti_cheat_provider: None,
                        emulator_name: None,
                        custom_overrides: GameOverrides::default(),
                    });
                }
            }
        }
    }

    results
}

fn clean_rom_title(stem: &str) -> String {
    let mut out = String::new();
    let mut paren_depth = 0usize;
    let mut bracket_depth = 0usize;
    for ch in stem.chars() {
        match ch {
            '(' => paren_depth += 1,
            ')' => paren_depth = paren_depth.saturating_sub(1),
            '[' => bracket_depth += 1,
            ']' => bracket_depth = bracket_depth.saturating_sub(1),
            _ if paren_depth == 0 && bracket_depth == 0 => out.push(ch),
            _ => {}
        }
    }
    let trimmed = out.replace('_', " ").trim().to_string();
    if trimmed.is_empty() {
        stem.to_string()
    } else {
        trimmed
    }
}

pub fn scan_emulator_directory(req: &ScanEmulatorRequest) -> Result<Vec<GameEntry>, String> {
    let dir = PathBuf::from(&req.rom_directory);
    if !dir.exists() || !dir.is_dir() {
        return Err(format!("ROM directory not found: {}", req.rom_directory));
    }

    let allowed: HashSet<String> = req
        .extensions
        .iter()
        .map(|ext| ext.trim_start_matches('.').to_ascii_lowercase())
        .collect();

    let entries = fs::read_dir(&dir).map_err(|e| format!("Failed reading ROM folder: {e}"))?;
    let mut found = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        if !allowed.is_empty() && !allowed.contains(&ext) {
            continue;
        }

        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Retro Title");
        let title = clean_rom_title(stem);
        let rom_str = path.to_string_lossy().to_string();
        let launch_args = req.args_template.replace("{rom}", &rom_str);
        let size_bytes = entry.metadata().ok().map(|m| m.len());

        found.push(GameEntry {
            id: format!("emu:{}:{}", req.emulator_name.to_ascii_lowercase(), stem),
            source: GameSource::Emulator,
            title,
            subtitle: Some(format!("{} · {}", req.emulator_name, req.platform)),
            app_id_or_uri: rom_str,
            executable_path: Some(req.emulator_exe.clone()),
            launch_args: Some(launch_args),
            install_dir: Some(req.rom_directory.clone()),
            hero_image_url: None,
            tile_image_url: None,
            playtime_minutes: 0,
            last_played_at: None,
            size_bytes,
            favorite: false,
            has_anti_cheat: false,
            anti_cheat_provider: None,
            emulator_name: Some(req.emulator_name.clone()),
            custom_overrides: GameOverrides::default(),
        });
    }

    found.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    Ok(found)
}

pub fn scan_all_installed() -> Vec<GameEntry> {
    let mut games = Vec::new();
    games.extend(scan_steam());
    games.extend(scan_epic());
    games.extend(scan_gog());
    games.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    games
}