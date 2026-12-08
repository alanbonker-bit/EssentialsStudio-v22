import { useEffect, useRef, useState } from "react";
import { loadTilesetImage } from "../../services/imageLoader";

interface Props {
  projectPath: string;
  tilesetName: string;
  currentTileId: number;
  onSelect: (tileId: number) => void;
  onClose: () => void;
}

type ViewMode = "grid" | "list";
const TILE_SIZE = 32;
const FIRST_TILE_ID = 384;

/**
 * RMXP event tile-graphic picker. Event tile IDs are resolved against the
 * map's assigned tileset, so this intentionally previews that map tileset
 * rather than allowing an unrelated graphic to be saved as the event tile.
 */
export function TilesetTilePicker({
  projectPath,
  tilesetName,
  currentTileId,
  onSelect,
  onClose,
}: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedTileId, setSelectedTileId] = useState(currentTileId);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loading, setLoading] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setImage(null);
    loadTilesetImage(projectPath, tilesetName).then((img) => {
      if (!cancelled) setImage(img);
    }).catch(() => {
      if (!cancelled) setImage(null);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [projectPath, tilesetName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const columns = 8;
    const rows = Math.max(1, Math.floor(image.height / TILE_SIZE));
    ctx.strokeStyle = "rgba(90, 160, 255, 0.55)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= columns; x++) {
      ctx.beginPath();
      ctx.moveTo(x * TILE_SIZE + 0.5, 0);
      ctx.lineTo(x * TILE_SIZE + 0.5, rows * TILE_SIZE);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * TILE_SIZE + 0.5);
      ctx.lineTo(columns * TILE_SIZE, y * TILE_SIZE + 0.5);
      ctx.stroke();
    }
    if (selectedTileId >= FIRST_TILE_ID) {
      const index = selectedTileId - FIRST_TILE_ID;
      const x = index % columns;
      const y = Math.floor(index / columns);
      if (x < columns && y < rows) {
        ctx.strokeStyle = "#48a4ff";
        ctx.lineWidth = 3;
        ctx.strokeRect(x * TILE_SIZE + 1.5, y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }
    }
  }, [image, selectedTileId]);

  const chooseFromCanvas = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!image || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const columns = 8;
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * image.width / TILE_SIZE);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * image.height / TILE_SIZE);
    if (x < 0 || x >= columns || y < 0) return;
    const tileId = FIRST_TILE_ID + y * columns + x;
    setSelectedTileId(tileId);
  };

  return (
    <div className="command-picker-overlay tileset-tile-picker-overlay" onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}>
      <div className="tileset-tile-picker">
        <div className="command-picker-header">
          <div>
            <h3>Select Tileset Event Graphic</h3>
            <div className="tileset-picker-subtitle">Tiles are taken from the tileset assigned to this map.</div>
          </div>
          <button className="event-editor-close" onClick={onClose}>×</button>
        </div>

        <div className="tileset-picker-body">
          <section className="tileset-picker-graphics">
            <div className="tileset-picker-section-title">Graphic Selection</div>
            <div className="tileset-picker-view-toggle">
              <button className={viewMode === "list" ? "active" : ""} onClick={() => setViewMode("list")}>☰ List</button>
              <button className={viewMode === "grid" ? "active" : ""} onClick={() => setViewMode("grid")}>▦ Grid</button>
            </div>
            <div className={viewMode === "grid" ? "tileset-picker-graphic-grid" : "tileset-picker-graphic-list"}>
              <button className="tileset-picker-graphic selected" title={tilesetName || "No tileset graphic"}>
                {viewMode === "grid" && (image ? <img className="tileset-picker-graphic-thumbnail" src={image.src} alt="" /> : <span className="tileset-picker-graphic-icon">▧</span>)}
                <span>{tilesetName || "(No tileset assigned)"}</span>
                <small>Current map</small>
              </button>
            </div>
            <div className="tileset-picker-hint">RMXP event tile graphics must come from the current map's assigned tileset.</div>
          </section>

          <section className="tileset-picker-sheet">
            <div className="tileset-picker-section-title">Spritesheet / Tile Selection</div>
            <div className="tileset-picker-sheet-scroll">
              {loading ? (
                <div className="tileset-picker-empty">Loading tileset graphic…</div>
              ) : image ? (
                <canvas ref={canvasRef} className="tileset-picker-canvas" onClick={chooseFromCanvas} />
              ) : (
                <div className="tileset-picker-empty">Could not load this map's tileset graphic.</div>
              )}
            </div>
            <div className="tileset-picker-selection">
              <span>{selectedTileId >= FIRST_TILE_ID ? `Tile ID: ${selectedTileId}` : "No tile selected"}</span>
              <span>Direction: follows Event Properties</span>
            </div>
          </section>
        </div>

        <div className="character-picker-footer">
          <span className="character-picker-info">{tilesetName || "No tileset"} · Select a 32×32 tile</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="event-editor-btn" onClick={() => { onSelect(0); onClose(); }}>Clear</button>
            <button className="event-editor-btn event-editor-btn-primary" disabled={selectedTileId < FIRST_TILE_ID} onClick={() => { onSelect(selectedTileId); onClose(); }}>OK</button>
            <button className="event-editor-btn" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}
