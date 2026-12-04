import { useEffect, useState } from "react";
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Gamepad2,
  Maximize2,
  Minimize2,
  Plus,
  Power,
  RefreshCw,
  SlidersHorizontal,
  Wifi,
} from "lucide-react";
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

interface BatteryInfo {
  level: number;
  charging: boolean;
}

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
}

type NavigatorWithBattery = Navigator & {
  getBattery?: () => Promise<BatteryManagerLike>;
};

function useBattery(): BatteryInfo | null {
  const [info, setInfo] = useState<BatteryInfo | null>(null);

  useEffect(() => {
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== "function") return;

    let battery: BatteryManagerLike | null = null;
    let disposed = false;

    const sync = () => {
      if (!battery) return;
      // Desktops without a battery report "full + charging + 0s"; hide those.
      const looksLikeDesktop =
        battery.charging && battery.level >= 0.999 && battery.chargingTime === 0;
      setInfo(looksLikeDesktop ? null : { level: battery.level, charging: battery.charging });
    };

    nav
      .getBattery()
      .then((b) => {
        if (disposed) return;
        battery = b;
        sync();
        b.addEventListener("levelchange", sync);
        b.addEventListener("chargingchange", sync);
      })
      .catch(() => {});

    return () => {
      disposed = true;
      battery?.removeEventListener("levelchange", sync);
      battery?.removeEventListener("chargingchange", sync);
    };
  }, []);

  return info;
}

function BatteryGlyph({ info }: { info: BatteryInfo }) {
  const pct = Math.round(info.level * 100);
  let icon = <BatteryFull size={20} />;
  if (info.charging) icon = <BatteryCharging size={20} />;
  else if (pct <= 20) icon = <BatteryLow size={20} />;
  else if (pct <= 60) icon = <BatteryMedium size={20} />;

  return (
    <span
      className={`hud-battery ${pct <= 20 && !info.charging ? "is-low" : ""}`}
      title={`${pct}%${info.charging ? " (charging)" : ""}`}
    >
      {icon}
      <span className="mono-num">{pct}%</span>
    </span>
  );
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
  const battery = useBattery();

  useEffect(() => {
    const update = () => {
      setClock(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    update();
    const timer = window.setInterval(update, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const controllerLabel =
    status.controller.kind === "dualsense"
      ? "DualSense"
      : status.controller.kind === "xbox"
        ? "Xbox"
        : status.controller.kind === "switch"
          ? "Switch"
          : "Keyboard";

  return (
    <header className="top-hud" data-tauri-drag-region>
      <div className="hud-left" data-tauri-drag-region>
        <button
          type="button"
          className="hud-profile"
          onClick={() => onSelectTab("customize")}
          title="Profile & appearance"
        >
          <span className="hud-avatar" aria-hidden="true">
            {theme.profileName.slice(0, 1).toUpperCase()}
          </span>
          <span className="hud-username">{theme.profileName}</span>
        </button>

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

      <div className="hud-right">
        <div className="hud-utilities" role="toolbar" aria-label="Launcher actions">
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onRescan}
            disabled={scanning}
            title="Rescan installed games"
            aria-label="Rescan installed games"
          >
            <RefreshCw size={17} className={scanning ? "spin-icon" : ""} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "add" ? "is-active" : ""}`}
            onClick={() => onSelectTab("add")}
            title="Add custom EXE or emulator ROMs"
            aria-label="Add custom EXE or emulator ROMs"
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${activeTab === "customize" ? "is-active" : ""}`}
            onClick={() => onSelectTab("customize")}
            title="Appearance & sound"
            aria-label="Appearance & sound"
          >
            <SlidersHorizontal size={17} />
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onToggleFullscreen}
            title="Toggle fullscreen (F11)"
            aria-label="Toggle fullscreen"
          >
            {status.isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
          <button
            type="button"
            className="hud-icon-btn is-quit"
            onClick={onExit}
            title="Quit Vespera"
            aria-label="Quit Vespera"
          >
            <Power size={17} />
          </button>
        </div>

        <div className="hud-status">
          {status.controller.connected && (
            <span className="hud-controller" title={status.controller.name || "Controller connected"}>
              <Gamepad2 size={20} />
              <span>{controllerLabel}</span>
            </span>
          )}
          <Wifi size={20} className="hud-wifi" aria-hidden="true" />
          {battery && <BatteryGlyph info={battery} />}
          {theme.showClock && <span className="hud-clock mono-num">{clock}</span>}
        </div>
      </div>
    </header>
  );
}
