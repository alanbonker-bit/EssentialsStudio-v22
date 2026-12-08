import { useCallback, useEffect, useState } from "react";
import { deletePluginArchive, importPluginArchive, listPluginArchives, type PluginArchive } from "../../services/tauriApi";
import "./PluginLibrary.css";

interface Props {
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PluginLibrary({ onClose }: Props) {
  const [archives, setArchives] = useState<PluginArchive[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setArchives(await listPluginArchives());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const handleImport = async () => {
    setError("");
    setNotice("");
    try {
      const dialog = await import("@tauri-apps/plugin-dialog");
      const selected = await dialog.open({
        multiple: false,
        directory: false,
        title: "Import Plugin Archive",
        filters: [{ name: "Plugin archives", extensions: ["zip", "rar"] }],
      });
      if (!selected || Array.isArray(selected)) return;
      setBusy(true);
      const added = await importPluginArchive(selected);
      setArchives((previous) => [added, ...previous.filter((item) => item.id !== added.id)]);
      setNotice(`Added ${added.filename} to the AUBOES library.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (archive: PluginArchive) => {
    if (!window.confirm(`Remove "${archive.filename}" from the AUBOES plugin library?\n\nThis only removes the library copy. It does not affect any game project.`)) return;
    setError("");
    try {
      await deletePluginArchive(archive.id);
      setArchives((previous) => previous.filter((item) => item.id !== archive.id));
      setNotice(`Removed ${archive.filename} from the library.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="editor-modal-overlay plugin-library-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="plugin-library" role="dialog" aria-modal="true" aria-labelledby="plugin-library-title">
        <header className="plugin-library-header">
          <div>
            <h2 id="plugin-library-title">Plugin Library</h2>
            <p>Browse supported resources and keep plugin ZIP archives in your AUBOES library.</p>
          </div>
          <button className="app-settings-close" onClick={onClose} aria-label="Close Plugin Library">×</button>
        </header>

        <div className="plugin-library-content">
          <section className="plugin-library-section">
            <div className="plugin-library-section-heading">
              <div><h3>Featured resources</h3><p>Community resources listed for compatibility tracking.</p></div>
            </div>
            <article className="plugin-catalog-card">
              <div className="plugin-catalog-icon">9+</div>
              <div className="plugin-catalog-details">
                <div className="plugin-catalog-title-row">
                  <h4>Generation 9 Resource Pack</h4>
                  <span className="plugin-version-badge">Essentials v22</span>
                </div>
                <p className="plugin-catalog-byline">Caruban · Version 1.0.0</p>
                <p className="plugin-catalog-description">
                  Generation 1–9 Pokémon sprites and cries, extra PBS data, and optional battle mechanics and scripts.
                </p>
                <div className="plugin-catalog-actions">
                  <a href="https://www.eeveeexpo.com/resources/2056/" target="_blank" rel="noreferrer">View resource and download</a>
                  <span className="plugin-status-supported">v22 resource</span>
                </div>
              </div>
            </article>
            <div className="plugin-library-warning">
              <strong>Installation caution</strong>
              <p>This resource contains PBS files that replace existing files, as well as optional content. AUBOES currently stores imported ZIPs in its library only; it does not install or overwrite project files yet.</p>
            </div>
          </section>

          <section className="plugin-library-section plugin-archive-section">
            <div className="plugin-library-section-heading">
              <div><h3>My plugin archives</h3><p>ZIP/RAR files stored privately in the AUBOES application data folder.</p></div>
              <button className="plugin-import-button" onClick={handleImport} disabled={busy}>
                {busy ? "Importing..." : "＋ Import Archive"}
              </button>
            </div>
            {error && <div className="plugin-library-message plugin-library-error">{error}</div>}
            {notice && <div className="plugin-library-message plugin-library-notice">{notice}</div>}
            {loading ? <div className="plugin-library-empty">Loading library...</div>
              : archives.length === 0 ? (
                <div className="plugin-library-empty">No plugin archives imported yet. Use Import Archive to add a local ZIP or RAR file.</div>
              ) : (
                <div className="plugin-archive-list">
                  {archives.map((archive) => (
                    <div className="plugin-archive-row" key={archive.id}>
                      <div className="plugin-archive-icon">FILE</div>
                      <div className="plugin-archive-info">
                        <strong title={archive.filename}>{archive.filename}</strong>
                        <span>{formatBytes(archive.size_bytes)}</span>
                      </div>
                      <button className="plugin-archive-remove" onClick={() => void handleDelete(archive)} title="Remove from library" aria-label={`Remove ${archive.filename}`}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
          </section>
        </div>
        <footer className="plugin-library-footer">
          <span>{archives.length} archive{archives.length === 1 ? "" : "s"} in library</span>
          <button onClick={onClose}>Done</button>
        </footer>
      </section>
    </div>
  );
}
