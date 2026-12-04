import { Clock, Ellipsis, HardDrive, History, Play, ShieldAlert, Star } from "lucide-react";
import type { ControllerKind, GameEntry } from "../types";
import { ControllerGlyph } from "./ControllerGlyphs";

interface GameHubProps {
  game: GameEntry | null;
  controllerKind: ControllerKind;
  isRunning: boolean;
  onLaunch: (game: GameEntry) => void;
  onToggleFavorite: (game: GameEntry) => void;
  onOpenProperties: () => void;
}

const SOURCE_NAMES: Record<GameEntry["source"], string> = {
  steam: "Steam",
  epic: "Epic Games",
  gog: "GOG Galaxy",
  emulator: "Retro",
  custom: "PC",
};

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb >= 100 ? Math.round(gb) : gb.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

function formatPlaytime(minutes: number): string {
  if (minutes <= 0) return "Not played yet";
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return `${hours >= 100 ? Math.round(hours) : hours.toFixed(1)} hrs`;
}

function formatLastPlayed(epoch: number | null): string | null {
  if (!epoch) return null;
  const diffDays = Math.floor((Date.now() / 1000 - epoch) / 86400);
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 14) return `${diffDays} days ago`;
  if (diffDays < 60) return `${Math.round(diffDays / 7)} weeks ago`;
  return `${Math.round(diffDays / 30)} months ago`;
}

function cleanSubtitle(game: GameEntry): string | null {
  if (!game.subtitle) return null;
  const skip = new Set([
    "steam",
    "epic",
    "epic games",
    "gog",
    "gog galaxy",
    "custom executable",
    "custom",
  ]);
  const parts = game.subtitle
    .split("\u00B7")
    .map((p) => p.trim())
    .filter((p) => p && !skip.has(p.toLowerCase()));
  return parts.length ? parts.join(" \u00B7 ") : null;
}

export function GameHub({
  game,
  controllerKind,
  isRunning,
  onLaunch,
  onToggleFavorite,
  onOpenProperties,
}: GameHubProps) {
  if (!game) return null;

  const displayTitle = game.customOverrides.title || game.title;
  const sourceText =
    game.source === "emulator" && game.emulatorName
      ? game.emulatorName
      : SOURCE_NAMES[game.source];
  const subtitle = cleanSubtitle(game);
  const size = formatBytes(game.sizeBytes);
  const lastPlayed = formatLastPlayed(game.lastPlayedAt);

  return (
    <section className="game-hub" aria-live="polite">
      <div key={game.id} className="hub-content">
        <div className="hub-eyebrow">
          <span className={`source-badge source-${game.source}`}>
            <span className="source-dot" />
            {sourceText}
          </span>
          {subtitle && <span className="hub-sub">{subtitle}</span>}
        </div>

        <h1 className={`hero-title ${displayTitle.length > 26 ? "is-long" : ""}`}>{displayTitle}</h1>

        <div className="hub-stats">
          <div className="stat-chip">
            <Clock size={18} />
            <div>
              <span className="stat-label">Play time</span>
              <span className="stat-value mono-num">{formatPlaytime(game.playtimeMinutes)}</span>
            </div>
          </div>
          {lastPlayed && (
            <div className="stat-chip">
              <History size={18} />
              <div>
                <span className="stat-label">Last played</span>
                <span className="stat-value">{lastPlayed}</span>
              </div>
            </div>
          )}
          {size && (
            <div className="stat-chip">
              <HardDrive size={18} />
              <div>
                <span className="stat-label">Size</span>
                <span className="stat-value mono-num">{size}</span>
              </div>
            </div>
          )}
          {game.hasAntiCheat && (
            <div className="stat-chip is-warn">
              <ShieldAlert size={18} />
              <div>
                <span className="stat-label">Anti-cheat</span>
                <span className="stat-value">{game.antiCheatProvider || "Protected"}</span>
              </div>
            </div>
          )}
        </div>

        <div className="hub-actions">
          <button type="button" className="btn-console-play" onClick={() => onLaunch(game)}>
            <Play size={18} fill="currentColor" />
            <span>{isRunning ? "Playing" : "Play"}</span>
            <ControllerGlyph kind={controllerKind} button="confirm" />
          </button>

          <button
            type="button"
            className={`btn-console-round ${game.favorite ? "is-favorited" : ""}`}
            onClick={() => onToggleFavorite(game)}
            title="Toggle favorite"
            aria-label="Toggle favorite"
            aria-pressed={game.favorite}
          >
            <Star size={19} fill={game.favorite ? "currentColor" : "none"} />
          </button>

          <button
            type="button"
            className="btn-console-round"
            onClick={onOpenProperties}
            title="Properties & artwork"
            aria-label="Properties & artwork"
          >
            <Ellipsis size={21} />
          </button>
        </div>
      </div>
    </section>
  );
}
