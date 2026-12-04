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
    <div
      className="sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="side-panel studio-panel" aria-label="Appearance & sound">
        <div className="panel-head">
          <div>
            <span className="panel-eyebrow">Settings</span>
            <h2>Appearance &amp; Sound</h2>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        <div className="studio-body">
          <section className="studio-section">
            <h3>Profile</h3>
            <label className="field">
              <span>Player name</span>
              <input
                type="text"
                value={theme.profileName}
                maxLength={24}
                onChange={(e) => update("profileName", e.target.value || "Player 1")}
              />
            </label>
          </section>

          <section className="studio-section">
            <h3>Library</h3>
            <div className="field">
              <span>Tile shape</span>
              <div className="segmented">
                {(["square", "wide", "poster"] as TileAspect[]).map((aspect) => (
                  <button
                    key={aspect}
                    type="button"
                    className={theme.tileAspect === aspect ? "is-selected" : ""}
                    onClick={() => update("tileAspect", aspect)}
                  >
                    {aspect === "square" ? "Square" : aspect === "wide" ? "Wide" : "Cover"}
                  </button>
                ))}
              </div>
            </div>

            <label className="slider-field">
              <div className="slider-head">
                <span>Tile size</span>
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
          </section>

          <section className="studio-section">
            <h3>Look</h3>
            <div className="field">
              <span>Accent color</span>
              <div className="segmented">
                {(["dynamic", "custom"] as AccentMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={theme.accentMode === mode ? "is-selected" : ""}
                    onClick={() => update("accentMode", mode)}
                  >
                    {mode === "dynamic" ? "From artwork" : "Custom"}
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

            <label className="slider-field">
              <div className="slider-head">
                <span>Backdrop dimming</span>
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

            <label className="slider-field">
              <div className="slider-head">
                <span>Glass blur</span>
                <span className="mono-num">{Math.round(theme.glassBlurPx)}px</span>
              </div>
              <input
                type="range"
                min="8"
                max="40"
                step="2"
                value={theme.glassBlurPx}
                onChange={(e) => update("glassBlurPx", Number(e.target.value))}
              />
            </label>

            <label className="slider-field">
              <div className="slider-head">
                <span>Glass opacity</span>
                <span className="mono-num">{Math.round(theme.glassOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.45"
                max="0.95"
                step="0.05"
                value={theme.glassOpacity}
                onChange={(e) => update("glassOpacity", Number(e.target.value))}
              />
            </label>
          </section>

          <section className="studio-section">
            <h3>Sound</h3>
            <div className="field">
              <span>Interface sound kit</span>
              <div className="segmented">
                {(
                  [
                    { id: "ps5", label: "Warm" },
                    { id: "switch", label: "Wood" },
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
          </section>

          <section className="studio-section">
            <h3>Behavior</h3>
            <label className="toggle-row">
              <span>Show clock</span>
              <input
                type="checkbox"
                checked={theme.showClock}
                onChange={(e) => update("showClock", e.target.checked)}
              />
            </label>
            <label className="toggle-row">
              <span>Interface sounds</span>
              <input
                type="checkbox"
                checked={theme.enableAudioCues}
                onChange={(e) => update("enableAudioCues", e.target.checked)}
              />
            </label>
            <label className="toggle-row">
              <span>Reduced motion</span>
              <input
                type="checkbox"
                checked={theme.reducedMotion}
                onChange={(e) => update("reducedMotion", e.target.checked)}
              />
            </label>
          </section>
        </div>
      </aside>
    </div>
  );
}
