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