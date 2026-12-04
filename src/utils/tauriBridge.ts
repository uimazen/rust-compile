import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  EmulatorPreset,
  GameEntry,
  LaunchResult,
  SystemStatus,
  ThemeProfile,
} from "../types";

export function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function resolveArtworkUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("data:") ||
    raw.startsWith("blob:") ||
    raw.startsWith("asset:")
  ) {
    return raw;
  }
  if (isTauriEnv()) {
    return convertFileSrc(raw);
  }
  return raw;
}

const DEFAULT_THEME: ThemeProfile = {
  profileName: "Player 1",
  tileAspect: "square",
  tileScale: 1.0,
  glassBlurPx: 20,
  glassOpacity: 0.72,
  scrimIntensity: 0.78,
  accentMode: "dynamic",
  customAccentHex: "#38BDF8",
  showClock: true,
  enableAudioCues: true,
  reducedMotion: false,
};

const BROWSER_DEMO_GAMES: GameEntry[] = [
  {
    id: "steam:1245620",
    source: "steam",
    title: "ELDEN RING",
    subtitle: "FromSoftware · Steam",
    appIdOrUri: "1245620",
    executablePath: null,
    launchArgs: null,
    installDir: null,
    heroImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/library_hero.jpg",
    tileImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
    playtimeMinutes: 2890,
    lastPlayedAt: Math.floor(Date.now() / 1000) - 86400,
    sizeBytes: 68_719_476_736,
    favorite: true,
    hasAntiCheat: true,
    antiCheatProvider: "Easy Anti-Cheat",
    emulatorName: null,
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
  {
    id: "steam:1091500",
    source: "steam",
    title: "Cyberpunk 2077",
    subtitle: "CD PROJEKT RED · Steam",
    appIdOrUri: "1091500",
    executablePath: null,
    launchArgs: null,
    installDir: null,
    heroImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/library_hero.jpg",
    tileImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg",
    playtimeMinutes: 4320,
    lastPlayedAt: Math.floor(Date.now() / 1000) - 172800,
    sizeBytes: 85_899_345_920,
    favorite: true,
    hasAntiCheat: false,
    antiCheatProvider: null,
    emulatorName: null,
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
  {
    id: "steam:2215430",
    source: "steam",
    title: "Ghost of Tsushima DIRECTOR'S CUT",
    subtitle: "Sucker Punch · Steam",
    appIdOrUri: "2215430",
    executablePath: null,
    launchArgs: null,
    installDir: null,
    heroImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2215430/library_hero.jpg",
    tileImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2215430/header.jpg",
    playtimeMinutes: 1960,
    lastPlayedAt: Math.floor(Date.now() / 1000) - 432000,
    sizeBytes: 75_161_927_680,
    favorite: false,
    hasAntiCheat: false,
    antiCheatProvider: null,
    emulatorName: null,
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
  {
    id: "steam:1462040",
    source: "steam",
    title: "FINAL FANTASY VII REMAKE INTERGRADE",
    subtitle: "Square Enix · Steam",
    appIdOrUri: "1462040",
    executablePath: null,
    launchArgs: null,
    installDir: null,
    heroImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1462040/library_hero.jpg",
    tileImageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1462040/header.jpg",
    playtimeMinutes: 1410,
    lastPlayedAt: null,
    sizeBytes: 96_636_764_160,
    favorite: false,
    hasAntiCheat: false,
    antiCheatProvider: null,
    emulatorName: null,
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
  {
    id: "epic:AlanWake2",
    source: "epic",
    title: "Alan Wake 2",
    subtitle: "Remedy Entertainment · Epic Games",
    appIdOrUri: "AlanWake2",
    executablePath: null,
    launchArgs: null,
    installDir: null,
    heroImageUrl: null,
    tileImageUrl: null,
    playtimeMinutes: 840,
    lastPlayedAt: null,
    sizeBytes: 91_268_055_040,
    favorite: false,
    hasAntiCheat: false,
    antiCheatProvider: null,
    emulatorName: null,
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
  {
    id: "emu:dolphin:windwaker",
    source: "emulator",
    title: "The Legend of Zelda: The Wind Waker",
    subtitle: "Dolphin · GameCube",
    appIdOrUri: "ZeldaWindWaker.rvz",
    executablePath: "dolphin.exe",
    launchArgs: "-b -e ZeldaWindWaker.rvz",
    installDir: null,
    heroImageUrl: null,
    tileImageUrl: null,
    playtimeMinutes: 1120,
    lastPlayedAt: null,
    sizeBytes: 1_450_000_000,
    favorite: true,
    hasAntiCheat: false,
    antiCheatProvider: null,
    emulatorName: "Dolphin",
    customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
  },
];

const LS_GAMES = "vespera.preview.games.v1";
const LS_THEME = "vespera.preview.theme.v1";

function loadPreviewGames(): GameEntry[] {
  const raw = localStorage.getItem(LS_GAMES);
  if (raw) {
    try {
      return JSON.parse(raw) as GameEntry[];
    } catch {
      // fall through
    }
  }
  localStorage.setItem(LS_GAMES, JSON.stringify(BROWSER_DEMO_GAMES));
  return BROWSER_DEMO_GAMES;
}

export const api = {
  async getLibrary(): Promise<GameEntry[]> {
    if (isTauriEnv()) return invoke<GameEntry[]>("get_library");
    return loadPreviewGames().filter((g) => !g.customOverrides.hidden);
  },

  async scanLibrary(): Promise<GameEntry[]> {
    if (isTauriEnv()) return invoke<GameEntry[]>("scan_library");
    return loadPreviewGames().filter((g) => !g.customOverrides.hidden);
  },

  async launchGame(gameId: string): Promise<LaunchResult> {
    if (isTauriEnv()) return invoke<LaunchResult>("launch_game", { gameId });
    return { gameId, pid: 4042, mode: "preview-simulation" };
  },

  async addCustomGame(req: {
    title: string;
    executablePath: string;
    launchArgs?: string;
    heroImageUrl?: string;
    tileImageUrl?: string;
  }): Promise<GameEntry> {
    if (isTauriEnv()) return invoke<GameEntry>("add_custom_game", { req });
    const entry: GameEntry = {
      id: `custom:${Date.now()}`,
      source: "custom",
      title: req.title,
      subtitle: "Custom Executable",
      appIdOrUri: req.executablePath,
      executablePath: req.executablePath,
      launchArgs: req.launchArgs || null,
      installDir: null,
      heroImageUrl: req.heroImageUrl || null,
      tileImageUrl: req.tileImageUrl || null,
      playtimeMinutes: 0,
      lastPlayedAt: null,
      sizeBytes: null,
      favorite: false,
      hasAntiCheat: false,
      antiCheatProvider: null,
      emulatorName: null,
      customOverrides: { title: null, heroImageUrl: null, tileImageUrl: null, launchArgs: null, hidden: false },
    };
    const next = [...loadPreviewGames(), entry];
    localStorage.setItem(LS_GAMES, JSON.stringify(next));
    return entry;
  },

  async scanEmulatorFolder(req: {
    emulatorName: string;
    platform: string;
    emulatorExe: string;
    romDirectory: string;
    extensions: string[];
    argsTemplate: string;
  }): Promise<GameEntry[]> {
    if (isTauriEnv()) return invoke<GameEntry[]>("scan_emulator_folder", { req });
    throw new Error("Filesystem ROM scanning requires running via `npm run tauri dev` on desktop.");
  },

  async getEmulatorPresets(): Promise<EmulatorPreset[]> {
    if (isTauriEnv()) return invoke<EmulatorPreset[]>("get_emulator_presets");
    return [
      { id: "retroarch", name: "RetroArch", platform: "Multi-System", extensions: ["sfc", "gba", "chd"], defaultArgs: '-L cores/snes9x_libretro.dll "{rom}"' },
      { id: "dolphin", name: "Dolphin", platform: "GameCube / Wii", extensions: ["iso", "rvz"], defaultArgs: '-b -e "{rom}"' },
      { id: "pcsx2", name: "PCSX2", platform: "PlayStation 2", extensions: ["iso", "chd"], defaultArgs: '-fullscreen -- "{rom}"' },
    ];
  },

  async updateGameOverrides(req: {
    gameId: string;
    favorite?: boolean;
    title?: string;
    heroImageUrl?: string;
    tileImageUrl?: string;
    launchArgs?: string;
  }): Promise<GameEntry> {
    if (isTauriEnv()) return invoke<GameEntry>("update_game_overrides", { req });
    const games = loadPreviewGames();
    const idx = games.findIndex((g) => g.id === req.gameId);
    if (idx === -1) throw new Error("Game not found");
    const target = { ...games[idx] };
    if (req.favorite !== undefined) target.favorite = req.favorite;
    target.customOverrides = {
      ...target.customOverrides,
      title: req.title !== undefined ? req.title || null : target.customOverrides.title,
      heroImageUrl: req.heroImageUrl !== undefined ? req.heroImageUrl || null : target.customOverrides.heroImageUrl,
      tileImageUrl: req.tileImageUrl !== undefined ? req.tileImageUrl || null : target.customOverrides.tileImageUrl,
      launchArgs: req.launchArgs !== undefined ? req.launchArgs || null : target.customOverrides.launchArgs,
    };
    games[idx] = target;
    localStorage.setItem(LS_GAMES, JSON.stringify(games));
    return target;
  },

  async removeGame(gameId: string): Promise<void> {
    if (isTauriEnv()) return invoke("remove_game", { gameId });
    const next = loadPreviewGames().filter((g) => g.id !== gameId);
    localStorage.setItem(LS_GAMES, JSON.stringify(next));
  },

  async getThemeProfile(): Promise<ThemeProfile> {
    if (isTauriEnv()) return invoke<ThemeProfile>("get_theme_profile");
    const raw = localStorage.getItem(LS_THEME);
    if (raw) {
      try {
        return { ...DEFAULT_THEME, ...JSON.parse(raw) };
      } catch {
        return DEFAULT_THEME;
      }
    }
    return DEFAULT_THEME;
  },

  async saveThemeProfile(profile: ThemeProfile): Promise<ThemeProfile> {
    if (isTauriEnv()) return invoke<ThemeProfile>("save_theme_profile", { profile });
    localStorage.setItem(LS_THEME, JSON.stringify(profile));
    return profile;
  },

  async getSystemStatus(): Promise<SystemStatus> {
    if (isTauriEnv()) return invoke<SystemStatus>("get_system_status");
    return {
      totalRamMb: 32768,
      usedRamMb: 11240,
      controller: { kind: "keyboard", name: null, connected: false },
      activeGameId: null,
      isFullscreen: Boolean(document.fullscreenElement),
    };
  },

  async toggleFullscreen(): Promise<boolean> {
    if (isTauriEnv()) return invoke<boolean>("toggle_fullscreen");
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      return true;
    }
    await document.exitFullscreen().catch(() => {});
    return false;
  },

  async exitApp(): Promise<void> {
    if (isTauriEnv()) return invoke("exit_app");
  },

  async subscribeEvent<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
    if (isTauriEnv()) {
      return listen<T>(event, (e) => cb(e.payload));
    }
    return () => {};
  },
};