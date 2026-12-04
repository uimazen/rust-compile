import { useEffect, useRef, useState } from "react";
import { Gamepad2, ShieldAlert, Star } from "lucide-react";
import type { GameEntry, TileAspect } from "../types";
import { resolveArtworkUrl } from "../utils/tauriBridge";

interface GameRailProps {
  games: GameEntry[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onLaunch: (game: GameEntry) => void;
  tileAspect: TileAspect;
  tileScale: number;
  profileInitial: string;
}

function sourceLabel(source: GameEntry["source"]): string {
  switch (source) {
    case "steam":
      return "STEAM";
    case "epic":
      return "EPIC";
    case "gog":
      return "GOG";
    case "emulator":
      return "RETRO";
    case "custom":
      return "EXE";
  }
}

interface TileCardProps {
  game: GameEntry;
  isSelected: boolean;
  tileAspect: TileAspect;
  profileInitial: string;
  onSelect: () => void;
  onLaunch: () => void;
}

function TileCard({
  game,
  isSelected,
  tileAspect,
  profileInitial,
  onSelect,
  onLaunch,
}: TileCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const effectiveTitle = game.customOverrides.title || game.title;
  const artCandidate =
    game.customOverrides.tileImageUrl ||
    game.tileImageUrl ||
    game.customOverrides.heroImageUrl ||
    game.heroImageUrl;
  const artUrl = resolveArtworkUrl(artCandidate);

  useEffect(() => {
    setImgFailed(false);
  }, [artUrl]);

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
      <div className="tile-inner">
        {artUrl && !imgFailed ? (
          <img
            src={artUrl}
            alt={effectiveTitle}
            loading="lazy"
            onError={() => setImgFailed(true)}
            draggable={false}
          />
        ) : (
          <div className="tile-fallback">
            <span className="tile-fallback-source">{sourceLabel(game.source)}</span>
            <span className="tile-fallback-title">{effectiveTitle}</span>
          </div>
        )}

        {isSelected && (
          <div className="tile-active-badge" aria-hidden="true">
            <span className="badge-avatar">{profileInitial}</span>
            <Gamepad2 size={12} />
          </div>
        )}

        <div className="tile-corner-markers">
          {game.favorite && (
            <span className="marker-fav" title="Favorite">
              <Star size={11} fill="currentColor" />
            </span>
          )}
          {game.hasAntiCheat && (
            <span className="marker-ac" title={`Protected by ${game.antiCheatProvider ?? "Anti-Cheat"}`}>
              <ShieldAlert size={11} />
            </span>
          )}
        </div>

        <div className="tile-bottom-fade">
          <span className="tile-source-tag">{sourceLabel(game.source)}</span>
        </div>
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
  profileInitial,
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
        <p>No titles match this filter yet. Press <strong>+</strong> above to add custom EXEs or ROM folders.</p>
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
            profileInitial={profileInitial}
            onSelect={() => onSelectIndex(idx)}
            onLaunch={() => onLaunch(game)}
          />
        ))}
      </div>
    </section>
  );
}