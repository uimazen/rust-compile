import { useEffect, useState } from "react";
import { Gamepad2, Maximize2, Minimize2, Plus, Power, RefreshCw, SlidersHorizontal } from "lucide-react";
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

  const ramPercent = status.totalRamMb > 0
    ? Math.round((status.usedRamMb / status.totalRamMb) * 100)
    : 0;

  return (
    <header className="top-hud" data-tauri-drag-region>
      <div className="hud-left" data-tauri-drag-region>
        <div className="profile-pill">
          <span className="profile-avatar" aria-hidden="true">
            {theme.profileName.slice(0, 1).toUpperCase()}
          </span>
          <span className="profile-name">{theme.profileName}</span>
        </div>
        <span className="brand-wordmark">VESPERA</span>
      </div>

      <nav className="hud-nav" aria-label="Primary console navigation">
        <button
          type="button"
          className={`hud-tab ${activeTab === "library" ? "is-active" : ""}`}
          onClick={() => onSelectTab("library")}
        >
          Library
        </button>
        <button
          type="button"
          className={`hud-tab ${activeTab === "favorites" ? "is-active" : ""}`}
          onClick={() => onSelectTab("favorites")}
        >
          Favorites
        </button>
        <button
          type="button"
          className="hud-tab is-muted-phase2"
          disabled
          title="Storefront API Browser arrives in Phase 2"
        >
          Store <span className="phase-note">Phase 2</span>
        </button>
      </nav>

      <div className="hud-right">
        <div className="status-telemetry">
          <span
            className={`controller-pill ${status.controller.connected ? "is-connected" : ""}`}
            title={status.controller.name || "Keyboard / Mouse"}
          >
            <Gamepad2 size={15} />
            <span className="mono-num">
              {status.controller.connected
                ? status.controller.kind.toUpperCase()
                : "KB+M"}
            </span>
          </span>
          <span className="mono-num ram-readout" title="System Memory">
            RAM {ramPercent}%
          </span>
          {theme.showClock && <span className="mono-num clock-readout">{clock}</span>}
        </div>

        <div className="hud-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onRescan}
            disabled={scanning}
            title="Rescan installed games"
            aria-label="Rescan installed games"
          >
            <RefreshCw size={16} className={scanning ? "spin-icon" : ""} />
          </button>
          <button
            type="button"
            className={`icon-btn ${activeTab === "add" ? "is-active" : ""}`}
            onClick={() => onSelectTab("add")}
            title="Add Custom EXE or Emulator ROMs"
            aria-label="Add Custom EXE or Emulator ROMs"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn ${activeTab === "customize" ? "is-active" : ""}`}
            onClick={() => onSelectTab("customize")}
            title="Theme Studio"
            aria-label="Theme Studio"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen (F11)"
            aria-label="Toggle Fullscreen"
          >
            {status.isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            onClick={onExit}
            title="Quit Vespera"
            aria-label="Quit Vespera"
          >
            <Power size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}