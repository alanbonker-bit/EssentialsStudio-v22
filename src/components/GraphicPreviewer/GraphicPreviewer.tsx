import { useEffect, useMemo, useState } from "react";
import { getAssetPath, listAssetFiles } from "../../services/tauriApi";
import { buildAssetUrl } from "../../services/assetUrl";
import "./GraphicPreviewer.css";

const GRAPHIC_TYPES = [
  { label: "Characters", value: "character" },
  { label: "Animations", value: "animation" },
  { label: "Battlers", value: "battler" },
  { label: "Battlebacks", value: "battleback" },
  { label: "Tilesets", value: "tileset" },
  { label: "Autotiles", value: "autotile" },
  { label: "Icons", value: "icon" },
  { label: "Pictures", value: "picture" },
  { label: "Panoramas", value: "panorama" },
  { label: "Fogs", value: "fog" },
  { label: "Windowskins", value: "windowskin" },
  { label: "Titles", value: "title" },
  { label: "Gameovers", value: "gameover" },
  { label: "Transitions", value: "transition" },
];

type GridPreset = "off" | "character" | "single" | "custom";

interface Props {
  projectPath: string;
  onClose: () => void;
}

export function GraphicPreviewer({ projectPath, onClose }: Props) {
  const [assetType, setAssetType] = useState("character");
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [gridPreset, setGridPreset] = useState<GridPreset>("off");
  const [gridColumns, setGridColumns] = useState(12);
  const [gridRows, setGridRows] = useState(8);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setImageUrl("");
    setDimensions(null);
    setSelectedFile("");
    listAssetFiles(projectPath, assetType)
      .then((names) => {
        if (cancelled) return;
        setFiles(names);
        setSelectedFile(names[0] || "");
      })
      .catch((err) => {
        if (!cancelled) {
          setFiles([]);
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectPath, assetType]);

  useEffect(() => {
    if (!selectedFile) {
      setImageUrl("");
      setDimensions(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setDimensions(null);
    setImageUrl("");
    getAssetPath(projectPath, assetType, selectedFile)
      .then((path) => {
        if (!cancelled) setImageUrl(buildAssetUrl(path));
      })
      .catch((err) => {
        if (!cancelled) {
          setImageUrl("");
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectPath, assetType, selectedFile]);

  const filteredFiles = useMemo(
    () => files.filter((name) => name.toLowerCase().includes(search.trim().toLowerCase())),
    [files, search],
  );

  const grid = gridPreset === "character" || gridPreset === "single" || gridPreset === "custom";
  const columns = gridPreset === "character" ? 12 : gridPreset === "single" ? 3 : gridColumns;
  const rows = gridPreset === "character" ? 8 : gridPreset === "single" ? 4 : gridRows;

  const changeGridPreset = (preset: GridPreset) => {
    setGridPreset(preset);
    if (preset === "character") { setGridColumns(12); setGridRows(8); }
    if (preset === "single") { setGridColumns(3); setGridRows(4); }
  };

  const changeZoom = (next: number) => setZoom(Math.max(0.1, Math.min(5, next)));

  return (
    <div className="editor-modal-overlay graphic-previewer-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="graphic-previewer" role="dialog" aria-modal="true" aria-labelledby="graphic-previewer-title">
        <header className="graphic-previewer-header">
          <div>
            <h2 id="graphic-previewer-title">Graphic Previewer</h2>
            <p>Browse and inspect graphical assets in your project.</p>
          </div>
          <button className="app-settings-close" onClick={onClose} aria-label="Close Graphic Previewer">×</button>
        </header>

        <div className="graphic-previewer-toolbar">
          <label>
            <span>Graphics folder</span>
            <select value={assetType} onChange={(event) => setAssetType(event.target.value)}>
              {GRAPHIC_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </label>
          <label className="graphic-previewer-search">
            <span>Search assets</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Type a filename..." />
          </label>
          <span className="graphic-previewer-count">{filteredFiles.length} file{filteredFiles.length === 1 ? "" : "s"}</span>
        </div>

        <div className="graphic-previewer-body">
          <aside className="graphic-previewer-file-list">
            {loading && files.length === 0 ? <div className="graphic-previewer-empty">Loading assets...</div>
              : filteredFiles.length === 0 ? <div className="graphic-previewer-empty">No matching graphics found.</div>
              : filteredFiles.map((file) => (
                <button key={file} className={file === selectedFile ? "selected" : ""} onClick={() => setSelectedFile(file)}>
                  <span className="graphic-previewer-file-icon">▧</span>
                  <span title={file}>{file}</span>
                </button>
              ))}
          </aside>

          <main className="graphic-previewer-main">
            <div className="graphic-previewer-image-toolbar">
              <div className="graphic-previewer-selected-name" title={selectedFile}>{selectedFile || "No asset selected"}</div>
              <div className="graphic-previewer-image-actions">
                <label className="graphic-previewer-grid-select">
                  <span>Grid</span>
                  <select value={gridPreset} onChange={(event) => changeGridPreset(event.target.value as GridPreset)}>
                    <option value="off">Off</option>
                    <option value="character">RMXP character sheet (12 × 8)</option>
                    <option value="single">Single character (3 × 4)</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                {gridPreset === "custom" && (
                  <div className="graphic-previewer-grid-size">
                    <label>Cols <input type="number" min="1" max="128" value={gridColumns} onChange={(event) => setGridColumns(Math.max(1, Math.min(128, Number(event.target.value) || 1)))} /></label>
                    <label>Rows <input type="number" min="1" max="128" value={gridRows} onChange={(event) => setGridRows(Math.max(1, Math.min(128, Number(event.target.value) || 1)))} /></label>
                  </div>
                )}
                <button onClick={() => changeZoom(zoom / 1.25)} disabled={zoom <= 0.1}>−</button>
                <span className="graphic-previewer-zoom">{Math.round(zoom * 100)}%</span>
                <button onClick={() => changeZoom(zoom * 1.25)} disabled={zoom >= 5}>+</button>
                <button onClick={() => changeZoom(1)}>100%</button>
                <button onClick={() => changeZoom(0.5)}>50%</button>
              </div>
            </div>

            <div className="graphic-previewer-stage">
              {error ? <div className="graphic-previewer-message graphic-previewer-error">{error}</div>
                : loading ? <div className="graphic-previewer-message">Loading preview...</div>
                : !imageUrl ? <div className="graphic-previewer-message">Select a graphic to preview it.</div>
                : (
                  <div className="graphic-previewer-image-wrap" style={{
                    width: dimensions ? dimensions.width * zoom : "max-content",
                    height: dimensions ? dimensions.height * zoom : "max-content",
                  }}>
                    <img
                      src={imageUrl}
                      alt={selectedFile}
                      draggable={false}
                      onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                      onError={() => setError("This graphic could not be displayed. The file may be unsupported or damaged.")}
                      style={{
                        width: dimensions ? dimensions.width * zoom : "auto",
                        height: dimensions ? dimensions.height * zoom : "auto",
                      }}
                    />
                    {grid && dimensions && (
                      <div className="graphic-previewer-grid-overlay" style={{
                        gridTemplateColumns: `repeat(${columns}, 1fr)`,
                        gridTemplateRows: `repeat(${rows}, 1fr)`,
                      }}>
                        {Array.from({ length: columns * rows }, (_, index) => <span key={index} />)}
                      </div>
                    )}
                  </div>
                )}
            </div>

            <footer className="graphic-previewer-status">
              <span>{dimensions ? `${dimensions.width} × ${dimensions.height} px` : "Image dimensions unavailable"}</span>
              <span>{grid ? `Grid: ${columns} columns × ${rows} rows` : "Original image view"}</span>
              <span>Zoom: {Math.round(zoom * 100)}%</span>
            </footer>
          </main>
        </div>
      </section>
    </div>
  );
}
