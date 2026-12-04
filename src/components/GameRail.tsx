import { useEffect, useMemo, useRef, useState } from "react";
import { Gamepad2, Plus, Star } from "lucide-react";
import type { GameEntry, TileAspect } from "../types";
import { resolveArtworkUrl } from "../utils/tauriBridge";

interface GameRailProps {
  games: GameEntry[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onLaunch: (game: GameEntry) => void;
  tileAspect: TileAspect;
  tileScale: number;
  activeGameId: string | null;
  loading: boolean;
  onAddGames: () => void;
}

function sourceLabel(source: GameEntry["source"]): string {
  switch (source) {
    case "steam":
      return "Steam";
    case "epic":
      return "Epic Games";
    case "gog":
      return "GOG Galaxy";
    case "emulator":
      return "Retro";
    case "custom":
      return "PC";
  }
}

function hashString(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function monogram(title: string): string {
  const words = title
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function TileFallback({ game, title }: { game: GameEntry; title: string }) {
  const hue = hashString(game.id) % 360;
  const style = {
    background: [
      `radial-gradient(120% 90% at 18% 0%, hsl(${hue} 62% 38% / 0.85), transparent 62%)`,
      `radial-gradient(90% 80% at 100% 100%, hsl(${(hue + 48) % 360} 60% 30% / 0.7), transparent 60%)`,
      `linear-gradient(160deg, hsl(${hue} 38% 15%), hsl(${(hue + 30) % 360} 42% 7%))`,
    ].join(", "),
  };

  return (
    <div className="tile-fallback" style={style}>
      <span className="fallback-mark" aria-hidden="true">
        {monogram(title)}
      </span>
      <span className="fallback-brand">{game.emulatorName || sourceLabel(game.source)}</span>
      <span className="fallback-title">{title}</span>
    </div>
  );
}

interface TileCardProps {
  game: GameEntry;
  isSelected: boolean;
  isRunning: boolean;
  tileAspect: TileAspect;
  onSelect: () => void;
  onLaunch: () => void;
}

function TileCard({ game, isSelected, isRunning, tileAspect, onSelect, onLaunch }: TileCardProps) {
  const effectiveTitle = game.customOverrides.title || game.title;

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (game.customOverrides.tileImageUrl) list.push(game.customOverrides.tileImageUrl);

    if (game.source === "steam" && game.appIdOrUri) {
      const base = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appIdOrUri}`;
      if (tileAspect === "wide") {
        if (game.tileImageUrl) list.push(game.tileImageUrl);
        list.push(`${base}/header.jpg`);
      } else {
        list.push(`${base}/library_600x900_2x.jpg`, `${base}/library_600x900.jpg`);
        if (game.tileImageUrl) list.push(game.tileImageUrl);
        list.push(`${base}/header.jpg`);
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
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCandidateIdx(0);
  }, [game.id, tileAspect, game.customOverrides.tileImageUrl]);

  const activeUrl = candidates[candidateIdx] ?? null;

  useEffect(() => {
    setLoaded(false);
  }, [activeUrl]);

  return (
    <button
      type="button"
      className={`game-tile ${isSelected ? "is-focused" : ""}`}
      onClick={() => (isSelected ? onLaunch() : onSelect())}
      onDoubleClick={onLaunch}
      aria-label={effectiveTitle}
      aria-current={isSelected ? "true" : undefined}
    >
      {isSelected && activeUrl && loaded && (
        <div
          className="tile-ambient"
          style={{ backgroundImage: `url(${JSON.stringify(activeUrl)})` }}
          aria-hidden="true"
        />
      )}

      <div className="tile-surface">
        {activeUrl ? (
          <>
            <img
              src={activeUrl}
              alt=""
              loading="lazy"
              draggable={false}
              className={loaded ? "is-loaded" : ""}
              onLoad={() => setLoaded(true)}
              onError={() => setCandidateIdx((i) => i + 1)}
            />
            {!loaded && <div className="tile-skeleton" />}
          </>
        ) : (
          <TileFallback game={game} title={effectiveTitle} />
        )}

        <div className="tile-sheen" />
        {game.favorite && (
          <span className="tile-badge tile-badge-fav" aria-hidden="true">
            <Star size={12} fill="currentColor" />
          </span>
        )}
        {isRunning && (
          <span className="tile-badge tile-badge-live">
            <span className="pulse-dot" />
            Playing
          </span>
        )}
      </div>

      <span className="tile-ring" aria-hidden="true" />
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
  activeGameId,
  loading,
  onAddGames,
}: GameRailProps) {
  const lastWheelAt = useRef(0);

  const wrapperStyle = {
    ["--tile-scale" as string]: String(tileScale),
    ["--idx" as string]: String(loading ? 0 : selectedIndex),
  };

  if (loading) {
    return (
      <section
        className={`game-rail-wrapper aspect-${tileAspect}`}
        style={wrapperStyle}
        aria-label="Loading library"
        aria-busy="true"
      >
        <div className="game-rail">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className={`game-tile is-skeleton ${i === 0 ? "is-focused" : ""}`}>
              <div className="tile-surface">
                <div className="tile-skeleton" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (games.length === 0) {
    return (
      <section className="rail-empty-wrapper" aria-label="Empty library">
        <div className="rail-empty">
          <span className="rail-empty-icon">
            <Gamepad2 size={26} />
          </span>
          <div className="rail-empty-copy">
            <h3>Nothing here yet</h3>
            <p>No titles match this view. Rescan your launchers or add an executable or ROM folder.</p>
          </div>
          <button type="button" className="btn-console-play" onClick={onAddGames}>
            <Plus size={17} />
            <span>Add games</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`game-rail-wrapper aspect-${tileAspect}`}
      aria-label="Game library"
      style={wrapperStyle}
      onWheel={(e) => {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (Math.abs(delta) < 4) return;
        const now = performance.now();
        if (now - lastWheelAt.current < 110) return;
        lastWheelAt.current = now;
        if (delta > 0 && selectedIndex < games.length - 1) onSelectIndex(selectedIndex + 1);
        else if (delta < 0 && selectedIndex > 0) onSelectIndex(selectedIndex - 1);
      }}
    >
      <div className="game-rail">
        {games.map((game, idx) => (
          <TileCard
            key={game.id}
            game={game}
            isSelected={idx === selectedIndex}
            isRunning={game.id === activeGameId}
            tileAspect={tileAspect}
            onSelect={() => onSelectIndex(idx)}
            onLaunch={() => onLaunch(game)}
          />
        ))}
      </div>
    </section>
  );
}
