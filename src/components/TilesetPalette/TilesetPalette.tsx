import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { TilesetRenderInfo, RpgEvent } from "../../types";
import { TILE_SIZE, FIRST_REGULAR_TILE } from "../../types";
import { renderAutotilePattern } from "../../services/autotileData";
import { loadCharacterImage } from "../../services/imageLoader";
import { matchesKeybind, formatKeybind } from "../../services/keybinds";
import "./TilesetPalette.css";

interface Props {
  tilesetInfo: TilesetRenderInfo | null;
  tilesetImage: HTMLImageElement | null;
  autotileImages: (HTMLImageElement | null)[];
  selectedTileId: number;
  selectedTileBrush?: { width: number; height: number; tiles: number[] } | null;
  onSelectTile: (tileId: number) => void;
  onSelectTileBrush?: (brush: { width: number; height: number; tiles: number[] } | null) => void;
  onSelectAutotilePattern?: (exact: boolean) => void;
  keybinds?: Record<string, string>;
  projectPath?: string;
  showEventPresetGraphics?: boolean;
  rememberAssetsTab?: boolean;
  onSelectEventPreset?: (event: RpgEvent) => void;
}

type PaletteTab = "tiles" | "autotiles" | "properties" | "presets";

/**
 * Tileset palette panel.
 *
 * Displays the tileset image as a clickable grid of 32×32 tiles
 * (8 columns wide, matching RMXP's tileset layout).
 * Also shows autotile previews and tile properties.
 */
export function TilesetPalette({
  tilesetInfo,
  tilesetImage,
  autotileImages,
  selectedTileId,
  selectedTileBrush,
  onSelectTile,
  onSelectTileBrush,
  onSelectAutotilePattern,
  keybinds = {},
  projectPath,
  showEventPresetGraphics = true,
  rememberAssetsTab = false,
  onSelectEventPreset,
}: Props) {
  const [activeTab, setActiveTab] = useState<PaletteTab>(() => {
    if (!rememberAssetsTab) return "tiles";
    try {
      const saved = localStorage.getItem("essentials-studio-last-assets-tab");
      return saved === "tiles" || saved === "autotiles" || saved === "properties" || saved === "presets" ? saved : "tiles";
    } catch { return "tiles"; }
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverTileId, setHoverTileId] = useState<number | null>(null);
  const [tileSelection, setTileSelection] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const tileSelectionStart = useRef<{ x: number; y: number } | null>(null);
  const [eventPresets, setEventPresets] = useState<Array<{ id: string; name: string; event: RpgEvent }>>([]);
  const [presetSearch, setPresetSearch] = useState("");
  const [expandedAutotileSlot, setExpandedAutotileSlot] = useState<number | null>(null);
  const [viewingPreset, setViewingPreset] = useState<{ id: string; name: string; event: RpgEvent } | null>(null);
  const [presetContextMenu, setPresetContextMenu] = useState<{ x: number; y: number; preset: { id: string; name: string; event: RpgEvent } } | null>(null);

  useEffect(() => {
    if (!rememberAssetsTab) return;
    try { localStorage.setItem("essentials-studio-last-assets-tab", activeTab); } catch {}
  }, [activeTab, rememberAssetsTab]);

  useEffect(() => {
    if (!projectPath) { setEventPresets([]); return; }
    const key = `essentials-studio-event-presets:${projectPath}`;
    const reload = () => {
      try { setEventPresets(JSON.parse(localStorage.getItem(key) || "[]")); }
      catch { setEventPresets([]); }
    };
    reload();
    window.addEventListener("essentials-studio-event-presets-updated", reload);
    return () => window.removeEventListener("essentials-studio-event-presets-updated", reload);
  }, [projectPath]);

  useEffect(() => {
    const closeContextMenu = () => setPresetContextMenu(null);
    window.addEventListener("click", closeContextMenu);
    window.addEventListener("scroll", closeContextMenu, true);
    return () => {
      window.removeEventListener("click", closeContextMenu);
      window.removeEventListener("scroll", closeContextMenu, true);
    };
  }, []);

  useEffect(() => {
    const openPresets = () => setActiveTab("presets");
    window.addEventListener("essentials-studio-show-presets", openPresets);
    return () => window.removeEventListener("essentials-studio-show-presets", openPresets);
  }, []);

  // Alt+1..4 switches the Assets tabs without interfering with text entry.
  useEffect(() => {
    const handleAssetTabShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (target?.isContentEditable || tagName === "input" || tagName === "textarea" || tagName === "select") return;
      const tabBindings: Array<[string, PaletteTab]> = [
        ["tilesTab", "tiles"], ["autotilesTab", "autotiles"],
        ["propertiesTab", "properties"], ["presetsTab", "presets"],
      ];
      for (const [action, tab] of tabBindings) {
        if (matchesKeybind(event, keybinds[action])) {
          event.preventDefault();
          setActiveTab(tab);
          return;
        }
      }
    };
    window.addEventListener("keydown", handleAssetTabShortcut);
    return () => window.removeEventListener("keydown", handleAssetTabShortcut);
  }, [keybinds]);

  // Keep the visible asset tab and hover information in sync when a tile
  // is picked from the map canvas rather than from this palette.
  useEffect(() => {
    setHoverTileId(null);
    if (selectedTileId >= FIRST_REGULAR_TILE) {
      setActiveTab("tiles");
    } else if (selectedTileId >= 48) {
      const slot = Math.floor(selectedTileId / 48) - 1;
      if (slot >= 0 && slot < (tilesetInfo?.autotile_names.length ?? 0)) {
        setActiveTab("autotiles");
        setExpandedAutotileSlot(slot);
      }
    }
  }, [selectedTileId, tilesetInfo?.autotile_names.length]);

  // Render the tileset grid onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tilesetImage || activeTab !== "tiles") return;

    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    // Canvas is 8 tiles wide (256px), height matches tileset
    const cols = 8;
    const rows = Math.ceil(tilesetImage.height / TILE_SIZE);
    canvas.width = cols * TILE_SIZE;
    canvas.height = rows * TILE_SIZE;

    // Draw the tileset image
    ctx.drawImage(tilesetImage, 0, 0);

    // Draw grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * TILE_SIZE, 0);
      ctx.lineTo(x * TILE_SIZE, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * TILE_SIZE);
      ctx.lineTo(canvas.width, y * TILE_SIZE);
      ctx.stroke();
    }

    // Highlight selected tile
    if (selectedTileId >= FIRST_REGULAR_TILE) {
      const idx = selectedTileId - FIRST_REGULAR_TILE;
      const sx = (idx % 8) * TILE_SIZE;
      const sy = Math.floor(idx / 8) * TILE_SIZE;
      ctx.strokeStyle = "#1e66f5";
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, sy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }

    // Highlight a palette drag rectangle, or every regular tile contained
    // in a brush picked from the map. This keeps both picking methods in sync.
    if (tileSelection) {
      const minX = Math.min(tileSelection.x1, tileSelection.x2);
      const minY = Math.min(tileSelection.y1, tileSelection.y2);
      const maxX = Math.max(tileSelection.x1, tileSelection.x2);
      const maxY = Math.max(tileSelection.y1, tileSelection.y2);
      ctx.fillStyle = "rgba(137, 180, 250, 0.22)";
      ctx.fillRect(minX * TILE_SIZE, minY * TILE_SIZE, (maxX - minX + 1) * TILE_SIZE, (maxY - minY + 1) * TILE_SIZE);
      ctx.strokeStyle = "#1e66f5";
      ctx.lineWidth = 2;
      ctx.strokeRect(minX * TILE_SIZE + 1, minY * TILE_SIZE + 1, (maxX - minX + 1) * TILE_SIZE - 2, (maxY - minY + 1) * TILE_SIZE - 2);
    } else if (selectedTileBrush) {
      for (const tileId of selectedTileBrush.tiles) {
        if (tileId < FIRST_REGULAR_TILE) continue;
        const index = tileId - FIRST_REGULAR_TILE;
        const x = index % 8, y = Math.floor(index / 8);
        if (y >= rows) continue;
        ctx.fillStyle = "rgba(137, 180, 250, 0.22)";
        ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = "#1e66f5";
        ctx.lineWidth = 2;
        ctx.strokeRect(x * TILE_SIZE + 1, y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      }
    }

    // Highlight hovered tile
    if (hoverTileId !== null && hoverTileId >= FIRST_REGULAR_TILE) {
      const idx = hoverTileId - FIRST_REGULAR_TILE;
      const sx = (idx % 8) * TILE_SIZE;
      const sy = Math.floor(idx / 8) * TILE_SIZE;
      ctx.fillStyle = "rgba(137, 180, 250, 0.2)";
      ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
    }
  }, [tilesetImage, selectedTileId, selectedTileBrush, hoverTileId, activeTab, tileSelection]);

  const getTilesetCell = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) * canvas.width / rect.width) / TILE_SIZE);
    const y = Math.floor(((e.clientY - rect.top) * canvas.height / rect.height) / TILE_SIZE);
    return x >= 0 && x < 8 && y >= 0 ? { x, y } : null;
  }, []);

  const handleTilesetPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const cell = getTilesetCell(e);
    if (!cell) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    tileSelectionStart.current = cell;
    setTileSelection({ x1: cell.x, y1: cell.y, x2: cell.x, y2: cell.y });
  }, [getTilesetCell]);

  const handleTilesetDrag = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = getTilesetCell(e);
    if (!cell) { setHoverTileId(null); return; }
    setHoverTileId(FIRST_REGULAR_TILE + cell.y * 8 + cell.x);
    if (tileSelectionStart.current) {
      setTileSelection({ x1: tileSelectionStart.current.x, y1: tileSelectionStart.current.y, x2: cell.x, y2: cell.y });
    }
  }, [getTilesetCell]);

  const handleTilesetPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = tileSelectionStart.current;
    const end = getTilesetCell(e);
    tileSelectionStart.current = null;
    if (!start || !end) {
      setTileSelection(null);
      return;
    }
    const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x);
    const minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
    const width = maxX - minX + 1, height = maxY - minY + 1;
    const tiles: number[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) tiles.push(FIRST_REGULAR_TILE + y * 8 + x);
    }
    onSelectAutotilePattern?.(false);
    onSelectTile(FIRST_REGULAR_TILE + minY * 8 + minX);
    if (width * height > 1) onSelectTileBrush?.({ width, height, tiles });
    else onSelectTileBrush?.(null);
    // The shared brush state now owns the persistent highlight; the local
    // rectangle is only needed while the user is actively dragging.
    setTileSelection(null);
  }, [getTilesetCell, onSelectTile, onSelectTileBrush]);

  // Handle hover for tile info
  const handleTilesetMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = Math.floor(((e.clientX - rect.left) * scaleX) / TILE_SIZE);
      const y = Math.floor(((e.clientY - rect.top) * scaleY) / TILE_SIZE);

      if (x >= 0 && x < 8) {
        setHoverTileId(FIRST_REGULAR_TILE + y * 8 + x);
      } else {
        setHoverTileId(null);
      }
    },
    []
  );

  // Handle autotile selection
  const handleAutotileClick = useCallback(
    (slot: number) => {
      // Select the "full" autotile pattern (pattern 0 = all same)
      // tileId = (slot + 1) * 48
      const tileId = (slot + 1) * 48;
      onSelectAutotilePattern?.(false);
      onSelectTile(tileId);
      setExpandedAutotileSlot((current) => current === slot ? null : slot);
    },
    [onSelectTile, onSelectAutotilePattern]
  );

  if (!tilesetInfo) {
    return (
      <div className="tileset-palette">
        <div className="palette-header">Assets</div>
        <div className="palette-empty">No tileset loaded</div>
      </div>
    );
  }

  // Tile info for status display
  const filteredEventPresets = eventPresets.filter((preset) => preset.name.toLowerCase().includes(presetSearch.trim().toLowerCase()));

  const displayTileId = hoverTileId ?? selectedTileId;
  const priority =
    displayTileId < tilesetInfo.priorities.length
      ? tilesetInfo.priorities[displayTileId]
      : 0;
  const passage =
    displayTileId < tilesetInfo.passages.length
      ? tilesetInfo.passages[displayTileId]
      : 0;
  const terrain =
    displayTileId < tilesetInfo.terrain_tags.length
      ? tilesetInfo.terrain_tags[displayTileId]
      : 0;

  return (
    <div className="tileset-palette">
      <div className="palette-header">Assets</div>

      {/* Tab bar */}
      <div className="palette-tabs">
        <button
          className={activeTab === "tiles" ? "active" : ""}
          onClick={() => setActiveTab("tiles")}
          title={`Tiles (${formatKeybind(keybinds.tilesTab)})`}
        >
          Tiles
        </button>
        <button
          className={activeTab === "autotiles" ? "active" : ""}
          onClick={() => setActiveTab("autotiles")}
          title={`Autotiles (${formatKeybind(keybinds.autotilesTab)})`}
        >
          Auto
        </button>
        <button
          className={activeTab === "properties" ? "active" : ""}
          onClick={() => setActiveTab("properties")}
          title={`Properties (${formatKeybind(keybinds.propertiesTab)})`}
        >
          Props
        </button>
        <button
          className={activeTab === "presets" ? "active" : ""}
          onClick={() => setActiveTab("presets")}
          title={`Presets (${formatKeybind(keybinds.presetsTab)}) — drop an event here to save it`}
          data-event-preset-dropzone="true"
        >
          Presets
        </button>
      </div>

      {/* Tiles tab: clickable tileset grid */}
      {activeTab === "tiles" && (
        <div className="palette-scroll">
          {tilesetImage ? (
            <canvas
              ref={canvasRef}
              className="tileset-canvas"
              onPointerDown={handleTilesetPointerDown}
              onPointerMove={(e) => { handleTilesetMove(e); handleTilesetDrag(e); }}
              onPointerUp={handleTilesetPointerUp}
              onPointerCancel={() => { tileSelectionStart.current = null; setTileSelection(null); }}
              onLostPointerCapture={() => { tileSelectionStart.current = null; setTileSelection(null); }}
              onPointerLeave={() => setHoverTileId(null)}
            />
          ) : (
            <div className="palette-empty">
              <p>Tileset image: {tilesetInfo.tileset_name}</p>
              <p className="dim">Image not loaded</p>
            </div>
          )}
        </div>
      )}

      {/* Autotiles tab */}
      {activeTab === "autotiles" && (
        <div className="palette-scroll">
          <div className="autotile-list">
            {tilesetInfo.autotile_names.map((name, idx) => (
              <Fragment key={idx}>
              <div
                className={`autotile-item ${
                  selectedTileId >= (idx + 1) * 48 &&
                  selectedTileId < (idx + 2) * 48
                    ? "selected"
                    : ""
                }`}
                onClick={() => handleAutotileClick(idx)}
              >
                <div className="autotile-preview">
                  {autotileImages[idx] ? (
                    <AutotilePreview image={autotileImages[idx]!} />
                  ) : (
                    <div className="autotile-empty-preview" />
                  )}
                </div>
                <div className="autotile-info">
                  <span className="autotile-slot">#{idx}</span>
                  <span className="autotile-name">
                    {name || "(empty)"}
                  </span>
                </div>
              </div>
              {expandedAutotileSlot === idx && autotileImages[idx] && autotileImages[idx]!.width >= 96 && autotileImages[idx]!.height >= 128 && (
                <div className="autotile-pattern-grid">
                  {Array.from({ length: 48 }, (_, pattern) => (
                    <button
                      key={pattern}
                      className={selectedTileId === (idx + 1) * 48 + pattern ? "selected" : ""}
                      title={`Autotile #${idx} · Pattern ${pattern}`}
                      onClick={() => {
                        onSelectAutotilePattern?.(true);
                        onSelectTile((idx + 1) * 48 + pattern);
                      }}
                    >
                      <AutotilePatternPreview image={autotileImages[idx]!} pattern={pattern} />
                      <span>{pattern}</span>
                    </button>
                  ))}
                </div>
              )}
              </Fragment>
            ))}
          </div>
        </div>
      )}

      {/* Properties tab */}
      {activeTab === "properties" && (
        <div className="palette-scroll">
          <div className="tile-properties">
            <div className="prop-row">
              <span className="prop-label">Tile ID</span>
              <span className="prop-value">{displayTileId}</span>
            </div>
            <div className="prop-row">
              <span className="prop-label">Priority</span>
              <span className="prop-value">{priority}</span>
            </div>
            <div className="prop-row">
              <span className="prop-label">Passage</span>
              <span className="prop-value">
                {passage === 0
                  ? "Passable"
                  : passage === 0xf
                  ? "Impassable"
                  : `Partial (0x${passage.toString(16)})`}
              </span>
            </div>
            <div className="prop-row">
              <span className="prop-label">Terrain</span>
              <span className="prop-value">{terrain}</span>
            </div>
          </div>
        </div>
      )}

      {/* Reusable project-local event templates. Drop an event onto this panel or the Presets tab to save it. */}
      {activeTab === "presets" && (
        <div className="palette-scroll palette-presets-dropzone" data-event-preset-dropzone="true">
          <div className="palette-empty palette-presets-empty">
            <strong>Event Presets</strong>
            <p>Drag an event here to save a reusable copy. Search by name or right-click a preset for options.</p>
            <input
              className="event-preset-search"
              type="search"
              value={presetSearch}
              onChange={(event) => setPresetSearch(event.target.value)}
              placeholder="Search presets..."
              aria-label="Search event presets"
            />
            {eventPresets.length === 0 ? (
              <p className="dim">No presets saved for this project yet.</p>
            ) : filteredEventPresets.length === 0 ? (
              <p className="dim">No presets match “{presetSearch}”.</p>
            ) : (
              <div className="event-preset-list">
                {filteredEventPresets.map((preset) => (
                  <button
                    className="event-preset-item"
                    key={preset.id}
                    onClick={() => onSelectEventPreset?.(preset.event)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setPresetContextMenu({ x: event.clientX, y: event.clientY, preset });
                    }}
                    title="Click to copy · Right-click for options"
                  >
                    <span className="event-preset-details">
                      <strong>{preset.name}</strong>
                      <span>{preset.event.pages?.length ?? 0} page(s) · Click to copy</span>
                    </span>
                    {showEventPresetGraphics && <EventPresetThumbnail projectPath={projectPath} event={preset.event} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {presetContextMenu && (
        <div
          className="event-preset-context-menu"
          style={{ left: presetContextMenu.x, top: presetContextMenu.y }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button onClick={() => {
            setViewingPreset(presetContextMenu.preset);
            setPresetContextMenu(null);
          }}>View</button>
          <button className="event-preset-delete" onClick={() => {
            const preset = presetContextMenu.preset;
            setPresetContextMenu(null);
            if (!window.confirm(`Delete preset “${preset.name}”?`)) return;
            const next = eventPresets.filter((item) => item.id !== preset.id);
            setEventPresets(next);
            if (projectPath) {
              const key = `essentials-studio-event-presets:${projectPath}`;
              try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
              window.dispatchEvent(new Event("essentials-studio-event-presets-updated"));
            }
            if (viewingPreset?.id === preset.id) setViewingPreset(null);
          }}>Delete</button>
        </div>
      )}

      {viewingPreset && (
        <div className="event-preset-view-overlay" onClick={() => setViewingPreset(null)}>
          <div className="event-preset-view-dialog" onClick={(event) => event.stopPropagation()}>
            <div className="event-preset-view-header">
              <div>
                <strong>{viewingPreset.name}</strong>
                <span>Event contents · {viewingPreset.event.pages.length} page(s)</span>
              </div>
              <button onClick={() => setViewingPreset(null)} aria-label="Close event preview">×</button>
            </div>
            <div className="event-preset-view-body">
              <div className="event-preset-summary">
                <span>Event ID: {viewingPreset.event.id}</span>
                <span>Position: ({viewingPreset.event.x}, {viewingPreset.event.y})</span>
              </div>
              {viewingPreset.event.pages.map((page, pageIndex) => (
                <section className="event-preset-page" key={pageIndex}>
                  <h4>Page {pageIndex + 1}</h4>
                  <div className="event-preset-page-meta">
                    <span>Trigger: {["Action Button", "Player Touch", "Event Touch", "Autorun", "Parallel Process"][page.trigger] ?? page.trigger}</span>
                    <span>Movement: {["Fixed", "Random", "Approach", "Custom"][page.move_type] ?? page.move_type}</span>
                    <span>Speed: {page.move_speed}</span>
                    {page.graphic.character_name && <span>Graphic: {page.graphic.character_name}</span>}
                    {page.condition.switch1_valid && <span>Switch {page.condition.switch1_id} ON</span>}
                    {page.condition.switch2_valid && <span>Switch {page.condition.switch2_id} ON</span>}
                    {page.condition.variable_valid && <span>Variable {page.condition.variable_id} ≥ {page.condition.variable_value}</span>}
                    {page.condition.self_switch_valid && <span>Self Switch {page.condition.self_switch_ch} ON</span>}
                  </div>
                  <div className="event-preset-commands">
                    {page.list.map((command, commandIndex) => (
                      <div className="event-preset-command" key={commandIndex}>
                        <span className="event-preset-command-code">{command.code}</span>
                        <span className="event-preset-command-data">
                          {EVENT_COMMAND_NAMES[command.code] ?? "Event command"}
                          {command.parameters.length > 0 && (
                            <code>{command.parameters.map(value => typeof value === "string" ? value : JSON.stringify(value)).join(" · ")}</code>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            <div className="event-preset-view-footer">
              <button onClick={() => {
                onSelectEventPreset?.(viewingPreset.event);
                setViewingPreset(null);
              }}>Copy preset</button>
              <button onClick={() => setViewingPreset(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Tile info status */}
      <div className="palette-status">
        <span>ID: {displayTileId}</span>
        <span>P: {priority}</span>
      </div>
    </div>
  );
}


const EVENT_COMMAND_NAMES: Record<number, string> = {
  0: "End of event", 101: "Show Text", 102: "Show Choices", 103: "Input Number",
  104: "Select Item", 105: "Button Input", 108: "Comment", 111: "Conditional Branch",
  112: "Loop", 113: "Break Loop", 115: "Exit Event Processing", 117: "Call Common Event",
  121: "Control Switches", 122: "Control Variables", 123: "Control Self Switch",
  125: "Change Gold", 126: "Change Items", 127: "Change Weapons", 128: "Change Armor",
  201: "Transfer Player", 202: "Set Event Location", 205: "Set Move Route",
  208: "Change Transparency", 210: "Wait for Move's Completion", 221: "Fadeout Screen",
  222: "Fadein Screen", 230: "Wait", 231: "Show Picture", 232: "Move Picture",
  235: "Erase Picture", 241: "Play BGM", 245: "Play BGS", 250: "Play SE",
  251: "Stop SE", 301: "Battle Processing", 302: "Shop Processing", 303: "Name Input",
  311: "Change HP", 312: "Change SP", 313: "Change State", 314: "Recover All",
  315: "Change EXP", 316: "Change Level", 317: "Change Parameter", 318: "Change Skill",
  319: "Change Equipment", 320: "Change Actor Name", 321: "Change Actor Class",
  322: "Change Actor Graphic", 331: "Change Enemy HP", 332: "Change Enemy SP",
  333: "Change Enemy State", 334: "Enemy Recover All", 335: "Enemy Appearance",
  336: "Enemy Transform", 337: "Show Animation", 338: "Deal Damage", 339: "Force Action",
  340: "Abort Battle", 351: "Call Menu", 352: "Call Save", 353: "Game Over",
  354: "Return to Title", 355: "Script", 401: "Show Text Line", 402: "When Choice",
  403: "When Cancel", 404: "End Choices", 408: "Comment Line", 411: "Else",
  412: "End Branch", 413: "Repeat Above", 505: "Move Route Command",
};

function EventPresetThumbnail({ projectPath, event }: { projectPath?: string; event: RpgEvent }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graphic = event.pages?.find(page => !!page.graphic.character_name)?.graphic;
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas || !projectPath || !graphic?.character_name) return;
    loadCharacterImage(projectPath, graphic.character_name).then(image => {
      if (cancelled || !image || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext("2d");
      if (!ctx) return;
      // Match the event editor's sprite preview: show one character frame
      // from the row for the event's current facing direction.
      const singleFrame = image.width <= 32 && image.height <= 32;
      const frameWidth = image.width / (singleFrame ? 1 : 4);
      const frameHeight = image.height / (singleFrame ? 1 : 4);
      const directionRow = ({ 2: 0, 4: 1, 6: 2, 8: 3 } as Record<number, number>)[graphic.direction] ?? 0;
      const pattern = singleFrame ? 0 : Math.max(0, Math.min(3, graphic.pattern ?? 1));
      const sourceX = pattern * frameWidth;
      const sourceY = (singleFrame ? 0 : directionRow) * frameHeight;
      canvasRef.current.width = Math.max(1, Math.round(frameWidth));
      canvasRef.current.height = Math.max(1, Math.round(frameHeight));
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      ctx.drawImage(image, sourceX, sourceY, frameWidth, frameHeight,
        0, 0, canvasRef.current.width, canvasRef.current.height);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [projectPath, graphic?.character_name, graphic?.direction, graphic?.pattern]);
  if (!graphic?.character_name) return null;
  return <canvas ref={canvasRef} className="event-preset-thumbnail" aria-label={graphic.character_name} />;
}

/** Renders a 32×32 preview of autotile pattern 0 (all neighbors match). */
function AutotilePatternPreview({ image, pattern }: { image: HTMLImageElement; pattern: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    canvas.width = 32;
    canvas.height = 32;
    renderAutotilePattern(ctx, image, pattern, 0, 0);
  }, [image, pattern]);
  return <canvas ref={canvasRef} className="autotile-pattern-canvas" />;
}

function AutotilePreview({ image }: { image: HTMLImageElement }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    canvas.width = 32;
    canvas.height = 32;

    // Composite 4 mini-tiles for pattern 0 using the AUTOTILE_RECTS lookup
    renderAutotilePattern(ctx, image, 0, 0, 0);
  }, [image]);

  return <canvas ref={canvasRef} className="autotile-canvas" />;
}
