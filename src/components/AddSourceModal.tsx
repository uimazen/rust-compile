import { useEffect, useState } from "react";
import { FolderSearch, Terminal, X } from "lucide-react";
import type { EmulatorPreset, GameEntry } from "../types";
import { api } from "../utils/tauriBridge";

interface AddSourceModalProps {
  open: boolean;
  onClose: () => void;
  onAddedCustom: (entry: GameEntry) => void;
  onScannedRoms: (entries: GameEntry[]) => void;
}

export function AddSourceModal({
  open,
  onClose,
  onAddedCustom,
  onScannedRoms,
}: AddSourceModalProps) {
  const [mode, setMode] = useState<"custom" | "emulator">("custom");
  const [presets, setPresets] = useState<EmulatorPreset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [exePath, setExePath] = useState("");
  const [launchArgs, setLaunchArgs] = useState("");
  const [heroUrl, setHeroUrl] = useState("");
  const [tileUrl, setTileUrl] = useState("");

  const [selectedPresetId, setSelectedPresetId] = useState("retroarch");
  const [emuExe, setEmuExe] = useState("");
  const [romDir, setRomDir] = useState("");
  const [argsTemplate, setArgsTemplate] = useState("");
  const [extensions, setExtensions] = useState("");

  useEffect(() => {
    if (!open) return;
    setError(null);
    void api.getEmulatorPresets().then((list) => {
      setPresets(list);
      const first = list[0];
      if (first) {
        setSelectedPresetId(first.id);
        setArgsTemplate(first.defaultArgs);
        setExtensions(first.extensions.join(", "));
      }
    });
  }, [open]);

  if (!open) return null;

  const activePreset = presets.find((p) => p.id === selectedPresetId);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Game Source">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2>Add Game or Emulator</h2>
            <p className="sheet-sub">Register standalone executables or scan ROM folders.</p>
          </div>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="studio-segmented" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={mode === "custom" ? "is-selected" : ""}
            onClick={() => {
              setMode("custom");
              setError(null);
            }}
          >
            <Terminal size={14} />
            <span>Custom Executable</span>
          </button>
          <button
            type="button"
            className={mode === "emulator" ? "is-selected" : ""}
            onClick={() => {
              setMode("emulator");
              setError(null);
            }}
          >
            <FolderSearch size={14} />
            <span>Emulator ROMs</span>
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        {mode === "custom" ? (
          <form
            className="modal-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const entry = await api.addCustomGame({
                  title,
                  executablePath: exePath,
                  launchArgs: launchArgs || undefined,
                  heroImageUrl: heroUrl || undefined,
                  tileImageUrl: tileUrl || undefined,
                });
                onAddedCustom(entry);
                setTitle("");
                setExePath("");
                setLaunchArgs("");
                setHeroUrl("");
                setTileUrl("");
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <span>Game Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Hollow Knight"
              />
            </label>

            <label>
              <span>Executable Path (.exe)</span>
              <input
                type="text"
                required
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                placeholder="D:\Games\HollowKnight\hollow_knight.exe"
              />
            </label>

            <label>
              <span>Launch Arguments (Optional)</span>
              <input
                type="text"
                value={launchArgs}
                onChange={(e) => setLaunchArgs(e.target.value)}
                placeholder="-screen-fullscreen 1"
              />
            </label>

            <div className="modal-two-col">
              <label>
                <span>Hero Backdrop URL / Path</span>
                <input
                  type="text"
                  value={heroUrl}
                  onChange={(e) => setHeroUrl(e.target.value)}
                  placeholder="https://... or C:\Art\hero.jpg"
                />
              </label>
              <label>
                <span>Cover Tile URL / Path</span>
                <input
                  type="text"
                  value={tileUrl}
                  onChange={(e) => setTileUrl(e.target.value)}
                  placeholder="https://... or C:\Art\cover.jpg"
                />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-console-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-console-play" disabled={busy}>
                {busy ? "Adding..." : "Add to Library"}
              </button>
            </div>
          </form>
        ) : (
          <form
            className="modal-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const parsedExts = extensions
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
                const found = await api.scanEmulatorFolder({
                  emulatorName: activePreset?.name ?? "Emulator",
                  platform: activePreset?.platform ?? "Retro",
                  emulatorExe: emuExe,
                  romDirectory: romDir,
                  extensions: parsedExts,
                  argsTemplate,
                });
                onScannedRoms(found);
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <span>Emulator Preset</span>
              <select
                value={selectedPresetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedPresetId(id);
                  const found = presets.find((p) => p.id === id);
                  if (found) {
                    setArgsTemplate(found.defaultArgs);
                    setExtensions(found.extensions.join(", "));
                  }
                }}
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.platform})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Emulator Executable Path</span>
              <input
                type="text"
                required
                value={emuExe}
                onChange={(e) => setEmuExe(e.target.value)}
                placeholder="C:\Emulators\RetroArch\retroarch.exe"
              />
            </label>

            <label>
              <span>ROMs Directory</span>
              <input
                type="text"
                required
                value={romDir}
                onChange={(e) => setRomDir(e.target.value)}
                placeholder="D:\ROMs\SNES"
              />
            </label>

            <div className="modal-two-col">
              <label>
                <span>ROM Extensions</span>
                <input
                  type="text"
                  value={extensions}
                  onChange={(e) => setExtensions(e.target.value)}
                />
              </label>
              <label>
                <span>Args Template ({"{rom}"})</span>
                <input
                  type="text"
                  value={argsTemplate}
                  onChange={(e) => setArgsTemplate(e.target.value)}
                />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-console-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-console-play" disabled={busy}>
                {busy ? "Scanning..." : "Scan & Import"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}