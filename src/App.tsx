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