import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddSourceModal } from "./components/AddSourceModal";
import { ControllerGlyph } from "./components/ControllerGlyphs";
import { FilterStrip } from "./components/FilterStrip";
import { GameHub } from "./components/GameHub";
import { GameRail } from "./components/GameRail";
import { HeroBackdrop } from "./components/HeroBackdrop";
import { PropertiesPanel } from "./components/PropertiesPanel";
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

const FALLBACK_THEME: ThemeProfile = {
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
};

const CURSOR_IDLE_MS = 3200;

export function App() {
  const [games, setGames] = useState<GameEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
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
  const [cursorHidden, setCursorHidden] = useState(false);

  const toastTimer = useRef<number | null>(null);
  const cursorTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    void Promise.all([api.getLibrary(), api.getThemeProfile(), api.getSystemStatus()])
      .then(([lib, prof, sys]) => {
        setGames(lib);
        setTheme(prof);
        setStatus(sys);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoaded(true));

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
          prev.map((g) => (g.id === ev.gameId ? { ...g, playtimeMinutes: ev.playtimeMinutes } : g))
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

  // Console behavior: hide the mouse pointer when it goes idle or a pad/keyboard is used.
  useEffect(() => {
    const wake = () => {
      setCursorHidden(false);
      if (cursorTimer.current) window.clearTimeout(cursorTimer.current);
      cursorTimer.current = window.setTimeout(() => setCursorHidden(true), CURSOR_IDLE_MS);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("mousedown", wake);
    return () => {
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("mousedown", wake);
      if (cursorTimer.current) window.clearTimeout(cursorTimer.current);
    };
  }, []);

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

  const openDetails = useCallback(() => {
    if (!focusedGame) return;
    playUiCue("confirm", audioEnabled, soundPack, 0);
    setDetailsOpen(true);
  }, [audioEnabled, focusedGame, soundPack]);

  const closeDetails = useCallback(() => {
    playUiCue("back", audioEnabled, soundPack, 0);
    setDetailsOpen(false);
  }, [audioEnabled, soundPack]);

  const handleAction = useCallback(
    (action: string) => {
      if (action.startsWith("nav_") || action === "confirm") setCursorHidden(true);

      if (activeTab === "add" || activeTab === "customize") {
        if (action === "back") {
          playUiCue("back", audioEnabled, soundPack, 0);
          setActiveTab("library");
        }
        return;
      }

      // While the properties panel is up, only closing actions apply.
      if (detailsOpen) {
        if (action === "back" || action === "nav_up" || action === "details") closeDetails();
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
        case "details":
          openDetails();
          break;
        case "confirm":
          if (focusedGame) void handleLaunch(focusedGame);
          break;
        case "favorite":
          if (focusedGame) void handleToggleFavorite(focusedGame);
          break;
        case "tab_prev":
        case "tab_next": {
          const dir = action === "tab_prev" ? -1 : 1;
          playUiCue("tab", audioEnabled, soundPack, dir * 0.15);
          const available = FILTER_CYCLE.filter((id) => id === "all" || (counts[id] ?? 0) > 0);
          const cur = Math.max(0, available.indexOf(activeFilter));
          setActiveFilter(available[(cur + dir + available.length) % available.length] ?? "all");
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
      closeDetails,
      counts,
      detailsOpen,
      focusedGame,
      handleLaunch,
      handleToggleFavorite,
      openDetails,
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
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      if (e.key === "F11") {
        e.preventDefault();
        void api.toggleFullscreen().then((fs) => setStatus((prev) => ({ ...prev, isFullscreen: fs })));
        return;
      }

      if (inInput) return;

      const keyMap: Record<string, string> = {
        ArrowLeft: "nav_left",
        ArrowRight: "nav_right",
        ArrowDown: "nav_down",
        ArrowUp: "nav_up",
        Enter: "confirm",
        Escape: "back",
        Tab: "details",
        f: "favorite",
        F: "favorite",
        q: "tab_prev",
        Q: "tab_prev",
        e: "tab_next",
        E: "tab_next",
      };

      if (e.key === "/") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }

      const action = keyMap[e.key];
      if (action) {
        e.preventDefault();
        setCursorHidden(true);
        handleAction(action);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAction]);

  const activeAccent = theme?.accentMode === "custom" ? theme.customAccentHex : dynamicAccent;
  const activeGame = status.activeGameId
    ? (games.find((g) => g.id === status.activeGameId) ?? null)
    : null;
  const currentTheme = theme ?? FALLBACK_THEME;

  const cssVars = {
    ["--accent-primary" as string]: activeAccent,
    ["--glass-blur" as string]: `${currentTheme.glassBlurPx}px`,
    ["--glass-alpha" as string]: String(currentTheme.glassOpacity),
    ["--scrim-strength" as string]: String(currentTheme.scrimIntensity),
  };

  const shellClass = [
    "vespera-shell",
    currentTheme.reducedMotion ? "reduced-motion" : "",
    cursorHidden ? "is-cursor-hidden" : "",
    loaded ? "is-ready" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={shellClass} style={cssVars}>
      <HeroBackdrop url={heroArtUrl} />

      <TopHud
        activeTab={activeTab}
        onSelectTab={(tab) => {
          playUiCue("tab", audioEnabled, soundPack, 0);
          setActiveTab(tab);
        }}
        theme={currentTheme}
        status={status}
        scanning={scanning}
        onRescan={async () => {
          setScanning(true);
          try {
            const refreshed = await api.scanLibrary();
            setGames(refreshed);
            playUiCue("confirm", audioEnabled, soundPack, 0);
            showToast(`Library synced (${refreshed.length} titles)`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : String(err));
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

      <div className="hero-stage">
        <GameHub
          game={focusedGame}
          controllerKind={status.controller.kind}
          isRunning={focusedGame !== null && focusedGame.id === status.activeGameId}
          onLaunch={(g) => void handleLaunch(g)}
          onToggleFavorite={(g) => void handleToggleFavorite(g)}
          onOpenProperties={openDetails}
        />
      </div>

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

      <GameRail
        games={visibleGames}
        selectedIndex={selectedIndex}
        onSelectIndex={(idx) => {
          const dir = idx >= selectedIndex ? 0.2 : -0.2;
          playUiCue("move", audioEnabled, soundPack, dir);
          setSelectedIndex(idx);
        }}
        onLaunch={(g) => void handleLaunch(g)}
        tileAspect={currentTheme.tileAspect}
        tileScale={currentTheme.tileScale}
        activeGameId={status.activeGameId}
        loading={!loaded}
        onAddGames={() => setActiveTab("add")}
      />

      <footer className="bottom-bar">
        <div className="hint-pill">
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="confirm" /> Play
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="details" /> Options
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="favorite" /> Favorite
          </span>
          <span className="hint-item">
            <ControllerGlyph kind={status.controller.kind} button="back" /> Back
          </span>
        </div>

        <div className="bottom-right">
          {activeGame && (
            <div className="active-session-note">
              <span className="pulse-dot" />
              <span>Now playing {activeGame.customOverrides.title || activeGame.title}</span>
            </div>
          )}
          {visibleGames.length > 0 && (
            <div className="position-readout mono-num" aria-label="Position in library">
              <span className="position-current">{String(selectedIndex + 1).padStart(2, "0")}</span>
              <span className="position-total"> / {String(visibleGames.length).padStart(2, "0")}</span>
            </div>
          )}
        </div>
      </footer>

      {toast && (
        <div key={toast} className="vespera-toast" role="status">
          <span className="toast-dot" />
          {toast}
        </div>
      )}

      <PropertiesPanel
        open={detailsOpen}
        game={focusedGame}
        onClose={closeDetails}
        onSave={async (req) => {
          const updated = await api.updateGameOverrides(req);
          setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
          playUiCue("confirm", audioEnabled, soundPack, 0);
          showToast("Properties saved");
        }}
        onRemove={async (gameId) => {
          await api.removeGame(gameId);
          setGames((prev) => prev.filter((g) => g.id !== gameId));
          setDetailsOpen(false);
          playUiCue("back", audioEnabled, soundPack, 0);
          showToast("Removed from library");
        }}
      />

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
