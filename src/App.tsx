import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectInfo, MapRenderData, TilesetRenderInfo, MapProperties, RpgEvent, EventInfo } from "./types";
import { FIRST_REGULAR_TILE } from "./types";
import { confirm } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  openProject,
  validateProject,
  loadMap,
  loadTileset,
  saveMap,
  createMap,
  deleteMap,
  renameMap,
  createEvent,
  deleteEvent,
  listTilesetNames,
  loadSystemData,
  saveSystemData,
  loadEvent,
  saveEvent,
  launchGame,
  listAssetFiles,
  previewAudio,
  stopAudio,
} from "./services/tauriApi";
import { loadAllTilesetImages } from "./services/imageLoader";
import { MapTreePanel } from "./components/MapTree/MapTreePanel";
import { MapEditor } from "./components/MapEditor/MapEditor";
import { TilesetPalette } from "./components/TilesetPalette/TilesetPalette";
import { EventEditor } from "./components/EventEditor/EventEditor";
import { MapPropertiesDialog } from "./components/MapProperties/MapPropertiesDialog";
import { CreateMapDialog } from "./components/MapProperties/CreateMapDialog";
import { ScriptEditor } from "./components/ScriptEditor/ScriptEditor";
import { DatabaseEditor } from "./components/DatabaseEditor/DatabaseEditor";
import { PbsEntityEditor } from "./components/PbsEntityEditor/PbsEntityEditor";
import { ProjectRecoveryDialog } from "./components/ProjectRecovery/ProjectRecoveryDialog";
import { GraphicPreviewer } from "./components/GraphicPreviewer/GraphicPreviewer";
import { PluginLibrary } from "./components/PluginLibrary/PluginLibrary";
import { buildPbsIndex, type PbsIndex } from "./services/pbsIndex";
import { DEFAULT_KEYBINDS, KEYBIND_LABELS, formatKeybind, keybindFromKeyboardEvent, matchesKeybind } from "./services/keybinds";
import {
  ProjectSaveProvider,
  useProjectSave,
  useEditorRegistration,
} from "./context/ProjectSaveContext";
import "./App.css";

/** Try to open a native folder picker via Tauri dialog plugin. */
async function showFolderPicker(): Promise<string | null> {
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Pokémon Essentials Project Folder",
    });
    return selected as string | null;
  } catch (err) {
    console.warn("Tauri dialog not available, falling back to prompt:", err);
    return window.prompt("Enter the path to your RMXP project folder:");
  }
}

/**
 * Inner component rendered inside ProjectSaveProvider so it can call
 * useProjectSave() and useEditorRegistration().
 */
function AppContent() {
  const { saveAll, discardAll, dirtyCount } = useProjectSave();
  const [unsavedChoiceMessage, setUnsavedChoiceMessage] = useState<string | null>(null);
  const resolveUnsavedChoiceRef = useRef<((choice: "save" | "discard" | "cancel") => void) | null>(null);
  const askUnsavedChoice = useCallback((message: string) => new Promise<"save" | "discard" | "cancel">((resolve) => {
    resolveUnsavedChoiceRef.current = resolve;
    setUnsavedChoiceMessage(message);
  }), []);
  const finishUnsavedChoice = (choice: "save" | "discard" | "cancel") => {
    const resolve = resolveUnsavedChoiceRef.current;
    resolveUnsavedChoiceRef.current = null;
    setUnsavedChoiceMessage(null);
    resolve?.(choice);
  };
  const closeApprovedRef = useRef(false);

  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem("essentials-studio-theme") === "dark"; }
    catch { return false; }
  });

  const [showAnimations, setShowAnimations] = useState(() => {
    try { return localStorage.getItem("essentials-studio-animations") !== "off"; }
    catch { return true; }
  });
  const [showSettings, setShowSettings] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [showSoundTest, setShowSoundTest] = useState(false);
  const [showGraphicPreviewer, setShowGraphicPreviewer] = useState(false);
  const [showPluginLibrary, setShowPluginLibrary] = useState(false);
  const [soundTestType, setSoundTestType] = useState("bgm");
  const [soundTestFiles, setSoundTestFiles] = useState<string[]>([]);
  const [selectedSound, setSelectedSound] = useState("");
  const [soundTestVolume, setSoundTestVolume] = useState(0.8);
  const [soundTestLoading, setSoundTestLoading] = useState(false);
  const [soundTestError, setSoundTestError] = useState<string | null>(null);
  const [launchingGame, setLaunchingGame] = useState(false);
  const [animateAutotiles, setAnimateAutotiles] = useState(() => {
    try { return localStorage.getItem("essentials-studio-autotiles") !== "off"; } catch { return true; }
  });
  const [animatePokemonIcons, setAnimatePokemonIcons] = useState(() => {
    try { return localStorage.getItem("essentials-studio-pokemon-icons") !== "off"; } catch { return true; }
  });
  const [showMapGridByDefault, setShowMapGridByDefault] = useState(() => {
    try { return localStorage.getItem("essentials-studio-map-grid") !== "off"; } catch { return true; }
  });
  const [defaultMapZoom, setDefaultMapZoom] = useState(() => {
    try { return Number(localStorage.getItem("essentials-studio-default-map-zoom")) || 1; } catch { return 1; }
  });
  const [mapRightClickAction, setMapRightClickAction] = useState<"pick" | "erase" | "none">(() => {
    try {
      const saved = localStorage.getItem("essentials-studio-map-right-click");
      return saved === "erase" || saved === "none" ? saved : "pick";
    } catch { return "pick"; }
  });
  const [showEventPresetGraphics, setShowEventPresetGraphics] = useState(() => {
    try { return localStorage.getItem("essentials-studio-preset-graphics") !== "off"; } catch { return true; }
  });
  const [rememberAssetsTab, setRememberAssetsTab] = useState(() => {
    try { return localStorage.getItem("essentials-studio-remember-assets-tab") === "on"; } catch { return false; }
  });
  const [confirmDeleteEvents, setConfirmDeleteEvents] = useState(() => {
    try { return localStorage.getItem("essentials-studio-confirm-delete-events") !== "off"; } catch { return true; }
  });
  const [confirmDeleteMaps, setConfirmDeleteMaps] = useState(() => {
    try { return localStorage.getItem("essentials-studio-confirm-delete-maps") !== "off"; } catch { return true; }
  });
  const [warnOnCloseUnsaved, setWarnOnCloseUnsaved] = useState(() => {
    try { return localStorage.getItem("essentials-studio-warn-close-unsaved") !== "off"; } catch { return true; }
  });
  const [automaticBackups, setAutomaticBackups] = useState(() => {
    try { return localStorage.getItem("auboes-automatic-backups") !== "off"; } catch { return true; }
  });
  const [confirmDeleteBackups, setConfirmDeleteBackups] = useState(() => {
    try { return localStorage.getItem("auboes-confirm-delete-backups") !== "off"; } catch { return true; }
  });
  const [keybinds, setKeybinds] = useState<Record<string, string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("essentials-studio-keybinds") || "{}");
      return { ...DEFAULT_KEYBINDS, ...saved };
    } catch { return { ...DEFAULT_KEYBINDS }; }
  });
  const [keybindNotice, setKeybindNotice] = useState("");
  const [escapeRequiresDoublePress, setEscapeRequiresDoublePress] = useState(() => {
    try { return localStorage.getItem("auboes-escape-double-press") === "on"; } catch { return false; }
  });
  const [escapeClosePending, setEscapeClosePending] = useState(false);
  const escapeCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
    try { localStorage.setItem("essentials-studio-theme", darkMode ? "dark" : "light"); }
    catch { /* Theme still works for this session if storage is unavailable. */ }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.dataset.animations = showAnimations ? "on" : "off";
    try { localStorage.setItem("essentials-studio-animations", showAnimations ? "on" : "off"); }
    catch { /* Animation preference still works for this session. */ }
  }, [showAnimations]);

  useEffect(() => {
    document.documentElement.dataset.animatePokemonIcons = animatePokemonIcons ? "on" : "off";
    window.dispatchEvent(new CustomEvent("essentials-studio-settings-change", { detail: { animatePokemonIcons } }));
    try { localStorage.setItem("essentials-studio-pokemon-icons", animatePokemonIcons ? "on" : "off"); } catch {}
  }, [animatePokemonIcons]);

  useEffect(() => {
    try { localStorage.setItem("essentials-studio-autotiles", animateAutotiles ? "on" : "off"); } catch {}
  }, [animateAutotiles]);

  useEffect(() => {
    try { localStorage.setItem("essentials-studio-map-grid", showMapGridByDefault ? "on" : "off"); } catch {}
  }, [showMapGridByDefault]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-default-map-zoom", String(defaultMapZoom)); } catch {}
  }, [defaultMapZoom]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-preset-graphics", showEventPresetGraphics ? "on" : "off"); } catch {}
  }, [showEventPresetGraphics]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-remember-assets-tab", rememberAssetsTab ? "on" : "off"); } catch {}
  }, [rememberAssetsTab]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-confirm-delete-events", confirmDeleteEvents ? "on" : "off"); } catch {}
  }, [confirmDeleteEvents]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-confirm-delete-maps", confirmDeleteMaps ? "on" : "off"); } catch {}
  }, [confirmDeleteMaps]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-warn-close-unsaved", warnOnCloseUnsaved ? "on" : "off"); } catch {}
  }, [warnOnCloseUnsaved]);
  useEffect(() => {
    try { localStorage.setItem("auboes-automatic-backups", automaticBackups ? "on" : "off"); } catch {}
  }, [automaticBackups]);
  useEffect(() => {
    try { localStorage.setItem("auboes-confirm-delete-backups", confirmDeleteBackups ? "on" : "off"); } catch {}
  }, [confirmDeleteBackups]);
  useEffect(() => {
    try { localStorage.setItem("essentials-studio-keybinds", JSON.stringify(keybinds)); } catch {}
  }, [keybinds]);
  useEffect(() => {
    try { localStorage.setItem("auboes-escape-double-press", escapeRequiresDoublePress ? "on" : "off"); } catch {}
  }, [escapeRequiresDoublePress]);
  useEffect(() => () => {
    if (escapeCloseTimerRef.current !== null) window.clearTimeout(escapeCloseTimerRef.current);
  }, []);

  // Warn before the native window closes while editors contain unsaved changes.
  useEffect(() => {
    const appWindow = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void appWindow.onCloseRequested(async (event) => {
      if (closeApprovedRef.current || dirtyCount === 0 || !warnOnCloseUnsaved) return;
      event.preventDefault();
      try {
        const choice = await askUnsavedChoice("There are unsaved changes. What would you like to do before closing Essentials Studio?");
        if (choice === "cancel") return;
        if (choice === "save") {
          try { await saveAll(); }
          catch (err) { setError(`Could not save pending changes: ${String(err)}`); return; }
        } else {
          discardAll();
        }
        closeApprovedRef.current = true;
        // The close request was prevented above, so destroy the native window
        // directly. The capability is explicitly granted in default.json.
        await appWindow.destroy();
      } catch (err) {
        closeApprovedRef.current = false;
        console.error("Failed to close Essentials Studio:", err);
        setError(`Could not close the window: ${String(err)}`);
      }
    }).then((stopListening) => {
      if (cancelled) stopListening();
      else unlisten = stopListening;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [dirtyCount, warnOnCloseUnsaved, askUnsavedChoice, saveAll, discardAll]);

  const resetPreferences = () => {
    setDarkMode(false);
    setShowAnimations(true);
    setAnimateAutotiles(true);
    setAnimatePokemonIcons(true);
    setShowMapGridByDefault(true);
    setDefaultMapZoom(1);
    setMapRightClickAction("pick");
    try { localStorage.setItem("essentials-studio-map-right-click", "pick"); } catch {}
    setShowEventPresetGraphics(true);
    setRememberAssetsTab(false);
    setConfirmDeleteEvents(true);
    setConfirmDeleteMaps(true);
    setWarnOnCloseUnsaved(true);
    setAutomaticBackups(true);
    setConfirmDeleteBackups(true);
    setEscapeRequiresDoublePress(false);
    setKeybinds({ ...DEFAULT_KEYBINDS });
    setKeybindNotice("All preferences restored to their defaults.");
  };

  const settingsModal = showSettings && (
    <div className="editor-modal-overlay app-settings-overlay" onMouseDown={(e) => {
      if (e.target === e.currentTarget) setShowSettings(false);
    }}>
      <section className="app-settings-modal" role="dialog" aria-modal="true" aria-labelledby="app-settings-title">
        <header className="app-settings-header">
          <div>
            <h2 id="app-settings-title">Settings</h2>
            <p>Customize your Essentials Studio experience.</p>
          </div>
          <button className="app-settings-close" onClick={() => setShowSettings(false)} aria-label="Close settings">×</button>
        </header>

        <div className="app-settings-section">
          <h3>Appearance</h3>
          <div className="app-settings-row">
            <div>
              <strong>Theme</strong>
              <p>Choose the appearance used throughout the editor.</p>
            </div>
            <div className="app-settings-choice">
              <button className={!darkMode ? "active" : ""} onClick={() => setDarkMode(false)}>☀ Light</button>
              <button className={darkMode ? "active" : ""} onClick={() => setDarkMode(true)}>☾ Dark</button>
            </div>
          </div>
        </div>

        <div className="app-settings-section">
          <h3>Performance</h3>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Interface animations</strong>
              <p>Enable menu transitions and other interface effects.</p>
            </div>
            <input type="checkbox" checked={showAnimations} onChange={(e) => setShowAnimations(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Autotile animations</strong>
              <p>Animate moving water, waterfalls and other animated map tiles.</p>
            </div>
            <input type="checkbox" checked={animateAutotiles} onChange={(e) => setAnimateAutotiles(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Pokémon icon animations</strong>
              <p>Animate multi-frame Pokémon icons in the PBS editor.</p>
            </div>
            <input type="checkbox" checked={animatePokemonIcons} onChange={(e) => setAnimatePokemonIcons(e.target.checked)} />
          </label>
        </div>

        <div className="app-settings-section">
          <h3>Editor</h3>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Show map grid by default</strong>
              <p>Start each map view with tile grid lines visible. You can still change this from the map toolbar.</p>
            </div>
            <input type="checkbox" checked={showMapGridByDefault} onChange={(e) => setShowMapGridByDefault(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Show event graphics in Presets</strong>
              <p>Show the saved event's character sprite on each preset card.</p>
            </div>
            <input type="checkbox" checked={showEventPresetGraphics} onChange={(e) => setShowEventPresetGraphics(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Remember last Assets tab</strong>
              <p>Reopen the Tiles, Auto, Props or Presets tab you used most recently.</p>
            </div>
            <input type="checkbox" checked={rememberAssetsTab} onChange={(e) => setRememberAssetsTab(e.target.checked)} />
          </label>
          <div className="app-settings-row app-settings-select-row">
            <div>
              <strong>Default map zoom</strong>
              <p>Starting zoom used when opening a map. You can still zoom in and out while editing.</p>
            </div>
            <select value={String(defaultMapZoom)} onChange={(e) => setDefaultMapZoom(Number(e.target.value))}>
              <option value="0.5">50%</option>
              <option value="0.75">75%</option>
              <option value="1">100%</option>
              <option value="1.25">125%</option>
              <option value="1.5">150%</option>
              <option value="2">200%</option>
            </select>
          </div>
          <div className="app-settings-row app-settings-select-row">
            <div>
              <strong>Map right-click action</strong>
              <p>Choose what right-click does on map tiles. Event-layer context menus remain available.</p>
            </div>
            <select value={mapRightClickAction} onChange={(e) => {
              const value = e.target.value as "pick" | "erase" | "none";
              setMapRightClickAction(value);
              try { localStorage.setItem("essentials-studio-map-right-click", value); } catch {}
            }}>
              <option value="pick">Pick tile</option>
              <option value="erase">Erase tile</option>
              <option value="none">Disabled</option>
            </select>
          </div>
        </div>

        <div className="app-settings-section">
          <h3>Keyboard shortcuts</h3>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Require double press to close menus</strong>
              <p>When enabled, press Esc twice within 1.5 seconds to close the active dialog or editor window.</p>
            </div>
            <input type="checkbox" checked={escapeRequiresDoublePress} onChange={(e) => setEscapeRequiresDoublePress(e.target.checked)} />
          </label>
          <p>Click a shortcut field and press the new key combination. Conflicting shortcuts are rejected.</p>
          <div className="app-settings-keybind-list">
            {Object.entries(KEYBIND_LABELS).map(([action, label]) => (
              <label className="app-settings-row app-settings-keybind-row" key={action}>
                <strong>{label}</strong>
                <input
                  type="text"
                  value={formatKeybind(keybinds[action])}
                  readOnly
                  aria-label={`Shortcut for ${label}`}
                  onFocus={() => setKeybindNotice(`Press a new shortcut for ${label}.`)}
                  onKeyDown={(event) => {
                    event.preventDefault();
                    const next = keybindFromKeyboardEvent(event.nativeEvent);
                    if (!next) return;
                    const conflict = Object.entries(keybinds).find(([other, value]) => other !== action && value.toLowerCase() === next);
                    if (conflict) {
                      setKeybindNotice(`${formatKeybind(next)} is already assigned to ${KEYBIND_LABELS[conflict[0]]}.`);
                      return;
                    }
                    setKeybinds((current) => ({ ...current, [action]: next }));
                    setKeybindNotice(`${label} is now ${formatKeybind(next)}.`);
                  }}
                />
              </label>
            ))}
          </div>
          <div className="app-settings-keybind-footer">
            <span>{keybindNotice || "Shortcuts are saved automatically."}</span>
            <button onClick={() => { setKeybinds({ ...DEFAULT_KEYBINDS }); setKeybindNotice("Default shortcuts restored."); }}>Reset defaults</button>
          </div>
        </div>

        <div className="app-settings-section">
          <h3>Project management</h3>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Automatic backups</strong>
              <p>Create recovery points before AUBOES changes project files. Keeps the latest 20 recovery points for each project.</p>
            </div>
            <input type="checkbox" checked={automaticBackups} onChange={(e) => setAutomaticBackups(e.target.checked)} />
          </label>
        </div>

        <div className="app-settings-section app-settings-danger-section">
          <h3>Safety prompts</h3>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Confirm before deleting events</strong>
              <p>Ask for confirmation when an event is deleted.</p>
            </div>
            <input type="checkbox" checked={confirmDeleteEvents} onChange={(e) => setConfirmDeleteEvents(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row">
            <div>
              <strong>Confirm before deleting maps</strong>
              <p>Ask for confirmation when a map is deleted.</p>
            </div>
            <input type="checkbox" checked={confirmDeleteMaps} onChange={(e) => setConfirmDeleteMaps(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row app-settings-danger-row">
            <div>
              <strong>Confirm before deleting recovery points <span className="app-settings-danger-label">DANGER</span></strong>
              <p>Show a warning before permanently deleting a recovery point. Disabling this removes the confirmation step, but deletion remains permanent.</p>
            </div>
            <input type="checkbox" checked={confirmDeleteBackups} onChange={(e) => setConfirmDeleteBackups(e.target.checked)} />
          </label>
          <label className="app-settings-row app-settings-toggle-row app-settings-danger-row">
            <div>
              <strong>Close without saving <span className="app-settings-danger-label">DANGER</span></strong>
              <p>Warn before closing Essentials Studio when there are unsaved changes. Disable this to close immediately and discard them.</p>
            </div>
            <input type="checkbox" checked={warnOnCloseUnsaved} onChange={(e) => setWarnOnCloseUnsaved(e.target.checked)} />
          </label>
        </div>

        <div className="app-settings-footer">
          <span>AUBOES · Alan's Unofficial Build Of Essentials Studio</span>
          <div className="app-settings-footer-actions"><button className="app-settings-reset" onClick={resetPreferences}>Reset all</button><button className="app-settings-done" onClick={() => setShowSettings(false)}>Done</button></div>
        </div>
      </section>
    </div>
  );

  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [recentProjects, setRecentProjects] = useState<Array<{ name: string; path: string }>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("auboes-recent-projects") || "[]");
      return Array.isArray(saved)
        ? saved.filter((item): item is { name: string; path: string } =>
            !!item && typeof item.name === "string" && typeof item.path === "string"
          ).slice(0, 8)
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("auboes-recent-projects", JSON.stringify(recentProjects));
    } catch {
      // Recent-project history is optional; opening projects must still work.
    }
  }, [recentProjects]);
  const [pbsIndex, setPbsIndex] = useState<PbsIndex>(new Map());
  const [currentMapId, setCurrentMapId] = useState<number | null>(null);
  const [mapData, setMapData] = useState<MapRenderData | null>(null);
  const [tilesetInfo, setTilesetInfo] = useState<TilesetRenderInfo | null>(null);
  const [tilesetImage, setTilesetImage] = useState<HTMLImageElement | null>(null);
  const [autotileImages, setAutotileImages] = useState<(HTMLImageElement | null)[]>(
    [null, null, null, null, null, null, null]
  );
  const [selectedTileId, setSelectedTileId] = useState(FIRST_REGULAR_TILE);
  const [selectedTileBrush, setSelectedTileBrush] = useState<{ width: number; height: number; tiles: number[] } | null>(null);
  const [selectedAutotilePattern, setSelectedAutotilePattern] = useState(false);
  const [mapIsDirty, setMapIsDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Event editor state
  const [editingEvent, setEditingEvent] = useState<{
    eventId: number;
    eventName: string;
  } | null>(null);

  // Map properties dialog state
  const [propsMapId, setPropsMapId] = useState<number | null>(null);

  // Create map dialog state
  const [createMapParentId, setCreateMapParentId] = useState<number | null>(null);

  // Tileset names cache (loaded once when project opens)
  const [tilesetNames, setTilesetNames] = useState<Array<[number, string]>>([]);

  // Starting position (loaded from System.rxdata)
  const [startPosition, setStartPosition] = useState<{ mapId: number; x: number; y: number } | null>(null);

  // Clipboard for event copy/paste
  const [clipboardEvent, setClipboardEvent] = useState<RpgEvent | null>(null);

  // Modal editor windows
  const [showDatabase, setShowDatabase] = useState(false);
  const [showScripts, setShowScripts] = useState(false);
  const [showPbs, setShowPbs] = useState(false);

  // Refs let callbacks always read the latest values without stale closures.
  const mapDataRef = useRef<MapRenderData | null>(null);
  const mapIsDirtyRef = useRef(false);
  const currentMapIdRef = useRef<number | null>(null);
  const projectRef = useRef<ProjectInfo | null>(null);
  const pbsIndexLoadRef = useRef(0);
  const mapLoadRequestRef = useRef(0);

  useEffect(() => { mapDataRef.current = mapData; }, [mapData]);
  useEffect(() => { projectRef.current = project; }, [project]);

  useEffect(() => {
    if (!showSoundTest || !project) return;
    let cancelled = false;
    setSoundTestLoading(true);
    setSoundTestError(null);
    listAssetFiles(project.path, soundTestType)
      .then((files) => {
        if (cancelled) return;
        setSoundTestFiles(files);
        setSelectedSound((current) => files.includes(current) ? current : (files[0] || ""));
      })
      .catch((err) => {
        if (cancelled) return;
        setSoundTestFiles([]);
        setSelectedSound("");
        setSoundTestError(String(err));
      })
      .finally(() => { if (!cancelled) setSoundTestLoading(false); });
    return () => { cancelled = true; };
  }, [showSoundTest, project?.path, soundTestType]);

  const handleSoundTestPlay = useCallback(async () => {
    if (!project || !selectedSound) return;
    try {
      setSoundTestError(null);
      await previewAudio(project.path, soundTestType, selectedSound, soundTestVolume);
    } catch (err) { setSoundTestError(String(err)); }
  }, [project, selectedSound, soundTestType, soundTestVolume]);

  const handleSoundTestStop = useCallback(async () => {
    try { await stopAudio(); setSoundTestError(null); }
    catch (err) { setSoundTestError(String(err)); }
  }, []);


  /** Update map dirty flag in both state (for renders) and ref (for callbacks). */
  const updateMapDirty = useCallback((val: boolean) => {
    mapIsDirtyRef.current = val;
    setMapIsDirty(val);
  }, []);

  // ── Map save/cancel for ProjectSaveContext registration ────────────────────

  const saveMapTiles = useCallback(async () => {
    const md = mapDataRef.current;
    const proj = projectRef.current;
    if (!proj || !md) return;
    setLoading(true);
    try {
      await saveMap(proj.path, md.id, md.tiles, md.width, md.height);
      updateMapDirty(false);
    } catch (err) {
      setError(`Save failed: ${err}`);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [updateMapDirty]);

  const cancelMapTiles = useCallback(() => {
    updateMapDirty(false);
  }, [updateMapDirty]);

  // Register the current map with the global save context.
  // ID changes when the map changes, which auto-unregisters the old map.
  useEditorRegistration(
    currentMapId != null ? `map-${currentMapId}` : "map-none",
    saveMapTiles,
    cancelMapTiles,
    mapIsDirty
  );

  // ── Project loading ────────────────────────────────────────────────────────

  const handleOpenProject = useCallback(async (path: string) => {
    const pbsIndexRequest = ++pbsIndexLoadRef.current;
    ++mapLoadRequestRef.current;
    try {
      setLoading(true);
      setError(null);

      // Run a read-only preflight before loading any project data.
      const validation = await validateProject(path);
      if (!validation.valid) {
        setError(`This folder cannot be opened as an RMXP project:\n\n${validation.errors.map((item) => `• ${item}`).join("\n")}`);
        return;
      }

      if (validation.warnings.length > 0) {
        const versionLabel = validation.essentials_version
          ? `Detected Essentials version: ${validation.essentials_version} (${validation.version_detection}).\n\n`
          : "Essentials version: Unknown.\n\n";
        const proceed = await confirm(
          `${versionLabel}Project compatibility check:\n\n${validation.warnings.map((item) => `• ${item}`).join("\n")}\n\nAUBOES officially supports Pokémon Essentials v21.1 and v22. Unsupported versions may behave unexpectedly. Continue opening this project?`
        );
        if (!proceed) return;
      }

      // Do not abandon unsaved edits when switching to a different project.
      // Save every registered editor before changing the active project; if any
      // save fails, the catch below keeps the current project open.
      if (projectRef.current?.path && projectRef.current.path !== path && dirtyCount > 0) {
        const choice = await askUnsavedChoice("The current project has unsaved changes. Save or discard them before switching projects?");
        if (choice === "cancel") return;
        if (choice === "save") await saveAll();
        else discardAll();
      }

      const openedProject = await openProject(path);
      const proj = {
        ...openedProject,
        essentials_version: validation.essentials_version,
        version_detection: validation.version_detection,
      };

      // Update ref immediately so handleSelectMap sees the new project path.
      projectRef.current = proj;
      setProject(proj);
      setRecentProjects((previous) => [
        { name: proj.name, path: proj.path },
        ...previous.filter((item) => item.path !== proj.path),
      ].slice(0, 8));
      buildPbsIndex(proj.path)
        .then((index) => {
          if (pbsIndexLoadRef.current === pbsIndexRequest && projectRef.current?.path === proj.path) {
            setPbsIndex(index);
          }
        })
        .catch(() => {});

      setMapData(null);
      mapDataRef.current = null;
      setTilesetInfo(null);
      setTilesetImage(null);
      setAutotileImages([null, null, null, null, null, null, null]);
      setCurrentMapId(null);
      currentMapIdRef.current = null;
      updateMapDirty(false);

      try {
        const names = await listTilesetNames(proj.path);
        setTilesetNames(names);
      } catch (err) {
        console.warn("Failed to load tileset names:", err);
      }

      try {
        const sys = await loadSystemData(proj.path);
        setStartPosition({ mapId: sys.start_map_id, x: sys.start_x, y: sys.start_y });
      } catch (err) {
        console.warn("Failed to load system start position:", err);
      }

      if (proj.edit_map_id) {
        // skipGuard=true: dirty state was cleared above; no need to prompt.
        await handleSelectMap(proj.edit_map_id, true);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [dirtyCount, saveAll, discardAll, askUnsavedChoice]);

  const handleBrowseProject = useCallback(async () => {
    try {
      const selected = await showFolderPicker();
      if (selected) await handleOpenProject(selected);
    } catch (err) {
      setError(`Dialog error: ${err}`);
    }
  }, [handleOpenProject]);

  // ── Map selection ──────────────────────────────────────────────────────────

  /**
   * Load a map. Dirty tile edits are saved automatically before switching maps,
   * so map navigation never interrupts the user with an unsaved-changes prompt.
   * Pass skipGuard=true when reloading the current map or after a project reset.
   */
  const handleSelectMap = useCallback(async (mapId: number, skipGuard = false) => {
    const path = projectRef.current?.path;
    if (!path) return;
    const requestId = ++mapLoadRequestRef.current;

    // Save the current map quietly before leaving it. This prevents edits from
    // being lost when its editor registration is replaced by the next map.
    if (
      !skipGuard &&
      currentMapIdRef.current !== null &&
      mapId !== currentMapIdRef.current &&
      mapIsDirtyRef.current
    ) {
      try {
        await saveMapTiles();
      } catch {
        // saveMapTiles already reports the error; remain on the current map.
        return;
      }
      if (mapLoadRequestRef.current !== requestId || projectRef.current?.path !== path) return;
    }

    try {
      setLoading(true);
      setError(null);

      // Keep the current map visible until the requested map and its graphics
      // have all loaded. A newer selection invalidates this request.
      const data = await loadMap(path, mapId);
      if (mapLoadRequestRef.current !== requestId || projectRef.current?.path !== path) return;

      const tileset = await loadTileset(path, data.tileset_id);
      if (mapLoadRequestRef.current !== requestId || projectRef.current?.path !== path) return;

      console.log("[App] Loading images for tileset:", tileset.tileset_name, "autotiles:", tileset.autotile_names);
      const images = await loadAllTilesetImages(path, tileset.tileset_name, tileset.autotile_names);
      if (mapLoadRequestRef.current !== requestId || projectRef.current?.path !== path) return;

      console.log("[App] Images loaded:", {
        tileset: images.tileset ? `${images.tileset.width}x${images.tileset.height}` : "null",
        autotiles: images.autotiles.map((a, i) => a ? `[${i}]${a.width}x${a.height}` : `[${i}]null`),
      });
      setCurrentMapId(mapId);
      currentMapIdRef.current = mapId;
      setMapData(data);
      mapDataRef.current = data;
      setTilesetInfo(tileset);
      setTilesetImage(images.tileset);
      setAutotileImages(images.autotiles);
      mapIsDirtyRef.current = false;
      setMapIsDirty(false);
    } catch (err) {
      if (mapLoadRequestRef.current === requestId && projectRef.current?.path === path) {
        setError(String(err));
      }
    } finally {
      if (mapLoadRequestRef.current === requestId) setLoading(false);
    }
  }, [saveMapTiles]);

  const handleMapDirty = useCallback(() => {
    updateMapDirty(true);
  }, [updateMapDirty]);

  // Open event editor on double-click
  const handleOpenEvent = useCallback((eventId: number, eventName: string) => {
    setEditingEvent({ eventId, eventName });
  }, []);

  // ── Map management handlers ────────────────────────────────────────────────

  const handleCreateMap = useCallback((parentId: number) => {
    setCreateMapParentId(parentId);
  }, []);

  const handleConfirmCreateMap = useCallback(
    async (name: string, parentId: number, width: number, height: number, tilesetId: number) => {
      const proj = projectRef.current;
      if (!proj) return;
      try {
        setCreateMapParentId(null);
        setLoading(true);
        setError(null);
        const [newId, updatedInfos] = await createMap(
          proj.path, name, parentId, width, height, tilesetId
        );
        setProject({ ...proj, map_infos: updatedInfos });
        projectRef.current = { ...proj, map_infos: updatedInfos };
        // Guard runs here: if map tiles are dirty the user will be prompted.
        await handleSelectMap(newId);
      } catch (err) {
        setError(`Create failed: ${err}`);
      } finally {
        setLoading(false);
      }
    },
    [handleSelectMap]
  );

  const handleDeleteMap = useCallback(
    async (mapId: number, mapName: string) => {
      const proj = projectRef.current;
      if (!proj) return;
      if (confirmDeleteMaps && !(await confirm(`Delete map [${String(mapId).padStart(3, "0")}] "${mapName}"?\n\nThis cannot be undone.`))) {
        return;
      }
      try {
        setLoading(true);
        setError(null);
        const updatedInfos = await deleteMap(proj.path, mapId);
        setProject({ ...proj, map_infos: updatedInfos });
        projectRef.current = { ...proj, map_infos: updatedInfos };
        if (currentMapIdRef.current === mapId) {
          setCurrentMapId(null);
          currentMapIdRef.current = null;
          setMapData(null);
          mapDataRef.current = null;
        }
      } catch (err) {
        setError(`Delete failed: ${err}`);
      } finally {
        setLoading(false);
      }
    },
    [confirmDeleteMaps]
  );

  const handleRenameMap = useCallback(async (mapId: number, currentName: string) => {
    const proj = projectRef.current;
    if (!proj) return;
    const newName = prompt("Rename map:", currentName);
    if (!newName || newName === currentName) return;
    try {
      setLoading(true);
      setError(null);
      await renameMap(proj.path, mapId, newName);
      const updatedInfos = { ...proj.map_infos };
      if (updatedInfos[mapId]) {
        updatedInfos[mapId] = { ...updatedInfos[mapId], name: newName };
      }
      setProject({ ...proj, map_infos: updatedInfos });
      projectRef.current = { ...proj, map_infos: updatedInfos };
    } catch (err) {
      setError(`Rename failed: ${err}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleMapProperties = useCallback((mapId: number) => {
    setPropsMapId(mapId);
  }, []);

  const handleMapPropertiesSaved = useCallback(async (props: MapProperties) => {
    const proj = projectRef.current;
    if (!proj) return;
    setPropsMapId(null);

    const updatedInfos = { ...proj.map_infos };
    if (updatedInfos[props.id]) {
      updatedInfos[props.id] = { ...updatedInfos[props.id], name: props.name };
    }
    setProject({ ...proj, map_infos: updatedInfos });
    projectRef.current = { ...proj, map_infos: updatedInfos };

    if (currentMapIdRef.current === props.id) {
      // Reload the same map — skip the guard (we're not switching maps).
      await handleSelectMap(props.id, true);
    }
  }, [handleSelectMap]);

  // Close the event editor and reload the current map so any saved changes to the
  // event (graphic, name, position) are reflected on the canvas immediately.
  const handleCloseEventEditor = useCallback(async () => {
    setEditingEvent(null);
    const mapId = currentMapIdRef.current;
    if (mapId !== null) {
      await handleSelectMap(mapId, true);
    }
  }, [handleSelectMap]);

  // ── Event management handlers ──────────────────────────────────────────────

  const handleCreateEvent = useCallback(async (x: number, y: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || mapId === null || !mapDataRef.current) return;
    const projectPath = proj.path;
    try {
      setError(null);
      const [newEvent, updatedEvents] = await createEvent(projectPath, mapId, x, y);
      if (projectRef.current?.path !== projectPath || currentMapIdRef.current !== mapId) return;
      const latestMapData = mapDataRef.current;
      if (!latestMapData) return;
      const updatedMapData = { ...latestMapData, events: updatedEvents };
      setMapData(updatedMapData);
      mapDataRef.current = updatedMapData;
      setEditingEvent({ eventId: newEvent.id, eventName: newEvent.name });
    } catch (err) {
      setError(`Create event failed: ${err}`);
    }
  }, []);

  const handleDeleteEvent = useCallback(async (eventId: number, eventName: string) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || mapId === null || !mapDataRef.current) return;
    const projectPath = proj.path;
    if (confirmDeleteEvents && !(await confirm(`Delete event "${eventName}" (ID: ${eventId})?\n\nThis cannot be undone.`))) return;
    if (projectRef.current?.path !== projectPath || currentMapIdRef.current !== mapId) return;
    try {
      setError(null);
      const updatedEvents = await deleteEvent(projectPath, mapId, eventId);
      if (projectRef.current?.path !== projectPath || currentMapIdRef.current !== mapId) return;
      const latestMapData = mapDataRef.current;
      if (!latestMapData) return;
      const updatedMapData = { ...latestMapData, events: updatedEvents };
      setMapData(updatedMapData);
      mapDataRef.current = updatedMapData;
    } catch (err) {
      setError(`Delete event failed: ${err}`);
    }
  }, [confirmDeleteEvents]);

  // Set starting position: load System, patch, save, update local state
  const handleSetStartPosition = useCallback(async (x: number, y: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || mapId === null) return;
    try {
      const sys = await loadSystemData(proj.path);
      await saveSystemData(proj.path, { ...sys, start_map_id: mapId, start_x: x, start_y: y });
      setStartPosition({ mapId, x, y });
    } catch (err) {
      setError(`Set starting point failed: ${err}`);
    }
  }, []);

  // Copy event: load full data and store in clipboard
  const handleCopyEvent = useCallback(async (eventId: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || mapId === null) return;
    try {
      const evt = await loadEvent(proj.path, mapId, eventId);
      setClipboardEvent(evt);
    } catch (err) {
      setError(`Copy event failed: ${err}`);
    }
  }, []);

  // Paste event: create at target tile, overwrite with clipboard data
  const handlePasteEvent = useCallback(async (tileX: number, tileY: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || !mapDataRef.current || mapId === null || !clipboardEvent) return;
    const projectPath = proj.path;
    try {
      setError(null);
      const [newEvent, updatedEvents] = await createEvent(projectPath, mapId, tileX, tileY);
      const pasted: RpgEvent = { ...clipboardEvent, id: newEvent.id, x: tileX, y: tileY };
      await saveEvent(projectPath, mapId, pasted);
      if (projectRef.current?.path !== projectPath || currentMapIdRef.current !== mapId) return;
      // Build updated EventInfo from clipboard data
      const firstPage = clipboardEvent.pages[0];
      const pastedInfo: EventInfo = {
        id: newEvent.id,
        name: clipboardEvent.name,
        x: tileX,
        y: tileY,
        page_count: clipboardEvent.pages.length,
        graphic_name: firstPage?.graphic.character_name ?? "",
        graphic_tile_id: firstPage?.graphic.tile_id ?? 0,
        graphic_direction: firstPage?.graphic.direction ?? 2,
        graphic_pattern: firstPage?.graphic.pattern ?? 0,
      };
      const finalEvents = updatedEvents.map(e => e.id === newEvent.id ? pastedInfo : e);
      const latestMapData = mapDataRef.current;
      if (!latestMapData) return;
      const updatedMapData = { ...latestMapData, events: finalEvents };
      setMapData(updatedMapData);
      mapDataRef.current = updatedMapData;
    } catch (err) {
      setError(`Paste event failed: ${err}`);
    }
  }, [clipboardEvent]);

  const handleMoveEvent = useCallback(async (eventId: number, x: number, y: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || !mapDataRef.current || mapId === null) return;
    const projectPath = proj.path;
    try {
      const event = await loadEvent(projectPath, mapId, eventId);
      event.x = x;
      event.y = y;
      await saveEvent(projectPath, mapId, event);
      if (projectRef.current?.path !== projectPath || currentMapIdRef.current !== mapId) return;
      const latestMapData = mapDataRef.current;
      if (!latestMapData) return;
      const updated = { ...latestMapData, events: latestMapData.events.map(item => item.id === eventId ? { ...item, x, y } : item) };
      setMapData(updated);
      mapDataRef.current = updated;
    } catch (err) {
      setError(`Move event failed: ${err}`);
    }
  }, []);

  const handleSaveEventPreset = useCallback(async (eventId: number) => {
    const proj = projectRef.current;
    const mapId = currentMapIdRef.current;
    if (!proj || mapId === null) return;
    try {
      const event = await loadEvent(proj.path, mapId, eventId);
      const key = `essentials-studio-event-presets:${proj.path}`;
      const existing = JSON.parse(localStorage.getItem(key) || "[]") as Array<{ id: string; name: string; event: RpgEvent }>;
      const preset = { id: `${Date.now()}-${eventId}`, name: event.name || `Event ${eventId}`, event };
      localStorage.setItem(key, JSON.stringify([...existing, preset]));
      window.dispatchEvent(new CustomEvent("essentials-studio-event-presets-updated", { detail: { key } }));
    } catch (err) {
      setError(`Save event preset failed: ${err}`);
    }
  }, []);

  const handleSelectEventPreset = useCallback((event: RpgEvent) => {
    setClipboardEvent(event);
  }, []);

  const handleLaunchGame = useCallback(async () => {
    const proj = projectRef.current;
    if (!proj || launchingGame) return;
    setLaunchingGame(true);
    try {
      // Never start the game with unsaved editor changes.
      await saveAll();
      await launchGame(proj.path);
    } catch (err) {
      setError(`Playtest failed: ${err}`);
    } finally {
      setLaunchingGame(false);
    }
  }, [launchingGame, saveAll]);

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────

  const closeTopmostMenu = useCallback(() => {
    if (showRecovery) { setShowRecovery(false); return true; }
    if (showSettings) { setShowSettings(false); return true; }
    if (showSoundTest) { setShowSoundTest(false); return true; }
    if (showPluginLibrary) { setShowPluginLibrary(false); return true; }
    if (showGraphicPreviewer) { setShowGraphicPreviewer(false); return true; }
    if (createMapParentId !== null) { setCreateMapParentId(null); return true; }
    if (propsMapId !== null) { setPropsMapId(null); return true; }
    if (editingEvent) { void handleCloseEventEditor(); return true; }
    if (showPbs) { setShowPbs(false); return true; }
    if (showScripts) { setShowScripts(false); return true; }
    if (showDatabase) { setShowDatabase(false); return true; }
    return false;
  }, [
    showRecovery, showSettings, showSoundTest, showGraphicPreviewer, showPluginLibrary,
    createMapParentId, propsMapId, editingEvent, handleCloseEventEditor,
    showPbs, showScripts, showDatabase,
  ]);

  // Escape closes the topmost open dialog/editor. Optional two-press protection
  // helps prevent accidentally dismissing a window while working.
  useEffect(() => {
    const clearEscapePrompt = () => {
      if (escapeCloseTimerRef.current !== null) {
        window.clearTimeout(escapeCloseTimerRef.current);
        escapeCloseTimerRef.current = null;
      }
      setEscapeClosePending(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const hasOpenMenu = showRecovery || showSettings || showSoundTest || showGraphicPreviewer ||
          createMapParentId !== null || propsMapId !== null || !!editingEvent ||
          showPbs || showScripts || showDatabase;
        if (!hasOpenMenu) {
          clearEscapePrompt();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (escapeRequiresDoublePress) {
          if (escapeClosePending) {
            clearEscapePrompt();
            closeTopmostMenu();
          } else {
            setEscapeClosePending(true);
            escapeCloseTimerRef.current = window.setTimeout(clearEscapePrompt, 1500);
          }
        } else {
          clearEscapePrompt();
          closeTopmostMenu();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (target?.isContentEditable || tagName === "input" || tagName === "textarea" || tagName === "select") return;
      if (matchesKeybind(e, keybinds.save)) {
        e.preventDefault();
        saveAll();
      }
      if (matchesKeybind(e, keybinds.openProject)) {
        e.preventDefault();
        handleBrowseProject();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    saveAll, handleBrowseProject, keybinds, closeTopmostMenu, escapeRequiresDoublePress,
    escapeClosePending, showRecovery, showSettings, showSoundTest, showGraphicPreviewer, showPluginLibrary,
    createMapParentId, propsMapId, editingEvent, showPbs, showScripts, showDatabase,
  ]);

  // ── Welcome screen ─────────────────────────────────────────────────────────

  if (!project) {
    return (
      <div className="app">
        <div className="app-titlebar">
          <div className="app-titlebar-left">
            <span className="app-title">AUBOES — Essentials Studio</span>
            <button className="app-titlebar-btn" onClick={handleBrowseProject} disabled={loading}>Open</button>
            <button className="app-titlebar-btn" onClick={() => setShowSettings(true)}>⚙ Settings</button>
            <button className="app-titlebar-btn" onClick={() => setShowPluginLibrary(true)}>Plugins</button>
            <button className="app-titlebar-btn" disabled title="Open a project to access Recovery">↶ Recovery</button>
          </div>
          <div className="app-titlebar-center"><button className="app-titlebar-btn app-titlebar-btn--play" disabled>▶ Playtest</button></div>
          <div className="app-titlebar-right">
            <button className="app-titlebar-btn" disabled>Database</button>
            <button className="app-titlebar-btn" disabled>Scripts</button>
            <button className="app-titlebar-btn" disabled>PBS Editor</button>
            <button className="app-titlebar-btn" onClick={() => setShowPluginLibrary(true)}>Plugins</button>
            <button className="app-titlebar-btn" disabled>♫ Sound Test</button>
            {loading && <span className="app-loading">Loading...</span>}
          </div>
        </div>
        <div className="app-welcome">
          <div className="app-welcome-content">
            <h1>AUBOES</h1>
            <p>Alan's Unofficial Build Of Essentials Studio</p>
            <button
              className="app-welcome-btn"
              onClick={handleBrowseProject}
              disabled={loading}
            >
              {loading ? "Opening..." : "Open Project Folder"}
            </button>
            <p className="app-welcome-hint">
              Select a folder containing a Game.rxproj file
              <br />
              <span style={{ opacity: 0.6 }}>Shortcut: Cmd+O</span>
            </p>
            {recentProjects.length > 0 && (
              <section className="app-recent-projects" aria-label="Recent projects">
                <div className="app-recent-projects-heading">
                  <h2>Recent Projects</h2>
                  <button onClick={() => setRecentProjects([])}>Clear</button>
                </div>
                <div className="app-recent-project-list">
                  {recentProjects.map((item) => (
                    <button
                      className="app-recent-project"
                      key={item.path}
                      onClick={() => void handleOpenProject(item.path)}
                      disabled={loading}
                      title={item.path}
                    >
                      <span className="app-recent-project-name">{item.name}</span>
                      <span className="app-recent-project-path">{item.path}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
          {error && (
            <div className="app-error">
              <span>{error}</span>
              <button onClick={() => setError(null)}>x</button>
            </div>
          )}
        </div>
        {settingsModal}
        {showPluginLibrary && <PluginLibrary onClose={() => setShowPluginLibrary(false)} />}
        {unsavedChoiceMessage && (
          <div className="unsaved-choice-overlay" role="presentation">
            <section className="unsaved-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-choice-title">
              <h2 id="unsaved-choice-title">Unsaved Changes</h2>
              <p>{unsavedChoiceMessage}</p>
              <div className="unsaved-choice-actions">
                <button className="unsaved-choice-save" onClick={() => finishUnsavedChoice("save")}>Save</button>
                <button className="unsaved-choice-discard" onClick={() => finishUnsavedChoice("discard")}>Discard</button>
                <button onClick={() => finishUnsavedChoice("cancel")}>Cancel</button>
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  // ── Main UI ────────────────────────────────────────────────────────────────

  return (
    <div className="app">
      {/* Title bar — * reflects all dirty editors via dirtyCount */}
      <div className="app-titlebar">
        <div className="app-titlebar-left">
          <span className="app-title">AUBOES — {project.name}{dirtyCount > 0 ? " *" : ""}</span>
          <button className="app-titlebar-btn" onClick={handleBrowseProject}>Open</button>
          <button className="app-titlebar-btn" onClick={() => setShowSettings(true)}>⚙ Settings</button>
          <button className="app-titlebar-btn" onClick={async () => {
            if (dirtyCount > 0) {
              const choice = await askUnsavedChoice("There are unsaved changes. Save or discard them before opening Project Recovery?");
              if (choice === "cancel") return;
              if (choice === "save") {
                try { await saveAll(); } catch (err) { setError(`Could not save pending changes: ${String(err)}`); return; }
              } else {
                discardAll();
              }
            }
            setShowRecovery(true);
          }}>↶ Recovery</button>
        </div>
        <div className="app-titlebar-center">
          <button className="app-titlebar-btn app-titlebar-btn--play" onClick={handleLaunchGame} disabled={launchingGame}
            title={launchingGame ? "Saving changes and launching the game..." : "Save changes and launch Game.exe"}>
            {launchingGame ? "Launching..." : "▶ Playtest"}
          </button>
        </div>
        <div className="app-titlebar-right">
          <button className="app-titlebar-btn" onClick={() => setShowDatabase(true)}>Database</button>
          <button className="app-titlebar-btn" onClick={() => setShowScripts(true)}>Scripts</button>
          <button className="app-titlebar-btn" onClick={() => setShowPbs(true)}>PBS Editor</button>
          <button className="app-titlebar-btn" onClick={() => setShowSoundTest(true)}>♫ Sound Test</button>
          <button className="app-titlebar-btn" onClick={() => setShowGraphicPreviewer(true)}>▧ Graphic Previewer</button>
          {loading && <span className="app-loading">Loading...</span>}
        </div>
      </div>

      {/* Main layout — map editor always visible */}
      <div className="app-body">
        {/* Left: Map tree */}
        <MapTreePanel
          mapInfos={project.map_infos}
          currentMapId={currentMapId}
          onSelectMap={(id) => handleSelectMap(id)}
          onCreateMap={handleCreateMap}
          onDeleteMap={handleDeleteMap}
          onRenameMap={handleRenameMap}
          onMapProperties={handleMapProperties}
        />

        {/* Center: Map editor */}
        <MapEditor
          mapData={mapData}
          tilesetInfo={tilesetInfo}
          tilesetImage={tilesetImage}
          autotileImages={autotileImages}
          animateAutotiles={animateAutotiles}
          darkMode={darkMode}
          showMapGridByDefault={showMapGridByDefault}
          rightClickAction={mapRightClickAction}
          defaultZoom={defaultMapZoom}
          keybinds={keybinds}
          projectPath={project.path}
          selectedTileId={selectedTileId}
          selectedTileBrush={selectedTileBrush}
          selectedAutotilePattern={selectedAutotilePattern}
          onSelectTile={(tileId) => { setSelectedTileId(tileId); setSelectedTileBrush(null); }}
          onSelectTileBrush={setSelectedTileBrush}
          currentMapId={currentMapId ?? undefined}
          startPosition={startPosition ?? undefined}
          hasClipboardEvent={clipboardEvent !== null}
          onMapDirty={handleMapDirty}
          onOpenEvent={handleOpenEvent}
          onCreateEvent={handleCreateEvent}
          onDeleteEvent={handleDeleteEvent}
          onSetStartPosition={handleSetStartPosition}
          onCopyEvent={handleCopyEvent}
          onPasteEvent={handlePasteEvent}
          onMoveEvent={handleMoveEvent}
          onSaveEventPreset={handleSaveEventPreset}
        />

        {/* Right: Tileset palette */}
        <TilesetPalette
          tilesetInfo={tilesetInfo}
          tilesetImage={tilesetImage}
          autotileImages={autotileImages}
          selectedTileId={selectedTileId}
          selectedTileBrush={selectedTileBrush}
          onSelectTile={(tileId) => { setSelectedTileId(tileId); setSelectedTileBrush(null); }}
          onSelectTileBrush={setSelectedTileBrush}
          onSelectAutotilePattern={setSelectedAutotilePattern}
          keybinds={keybinds}
          projectPath={project.path}
          showEventPresetGraphics={showEventPresetGraphics}
          rememberAssetsTab={rememberAssetsTab}
          onSelectEventPreset={handleSelectEventPreset}
        />
      </div>

      {showRecovery && (
        <ProjectRecoveryDialog
          projectPath={project.path}
          confirmDeleteBackups={confirmDeleteBackups}
          onClose={() => setShowRecovery(false)}
          onRestored={async () => {
            const mapId = currentMapIdRef.current;
            if (mapId !== null) await handleSelectMap(mapId, true);
            const restoredProjectPath = project.path;
            const pbsIndexRequest = ++pbsIndexLoadRef.current;
            const restoredPbsIndex = await buildPbsIndex(restoredProjectPath);
            if (pbsIndexLoadRef.current === pbsIndexRequest && projectRef.current?.path === restoredProjectPath) {
              setPbsIndex(restoredPbsIndex);
            }
            setShowDatabase(false);
            setShowScripts(false);
            setShowPbs(false);
          }}
        />
      )}

      {/* Database editor modal */}
      {showDatabase && (
        <div className="editor-modal-overlay">
          <div className="editor-modal">
            <DatabaseEditor projectPath={project.path} onClose={() => setShowDatabase(false)} />
          </div>
        </div>
      )}

      {/* PBS Data editor modal */}
      {showPbs && (
        <div className="editor-modal-overlay">
          <div className="editor-modal">
            <PbsEntityEditor
              projectPath={project.path}
              essentialsVersion={project.essentials_version ?? null}
              mapNames={new Map(Object.entries(project.map_infos).map(([k, v]) => [Number(k), v.name]))}
              onClose={() => setShowPbs(false)}
            />
          </div>
        </div>
      )}

      {/* Script editor modal */}
      {showScripts && (
        <div className="editor-modal-overlay">
          <div className="editor-modal">
            <ScriptEditor projectPath={project.path} darkMode={darkMode} onClose={() => setShowScripts(false)} />
          </div>
        </div>
      )}

      {/* Event editor modal */}
      {editingEvent && currentMapId && (
        <EventEditor
          projectPath={project.path}
          mapId={currentMapId}
          eventId={editingEvent.eventId}
          eventName={editingEvent.eventName}
          onClose={handleCloseEventEditor}
          mapInfos={project.map_infos}
          pbsIndex={pbsIndex}
        />
      )}

      {/* Map properties dialog */}
      {propsMapId !== null && (
        <MapPropertiesDialog
          projectPath={project.path}
          mapId={propsMapId}
          tilesetNames={tilesetNames}
          onClose={() => setPropsMapId(null)}
          onSaved={handleMapPropertiesSaved}
        />
      )}

      {/* Create map dialog */}
      {createMapParentId !== null && (
        <CreateMapDialog
          mapInfos={project.map_infos}
          tilesetNames={tilesetNames}
          defaultParentId={createMapParentId}
          onConfirm={handleConfirmCreateMap}
          onClose={() => setCreateMapParentId(null)}
        />
      )}

      {settingsModal}

      {unsavedChoiceMessage && (
        <div className="unsaved-choice-overlay" role="presentation">
          <section className="unsaved-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-choice-title">
            <h2 id="unsaved-choice-title">Unsaved Changes</h2>
            <p>{unsavedChoiceMessage}</p>
            <div className="unsaved-choice-actions">
              <button className="unsaved-choice-save" onClick={() => finishUnsavedChoice("save")}>Save</button>
              <button className="unsaved-choice-discard" onClick={() => finishUnsavedChoice("discard")}>Discard</button>
              <button onClick={() => finishUnsavedChoice("cancel")}>Cancel</button>
            </div>
          </section>
        </div>
      )}

      {escapeClosePending && (
        <div className="escape-close-prompt" role="status" aria-live="polite">
          Press <kbd>Esc</kbd> again to close
        </div>
      )}

      {showPluginLibrary && <PluginLibrary onClose={() => setShowPluginLibrary(false)} />}

      {showGraphicPreviewer && project && (
        <GraphicPreviewer projectPath={project.path} onClose={() => setShowGraphicPreviewer(false)} />
      )}

      {showSoundTest && project && (
        <div className="editor-modal-overlay sound-test-overlay" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setShowSoundTest(false);
        }}>
          <section className="sound-test-dialog" role="dialog" aria-modal="true" aria-labelledby="sound-test-title">
            <header className="sound-test-header">
              <div><h2 id="sound-test-title">Sound Test</h2><p>Preview audio assets from the current project.</p></div>
              <button className="app-settings-close" onClick={() => setShowSoundTest(false)} aria-label="Close Sound Test">×</button>
            </header>
            <div className="sound-test-content">
              <label><span>Audio type</span>
                <select value={soundTestType} onChange={(e) => setSoundTestType(e.target.value)}>
                  <option value="bgm">BGM</option><option value="bgs">BGS</option><option value="me">ME</option><option value="se">SE</option>
                </select>
              </label>
              <label><span>Audio file</span>
                <select value={selectedSound} onChange={(e) => setSelectedSound(e.target.value)} disabled={soundTestLoading || soundTestFiles.length === 0}>
                  {soundTestFiles.length === 0 && <option value="">{soundTestLoading ? "Loading files..." : "No audio files found"}</option>}
                  {soundTestFiles.map((file) => <option value={file} key={file}>{file}</option>)}
                </select>
              </label>
              <label className="sound-test-volume"><span>Volume <strong>{Math.round(soundTestVolume * 100)}%</strong></span>
                <input type="range" min="0" max="1" step="0.05" value={soundTestVolume} onChange={(e) => setSoundTestVolume(Number(e.target.value))} />
              </label>
              {soundTestError && <p className="sound-test-error">{soundTestError}</p>}
              <div className="sound-test-actions">
                <button className="sound-test-play" onClick={() => void handleSoundTestPlay()} disabled={!selectedSound || soundTestLoading}>▶ Play</button>
                <button onClick={() => void handleSoundTestStop()}>■ Stop</button>
              </div>
            </div>
          </section>
        </div>
      )}

            {/* Error display */}
      {error && (
        <div className="app-error">
          <span>{error}</span>
          <button onClick={() => setError(null)}>x</button>
        </div>
      )}
    </div>
  );
}

function App() {
  return (
    <ProjectSaveProvider>
      <AppContent />
    </ProjectSaveProvider>
  );
}

export default App;
