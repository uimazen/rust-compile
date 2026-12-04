import { X } from "lucide-react";
import type { AccentMode, ThemeProfile, TileAspect } from "../types";

interface ThemeStudioDrawerProps {
  open: boolean;
  theme: ThemeProfile;
  onChange: (next: ThemeProfile) => void;
  onClose: () => void;
}

const ACCENT_SWATCHES = ["#38BDF8", "#F59E0B", "#A78BFA", "#34D399", "#FB7185", "#60A5FA"];

export function ThemeStudioDrawer({
  open,
  theme,
  onChange,
  onClose,
}: ThemeStudioDrawerProps) {
  if (!open) return null;

  const update = <K extends keyof ThemeProfile>(key: K, value: ThemeProfile[K]) => {
    onChange({ ...theme, [key]: value });
  };

  return (
    <aside className="studio-drawer" aria-label="Theme & Personalization Studio">
      <div className="studio-header">
        <div>
          <h2>Theme Studio</h2>
          <p className="sheet-sub">Live console layout, glass & accent tuning</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close studio">
          <X size={16} />
        </button>
      </div>

      <div className="studio-body">
        <label className="studio-field">
          <span>Player Profile Label</span>
          <input
            type="text"
            value={theme.profileName}
            maxLength={24}
            onChange={(e) => update("profileName", e.target.value || "Player 1")}
          />
        </label>

        <div className="studio-field">
          <span>Tile Geometry</span>
          <div className="studio-Segmented">
            {(["square", "wide", "poster"] as TileAspect[]).map((aspect) => (
              <button
                key={aspect}
                type="button"
                className={theme.tileAspect === aspect ? "is-selected" : ""}
                onClick={() => update("tileAspect", aspect)}
              >
                {aspect === "square" ? "1:1 Switch" : aspect === "wide" ? "16:9 Wide" : "3:4 Cover"}
              </button>
            ))}
          </div>
        </div>

        <label className="studio-slider">
          <div className="slider-head">
            <span>Rail Tile Scale</span>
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
            <span>Frosted Glass Blur</span>
            <span className="mono-num">{theme.glassBlurPx}px</span>
          </div>
          <input
            type="range"
            min="4"
            max="36"
            step="2"
            value={theme.glassBlurPx}
            onChange={(e) => update("glassBlurPx", Number(e.target.value))}
          />
        </label>

        <label className="studio-slider">
          <div className="slider-head">
            <span>Hero Contrast Scrim</span>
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
          <span>Accent Color Strategy</span>
          <div className="studio-Segmented">
            {(["dynamic", "custom"] as AccentMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={theme.accentMode === mode ? "is-selected" : ""}
                onClick={() => update("accentMode", mode)}
              >
                {mode === "dynamic" ? "Adaptive From Art" : "Fixed Palette"}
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
            <span>Show Top HUD Clock</span>
            <input
              type="checkbox"
              checked={theme.showClock}
              onChange={(e) => update("showClock", e.target.checked)}
            />
          </label>
          <label className="toggle-row">
            <span>Spatial UI Sound Cues</span>
            <input
              type="checkbox"
              checked={theme.enableAudioCues}
              onChange={(e) => update("enableAudioCues", e.target.checked)}
            />
          </label>
          <label className="toggle-row">
            <span>Reduced Motion Transitions</span>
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