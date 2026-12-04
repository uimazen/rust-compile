import { useEffect, useState } from "react";
import { Gamepad2, Maximize2, Minimize2, Plus, Power, RefreshCw, SlidersHorizontal, Wifi } from "lucide-react";
import type { MainTab, SystemStatus, ThemeProfile } from "../types";

interface TopHudProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  theme: ThemeProfile;
  status: SystemStatus;
  scanning: boolean;
  onRescan: () => void;
  onToggleFullscreen: () => void;
  onExit: () => void;
}

export function TopHud({
  activeTab,
  onSelectTab,
  theme,
  status,
  scanning,
  onRescan,
  onToggleFullscreen,
  onExit,
}: TopHudProps) {
  const [clock, setClock] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setClock(
        now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    update();
    const timer = window.setInterval(update, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="top-hud" data-tauri-drag-region>
      <div className="hud-left" data-tauri-drag-region>
        {theme.showClock && (
          <div className="hud-clock-group">
            <span className="hud-clock">{clock}</span>
            <Wifi size={14} className="hud-wifi" aria-hidden="true" />
          </div>
        )}

        <nav className="hud-nav" aria-label="Console sections">
          <button
            type="button"
            className={`hud-link ${activeTab === "library" ? "is-active" : ""}`}
            onClick={() => onSelectTab("library")}
          >
            Games
          </button>
          <button
            type="button"
            className={`hud-link ${activeTab === "favorites" ? "is-active" : ""}`}
            onClick={() => onSelectTab("favorites")}
          >
            Favorites
          </button>
        </nav>
      </div>

      <div className="hud-center" data-tauri-drag-region>
        {status.controller.connected && (
          <span
            className="hud-controller-indicator"
            title={status.controller.name || "Controller connected"}
          >
            <Gamepad2 size={15} />
            <span>{status.controller.kind === "dualsense" ? "DualSense" : status.controller.kind.toUpperCase()}</span>
          </span>
        )}
      </div>

      <div className="hud-right">
        <div className="hud-utilities">
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onRescan}
            disabled={scanning}
            title="Rescan installed games"
            aria-label="Rescan installed games"
          >
            <RefreshCw size={16} className={scanning ? "spin-icon" : ""} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "add" ? "is-active" : ""}`}
            onClick={() => onSelectTab("add")}
            title="Add Custom EXE or Emulator ROMs"
            aria-label="Add Custom EXE or Emulator ROMs"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "customize" ? "is-active" : ""}`}
            onClick={() => onSelectTab("customize")}
            title="Appearance & Sound"
            aria-label="Appearance & Sound"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen (F11)"
            aria-label="Toggle Fullscreen"
          >
            {status.isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="hud-icon-btn is-quit"
            onClick={onExit}
            title="Quit Vespera"
            aria-label="Quit Vespera"
          >
            <Power size={16} />
          </button>
        </div>

        <div className="hud-user">
          <span className="hud-avatar" aria-hidden="true">
            {theme.profileName.slice(0, 1).toUpperCase()}
          </span>
          <span className="hud-username">{theme.profileName}</span>
        </div>
      </div>
    </header>
  );
}