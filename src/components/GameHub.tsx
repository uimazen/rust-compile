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