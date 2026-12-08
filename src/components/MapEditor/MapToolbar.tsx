import type { PaintTool } from "../../types";
import type { TileClipboard } from "../../services/mapEditor";
import { formatKeybind } from "../../services/keybinds";

interface MapToolbarProps {
  paintTool: PaintTool;
  setPaintTool: (tool: PaintTool) => void;
  tileClipboard: TileClipboard | null;
  selectedLayer: number;
  setSelectedLayer: (layer: number) => void;
  showGrid: boolean;
  setShowGrid: (show: boolean) => void;
  keybinds: Record<string, string>;
  zoom: number;
  setZoom: (zoom: number) => void;
  onFitMap: () => void;
}

export function MapToolbar({
  paintTool,
  setPaintTool,
  tileClipboard,
  selectedLayer,
  setSelectedLayer,
  showGrid,
  setShowGrid,
  zoom,
  setZoom,
  onFitMap,
  keybinds,
}: MapToolbarProps) {
  return (
    <div className="map-editor-toolbar">
      <div className="toolbar-group">
        <span className="toolbar-label">Tool:</span>
        {(["pencil", "rectangle", "bucket", "eraser", "select", "eyedropper"] as PaintTool[]).map(
          (tool) => (
            <button
              key={tool}
              className={`toolbar-btn toolbar-tool-btn ${paintTool === tool ? "active" : ""}`}
              onClick={() => setPaintTool(tool)}
              title={tool === "pencil" ? `Pen (${formatKeybind(keybinds.pen)})` : tool === "rectangle" ? `Rectangle (${formatKeybind(keybinds.rectangle)})` : tool === "bucket" ? `Fill (${formatKeybind(keybinds.fill)})` : tool === "eraser" ? `Eraser (${formatKeybind(keybinds.eraser)})` : tool === "select" ? `Select area (${formatKeybind(keybinds.select)})` : `Eyedropper (${formatKeybind(keybinds.eyedropper)})`}
              aria-label={tool === "pencil" ? `Pen (${formatKeybind(keybinds.pen)})` : tool === "rectangle" ? `Rectangle (${formatKeybind(keybinds.rectangle)})` : tool === "bucket" ? `Fill (${formatKeybind(keybinds.fill)})` : tool === "eraser" ? `Eraser (${formatKeybind(keybinds.eraser)})` : tool === "select" ? `Select area (${formatKeybind(keybinds.select)})` : `Eyedropper (${formatKeybind(keybinds.eyedropper)})`}
            >
              <ToolIcon tool={tool} />
              <span>{tool === "pencil" ? "Pen" : tool === "rectangle" ? "Rect" : tool === "bucket" ? "Fill" : tool === "eraser" ? "Erase" : tool === "select" ? "Select" : "Pick"}</span>
            </button>
          )
        )}
        {paintTool === "select" && tileClipboard && (
          <span style={{ fontSize: 10, color: "#40a02b", marginLeft: 4 }}>
            ✓ Copied ({tileClipboard.width}×{tileClipboard.height})
          </span>
        )}
      </div>

      <div className="toolbar-separator" />

      <div className="toolbar-group">
        <span className="toolbar-label">Layer:</span>
        {[0, 1, 2].map((l) => (
          <button
            key={l}
            title={`Layer ${l + 1} (${formatKeybind(keybinds[`layer${l + 1}`])})`}
            className={`toolbar-btn ${selectedLayer === l ? "active" : ""}`}
            onClick={() => setSelectedLayer(l)}
          >
            L{l + 1}
          </button>
        ))}
        <button
          className={`toolbar-btn ${selectedLayer === 3 ? "active" : ""}`}
          onClick={() => setSelectedLayer(3)}
          title={`Events layer (${formatKeybind(keybinds.eventsLayer)}) — view and select events`}
          style={selectedLayer === 3 ? { borderColor: "#fe640b", color: "#fe640b" } : {}}
        >
          Ev
        </button>
        <button
          className={`toolbar-btn ${selectedLayer === -1 ? "active" : ""}`}
          onClick={() => setSelectedLayer(-1)}
          title={`Show all layers (${formatKeybind(keybinds.allLayers)}) at full opacity`}
        >
          All
        </button>
      </div>

      <div className="toolbar-separator" />

      <div className="toolbar-group">
        <label className="toolbar-check">
          <input
            type="checkbox"
            checked={showGrid}
            onChange={(e) => setShowGrid(e.target.checked)}
          />
          Grid
        </label>
      </div>

      <div className="toolbar-group toolbar-right">
        <span className="toolbar-label">
          Zoom: {Math.round(zoom * 100)}%
        </span>
        <button
          className="toolbar-btn toolbar-btn-sm"
          onClick={() => setZoom(1)}
          title="Reset zoom to 100%"
        >
          1:1
        </button>
        <button
          className="toolbar-btn toolbar-btn-sm"
          onClick={onFitMap}
          title="Fit the entire map in the canvas"
        >
          Fit
        </button>
      </div>
    </div>
  );
}


function ToolIcon({ tool }: { tool: PaintTool }) {
  const common = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (tool) {
    case "pencil":
      return <svg {...common}><path d="m15 5 4 4M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" /><path d="m13.5 6.5 4 4" /></svg>;
    case "rectangle":
      return <svg {...common}><rect x="4" y="5" width="16" height="14" rx="1" /></svg>;
    case "bucket":
      return <svg {...common}><path d="m5 12 7-7 7 7-7 7-7-7Z" /><path d="m12 5 3-3M19 15c1.5 1.5 2 2.5 2 3.5a2 2 0 0 1-4 0c0-1 0.5-2 2-3.5Z" /></svg>;
    case "eraser":
      return <svg {...common}><path d="m7 16 8-10a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3l-7 8H9l-2-3Z" /><path d="m4 20 5-1M12 19l-7-7" /></svg>;
    case "select":
      return <svg {...common}><path d="M4 4h6M4 4v6M20 4h-6M20 4v6M4 20h6M4 20v-6M20 20h-6M20 20v-6" /></svg>;
    case "eyedropper":
      return <svg {...common}><path d="m14 6 4 4M5 19l3.5-.5L19 8a2.8 2.8 0 0 0-4-4L4.5 15.5 5 19Z" /><path d="m3 21 3-3" /></svg>;
    default:
      return null;
  }
}
