import { useId } from "react";
import type { LearnMove } from "../../../../types/pbsEntityTypes";

export function LearnsetTable({
  moves,
  moveNames,
  onChange,
}: {
  moves: LearnMove[];
  moveNames: string[];
  onChange: (m: LearnMove[]) => void;
}) {
  const dlId = useId();
  // Display sorted by level, but keep each row's identity tied to its index in
  // the backing `moves` array. Editing operates on that original index, and rows
  // are keyed by it, so a re-sort never reassigns an edit to a different move.
  const order = moves.map((m, i) => ({ m, i })).sort((a, b) => a.m.level - b.m.level);

  const updateMove = (origIdx: number, patch: Partial<LearnMove>) => {
    onChange(moves.map((m, i) => (i === origIdx ? { ...m, ...patch } : m)));
  };

  const removeMove = (origIdx: number) => {
    onChange(moves.filter((_, i) => i !== origIdx));
  };

  const addMove = () => {
    onChange([...moves, { level: 1, move: "" }]);
  };

  return (
    <div>
      <datalist id={dlId}>{moveNames.map((n) => <option key={n} value={n} />)}</datalist>
      <div style={{ maxHeight: 240, overflowY: "auto", border: "1px solid var(--color-surface1)", borderRadius: 4, background: "var(--color-base)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, color: "var(--color-text)" }}>
          <thead>
            <tr style={{ background: "var(--color-surface0)", color: "var(--color-text)", position: "sticky", top: 0, zIndex: 1 }}>
              <th style={{ padding: "4px 8px", textAlign: "left", width: 60, background: "var(--color-surface0)" }}>Level</th>
              <th style={{ padding: "4px 8px", textAlign: "left", background: "var(--color-surface0)" }}>Move</th>
              <th style={{ width: 24, background: "var(--color-surface0)" }} />
            </tr>
          </thead>
          <tbody>
            {order.map(({ m, i }, row) => (
              <tr key={i} style={{ borderTop: "1px solid var(--color-surface1)", background: row % 2 ? "var(--color-surface0)" : "var(--color-base)" }}>
                <td style={{ padding: "2px 8px" }}>
                  <input
                    type="number"
                    value={m.level}
                    onChange={(e) => updateMove(i, { level: parseInt(e.target.value, 10) || 0 })}
                    style={{ width: 48, padding: "1px 4px", fontSize: 11, border: "1px solid var(--color-surface1)", borderRadius: 3, background: "var(--color-mantle)", color: "var(--color-text)" }}
                  />
                </td>
                <td style={{ padding: "2px 8px" }}>
                  <input
                    list={dlId}
                    value={m.move}
                    onChange={(e) => updateMove(i, { move: e.target.value })}
                    style={{ width: "100%", padding: "1px 4px", fontSize: 11, border: "1px solid var(--color-surface1)", borderRadius: 3, background: "var(--color-mantle)", color: "var(--color-text)", boxSizing: "border-box" }}
                  />
                </td>
                <td style={{ padding: "2px 4px", textAlign: "center" }}>
                  <button onClick={() => removeMove(i)} style={{ background: "none", border: "none", cursor: "pointer", color: "#fe640b", fontSize: 13 }}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={addMove} style={{ marginTop: 6, fontSize: 11, padding: "3px 10px", background: "#1e66f5", color: "#fff", border: "none", borderRadius: 3, cursor: "pointer" }}>
        + Add move
      </button>
    </div>
  );
}
