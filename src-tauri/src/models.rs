use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum GameSource {
    Steam,
    Epic,
    Gog,
    Emulator,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GameOverrides {
    pub title: Option<String>,
    pub hero_image_url: Option<String>,
    pub tile_image_url: Option<String>,
    pub launch_args: Option<String>,
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameEntry {
    pub id: String,
    pub source: GameSource,
    pub title: String,
    pub subtitle: Option<String>,
    pub app_id_or_uri: String,
    pub executable_path: Option<String>,
    pub launch_args: Option<String>,
    pub install_dir: Option<String>,
    pub hero_image_url: Option<String>,
    pub tile_image_url: Option<String>,
    pub playtime_minutes: u64,
    pub last_played_at: Option<u64>,
    pub size_bytes: Option<u64>,
    pub favorite: bool,
    pub has_anti_cheat: bool,
    pub anti_cheat_provider: Option<String>,
    pub emulator_name: Option<String>,
    pub custom_overrides: GameOverrides,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TileAspect {
    Square,
    Wide,
    Poster,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccentMode {
    Dynamic,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeProfile {
    pub profile_name: String,
    pub tile_aspect: TileAspect,
    pub tile_scale: f32,
    pub glass_blur_px: u32,
    pub glass_opacity: f32,
    pub scrim_intensity: f32,
    pub accent_mode: AccentMode,
    pub custom_accent_hex: String,
    pub show_clock: bool,
    pub enable_audio_cues: bool,
    pub reduced_motion: bool,
}

impl Default for ThemeProfile {
    fn default() -> Self {
        Self {
            profile_name: "Player 1".to_string(),
            tile_aspect: TileAspect::Square,
            tile_scale: 1.0,
            glass_blur_px: 20,
            glass_opacity: 0.72,
            scrim_intensity: 0.78,
            accent_mode: AccentMode::Dynamic,
            custom_accent_hex: "#38BDF8".to_string(),
            show_clock: true,
            enable_audio_cues: true,
            reduced_motion: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmulatorPreset {
    pub id: String,
    pub name: String,
    pub platform: String,
    pub extensions: Vec<String>,
    pub default_args: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ControllerKind {
    Xbox,
    Dualsense,
    Switch,
    Keyboard,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ControllerStatusPayload {
    pub kind: ControllerKind,
    pub name: Option<String>,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ControllerInputPayload {
    pub action: String,
    pub kind: ControllerKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatus {
    pub total_ram_mb: u64,
    pub used_ram_mb: u64,
    pub controller: ControllerStatusPayload,
    pub active_game_id: Option<String>,
    pub is_fullscreen: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddCustomGameRequest {
    pub title: String,
    pub executable_path: String,
    pub launch_args: Option<String>,
    pub hero_image_url: Option<String>,
    pub tile_image_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanEmulatorRequest {
    pub emulator_name: String,
    pub platform: String,
    pub emulator_exe: String,
    pub rom_directory: String,
    pub extensions: Vec<String>,
    pub args_template: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGameOverrideRequest {
    pub game_id: String,
    pub favorite: Option<bool>,
    pub title: Option<String>,
    pub hero_image_url: Option<String>,
    pub tile_image_url: Option<String>,
    pub launch_args: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub game_id: String,
    pub pid: Option<u32>,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLifecycleEvent {
    pub game_id: String,
    pub title: String,
    pub playtime_minutes: u64,
}