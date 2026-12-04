import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import type { GameEntry } from "../types";
import { resolveArtworkUrl } from "../utils/tauriBridge";

interface PropertiesPanelProps {
  open: boolean;
  game: GameEntry | null;
  onClose: () => void;
  onSave: (req: {
    gameId: string;
    title?: string;
    heroImageUrl?: string;
    tileImageUrl?: string;
    launchArgs?: string;
  }) => Promise<void>;
  onRemove: (gameId: string) => Promise<void>;
}

export function PropertiesPanel({ open, game, onClose, onSave, onRemove }: PropertiesPanelProps) {
  const [titleInput, setTitleInput] = useState("");
  const [heroInput, setHeroInput] = useState("");
  const [tileInput, setTileInput] = useState("");
  const [argsInput, setArgsInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!game || !open) return;
    setTitleInput(game.customOverrides.title ?? "");
    setHeroInput(game.customOverrides.heroImageUrl ?? "");
    setTileInput(game.customOverrides.tileImageUrl ?? "");
    setArgsInput(game.customOverrides.launchArgs ?? game.launchArgs ?? "");
  }, [game, open]);

  if (!open || !game) return null;

  const displayTitle = game.customOverrides.title || game.title;
  const bannerRaw =
    game.customOverrides.heroImageUrl ||
    game.heroImageUrl ||
    game.customOverrides.tileImageUrl ||
    game.tileImageUrl;
  const banner = resolveArtworkUrl(bannerRaw);
  const removable = game.source === "custom" || game.source === "emulator";

  return (
    <div
      className="sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="side-panel props-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Game properties"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <div
          className="panel-banner"
          style={banner ? { backgroundImage: `url(${JSON.stringify(banner)})` } : undefined}
        >
          <div className="panel-banner-scrim" />
          <button type="button" className="hud-icon-btn panel-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
          <div className="panel-banner-copy">
            <span className="panel-eyebrow">Properties</span>
            <h2>{displayTitle}</h2>
            <p className="panel-path">{game.executablePath || game.appIdOrUri}</p>
          </div>
        </div>

        <form
          className="panel-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave({
                gameId: game.id,
                title: titleInput,
                heroImageUrl: heroInput,
                tileImageUrl: tileInput,
                launchArgs: argsInput,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="panel-fields">
            <label className="field">
              <span>Custom title</span>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder={game.title}
                autoFocus
              />
            </label>

            <label className="field">
              <span>Launch arguments</span>
              <input
                type="text"
                value={argsInput}
                onChange={(e) => setArgsInput(e.target.value)}
                placeholder="-fullscreen -skipintro"
              />
            </label>

            <label className="field">
              <span>Backdrop image</span>
              <input
                type="text"
                value={heroInput}
                onChange={(e) => setHeroInput(e.target.value)}
                placeholder="C:\Art\hero.jpg or https://..."
              />
            </label>

            <label className="field">
              <span>Cover image</span>
              <input
                type="text"
                value={tileInput}
                onChange={(e) => setTileInput(e.target.value)}
                placeholder="C:\Art\cover.jpg or https://..."
              />
            </label>
          </div>

          <div className="panel-footer">
            <button type="button" className="btn-danger-ghost" onClick={() => void onRemove(game.id)}>
              <Trash2 size={16} />
              <span>{removable ? "Delete entry" : "Hide from library"}</span>
            </button>
            <button type="submit" className="btn-console-play" disabled={saving}>
              <span>{saving ? "Saving..." : "Save changes"}</span>
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
