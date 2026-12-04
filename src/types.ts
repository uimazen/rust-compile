export type GameSource = "steam" | "epic" | "gog" | "emulator" | "custom";

export interface GameOverrides {
  title: string | null;
  heroImageUrl: string | null;
  tileImageUrl: string | null;
  launchArgs: string | null;
  hidden: boolean;
}

export interface GameEntry {
  id: string;
  source: GameSource;
  title: string;
  subtitle: string | null;
  appIdOrUri: string;
  executablePath: string | null;
  launchArgs: string | null;
  installDir: string | null;
  heroImageUrl: string | null;
  tileImageUrl: string | null;
  playtimeMinutes: number;
  lastPlayedAt: number | null;
  sizeBytes: number | null;
  favorite: boolean;
  hasAntiCheat: boolean;
  antiCheatProvider: string | null;
  emulatorName: string | null;
  customOverrides: GameOverrides;
}

export type TileAspect = "square" | "wide" | "poster";
export type AccentMode = "dynamic" | "custom";
export type ControllerKind = "xbox" | "dualsense" | "switch" | "keyboard";

export interface ThemeProfile {
  profileName: string;
  tileAspect: TileAspect;
  tileScale: number;
  glassBlurPx: number;
  glassOpacity: number;
  scrimIntensity: number;
  accentMode: AccentMode;
  customAccentHex: string;
  showClock: boolean;
  enableAudioCues: boolean;
  reducedMotion: boolean;
}

export interface EmulatorPreset {
  id: string;
  name: string;
  platform: string;
  extensions: string[];
  defaultArgs: string;
}

export interface ControllerStatus {
  kind: ControllerKind;
  name: string | null;
  connected: boolean;
}

export interface SystemStatus {
  totalRamMb: number;
  usedRamMb: number;
  controller: ControllerStatus;
  activeGameId: string | null;
  isFullscreen: boolean;
}

export interface LaunchResult {
  gameId: string;
  pid: number | null;
  mode: string;
}

export interface GameLifecycleEvent {
  gameId: string;
  title: string;
  playtimeMinutes: number;
}

export type SourceFilter = "all" | "favorites" | GameSource;
export type MainTab = "library" | "favorites" | "add" | "customize";