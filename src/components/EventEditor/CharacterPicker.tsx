import { useEffect, useMemo, useRef, useState } from "react";
import { listAssetFiles } from "../../services/tauriApi";
import { loadCharacterImage, loadTilesetImage } from "../../services/imageLoader";

interface Props {
  projectPath: string;
  currentName: string;
  currentDirection: number;
  currentTileId: number;
  tilesetName: string;
  onSelect: (name: string, tileId: number) => void;
  onClose: () => void;
}
type ViewMode = "grid" | "list";
const TILE_SIZE = 32;
const FIRST_TILE_ID = 384;
const DIRECTION_ROWS: Record<number, number> = { 2: 0, 4: 1, 6: 2, 8: 3 };

export function CharacterPicker({ projectPath, currentName, currentDirection, currentTileId, tilesetName, onSelect, onClose }: Props) {
  const [names, setNames] = useState<string[]>([]);
  const [loadingNames, setLoadingNames] = useState(true);
  const [filter, setFilter] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedName, setSelectedName] = useState(currentTileId > 0 ? "__tileset__" : currentName);
  const [selectedTileId, setSelectedTileId] = useState(currentTileId);
  const [previewImage, setPreviewImage] = useState<HTMLImageElement | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingNames(true);
    listAssetFiles(projectPath, "character")
      .then((files) => { if (!cancelled) setNames(files); })
      .catch((error) => console.error("Failed to list character graphics:", error))
      .finally(() => { if (!cancelled) setLoadingNames(false); });
    return () => { cancelled = true; };
  }, [projectPath]);

  const filteredNames = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return query ? names.filter((name) => name.toLowerCase().includes(query)) : names;
  }, [filter, names]);
  const isTileset = selectedName === "__tileset__";
  const isNone = selectedName === "";

  useEffect(() => {
    let cancelled = false;
    setPreviewImage(null);
    if (isNone) { setLoadingPreview(false); return; }
    setLoadingPreview(true);
    const load = isTileset
      ? (tilesetName ? loadTilesetImage(projectPath, tilesetName) : Promise.resolve(null))
      : loadCharacterImage(projectPath, selectedName);
    load.then((image) => { if (!cancelled) setPreviewImage(image); })
      .catch(() => { if (!cancelled) setPreviewImage(null); })
      .finally(() => { if (!cancelled) setLoadingPreview(false); });
    return () => { cancelled = true; };
  }, [projectPath, selectedName, isTileset, isNone, tilesetName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !previewImage) return;
    canvas.width = previewImage.width;
    canvas.height = previewImage.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(previewImage, 0, 0);
    if (isTileset) {
      const columns = 8;
      const rows = Math.ceil(previewImage.height / TILE_SIZE);
      ctx.strokeStyle = "rgba(90, 160, 255, .55)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= columns; x++) {
        ctx.beginPath(); ctx.moveTo(x * TILE_SIZE + .5, 0);
        ctx.lineTo(x * TILE_SIZE + .5, rows * TILE_SIZE); ctx.stroke();
      }
      for (let y = 0; y <= rows; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * TILE_SIZE + .5);
        ctx.lineTo(columns * TILE_SIZE, y * TILE_SIZE + .5); ctx.stroke();
      }
      if (selectedTileId >= FIRST_TILE_ID) {
        const index = selectedTileId - FIRST_TILE_ID;
        const x = index % columns, y = Math.floor(index / columns);
        ctx.strokeStyle = "#48a4ff"; ctx.lineWidth = 3;
        ctx.strokeRect(x * TILE_SIZE + 1.5, y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }
    } else {
      if (previewImage.width <= TILE_SIZE && previewImage.height <= TILE_SIZE) return;
      const frameW = previewImage.width / 4, frameH = previewImage.height / 4;
      ctx.strokeStyle = "rgba(90, 160, 255, .72)"; ctx.lineWidth = 1;
      for (let x = 0; x <= 4; x++) {
        ctx.beginPath(); ctx.moveTo(x * frameW + .5, 0);
        ctx.lineTo(x * frameW + .5, previewImage.height); ctx.stroke();
      }
      for (let y = 0; y <= 4; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * frameH + .5);
        ctx.lineTo(previewImage.width, y * frameH + .5); ctx.stroke();
      }
      const row = DIRECTION_ROWS[currentDirection] ?? 0;
      ctx.fillStyle = "rgba(72, 164, 255, .13)";
      ctx.fillRect(0, row * frameH, previewImage.width, frameH);
      ctx.strokeStyle = "#48a4ff"; ctx.lineWidth = 2;
      ctx.strokeRect(1, row * frameH + 1, previewImage.width - 2, frameH - 2);
    }
  }, [previewImage, isTileset, selectedTileId, currentDirection, loadingPreview]);

  const chooseGraphic = (name: string) => {
    setSelectedName(name);
    if (name !== "__tileset__") setSelectedTileId(0);
    else if (selectedTileId < FIRST_TILE_ID) setSelectedTileId(0);
  };
  const handlePreviewClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isTileset || !previewImage || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * previewImage.width / TILE_SIZE);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * previewImage.height / TILE_SIZE);
    if (x < 0 || x >= 8 || y < 0 || y * TILE_SIZE >= previewImage.height) return;
    setSelectedTileId(FIRST_TILE_ID + y * 8 + x);
  };
  const commit = () => {
    if (isTileset) {
      if (selectedTileId >= FIRST_TILE_ID) onSelect("", selectedTileId);
    } else onSelect(selectedName, 0);
    onClose();
  };
  const selectNone = () => { onSelect("", 0); onClose(); };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      else if (event.key === "Enter" && (!isTileset || selectedTileId >= FIRST_TILE_ID)) { event.preventDefault(); commit(); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTileset, selectedTileId, selectedName]);

  return (
    <div className="command-picker-overlay graphic-picker-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="graphic-picker">
        <div className="command-picker-header">
          <h3>Graphic</h3>
          <button type="button" className="event-editor-close" onClick={onClose} aria-label="Close graphic picker">×</button>
        </div>
        <div className="graphic-picker-body">
          <section className="graphic-picker-selection">
            <div className="graphic-picker-section-heading">Graphic Selection</div>
            <input className="graphic-picker-search" placeholder="Search graphics..." value={filter} onChange={(event) => setFilter(event.target.value)} />
            <div className="graphic-picker-view-toggle">
              <button type="button" className={viewMode === "list" ? "active" : ""} onClick={() => setViewMode("list")}>☰ List</button>
              <button type="button" className={viewMode === "grid" ? "active" : ""} onClick={() => setViewMode("grid")}>▦ Grid</button>
            </div>
            <div className={viewMode === "grid" ? "graphic-picker-items grid" : "graphic-picker-items list"}>
              <button type="button" className={selectedName === "" ? "graphic-picker-item selected" : "graphic-picker-item"} onClick={() => chooseGraphic("")} onDoubleClick={selectNone}>
                {viewMode === "grid" && <span className="graphic-picker-none-icon">∅</span>}<span>(None)</span>
              </button>
              <button type="button" className={selectedName === "__tileset__" ? "graphic-picker-item selected" : "graphic-picker-item"} onClick={() => chooseGraphic("__tileset__")}>
                {viewMode === "grid" && <span className="graphic-picker-tileset-icon">▦</span>}<span>(Tileset)</span>
              </button>
              {loadingNames ? <div className="graphic-picker-loading">Loading graphics…</div> : filteredNames.map((name) => (
                <GraphicPickerItem key={name} projectPath={projectPath} name={name} viewMode={viewMode} selected={selectedName === name}
                  onClick={() => chooseGraphic(name)}
                  onDoubleClick={() => { chooseGraphic(name); onSelect(name, 0); onClose(); }} />
              ))}
            </div>
          </section>
          <section className="graphic-picker-preview">
            <div className="graphic-picker-section-heading">Spritesheet Selection</div>
            <div className="graphic-picker-preview-meta">
              <span>{isNone ? "(None)" : isTileset ? (tilesetName || "(No tileset assigned)") : selectedName}</span>
              {isTileset ? <span>Tile ID: {selectedTileId >= FIRST_TILE_ID ? selectedTileId : "—"}</span> :
                !isNone && <span>Direction: {({2:"Down",4:"Left",6:"Right",8:"Up"} as Record<number,string>)[currentDirection] ?? "Down"}</span>}
            </div>
            <div className="graphic-picker-preview-stage">
              {isNone ? <div className="graphic-picker-placeholder">No graphic selected</div> :
                loadingPreview ? <div className="graphic-picker-placeholder">Loading preview…</div> :
                previewImage ? <canvas ref={canvasRef} className={isTileset ? "graphic-picker-sheet tileset" : "graphic-picker-sheet character"} onClick={handlePreviewClick} /> :
                <div className="graphic-picker-placeholder">{isTileset ? "Could not load the map's assigned tileset." : "Could not load this character graphic."}</div>}
            </div>
            <div className="graphic-picker-help">
              {isTileset ? "Select a 32×32 tile. The map's assigned tileset is used, as in RMXP." :
                isNone ? "Choose a character graphic or the map tileset." :
                "The highlighted row follows the Direction setting in Event Properties."}
            </div>
          </section>
        </div>
        <div className="graphic-picker-footer">
          <span className="graphic-picker-current">{isTileset ? (tilesetName || "No tileset") : selectedName || "(None)"}</span>
          <div className="graphic-picker-actions">
            <button type="button" className="event-editor-btn" onClick={selectNone}>Clear</button>
            <button type="button" className="event-editor-btn event-editor-btn-primary" onClick={commit} disabled={isTileset && selectedTileId < FIRST_TILE_ID}>OK</button>
            <button type="button" className="event-editor-btn" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GraphicPickerItem({ projectPath, name, viewMode, selected, onClick, onDoubleClick }: {
  projectPath: string; name: string; viewMode: ViewMode; selected: boolean; onClick: () => void; onDoubleClick: () => void;
}) {
  const [thumbnail, setThumbnail] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (viewMode !== "grid") return;
    let cancelled = false;
    loadCharacterImage(projectPath, name).then((image) => { if (!cancelled) setThumbnail(image); })
      .catch(() => { if (!cancelled) setThumbnail(null); });
    return () => { cancelled = true; };
  }, [projectPath, name, viewMode]);
  return (
    <button type="button" className={selected ? "graphic-picker-item selected" : "graphic-picker-item"} onClick={onClick} onDoubleClick={onDoubleClick} title={name}>
      {viewMode === "grid" && <span className="graphic-picker-thumbnail">{thumbnail ? <img src={thumbnail.src} alt="" /> : <span>▧</span>}</span>}
      <span className="graphic-picker-item-name">{name}</span>
    </button>
  );
}
