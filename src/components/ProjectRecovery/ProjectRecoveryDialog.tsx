import { useCallback, useEffect, useState } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
import { deleteProjectBackup, listProjectBackups, restoreProjectBackup, type ProjectBackup } from "../../services/tauriApi";

interface ProjectRecoveryDialogProps {
  projectPath: string;
  onClose: () => void;
  onRestored: () => Promise<void> | void;
  confirmDeleteBackups: boolean;
}

function formatBackupDate(value: string): string {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp)) return "Unknown date";
  return new Date(timestamp * 1000).toLocaleString();
}

export function ProjectRecoveryDialog({ projectPath, onClose, onRestored, confirmDeleteBackups }: ProjectRecoveryDialogProps) {
  const [backups, setBackups] = useState<ProjectBackup[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBackups(await listProjectBackups(projectPath));
    } catch (err) {
      setError(`Could not load recovery points: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [projectPath]);

  useEffect(() => { void refresh(); }, [refresh]);

  const handleRestore = async (backup: ProjectBackup) => {
    const approved = await confirm(
      `Restore the recovery point from ${formatBackupDate(backup.created_at)}?\n\nThis will overwrite ${backup.file_count} project file(s):\n${backup.files.join("\n")}\n\nA safety backup of the current versions will be created first.`
    );
    if (!approved) return;
    setRestoringId(backup.id);
    setError(null);
    setNotice("");
    try {
      await restoreProjectBackup(projectPath, backup.id);
      await onRestored();
      setNotice("Recovery point restored successfully.");
      await refresh();
    } catch (err) {
      setError(`Restore failed: ${String(err)}`);
    } finally {
      setRestoringId(null);
    }
  };

  const handleDelete = async (backup: ProjectBackup) => {
    if (confirmDeleteBackups) {
      const approved = await confirm(
        `Permanently delete the recovery point from ${formatBackupDate(backup.created_at)}?\n\nThis removes its ${backup.file_count} backed-up project file(s) from AUBOES recovery storage. It does NOT delete files from your project.\n\nThis action cannot be undone.`
      );
      if (!approved) return;
    }
    setRestoringId(backup.id);
    setError(null);
    setNotice("");
    try {
      await deleteProjectBackup(projectPath, backup.id);
      setBackups((current) => current.filter((item) => item.id !== backup.id));
      setNotice("Recovery point permanently deleted.");
    } catch (err) {
      setError(`Delete failed: ${String(err)}`);
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="editor-modal-overlay recovery-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !restoringId) onClose();
    }}>
      <section className="recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
        <header className="recovery-header">
          <div>
            <h2 id="recovery-title">Project Recovery</h2>
            <p>Recovery points for <strong>{projectPath}</strong></p>
          </div>
          <button className="app-settings-close" onClick={onClose} disabled={!!restoringId} aria-label="Close recovery">×</button>
        </header>

        <div className="recovery-body">
          <div className="recovery-toolbar">
            <span>{backups.length} recovery point{backups.length === 1 ? "" : "s"} available · Maximum 20 kept per project</span>
            <button onClick={() => void refresh()} disabled={loading || !!restoringId}>Refresh</button>
          </div>

          {loading ? (
            <div className="recovery-empty">Loading recovery points…</div>
          ) : backups.length === 0 ? (
            <div className="recovery-empty">
              <strong>No recovery points yet</strong>
              <p>AUBOES creates these automatically before it changes project files. Make an edit in AUBOES and a recovery point will appear here.</p>
            </div>
          ) : (
            <div className="recovery-list">
              {backups.map((backup) => (
                <article className="recovery-card" key={backup.id}>
                  <div className="recovery-card-heading">
                    <div>
                      <strong>{formatBackupDate(backup.created_at)}</strong>
                      <span>{backup.file_count} file{backup.file_count === 1 ? "" : "s"} backed up</span>
                    </div>
                    <div className="recovery-card-actions">
                      <button
                        className="recovery-restore-btn"
                        onClick={() => void handleRestore(backup)}
                        disabled={!!restoringId}
                      >
                        {restoringId === backup.id ? "Working…" : "Restore"}
                      </button>
                      <button
                        className="recovery-delete-btn"
                        onClick={() => void handleDelete(backup)}
                        disabled={!!restoringId}
                        title="Permanently delete this recovery point"
                        aria-label="Delete recovery point"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="m19 6-1 14H6L5 6" />
                          <path d="M10 11v5M14 11v5" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  <details>
                    <summary>View included files</summary>
                    <ul>{backup.files.map((file) => <li key={file}>{file}</li>)}</ul>
                  </details>
                </article>
              ))}
            </div>
          )}

          {error && <div className="recovery-message recovery-error">{error}</div>}
          {notice && <div className="recovery-message recovery-success">{notice}</div>}
        </div>

        <footer className="recovery-footer">
          <span>Restoring creates a safety backup of the current versions first.</span>
          <button onClick={onClose} disabled={!!restoringId}>Done</button>
        </footer>
      </section>
    </div>
  );
}
