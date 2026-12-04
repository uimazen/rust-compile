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