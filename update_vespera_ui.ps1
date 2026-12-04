$ErrorActionPreference = "Stop"
if (-not (Test-Path "package.json")) {
    throw "Please run this script inside your vespera-launcher folder (where package.json lives)."
}

$Root = Get-Location
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-ProjectFile {
    param(
        [Parameter(Mandatory = $true)][string]$RelativePath,
        [Parameter(Mandatory = $true)][string]$Content
    )
    $FullPath = Join-Path $Root $RelativePath
    $ParentDir = Split-Path -Path $FullPath -Parent
    if (-not (Test-Path $ParentDir)) {
        New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
    }
    $Normalized = ($Content -replace "`r`n", "`n").TrimStart("`n")
    [System.IO.File]::WriteAllText($FullPath, $Normalized, $Utf8NoBom)
    Write-Host "Updated $RelativePath" -ForegroundColor Cyan
}

Write-ProjectFile "index.html" @'
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Vespera Console Launcher</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Outfit:wght@300;400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
'@

Write-ProjectFile "src/utils/audio.ts" @'
export type CueType = "move" | "confirm" | "back" | "tab" | "favorite" | "launch";
export type SoundPack = "ps5" | "switch" | "obsidian";

const LS_SOUND_PACK = "vespera.soundPack.v1";

export function getSavedSoundPack(): SoundPack {
  if (typeof window === "undefined") return "ps5";
  const v = localStorage.getItem(LS_SOUND_PACK);
  if (v === "ps5" || v === "switch" || v === "obsidian") return v;
  return "ps5";
}

export function saveSoundPack(pack: SoundPack): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(LS_SOUND_PACK, pack);
  }
}

interface AudioEngine {
  ctx: AudioContext;
  dryBus: GainNode;
  wetBus: GainNode;
  noiseBuffer: AudioBuffer;
}

let engine: AudioEngine | null = null;
let lastMoveAt = 0;

function createImpulseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.8);
      const white = Math.random() * 2 - 1;
      lp = lp * 0.65 + white * 0.35;
      data[i] = lp * env;
    }
  }
  return impulse;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function getEngine(): AudioEngine | null {
  if (typeof window === "undefined") return null;
  if (!engine) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor();

    // Master chain: High-pass (cut mud) -> Smooth presence notch -> Limiter
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.value = 140;

    const smoothCut = ctx.createBiquadFilter();
    smoothCut.type = "peaking";
    smoothCut.frequency.value = 4300;
    smoothCut.Q.value = 1.4;
    smoothCut.gain.value = -4.2;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const masterOut = ctx.createGain();
    masterOut.gain.value = 0.9;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 1.0;

    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseBuffer(ctx, 0.22);

    const wetBus = ctx.createGain();
    wetBus.gain.value = 0.16;

    dryBus.connect(hpf);
    wetBus.connect(convolver);
    convolver.connect(hpf);

    hpf.connect(smoothCut);
    smoothCut.connect(compressor);
    compressor.connect(masterOut);
    masterOut.connect(ctx.destination);

    engine = {
      ctx,
      dryBus,
      wetBus,
      noiseBuffer: createNoiseBuffer(ctx),
    };
  }

  if (engine.ctx.state === "suspended") {
    void engine.ctx.resume();
  }
  return engine;
}

function routeWithPan(eng: AudioEngine, pan: number): AudioNode {
  if (typeof eng.ctx.createStereoPanner === "function") {
    const panner = eng.ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.5, Math.min(0.5, pan));
    panner.connect(eng.dryBus);
    panner.connect(eng.wetBus);
    return panner;
  }
  const merger = eng.ctx.createGain();
  merger.connect(eng.dryBus);
  merger.connect(eng.wetBus);
  return merger;
}

function playNoiseTransient(
  eng: AudioEngine,
  dest: AudioNode,
  startAt: number,
  durationSec: number,
  centerHz: number,
  q: number,
  peakGain: number
) {
  const src = eng.ctx.createBufferSource();
  src.buffer = eng.noiseBuffer;

  const filter = eng.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(centerHz, startAt);
  filter.Q.value = q;

  const env = eng.ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(peakGain, startAt + 0.0025);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);

  src.start(startAt);
  src.stop(startAt + durationSec + 0.01);
}

function playSoftHarmonic(
  eng: AudioEngine,
  dest: AudioNode,
  startAt: number,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = "sine",
  overtoneRatio = 0,
  overtoneGain = 0
) {
  const osc = eng.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + durationSec * 0.75);
  }

  const lpf = eng.ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.setValueAtTime(Math.min(4200, freqStart * 3.2), startAt);
  lpf.frequency.exponentialRampToValueAtTime(Math.max(400, freqEnd * 1.4), startAt + durationSec);

  const env = eng.ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(peakGain, startAt + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(lpf);
  lpf.connect(env);
  env.connect(dest);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);

  if (overtoneRatio > 0 && overtoneGain > 0) {
    const over = eng.ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(freqStart * overtoneRatio, startAt);
    const overEnv = eng.ctx.createGain();
    overEnv.gain.setValueAtTime(0.0001, startAt);
    overEnv.gain.linearRampToValueAtTime(overtoneGain, startAt + 0.003);
    overEnv.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec * 0.45);
    over.connect(overEnv);
    overEnv.connect(dest);
    over.start(startAt);
    over.stop(startAt + durationSec * 0.5);
  }
}

export function playUiCue(
  type: CueType,
  enabled: boolean,
  pack: SoundPack = "ps5",
  pan = 0
): void {
  if (!enabled) return;
  const eng = getEngine();
  if (!eng) return;

  const now = eng.ctx.currentTime + 0.002;
  const dest = routeWithPan(eng, pan);
  const jitter = 1 + (Math.random() - 0.5) * 0.04;

  switch (type) {
    case "move": {
      if (performance.now() - lastMoveAt < 34) return;
      lastMoveAt = performance.now();

      if (pack === "switch") {
        // Tactile wooden-plastic Switch "tock"
        playNoiseTransient(eng, dest, now, 0.014, 1950 * jitter, 3.6, 0.14);
        playSoftHarmonic(eng, dest, now, 320 * jitter, 145, 0.032, 0.09, "triangle");
      } else if (pack === "obsidian") {
        // Ultra-crisp brushed glass micro-tick
        playNoiseTransient(eng, dest, now, 0.011, 2700 * jitter, 4.5, 0.11);
        playSoftHarmonic(eng, dest, now, 880 * jitter, 520, 0.024, 0.045, "sine");
      } else {
        // PS5 warm matte damped tap
        playNoiseTransient(eng, dest, now, 0.016, 1450 * jitter, 2.8, 0.12);
        playSoftHarmonic(eng, dest, now, 240 * jitter, 120, 0.036, 0.08, "sine", 2.0, 0.018);
      }
      break;
    }

    case "tab": {
      // Soft shoulder-button air swipe + harmonic glass overtone
      playNoiseTransient(eng, dest, now, 0.055, pack === "switch" ? 1500 : 1200, 1.8, 0.08);
      playSoftHarmonic(
        eng,
        dest,
        now,
        pack === "switch" ? 587 : 494,
        pack === "switch" ? 659 : 554,
        0.075,
        0.06,
        "sine",
        2.0,
        0.015
      );
      break;
    }

    case "confirm": {
      // Physical click transient + warm marimba/glass bloom
      playNoiseTransient(eng, dest, now, 0.014, 2100, 3.0, 0.1);
      const base = pack === "switch" ? 659.25 : pack === "obsidian" ? 783.99 : 523.25;
      playSoftHarmonic(eng, dest, now, base, base, 0.14, 0.08, "sine", 2.756, 0.022);
      playSoftHarmonic(eng, dest, now + 0.022, base * 1.498, base * 1.498, 0.16, 0.045, "sine");
      break;
    }

    case "back": {
      // Warm descending settle thock
      playNoiseTransient(eng, dest, now, 0.018, 950, 2.2, 0.09);
      const base = pack === "switch" ? 440 : 370;
      playSoftHarmonic(eng, dest, now, base, base * 0.68, 0.095, 0.075, "triangle");
      break;
    }

    case "favorite": {
      // Delicate rewarding fifth chime
      playSoftHarmonic(eng, dest, now, 783.99, 783.99, 0.18, 0.055, "sine", 2.0, 0.015);
      playSoftHarmonic(eng, dest, now + 0.048, 1174.66, 1174.66, 0.24, 0.045, "sine");
      break;
    }

    case "launch": {
      // Signature console launch chord: soft sub impact + staggered wide triad shimmer
      playNoiseTransient(eng, dest, now, 0.022, 1300, 2.0, 0.11);
      playSoftHarmonic(eng, dest, now, 130.81, 130.81, 0.48, 0.11, "triangle");
      playSoftHarmonic(eng, dest, now, 261.63, 261.63, 0.44, 0.07, "sine");
      playSoftHarmonic(eng, dest, now + 0.03, 392.0, 392.0, 0.48, 0.055, "sine");
      playSoftHarmonic(eng, dest, now + 0.07, 587.33, 587.33, 0.56, 0.045, "sine", 2.0, 0.012);
      break;
    }
  }
}
'@

Write-ProjectFile "src/components/ControllerGlyphs.tsx" @'
import type { ControllerKind } from "../types";

export type PromptButton = "confirm" | "back" | "details" | "favorite" | "lb" | "rb" | "options";

interface GlyphProps {
  kind: ControllerKind;
  button: PromptButton;
}

export function ControllerGlyph({ kind, button }: GlyphProps) {
  const labelMap: Record<ControllerKind, Record<PromptButton, string>> = {
    xbox: {
      confirm: "A",
      back: "B",
      details: "X",
      favorite: "Y",
      lb: "LB",
      rb: "RB",
      options: "\u2261",
    },
    dualsense: {
      confirm: "\u2715",
      back: "\u25CB",
      details: "\u25A1",
      favorite: "\u25B3",
      lb: "L1",
      rb: "R1",
      options: "\u22EF",
    },
    switch: {
      confirm: "A",
      back: "B",
      details: "X",
      favorite: "Y",
      lb: "L",
      rb: "R",
      options: "+",
    },
    keyboard: {
      confirm: "\u21B5",
      back: "ESC",
      details: "TAB",
      favorite: "F",
      lb: "Q",
      rb: "E",
      options: "O",
    },
  };

  const isShoulder = button === "lb" || button === "rb";
  const isWide = kind === "keyboard" && (button === "back" || button === "details");

  return (
    <span
      className={`glyph-cap ${isShoulder ? "glyph-shoulder" : ""} ${isWide ? "glyph-wide" : ""}`}
      aria-hidden="true"
    >
      {labelMap[kind][button]}
    </span>
  );
}
'@

Write-ProjectFile "src/components/TopHud.tsx" @'
import { useEffect, useState } from "react";
import { Gamepad2, Maximize2, Minimize2, Plus, Power, RefreshCw, SlidersHorizontal, Wifi } from "lucide-react";
import type { MainTab, SystemStatus, ThemeProfile } from "../types";

interface TopHudProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  theme: ThemeProfile;
  status: SystemStatus;
  scanning: boolean;
  onRescan: () => void;
  onToggleFullscreen: () => void;
  onExit: () => void;
}

export function TopHud({
  activeTab,
  onSelectTab,
  theme,
  status,
  scanning,
  onRescan,
  onToggleFullscreen,
  onExit,
}: TopHudProps) {
  const [clock, setClock] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setClock(
        now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    update();
    const timer = window.setInterval(update, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="top-hud" data-tauri-drag-region>
      <div className="hud-left" data-tauri-drag-region>
        {theme.showClock && (
          <div className="hud-clock-group">
            <span className="hud-clock">{clock}</span>
            <Wifi size={14} className="hud-wifi" aria-hidden="true" />
          </div>
        )}

        <nav className="hud-nav" aria-label="Console sections">
          <button
            type="button"
            className={`hud-link ${activeTab === "library" ? "is-active" : ""}`}
            onClick={() => onSelectTab("library")}
          >
            Games
          </button>
          <button
            type="button"
            className={`hud-link ${activeTab === "favorites" ? "is-active" : ""}`}
            onClick={() => onSelectTab("favorites")}
          >
            Favorites
          </button>
        </nav>
      </div>

      <div className="hud-center" data-tauri-drag-region>
        {status.controller.connected && (
          <span
            className="hud-controller-indicator"
            title={status.controller.name || "Controller connected"}
          >
            <Gamepad2 size={15} />
            <span>{status.controller.kind === "dualsense" ? "DualSense" : status.controller.kind.toUpperCase()}</span>
          </span>
        )}
      </div>

      <div className="hud-right">
        <div className="hud-utilities">
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onRescan}
            disabled={scanning}
            title="Rescan installed games"
            aria-label="Rescan installed games"
          >
            <RefreshCw size={16} className={scanning ? "spin-icon" : ""} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "add" ? "is-active" : ""}`}
            onClick={() => onSelectTab("add")}
            title="Add Custom EXE or Emulator ROMs"
            aria-label="Add Custom EXE or Emulator ROMs"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "customize" ? "is-active" : ""}`}
            onClick={() => onSelectTab("customize")}
            title="Appearance & Sound"
            aria-label="Appearance & Sound"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen (F11)"
            aria-label="Toggle Fullscreen"
          >
            {status.isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="hud-icon-btn is-quit"
            onClick={onExit}
            title="Quit Vespera"
            aria-label="Quit Vespera"
          >
            <Power size={16} />
          </button>
        </div>

        <div className="hud-user">
          <span className="hud-avatar" aria-hidden="true">
            {theme.profileName.slice(0, 1).toUpperCase()}
          </span>
          <span className="hud-username">{theme.profileName}</span>
        </div>
      </div>
    </header>
  );
}
'@

Write-ProjectFile "src/components/FilterStrip.tsx" @'
import { Search, X } from "lucide-react";
import type { ControllerKind, SourceFilter } from "../types";
import { ControllerGlyph } from "./ControllerGlyphs";

interface FilterStripProps {
  activeFilter: SourceFilter;
  onChangeFilter: (filter: SourceFilter) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  searchOpen: boolean;
  onToggleSearch: (open: boolean) => void;
  controllerKind: ControllerKind;
  counts: Record<SourceFilter, number>;
}

const FILTER_OPTIONS: { id: SourceFilter; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "steam", label: "STEAM" },
  { id: "epic", label: "EPIC" },
  { id: "gog", label: "GOG" },
  { id: "emulator", label: "RETRO" },
  { id: "custom", label: "CUSTOM" },
];

export function FilterStrip({
  activeFilter,
  onChangeFilter,
  searchQuery,
  onChangeSearch,
  searchOpen,
  onToggleSearch,
  controllerKind,
  counts,
}: FilterStripProps) {
  const visibleFilters = FILTER_OPTIONS.filter(
    (opt) => opt.id === "all" || opt.id === activeFilter || (counts[opt.id] ?? 0) > 0
  );

  return (
    <div className="filter-strip">
      <div className="filter-rail-group">
        <ControllerGlyph kind={controllerKind} button="lb" />
        <div className="filter-tabs" role="tablist" aria-label="Library source filter">
          {visibleFilters.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === opt.id}
              className={`filter-tab ${activeFilter === opt.id ? "is-selected" : ""}`}
              onClick={() => onChangeFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <ControllerGlyph kind={controllerKind} button="rb" />
      </div>

      <div className="search-cluster">
        {searchOpen ? (
          <div className="search-field">
            <Search size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search titles..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  onChangeSearch("");
                  onToggleSearch(false);
                }
              }}
            />
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                onChangeSearch("");
                onToggleSearch(false);
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="search-icon-trigger"
            onClick={() => onToggleSearch(true)}
            title="Search library (/)"
            aria-label="Search library"
          >
            <Search size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
'@

Write-ProjectFile "src/components/GameRail.tsx" @'
import { useEffect, useMemo, useRef, useState } from "react";
import type { GameEntry, TileAspect } from "../types";
import { resolveArtworkUrl } from "../utils/tauriBridge";

interface GameRailProps {
  games: GameEntry[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onLaunch: (game: GameEntry) => void;
  tileAspect: TileAspect;
  tileScale: number;
}

const FALLBACK_GRADIENTS = [
  "linear-gradient(155deg, #1a2336 0%, #0d111a 100%)",
  "linear-gradient(155deg, #271b2e 0%, #100d17 100%)",
  "linear-gradient(155deg, #172726 0%, #0b1214 100%)",
  "linear-gradient(155deg, #2b211a 0%, #120f0d 100%)",
];

function sourceLabel(source: GameEntry["source"]): string {
  switch (source) {
    case "steam":
      return "STEAM";
    case "epic":
      return "EPIC GAMES";
    case "gog":
      return "GOG GALAXY";
    case "emulator":
      return "RETRO";
    case "custom":
      return "PC EXECUTABLE";
  }
}

function pickGradient(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return FALLBACK_GRADIENTS[Math.abs(h) % FALLBACK_GRADIENTS.length];
}

interface TileCardProps {
  game: GameEntry;
  isSelected: boolean;
  tileAspect: TileAspect;
  onSelect: () => void;
  onLaunch: () => void;
}

function TileCard({ game, isSelected, tileAspect, onSelect, onLaunch }: TileCardProps) {
  const effectiveTitle = game.customOverrides.title || game.title;

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (game.customOverrides.tileImageUrl) list.push(game.customOverrides.tileImageUrl);

    if (game.source === "steam" && game.appIdOrUri) {
      if (tileAspect === "wide") {
        if (game.tileImageUrl) list.push(game.tileImageUrl);
        list.push(
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appIdOrUri}/header.jpg`
        );
      } else {
        list.push(
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appIdOrUri}/library_600x900_2x.jpg`,
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appIdOrUri}/library_600x900.jpg`
        );
        if (game.tileImageUrl) list.push(game.tileImageUrl);
        list.push(
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appIdOrUri}/header.jpg`
        );
      }
    } else {
      if (game.tileImageUrl) list.push(game.tileImageUrl);
      if (game.customOverrides.heroImageUrl) list.push(game.customOverrides.heroImageUrl);
      if (game.heroImageUrl) list.push(game.heroImageUrl);
    }

    return Array.from(new Set(list))
      .map((raw) => resolveArtworkUrl(raw))
      .filter((u): u is string => Boolean(u));
  }, [game, tileAspect]);

  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [game.id, tileAspect, game.customOverrides.tileImageUrl]);

  const activeUrl = candidates[candidateIdx] ?? null;

  return (
    <button
      type="button"
      className={`game-tile aspect-${tileAspect} ${isSelected ? "is-focused" : ""}`}
      onClick={() => {
        if (isSelected) {
          onLaunch();
        } else {
          onSelect();
        }
      }}
      onDoubleClick={onLaunch}
      aria-label={effectiveTitle}
      aria-current={isSelected ? "true" : undefined}
    >
      <div className="tile-surface">
        {activeUrl ? (
          <img
            src={activeUrl}
            alt={effectiveTitle}
            loading="lazy"
            draggable={false}
            onError={() => setCandidateIdx((i) => i + 1)}
          />
        ) : (
          <div className="tile-poster-fallback" style={{ background: pickGradient(game.id) }}>
            <span className="fallback-brand">{game.emulatorName || sourceLabel(game.source)}</span>
            <span className="fallback-title">{effectiveTitle}</span>
          </div>
        )}
      </div>
    </button>
  );
}

export function GameRail({
  games,
  selectedIndex,
  onSelectIndex,
  onLaunch,
  tileAspect,
  tileScale,
}: GameRailProps) {
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = railRef.current;
    if (!container) return;
    const focused = container.children[selectedIndex] as HTMLElement | undefined;
    if (focused) {
      focused.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [selectedIndex, games.length]);

  if (games.length === 0) {
    return (
      <div className="rail-empty">
        <p>No titles match this view. Use <strong>+</strong> in the top bar to add executables or ROM folders.</p>
      </div>
    );
  }

  return (
    <section
      className="game-rail-wrapper"
      aria-label="Game Library Rail"
      style={{ ["--tile-scale" as string]: String(tileScale) }}
    >
      <div
        ref={railRef}
        className="game-rail"
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            if (e.deltaY > 0 && selectedIndex < games.length - 1) {
              onSelectIndex(selectedIndex + 1);
            } else if (e.deltaY < 0 && selectedIndex > 0) {
              onSelectIndex(selectedIndex - 1);
            }
          }
        }}
      >
        {games.map((game, idx) => (
          <TileCard
            key={game.id}
            game={game}
            isSelected={idx === selectedIndex}
            tileAspect={tileAspect}
            onSelect={() => onSelectIndex(idx)}
            onLaunch={() => onLaunch(game)}
          />
        ))}
      </div>
    </section>
  );
}
'@

Write-ProjectFile "src/components/GameHub.tsx" @'
import { useEffect, useState } from "react";
import { Play, Settings2, ShieldAlert, Star, Trash2, X } from "lucide-react";
import type { ControllerKind, GameEntry } from "../types";
import { ControllerGlyph } from "./ControllerGlyphs";

interface GameHubProps {
  game: GameEntry | null;
  controllerKind: ControllerKind;
  detailsOpen: boolean;
  onToggleDetails: (open: boolean) => void;
  onLaunch: (game: GameEntry) => void;
  onToggleFavorite: (game: GameEntry) => void;
  onSaveOverrides: (req: {
    gameId: string;
    title?: string;
    heroImageUrl?: string;
    tileImageUrl?: string;
    launchArgs?: string;
  }) => Promise<void>;
  onRemoveGame: (gameId: string) => Promise<void>;
}

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatPlaytime(minutes: number): string {
  if (minutes <= 0) return "Ready to Play";
  if (minutes < 60) return `${minutes} min played`;
  return `${(minutes / 60).toFixed(1)} hrs played`;
}

function formatLastPlayed(epoch: number | null): string | null {
  if (!epoch) return null;
  const diffDays = Math.floor((Date.now() / 1000 - epoch) / 86400);
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return `${diffDays}d ago`;
}

export function GameHub({
  game,
  controllerKind,
  detailsOpen,
  onToggleDetails,
  onLaunch,
  onToggleFavorite,
  onSaveOverrides,
  onRemoveGame,
}: GameHubProps) {
  const [titleInput, setTitleInput] = useState("");
  const [heroInput, setHeroInput] = useState("");
  const [tileInput, setTileInput] = useState("");
  const [argsInput, setArgsInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!game) return;
    setTitleInput(game.customOverrides.title ?? "");
    setHeroInput(game.customOverrides.heroImageUrl ?? "");
    setTileInput(game.customOverrides.tileImageUrl ?? "");
    setArgsInput(game.customOverrides.launchArgs ?? game.launchArgs ?? "");
  }, [game]);

  if (!game) return null;

  const displayTitle = game.customOverrides.title || game.title;
  const sourceText =
    game.source === "emulator" && game.emulatorName
      ? game.emulatorName.toUpperCase()
      : game.source.toUpperCase();

  const metaSegments = [
    sourceText,
    formatPlaytime(game.playtimeMinutes),
    formatBytes(game.sizeBytes),
    formatLastPlayed(game.lastPlayedAt),
  ].filter(Boolean) as string[];

  return (
    <section className="game-hub">
      <div className="hub-main-row">
        <div className="hub-copy">
          <div className="hub-eyebrow">
            <span>{metaSegments[0]}</span>
            {metaSegments.slice(1).map((seg, i) => (
              <span key={`${seg}-${i}`} className="mono-num">
                {" \u00B7 "}
                {seg}
              </span>
            ))}
            {game.hasAntiCheat && (
              <span className="eyebrow-anticheat">
                {" \u00B7 "}
                <ShieldAlert size={12} /> {game.antiCheatProvider || "Protected"}
              </span>
            )}
          </div>
          <h1 className="hero-title">{displayTitle}</h1>
        </div>

        <div className="hub-actions">
          <button type="button" className="btn-console-play" onClick={() => onLaunch(game)}>
            <Play size={15} fill="currentColor" />
            <span>Play</span>
            <ControllerGlyph kind={controllerKind} button="confirm" />
          </button>

          <button
            type="button"
            className={`btn-console-ghost ${game.favorite ? "is-favorited" : ""}`}
            onClick={() => onToggleFavorite(game)}
            title="Toggle Favorite"
            aria-label="Toggle Favorite"
          >
            <Star size={15} fill={game.favorite ? "currentColor" : "none"} />
          </button>

          <button
            type="button"
            className={`btn-console-ghost ${detailsOpen ? "is-active" : ""}`}
            onClick={() => onToggleDetails(!detailsOpen)}
            title="Properties & Artwork"
          >
            <Settings2 size={15} />
            <span>Properties</span>
          </button>
        </div>
      </div>

      {detailsOpen && (
        <div className="hub-details-sheet">
          <div className="sheet-header">
            <div>
              <h2>Properties & Custom Artwork</h2>
              <p className="sheet-sub">{game.executablePath || game.appIdOrUri}</p>
            </div>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => onToggleDetails(false)}
              aria-label="Close details"
            >
              <X size={16} />
            </button>
          </div>

          <form
            className="sheet-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await onSaveOverrides({
                  gameId: game.id,
                  title: titleInput,
                  heroImageUrl: heroInput,
                  tileImageUrl: tileInput,
                  launchArgs: argsInput,
                });
                onToggleDetails(false);
              } finally {
                setSaving(false);
              }
            }}
          >
            <label>
              <span>Custom Title</span>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder={game.title}
              />
            </label>

            <label>
              <span>Launch Arguments</span>
              <input
                type="text"
                value={argsInput}
                onChange={(e) => setArgsInput(e.target.value)}
                placeholder="-fullscreen -skipintro"
              />
            </label>

            <label>
              <span>Hero Backdrop Image (URL or path)</span>
              <input
                type="text"
                value={heroInput}
                onChange={(e) => setHeroInput(e.target.value)}
                placeholder="C:\Art\hero.jpg or https://..."
              />
            </label>

            <label>
              <span>Cover Tile Image (URL or path)</span>
              <input
                type="text"
                value={tileInput}
                onChange={(e) => setTileInput(e.target.value)}
                placeholder="C:\Art\cover.jpg or https://..."
              />
            </label>

            <div className="sheet-footer">
              <button
                type="button"
                className="btn-danger-ghost"
                onClick={() => onRemoveGame(game.id)}
              >
                <Trash2 size={14} />
                <span>
                  {game.source === "custom" || game.source === "emulator"
                    ? "Delete Entry"
                    : "Hide From Library"}
                </span>
              </button>

              <button type="submit" className="btn-console-play" disabled={saving}>
                <span>{saving ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
'@

Write-ProjectFile "src/components/ThemeStudioDrawer.tsx" @'
import { X } from "lucide-react";
import type { AccentMode, ThemeProfile, TileAspect } from "../types";
import type { SoundPack } from "../utils/audio";

interface ThemeStudioDrawerProps {
  open: boolean;
  theme: ThemeProfile;
  soundPack: SoundPack;
  onChangeSoundPack: (pack: SoundPack) => void;
  onChange: (next: ThemeProfile) => void;
  onClose: () => void;
}

const ACCENT_SWATCHES = ["#E2E8F0", "#38BDF8", "#F59E0B", "#A78BFA", "#34D399", "#FB7185"];

export function ThemeStudioDrawer({
  open,
  theme,
  soundPack,
  onChangeSoundPack,
  onChange,
  onClose,
}: ThemeStudioDrawerProps) {
  if (!open) return null;

  const update = <K extends keyof ThemeProfile>(key: K, value: ThemeProfile[K]) => {
    onChange({ ...theme, [key]: value });
  };

  return (
    <aside className="studio-drawer" aria-label="Appearance & Sound Studio">
      <div className="studio-header">
        <div>
          <h2>Appearance & Sound</h2>
          <p className="sheet-sub">Console surface, focus geometry & audio kit</p>
        </div>
        <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close studio">
          <X size={16} />
        </button>
      </div>

      <div className="studio-body">
        <label className="studio-field">
          <span>Player Name</span>
          <input
            type="text"
            value={theme.profileName}
            maxLength={24}
            onChange={(e) => update("profileName", e.target.value || "Player 1")}
          />
        </label>

        <div className="studio-field">
          <span>Tile Geometry</span>
          <div className="studio-segmented">
            {(["square", "wide", "poster"] as TileAspect[]).map((aspect) => (
              <button
                key={aspect}
                type="button"
                className={theme.tileAspect === aspect ? "is-selected" : ""}
                onClick={() => update("tileAspect", aspect)}
              >
                {aspect === "square" ? "1:1 Square" : aspect === "wide" ? "16:9 Wide" : "3:4 Cover"}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-field">
          <span>Console Sound Kit</span>
          <div className="studio-segmented">
            {(
              [
                { id: "ps5", label: "PS5 Warm" },
                { id: "switch", label: "Switch Wood" },
                { id: "obsidian", label: "Glass" },
              ] as { id: SoundPack; label: string }[]
            ).map((kit) => (
              <button
                key={kit.id}
                type="button"
                className={soundPack === kit.id ? "is-selected" : ""}
                onClick={() => onChangeSoundPack(kit.id)}
              >
                {kit.label}
              </button>
            ))}
          </div>
        </div>

        <label className="studio-slider">
          <div className="slider-head">
            <span>Tile Scale</span>
            <span className="mono-num">{Math.round(theme.tileScale * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.82"
            max="1.22"
            step="0.02"
            value={theme.tileScale}
            onChange={(e) => update("tileScale", Number(e.target.value))}
          />
        </label>

        <label className="studio-slider">
          <div className="slider-head">
            <span>Backdrop Scrim</span>
            <span className="mono-num">{Math.round(theme.scrimIntensity * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.45"
            max="0.95"
            step="0.05"
            value={theme.scrimIntensity}
            onChange={(e) => update("scrimIntensity", Number(e.target.value))}
          />
        </label>

        <div className="studio-field">
          <span>Focus Ring Accent</span>
          <div className="studio-segmented">
            {(["dynamic", "custom"] as AccentMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={theme.accentMode === mode ? "is-selected" : ""}
                onClick={() => update("accentMode", mode)}
              >
                {mode === "dynamic" ? "From Artwork" : "Custom"}
              </button>
            ))}
          </div>

          {theme.accentMode === "custom" && (
            <div className="swatch-row">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`swatch-btn ${theme.customAccentHex === hex ? "is-selected" : ""}`}
                  style={{ backgroundColor: hex }}
                  onClick={() => update("customAccentHex", hex)}
                  aria-label={`Select accent ${hex}`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="studio-toggles">
          <label className="toggle-row">
            <span>Show Top Clock</span>
            <input
              type="checkbox"
              checked={theme.showClock}
              onChange={(e) => update("showClock", e.target.checked)}
            />
          </label>
          <label className="toggle-row">
            <span>Console UI Sound Effects</span>
            <input
              type="checkbox"
              checked={theme.enableAudioCues}
              onChange={(e) => update("enableAudioCues", e.target.checked)}
            />
          </label>
          <label className="toggle-row">
            <span>Reduced Motion</span>
            <input
              type="checkbox"
              checked={theme.reducedMotion}
              onChange={(e) => update("reducedMotion", e.target.checked)}
            />
          </label>
        </div>
      </div>
    </aside>
  );
}
'@

Write-ProjectFile "src/components/AddSourceModal.tsx" @'
import { useEffect, useState } from "react";
import { FolderSearch, Terminal, X } from "lucide-react";
import type { EmulatorPreset, GameEntry } from "../types";
import { api } from "../utils/tauriBridge";

interface AddSourceModalProps {
  open: boolean;
  onClose: () => void;
  onAddedCustom: (entry: GameEntry) => void;
  onScannedRoms: (entries: GameEntry[]) => void;
}

export function AddSourceModal({
  open,
  onClose,
  onAddedCustom,
  onScannedRoms,
}: AddSourceModalProps) {
  const [mode, setMode] = useState<"custom" | "emulator">("custom");
  const [presets, setPresets] = useState<EmulatorPreset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [exePath, setExePath] = useState("");
  const [launchArgs, setLaunchArgs] = useState("");
  const [heroUrl, setHeroUrl] = useState("");
  const [tileUrl, setTileUrl] = useState("");

  const [selectedPresetId, setSelectedPresetId] = useState("retroarch");
  const [emuExe, setEmuExe] = useState("");
  const [romDir, setRomDir] = useState("");
  const [argsTemplate, setArgsTemplate] = useState("");
  const [extensions, setExtensions] = useState("");

  useEffect(() => {
    if (!open) return;
    setError(null);
    void api.getEmulatorPresets().then((list) => {
      setPresets(list);
      const first = list[0];
      if (first) {
        setSelectedPresetId(first.id);
        setArgsTemplate(first.defaultArgs);
        setExtensions(first.extensions.join(", "));
      }
    });
  }, [open]);

  if (!open) return null;

  const activePreset = presets.find((p) => p.id === selectedPresetId);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Game Source">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2>Add Game or Emulator</h2>
            <p className="sheet-sub">Register standalone executables or scan ROM folders.</p>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="studio-segmented" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={mode === "custom" ? "is-selected" : ""}
            onClick={() => {
              setMode("custom");
              setError(null);
            }}
          >
            <Terminal size={14} />
            <span>Custom Executable</span>
          </button>
          <button
            type="button"
            className={mode === "emulator" ? "is-selected" : ""}
            onClick={() => {
              setMode("emulator");
              setError(null);
            }}
          >
            <FolderSearch size={14} />
            <span>Emulator ROMs</span>
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        {mode === "custom" ? (
          <form
            className="modal-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const entry = await api.addCustomGame({
                  title,
                  executablePath: exePath,
                  launchArgs: launchArgs || undefined,
                  heroImageUrl: heroUrl || undefined,
                  tileImageUrl: tileUrl || undefined,
                });
                onAddedCustom(entry);
                setTitle("");
                setExePath("");
                setLaunchArgs("");
                setHeroUrl("");
                setTileUrl("");
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <span>Game Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Hollow Knight"
              />
            </label>

            <label>
              <span>Executable Path (.exe)</span>
              <input
                type="text"
                required
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                placeholder="D:\Games\HollowKnight\hollow_knight.exe"
              />
            </label>

            <label>
              <span>Launch Arguments (Optional)</span>
              <input
                type="text"
                value={launchArgs}
                onChange={(e) => setLaunchArgs(e.target.value)}
                placeholder="-screen-fullscreen 1"
              />
            </label>

            <div className="modal-two-col">
              <label>
                <span>Hero Backdrop URL / Path</span>
                <input
                  type="text"
                  value={heroUrl}
                  onChange={(e) => setHeroUrl(e.target.value)}
                  placeholder="https://... or C:\Art\hero.jpg"
                />
              </label>
              <label>
                <span>Cover Tile URL / Path</span>
                <input
                  type="text"
                  value={tileUrl}
                  onChange={(e) => setTileUrl(e.target.value)}
                  placeholder="https://... or C:\Art\cover.jpg"
                />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-console-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-console-play" disabled={busy}>
                {busy ? "Adding..." : "Add to Library"}
              </button>
            </div>
          </form>
        ) : (
          <form
            className="modal-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const parsedExts = extensions
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
                const found = await api.scanEmulatorFolder({
                  emulatorName: activePreset?.name ?? "Emulator",
                  platform: activePreset?.platform ?? "Retro",
                  emulatorExe: emuExe,
                  romDirectory: romDir,
                  extensions: parsedExts,
                  argsTemplate,
                });
                onScannedRoms(found);
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <span>Emulator Preset</span>
              <select
                value={selectedPresetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedPresetId(id);
                  const found = presets.find((p) => p.id === id);
                  if (found) {
                    setArgsTemplate(found.defaultArgs);
                    setExtensions(found.extensions.join(", "));
                  }
                }}
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.platform})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Emulator Executable Path</span>
              <input
                type="text"
                required
                value={emuExe}
                onChange={(e) => setEmuExe(e.target.value)}
                placeholder="C:\Emulators\RetroArch\retroarch.exe"
              />
            </label>

            <label>
              <span>ROMs Directory</span>
              <input
                type="text"
                required
                value={romDir}
                onChange={(e) => setRomDir(e.target.value)}
                placeholder="D:\ROMs\SNES"
              />
            </label>

            <div className="modal-two-col">
              <label>
                <span>ROM Extensions</span>
                <input
                  type="text"
                  value={extensions}
                  onChange={(e) => setExtensions(e.target.value)}
                />
              </label>
              <label>
                <span>Args Template ({"{rom}"})</span>
                <input
                  type="text"
                  value={argsTemplate}
                  onChange={(e) => setArgsTemplate(e.target.value)}
                />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-console-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-console-play" disabled={busy}>
                {busy ? "Scanning..." : "Scan & Import"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
'@

Write-ProjectFile "src/App.tsx" @'
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddSourceModal } from "./components/AddSourceModal";
import { ControllerGlyph } from "./components/ControllerGlyphs";
import { FilterStrip } from "./components/FilterStrip";
import { GameHub } from "./components/GameHub";
import { GameRail } from "./components/GameRail";
import { ThemeStudioDrawer } from "./components/ThemeStudioDrawer";
import { TopHud } from "./components/TopHud";
import type {
  ControllerKind,
  ControllerStatus,
  GameEntry,
  GameLifecycleEvent,
  MainTab,
  SourceFilter,
  SystemStatus,
  ThemeProfile,
} from "./types";
import { getSavedSoundPack, playUiCue, saveSoundPack, type SoundPack } from "./utils/audio";
import { extractAccentColor } from "./utils/color";
import { api, resolveArtworkUrl } from "./utils/tauriBridge";

const FILTER_CYCLE: SourceFilter[] = ["all", "steam", "epic", "gog", "emulator", "custom"];

export function App() {
  const [games, setGames] = useState<GameEntry[]>([]);
  const [theme, setTheme] = useState<ThemeProfile | null>(null);
  const [soundPack, setSoundPack] = useState<SoundPack>(() => getSavedSoundPack());
  const [status, setStatus] = useState<SystemStatus>({
    totalRamMb: 0,
    usedRamMb: 0,
    controller: { kind: "keyboard", name: null, connected: false },
    activeGameId: null,
    isFullscreen: false,
  });

  const [activeTab, setActiveTab] = useState<MainTab>("library");
  const [activeFilter, setActiveFilter] = useState<SourceFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [dynamicAccent, setDynamicAccent] = useState("#38BDF8");
  const [toast, setToast] = useState<string | null>(null);

  // Dual-buffer hero artwork slots so transitions crossfade seamlessly without flashing
  const [heroSlots, setHeroSlots] = useState<[string | null, string | null]>([null, null]);
  const [activeHeroSlot, setActiveHeroSlot] = useState<0 | 1>(0);
  const [heroSlotFailed, setHeroSlotFailed] = useState<[boolean, boolean]>([false, false]);

  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    void Promise.all([
      api.getLibrary(),
      api.getThemeProfile(),
      api.getSystemStatus(),
    ]).then(([lib, prof, sys]) => {
      setGames(lib);
      setTheme(prof);
      setStatus(sys);
    });

    let unlistenStatus: (() => void) | undefined;
    let unlistenStarted: (() => void) | undefined;
    let unlistenExited: (() => void) | undefined;

    void api
      .subscribeEvent<ControllerStatus>("controller-status", (ctrl) => {
        setStatus((prev) => ({ ...prev, controller: ctrl }));
      })
      .then((u) => {
        unlistenStatus = u;
      });

    void api
      .subscribeEvent<GameLifecycleEvent>("game-started", (ev) => {
        setStatus((prev) => ({ ...prev, activeGameId: ev.gameId }));
        showToast(`Launching ${ev.title}`);
      })
      .then((u) => {
        unlistenStarted = u;
      });

    void api
      .subscribeEvent<GameLifecycleEvent>("game-exited", (ev) => {
        setStatus((prev) => ({ ...prev, activeGameId: null }));
        setGames((prev) =>
          prev.map((g) =>
            g.id === ev.gameId ? { ...g, playtimeMinutes: ev.playtimeMinutes } : g
          )
        );
        showToast(`Session saved for ${ev.title}`);
      })
      .then((u) => {
        unlistenExited = u;
      });

    return () => {
      unlistenStatus?.();
      unlistenStarted?.();
      unlistenExited?.();
    };
  }, [showToast]);

  const counts = useMemo(() => {
    const base: Record<SourceFilter, number> = {
      all: games.length,
      favorites: games.filter((g) => g.favorite).length,
      steam: 0,
      epic: 0,
      gog: 0,
      emulator: 0,
      custom: 0,
    };
    for (const g of games) {
      base[g.source] += 1;
    }
    return base;
  }, [games]);

  const visibleGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (activeTab === "favorites" && !g.favorite) return false;
      if (activeFilter !== "all" && activeFilter !== "favorites" && g.source !== activeFilter) {
        return false;
      }
      if (q) {
        const effectiveTitle = (g.customOverrides.title || g.title).toLowerCase();
        return effectiveTitle.includes(q);
      }
      return true;
    });
  }, [games, activeTab, activeFilter, searchQuery]);

  useEffect(() => {
    setSelectedIndex((idx) => {
      if (visibleGames.length === 0) return 0;
      return Math.min(idx, visibleGames.length - 1);
    });
  }, [visibleGames.length]);

  const focusedGame = visibleGames[selectedIndex] ?? null;

  const heroArtUrl = useMemo(() => {
    if (!focusedGame) return null;
    const raw =
      focusedGame.customOverrides.heroImageUrl ||
      focusedGame.heroImageUrl ||
      focusedGame.customOverrides.tileImageUrl ||
      focusedGame.tileImageUrl;
    return resolveArtworkUrl(raw);
  }, [focusedGame]);

  useEffect(() => {
    setHeroSlots((prev) => {
      if (prev[activeHeroSlot] === heroArtUrl) return prev;
      const nextSlot: 0 | 1 = activeHeroSlot === 0 ? 1 : 0;
      const copy: [string | null, string | null] = [...prev] as [string | null, string | null];
      copy[nextSlot] = heroArtUrl;
      setHeroSlotFailed((f) => {
        const fc: [boolean, boolean] = [...f] as [boolean, boolean];
        fc[nextSlot] = false;
        return fc;
      });
      setActiveHeroSlot(nextSlot);
      return copy;
    });
  }, [heroArtUrl, activeHeroSlot]);

  useEffect(() => {
    if (!focusedGame || !theme) return;
    if (theme.accentMode === "custom") {
      setDynamicAccent(theme.customAccentHex);
      return;
    }
    let cancelled = false;
    void extractAccentColor(heroArtUrl, focusedGame.id).then((hex) => {
      if (!cancelled) setDynamicAccent(hex);
    });
    return () => {
      cancelled = true;
    };
  }, [focusedGame, heroArtUrl, theme]);

  const audioEnabled = theme?.enableAudioCues ?? true;

  const handleLaunch = useCallback(
    async (game: GameEntry) => {
      playUiCue("launch", audioEnabled, soundPack, 0);
      try {
        await api.launchGame(game.id);
        showToast(`Starting ${game.customOverrides.title || game.title}...`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [audioEnabled, soundPack, showToast]
  );

  const handleToggleFavorite = useCallback(
    async (game: GameEntry) => {
      playUiCue("favorite", audioEnabled, soundPack, 0);
      const updated = await api.updateGameOverrides({
        gameId: game.id,
        favorite: !game.favorite,
      });
      setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    },
    [audioEnabled, soundPack]
  );

  const handleAction = useCallback(
    (action: string) => {
      if (activeTab === "add" || activeTab === "customize") {
        if (action === "back") {
          playUiCue("back", audioEnabled, soundPack, 0);
          setActiveTab("library");
        }
        return;
      }

      switch (action) {
        case "nav_left":
          if (selectedIndex > 0) {
            playUiCue("move", audioEnabled, soundPack, -0.22);
            setSelectedIndex((i) => Math.max(0, i - 1));
          }
          break;
        case "nav_right":
          if (selectedIndex < visibleGames.length - 1) {
            playUiCue("move", audioEnabled, soundPack, 0.22);
            setSelectedIndex((i) => Math.min(visibleGames.length - 1, i + 1));
          }
          break;
        case "nav_down":
          if (focusedGame && !detailsOpen) {
            playUiCue("confirm", audioEnabled, soundPack, 0);
            setDetailsOpen(true);
          }
          break;
        case "nav_up":
        case "back":
          if (detailsOpen) {
            playUiCue("back", audioEnabled, soundPack, 0);
            setDetailsOpen(false);
          }
          break;
        case "confirm":
          if (focusedGame) void handleLaunch(focusedGame);
          break;
        case "details":
          if (focusedGame) {
            playUiCue(detailsOpen ? "back" : "confirm", audioEnabled, soundPack, 0);
            setDetailsOpen((d) => !d);
          }
          break;
        case "favorite":
          if (focusedGame) void handleToggleFavorite(focusedGame);
          break;
        case "tab_prev": {
          playUiCue("tab", audioEnabled, soundPack, -0.15);
          const available = FILTER_CYCLE.filter(
            (id) => id === "all" || (counts[id] ?? 0) > 0
          );
          const cur = available.indexOf(activeFilter);
          setActiveFilter(available[(cur - 1 + available.length) % available.length] ?? "all");
          setSelectedIndex(0);
          break;
        }
        case "tab_next": {
          playUiCue("tab", audioEnabled, soundPack, 0.15);
          const available = FILTER_CYCLE.filter(
            (id) => id === "all" || (counts[id] ?? 0) > 0
          );
          const cur = available.indexOf(activeFilter);
          setActiveFilter(available[(cur + 1) % available.length] ?? "all");
          setSelectedIndex(0);
          break;
        }
        case "customize":
          playUiCue("tab", audioEnabled, soundPack, 0);
          setActiveTab("customize");
          break;
      }
    },
    [
      activeFilter,
      activeTab,
      audioEnabled,
      counts,
      detailsOpen,
      focusedGame,
      handleLaunch,
      handleToggleFavorite,
      selectedIndex,
      soundPack,
      visibleGames.length,
    ]
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void api
      .subscribeEvent<{ action: string; kind: ControllerKind }>("controller-input", (ev) => {
        setStatus((prev) =>
          prev.controller.kind === ev.kind
            ? prev
            : { ...prev, controller: { ...prev.controller, kind: ev.kind, connected: true } }
        );
        handleAction(ev.action);
      })
      .then((u) => {
        unlisten = u;
      });
    return () => unlisten?.();
  }, [handleAction]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");

      if (e.key === "F11") {
        e.preventDefault();
        void api.toggleFullscreen().then((fs) =>
          setStatus((prev) => ({ ...prev, isFullscreen: fs }))
        );
        return;
      }

      if (inInput) return;

      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          handleAction("nav_left");
          break;
        case "ArrowRight":
          e.preventDefault();
          handleAction("nav_right");
          break;
        case "ArrowDown":
          e.preventDefault();
          handleAction("nav_down");
          break;
        case "ArrowUp":
          e.preventDefault();
          handleAction("nav_up");
          break;
        case "Enter":
          e.preventDefault();
          handleAction("confirm");
          break;
        case "Escape":
          e.preventDefault();
          handleAction("back");
          break;
        case "Tab":
          e.preventDefault();
          handleAction("details");
          break;
        case "f":
        case "F":
          e.preventDefault();
          handleAction("favorite");
          break;
        case "q":
        case "Q":
          e.preventDefault();
          handleAction("tab_prev");
          break;
        case "e":
        case "E":
          e.preventDefault();
          handleAction("tab_next");
          break;
        case "/":
          e.preventDefault();
          setSearchOpen(true);
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAction]);

  const activeAccent =
    theme?.accentMode === "custom" ? theme.customAccentHex : dynamicAccent;

  const cssVars = {
    ["--accent-primary" as string]: activeAccent,
    ["--glass-blur" as string]: `${theme?.glassBlurPx ?? 20}px`,
    ["--scrim-strength" as string]: String(theme?.scrimIntensity ?? 0.78),
  };

  return (
    <div
      className={`vespera-shell ${theme?.reducedMotion ? "reduced-motion" : ""}`}
      style={cssVars}
    >
      {/* Dual-Buffer Crossfading Hero Backdrop */}
      <div className="hero-backdrop-layer" aria-hidden="true">
        <div className="hero-ambient-fallback" />
        {[0, 1].map((slot) => {
          const url = heroSlots[slot];
          const isCurrent = activeHeroSlot === slot;
          if (!url || heroSlotFailed[slot]) return null;
          return (
            <img
              key={`${slot}-${url}`}
              src={url}
              alt=""
              className={`hero-backdrop-img ${isCurrent ? "is-visible" : "is-hidden"}`}
              onError={() =>
                setHeroSlotFailed((prev) => {
                  const next: [boolean, boolean] = [...prev] as [boolean, boolean];
                  next[slot] = true;
                  return next;
                })
              }
            />
          );
        })}
        <div className="hero-ambient-bloom" />
        <div className="hero-scrim" />
      </div>

      <TopHud
        activeTab={activeTab}
        onSelectTab={(tab) => {
          playUiCue("tab", audioEnabled, soundPack, 0);
          setActiveTab(tab);
        }}
        theme={
          theme ?? {
            profileName: "Player 1",
            tileAspect: "square",
            tileScale: 1,
            glassBlurPx: 20,
            glassOpacity: 0.72,
            scrimIntensity: 0.78,
            accentMode: "dynamic",
            customAccentHex: "#38BDF8",
            showClock: true,
            enableAudioCues: true,
            reducedMotion: false,
          }
        }
        status={status}
        scanning={scanning}
        onRescan={async () => {
          setScanning(true);
          try {
            const refreshed = await api.scanLibrary();
            setGames(refreshed);
            playUiCue("confirm", audioEnabled, soundPack, 0);
            showToast(`Library synced (${refreshed.length} titles)`);
          } finally {
            setScanning(false);
          }
        }}
        onToggleFullscreen={async () => {
          const fs = await api.toggleFullscreen();
          setStatus((prev) => ({ ...prev, isFullscreen: fs }));
        }}
        onExit={() => void api.exitApp()}
      />

      <main className="console-stage">
        <FilterStrip
          activeFilter={activeFilter}
          onChangeFilter={(f) => {
            playUiCue("tab", audioEnabled, soundPack, 0);
            setActiveFilter(f);
            setSelectedIndex(0);
          }}
          searchQuery={searchQuery}
          onChangeSearch={(q) => {
            setSearchQuery(q);
            setSelectedIndex(0);
          }}
          searchOpen={searchOpen}
          onToggleSearch={setSearchOpen}
          controllerKind={status.controller.kind}
          counts={counts}
        />

        <div className="stage-spacer" />

        <GameRail
          games={visibleGames}
          selectedIndex={selectedIndex}
          onSelectIndex={(idx) => {
            const dir = idx >= selectedIndex ? 0.2 : -0.2;
            playUiCue("move", audioEnabled, soundPack, dir);
            setSelectedIndex(idx);
          }}
          onLaunch={(g) => void handleLaunch(g)}
          tileAspect={theme?.tileAspect ?? "square"}
          tileScale={theme?.tileScale ?? 1.0}
        />

        <GameHub
          game={focusedGame}
          controllerKind={status.controller.kind}
          detailsOpen={detailsOpen}
          onToggleDetails={(open) => {
            playUiCue(open ? "confirm" : "back", audioEnabled, soundPack, 0);
            setDetailsOpen(open);
          }}
          onLaunch={(g) => void handleLaunch(g)}
          onToggleFavorite={(g) => void handleToggleFavorite(g)}
          onSaveOverrides={async (req) => {
            const updated = await api.updateGameOverrides(req);
            setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
            playUiCue("confirm", audioEnabled, soundPack, 0);
            showToast("Properties saved");
          }}
          onRemoveGame={async (gameId) => {
            await api.removeGame(gameId);
            setGames((prev) => prev.filter((g) => g.id !== gameId));
            setDetailsOpen(false);
            playUiCue("back", audioEnabled, soundPack, 0);
            showToast("Removed from library");
          }}
        />
      </main>

      <footer className="bottom-hints">
        <div className="hint-group">
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="confirm" /> Play
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="details" /> Properties
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="favorite" /> Favorite
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="back" /> Back
          </span>
        </div>
        {status.activeGameId && (
          <div className="active-session-note">
            <span className="pulse-dot" />
            <span>Running</span>
          </div>
        )}
      </footer>

      {toast && (
        <div className="vespera-toast" role="status">
          {toast}
        </div>
      )}

      <AddSourceModal
        open={activeTab === "add"}
        onClose={() => {
          playUiCue("back", audioEnabled, soundPack, 0);
          setActiveTab("library");
        }}
        onAddedCustom={(entry) => {
          setGames((prev) => [...prev.filter((g) => g.id !== entry.id), entry]);
          playUiCue("confirm", audioEnabled, soundPack, 0);
          showToast(`Added ${entry.title}`);
        }}
        onScannedRoms={(entries) => {
          setGames((prev) => {
            const existing = new Set(prev.map((g) => g.id));
            return [...prev, ...entries.filter((e) => !existing.has(e.id))];
          });
          playUiCue("confirm", audioEnabled, soundPack, 0);
          showToast(`Imported ${entries.length} ROMs`);
        }}
      />

      {theme && (
        <ThemeStudioDrawer
          open={activeTab === "customize"}
          theme={theme}
          soundPack={soundPack}
          onChangeSoundPack={(pack) => {
            setSoundPack(pack);
            saveSoundPack(pack);
            playUiCue("confirm", audioEnabled, pack, 0);
          }}
          onChange={(next) => {
            setTheme(next);
            void api.saveThemeProfile(next);
          }}
          onClose={() => {
            playUiCue("back", audioEnabled, soundPack, 0);
            setActiveTab("library");
          }}
        />
      )}
    </div>
  );
}

export default App;
'@

Write-ProjectFile "src/styles.css" @'
:root {
  --bg-canvas: #07090d;
  --accent-primary: #38bdf8;
  --glass-blur: 22px;
  --scrim-strength: 0.78;
  --text-primary: #f6f8fb;
  --text-secondary: rgba(240, 244, 250, 0.68);
  --text-muted: rgba(226, 232, 240, 0.42);
  --hairline: rgba(255, 255, 255, 0.1);
  --font-display: "Outfit", system-ui, sans-serif;
  --font-sans: "Plus Jakarta Sans", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body,
#root {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
  user-select: none;
}

.mono-num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.vespera-shell {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 28px 56px 22px;
  overflow: hidden;
}

/* Dual-layer crossfading hero layer */
.hero-backdrop-layer {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-color: var(--bg-canvas);
}

.hero-ambient-fallback {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 75% 60% at 72% 28%, color-mix(in srgb, var(--accent-primary) 18%, transparent), transparent 65%),
    linear-gradient(145deg, #111622 0%, #07090d 75%);
}

.hero-backdrop-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 22%;
  will-change: opacity, transform;
  transition:
    opacity 540ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 900ms cubic-bezier(0.16, 1, 0.3, 1);
}

.hero-backdrop-img.is-visible {
  opacity: 0.94;
  transform: scale(1);
}

.hero-backdrop-img.is-hidden {
  opacity: 0;
  transform: scale(1.035);
}

.hero-ambient-bloom {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 26% 78%,
    color-mix(in srgb, var(--accent-primary) 14%, transparent),
    transparent 52%
  );
  transition: background 500ms ease;
}

.hero-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      to top,
      rgba(7, 9, 13, 0.97) 6%,
      rgba(7, 9, 13, var(--scrim-strength)) 38%,
      rgba(7, 9, 13, 0.22) 74%,
      rgba(7, 9, 13, 0.45) 100%
    ),
    linear-gradient(
      to right,
      rgba(7, 9, 13, 0.86) 0%,
      rgba(7, 9, 13, 0.32) 48%,
      transparent 80%
    );
}

/* Whisper-thin PS5 + Switch Top HUD */
.top-hud {
  position: relative;
  z-index: 20;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  min-height: 36px;
}

.hud-left {
  display: flex;
  align-items: center;
  gap: 34px;
}

.hud-clock-group {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: rgba(248, 250, 252, 0.88);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.55);
}

.hud-clock {
  font-family: var(--font-display);
  font-weight: 300;
  font-size: 1.05rem;
  letter-spacing: 0.03em;
}

.hud-wifi {
  opacity: 0.72;
}

.hud-nav {
  display: flex;
  align-items: center;
  gap: 24px;
}

.hud-link {
  position: relative;
  border: none;
  background: transparent;
  padding: 4px 2px 7px;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: 1.02rem;
  letter-spacing: 0.02em;
  color: rgba(246, 248, 251, 0.55);
  cursor: pointer;
  transition: color 180ms ease;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}

.hud-link:hover {
  color: rgba(246, 248, 251, 0.88);
}

.hud-link.is-active {
  color: #ffffff;
  font-weight: 500;
}

.hud-link.is-active::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  border-radius: 2px;
  background: #ffffff;
  opacity: 0.9;
}

.hud-center {
  display: flex;
  justify-content: center;
}

.hud-controller-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: rgba(246, 248, 251, 0.75);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}

.hud-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 20px;
}

.hud-utilities {
  display: flex;
  align-items: center;
  gap: 4px;
}

.hud-icon-btn {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: rgba(246, 248, 251, 0.65);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: color 160ms ease, background-color 160ms ease, transform 160ms ease;
}

.hud-icon-btn:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.1);
}

.hud-icon-btn.is-active {
  color: var(--accent-primary);
  background: rgba(255, 255, 255, 0.12);
}

.hud-icon-btn.is-quit:hover {
  color: #fda4af;
  background: rgba(251, 113, 133, 0.14);
}

.hud-user {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.55);
}

.hud-avatar {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #ffffff;
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 0.8rem;
  display: grid;
  place-items: center;
}

.hud-username {
  font-size: 0.88rem;
  font-weight: 500;
  color: rgba(248, 250, 252, 0.92);
}

.spin-icon {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* Main Stage */
.console-stage {
  position: relative;
  z-index: 10;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: 22px;
}

/* PS5-inspired clean source filter row */
.filter-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.filter-rail-group {
  display: flex;
  align-items: center;
  gap: 14px;
}

.filter-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
}

.filter-tab {
  border: 1px solid transparent;
  background: transparent;
  color: rgba(246, 248, 251, 0.54);
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  padding: 5px 13px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 160ms ease, border-color 160ms ease, background-color 160ms ease;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.6);
}

.filter-tab:hover {
  color: rgba(246, 248, 251, 0.92);
}

.filter-tab.is-selected {
  color: #ffffff;
  border-color: rgba(255, 255, 255, 0.45);
  background: rgba(255, 255, 255, 0.08);
}

.search-icon-trigger {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: rgba(246, 248, 251, 0.65);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: color 150ms ease, background-color 150ms ease;
}

.search-icon-trigger:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.1);
}

.search-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  background: rgba(14, 17, 24, 0.72);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: var(--text-secondary);
}

.search-field input {
  background: transparent;
  border: none;
  outline: none;
  color: #ffffff;
  font-family: var(--font-sans);
  font-size: 0.84rem;
  width: 170px;
}

.search-clear {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 0;
}

/* Upper breathing space so hero artwork shines */
.stage-spacer {
  flex: 1;
  min-height: 24px;
}

/* Pure Artwork Rail (Switch Focus Ring + PS5 Scale) */
.game-rail-wrapper {
  --tile-scale: 1;
  margin: 0 -56px;
}

.game-rail {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px 56px;
  overflow-x: auto;
  scrollbar-width: none;
}

.game-rail::-webkit-scrollbar {
  display: none;
}

.game-tile {
  position: relative;
  flex: 0 0 auto;
  padding: 4px;
  border-radius: 20px;
  border: 2.5px solid transparent;
  background: transparent;
  cursor: pointer;
  opacity: 0.76;
  transform: scale(1);
  transition:
    transform 220ms cubic-bezier(0.16, 1, 0.3, 1),
    opacity 200ms ease,
    border-color 200ms ease,
    box-shadow 220ms ease;
}

.game-tile.aspect-square {
  width: calc(164px * var(--tile-scale));
  height: calc(164px * var(--tile-scale));
}

.game-tile.aspect-wide {
  width: calc(242px * var(--tile-scale));
  height: calc(136px * var(--tile-scale));
}

.game-tile.aspect-poster {
  width: calc(138px * var(--tile-scale));
  height: calc(198px * var(--tile-scale));
}

.game-tile:hover {
  opacity: 0.96;
  transform: scale(1.035);
}

@keyframes switchRingPulse {
  0%,
  100% {
    border-color: var(--accent-primary);
    box-shadow:
      0 22px 44px -14px rgba(0, 0, 0, 0.9),
      0 0 0 1px color-mix(in srgb, var(--accent-primary) 25%, transparent);
  }
  50% {
    border-color: color-mix(in srgb, var(--accent-primary) 62%, #ffffff);
    box-shadow:
      0 24px 48px -12px rgba(0, 0, 0, 0.92),
      0 0 26px -4px color-mix(in srgb, var(--accent-primary) 60%, transparent);
  }
}

.game-tile.is-focused {
  opacity: 1;
  transform: scale(1.11);
  margin-inline: 6px;
  animation: switchRingPulse 2.2s ease-in-out infinite;
}

.tile-surface {
  width: 100%;
  height: 100%;
  border-radius: 14px;
  overflow: hidden;
  background: #10141d;
  box-shadow: 0 10px 26px -8px rgba(0, 0, 0, 0.72);
}

.tile-surface img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 22%;
  display: block;
}

.tile-poster-fallback {
  position: relative;
  width: 100%;
  height: 100%;
  padding: 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: left;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
}

.tile-poster-fallback::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, transparent 45%);
  pointer-events: none;
}

.fallback-brand {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.14em;
  color: rgba(246, 248, 251, 0.56);
  text-transform: uppercase;
}

.fallback-title {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 0.96rem;
  line-height: 1.24;
  color: #f8fafc;
}

.rail-empty {
  padding: 28px;
  border-radius: 14px;
  background: rgba(14, 17, 24, 0.65);
  backdrop-filter: blur(18px);
  border: 1px solid var(--hairline);
  color: var(--text-secondary);
}

/* PS5-Style Lower Hub */
.game-hub {
  padding-top: 6px;
}

.hub-main-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  flex-wrap: wrap;
}

.hub-copy {
  min-width: 0;
  flex: 1 1 420px;
}

.hub-eyebrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  margin-bottom: 6px;
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.11em;
  color: rgba(246, 248, 251, 0.62);
}

.eyebrow-anticheat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #fda4af;
}

.hero-title {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(1.75rem, 2.75vw, 2.6rem);
  line-height: 1.12;
  letter-spacing: -0.01em;
  text-wrap: balance;
  color: #ffffff;
  text-shadow: 0 2px 24px rgba(0, 0, 0, 0.7);
}

.hub-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 2px;
}

/* Signature PS5 Alabaster Play Pill + Crisp Translucent Secondaries */
.btn-console-play,
.btn-console-ghost,
.btn-danger-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  height: 44px;
  border-radius: 999px;
  font-family: var(--font-sans);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition:
    transform 180ms cubic-bezier(0.16, 1, 0.3, 1),
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 180ms ease;
}

.btn-console-play {
  padding: 0 22px;
  border: none;
  background: #f4f6fa;
  color: #090b10;
  box-shadow: 0 10px 28px -8px rgba(255, 255, 255, 0.32);
}

.btn-console-play:hover {
  transform: translateY(-1.5px);
  background: #ffffff;
  box-shadow: 0 14px 32px -6px rgba(255, 255, 255, 0.42);
}

.btn-console-ghost {
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(16, 19, 27, 0.56);
  backdrop-filter: blur(18px);
  color: rgba(246, 248, 251, 0.88);
}

.btn-console-ghost:hover,
.btn-console-ghost.is-active {
  border-color: rgba(255, 255, 255, 0.38);
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.btn-console-ghost.is-favorited {
  color: #fcd34d;
  border-color: rgba(252, 211, 77, 0.42);
}

.btn-danger-ghost {
  padding: 0 16px;
  border: 1px solid rgba(251, 113, 133, 0.32);
  background: rgba(251, 113, 133, 0.08);
  color: #fda4af;
}

/* Details Sheet */
.hub-details-sheet {
  margin-top: 16px;
  padding: 20px 24px;
  border-radius: 16px;
  background: rgba(12, 15, 22, 0.84);
  backdrop-filter: blur(var(--glass-blur));
  border: 1px solid var(--hairline);
  max-width: 860px;
}

.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 14px;
}

.sheet-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.1rem;
}

.sheet-sub {
  margin: 4px 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
  word-break: break-all;
}

.sheet-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.sheet-grid label,
.modal-form label,
.studio-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sheet-grid label span,
.modal-form label span,
.studio-field span {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-secondary);
}

input[type="text"],
select {
  height: 38px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(7, 9, 13, 0.72);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 0.86rem;
  outline: none;
}

input[type="text"]:focus,
select:focus {
  border-color: var(--accent-primary);
}

.sheet-footer {
  grid-column: 1 / -1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 6px;
}

/* Controller Glyphs */
.glyph-cap {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 600;
  line-height: 1;
}

.btn-console-play .glyph-cap {
  background: rgba(9, 11, 16, 0.12);
  color: #090b10;
}

.glyph-shoulder {
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.1);
  color: rgba(246, 248, 251, 0.78);
}

.glyph-wide {
  border-radius: 5px;
  padding: 0 6px;
}

/* Bottom Footer Hints */
.bottom-hints {
  position: relative;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 14px;
  font-size: 0.76rem;
  letter-spacing: 0.04em;
  color: rgba(246, 248, 251, 0.56);
}

.hint-group {
  display: flex;
  align-items: center;
  gap: 22px;
}

.hint-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.active-session-note {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--accent-primary);
  font-weight: 600;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--accent-primary);
  box-shadow: 0 0 10px var(--accent-primary);
}

/* Modals & Studio Drawer */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(5, 7, 10, 0.72);
  backdrop-filter: blur(10px);
  display: grid;
  place-items: center;
  padding: 24px;
}

.modal-panel {
  width: 100%;
  max-width: 600px;
  padding: 24px 28px;
  border-radius: 18px;
  background: rgba(13, 16, 23, 0.94);
  backdrop-filter: blur(var(--glass-blur));
  border: 1px solid var(--hairline);
}

.modal-header,
.studio-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 18px;
}

.modal-header h2,
.studio-header h2 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.24rem;
}

.studio-segmented {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: rgba(7, 9, 13, 0.75);
  border: 1px solid var(--hairline);
}

.studio-segmented button {
  height: 34px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: 0.8rem;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.studio-segmented button.is-selected {
  background: #f4f6fa;
  color: #090b10;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 6px;
}

.modal-error {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(251, 113, 133, 0.14);
  border: 1px solid rgba(251, 113, 133, 0.35);
  color: #fda4af;
  font-size: 0.84rem;
  margin-bottom: 12px;
}

.studio-drawer {
  position: fixed;
  top: 76px;
  right: 36px;
  bottom: 58px;
  width: 350px;
  z-index: 45;
  padding: 22px;
  border-radius: 18px;
  background: rgba(13, 16, 23, 0.92);
  backdrop-filter: blur(var(--glass-blur));
  border: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

.studio-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.studio-slider {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.slider-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

input[type="range"] {
  accent-color: #f4f6fa;
}

.swatch-row {
  display: flex;
  gap: 10px;
  padding-top: 6px;
}

.swatch-btn {
  width: 26px;
  height: 26px;
  border-radius: 999px;
  border: 2px solid transparent;
  cursor: pointer;
}

.swatch-btn.is-selected {
  border-color: #ffffff;
  transform: scale(1.1);
}

.studio-toggles {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--hairline);
}

.toggle-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.toggle-row input {
  accent-color: #f4f6fa;
  width: 16px;
  height: 16px;
}

.vespera-toast {
  position: fixed;
  top: 76px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 60;
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(13, 16, 23, 0.9);
  backdrop-filter: blur(18px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  font-size: 0.84rem;
  font-weight: 500;
}

.reduced-motion * {
  animation: none !important;
  transition-duration: 0.01ms !important;
}
'@

Write-Host "`nUI + Sound Overhaul applied! Now run: npm run build  (or npm run dev to preview)" -ForegroundColor Green