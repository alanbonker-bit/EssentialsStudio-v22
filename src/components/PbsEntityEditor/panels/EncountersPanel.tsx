/**
 * Encounters panel
 * - Left: list of maps with encounter data
 * - Right: per-encounter-type probability bar + editable slots
 */
import { useCallback, useId } from "react";
import { useEntityEditor } from "../../../hooks/useEntityEditor";
import { loadEncounters } from "../../../services/pbsUnified";
import { saveEncounters } from "../../../services/pbsDistributor";
import { usePbsEntityContext } from "../PbsEntityContext";
import type { EncounterEntry, EncounterSlot, EncounterTable } from "../../../types/pbsEntityTypes";
import { EntityListPanel } from "../shared/EntityListPanel";

const getId = (e: EncounterEntry) => `${e.mapId},${e.mapVersion == null ? "base" : e.mapVersion}`;

const ENCOUNTER_TYPE_COLORS: Record<string, string> = {
  Land: "#78C850", LandMorning: "#a8e878", LandDay: "#78C850", LandNight: "#305098",
  Water: "#6890F0", Cave: "#705848", OldRod: "#98d8d8", GoodRod: "#6890F0",
  SuperRod: "#3050d8", BugContest: "#A8B820", RockSmash: "#B8A038", Headbutt: "#A8A878",
};

// Defaults from Essentials' EncounterType registrations. Fishing and Headbutt
// methods have no trigger chance on their PBS type line.
const ENCOUNTER_TRIGGER_DEFAULTS: Record<string, number> = {
  Land: 21, LandDay: 21, LandNight: 21, LandMorning: 21, LandAfternoon: 21, LandEvening: 21,
  PokeRadar: 20,
  Cave: 5, CaveDay: 5, CaveNight: 5, CaveMorning: 5, CaveAfternoon: 5, CaveEvening: 5,
  Water: 2, WaterDay: 2, WaterNight: 2, WaterMorning: 2, WaterAfternoon: 2, WaterEvening: 2,
  RockSmash: 50,
  BugContest: 21,
};

function ProbabilityBar({ table, pokemonNames, onUpdate, onDensityChange, onRemove }: {
  table: EncounterTable;
  pokemonNames: string[];
  onUpdate: (slots: EncounterSlot[]) => void;
  onDensityChange: (density: number | undefined) => void;
  onRemove: () => void;
}) {
  const datalistId = useId();
  const total = table.slots.reduce((s, sl) => s + sl.probability, 0) || 1;

  const updateSlot = (idx: number, patch: Partial<EncounterSlot>) => {
    const next = [...table.slots];
    next[idx] = { ...next[idx], ...patch };
    onUpdate(next);
  };

  const removeSlot = (idx: number) => {
    onUpdate(table.slots.filter((_, i) => i !== idx));
  };

  const addSlot = () => {
    onUpdate([...table.slots, { probability: 10, species: "", minLevel: 5, maxLevel: 10 }]);
  };

  const color = ENCOUNTER_TYPE_COLORS[table.type] ?? "#888";

  return (
    <div style={{ marginBottom: 16 }}>
      <datalist id={datalistId}>
        {pokemonNames.map((n) => <option key={n} value={n} />)}
      </datalist>

      {/* Type header */}
      <div style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "4px 8px", background: color,
        color: "#fff", fontSize: 12, fontWeight: 700,
        borderRadius: "4px 4px 0 0",
      }}>
        <span>{table.type}</span>
        {(table.density != null || ENCOUNTER_TRIGGER_DEFAULTS[table.type] != null) && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: "auto", fontSize: 10, fontWeight: 400 }}>
            Trigger %
            <input
              type="number"
              min={0}
              max={100}
              value={table.density ?? ENCOUNTER_TRIGGER_DEFAULTS[table.type] ?? ""}
              onChange={(event) => onDensityChange(event.target.value === "" ? undefined : Math.max(0, Math.min(100, Number(event.target.value))))}
              title="Chance of triggering an encounter for this method"
              aria-label={`${table.type} encounter trigger chance percentage`}
              style={{ width: 48, padding: "2px 4px", border: "1px solid rgba(255,255,255,0.4)", borderRadius: 3, background: "rgba(0,0,0,0.15)", color: "#fff", fontSize: 11 }}
            />
          </label>
        )}
        <span style={{ fontSize: 10, fontWeight: 400 }}>({table.slots.length} slots)</span>
        <button onClick={onRemove} title={`Remove ${table.type} encounter table`} aria-label={`Remove ${table.type} encounter table`} style={{ marginLeft: 6, background: "rgba(0,0,0,0.18)", border: "1px solid rgba(255,255,255,0.35)", borderRadius: 3, color: "#fff", cursor: "pointer", padding: "1px 6px", fontSize: 11 }}>Remove</button>
      </div>

      {/* Probability stacked bar */}
      {table.slots.length > 0 && (
        <div style={{ display: "flex", height: 16, borderRadius: 0, overflow: "hidden", border: "1px solid var(--color-surface0)", borderTop: "none" }}>
          {table.slots.map((sl, i) => (
            <div
              key={i}
              title={`${sl.species} Lv${sl.minLevel}–${sl.maxLevel}: ${sl.probability}/${total} (${Math.round(sl.probability / total * 100)}%)`}
              style={{
                flex: sl.probability, background: `hsl(${i * 37 % 360},60%,55%)`,
                borderRight: "1px solid rgba(255,255,255,0.3)",
              }}
            />
          ))}
        </div>
      )}

      {/* Slot rows */}
      <div style={{ border: "1px solid var(--color-surface0)", borderTop: "none", borderRadius: "0 0 4px 4px", overflow: "hidden", background: "var(--color-base)" }}>
        {table.slots.map((sl, i) => (
          <div key={i} style={{
            display: "flex", alignItems: "center", gap: 6, padding: "4px 8px",
            background: i % 2 ? "var(--color-mantle)" : "var(--color-base)", borderTop: i > 0 ? "1px solid var(--color-surface0)" : "none",
            fontSize: 11,
          }}>
            <div style={{
              width: 8, height: 8, borderRadius: "50%", flexShrink: 0,
              background: `hsl(${i * 37 % 360},60%,55%)`,
            }} />
            <input
              type="number"
              value={sl.probability}
              onChange={(e) => updateSlot(i, { probability: parseInt(e.target.value, 10) || 0 })}
              title="Probability weight"
              style={{ width: 42, ...slotInp }}
            />
            <span style={{ color: "#8c8fa1", fontSize: 10, flexShrink: 0 }}>
              {Math.round(sl.probability / total * 100)}%
            </span>
            <input
              list={datalistId}
              value={sl.species}
              onChange={(e) => updateSlot(i, { species: e.target.value })}
              placeholder="Species"
              style={{ flex: 1, ...slotInp }}
            />
            <span style={{ color: "#8c8fa1", fontSize: 10, flexShrink: 0 }}>Lv</span>
            <input
              type="number"
              value={sl.minLevel}
              onChange={(e) => updateSlot(i, { minLevel: parseInt(e.target.value, 10) || 1 })}
              style={{ width: 38, ...slotInp }}
            />
            <span style={{ color: "#8c8fa1", fontSize: 10 }}>–</span>
            <input
              type="number"
              value={sl.maxLevel}
              onChange={(e) => updateSlot(i, { maxLevel: parseInt(e.target.value, 10) || 1 })}
              style={{ width: 38, ...slotInp }}
            />
            <button onClick={() => removeSlot(i)} style={{ background: "none", border: "none", cursor: "pointer", color: "#fe640b", fontSize: 13 }}>×</button>
          </div>
        ))}
        <div style={{ padding: "4px 8px", background: "var(--color-mantle)", borderTop: "1px solid var(--color-surface0)" }}>
          <button onClick={addSlot} style={{ fontSize: 10, padding: "2px 8px", background: "#1e66f5", color: "#fff", border: "none", borderRadius: 3, cursor: "pointer" }}>
            + Add slot
          </button>
        </div>
      </div>
    </div>
  );
}

export function EncountersPanel() {
  const { projectPath, mapNames, pbsIndex } = usePbsEntityContext();
  const pokemonNames = pbsIndex.get("pokemon.txt") ?? [];

  const loadFn = useCallback(() => loadEncounters(projectPath, mapNames), [projectPath, mapNames]);
  const saveFn = useCallback((items: EncounterEntry[]) => saveEncounters(projectPath, items), [projectPath]);

  const { items, selectedId, selected, loading, error, select, update, add, remove } =
    useEntityEditor("pbs-encounters", getId, loadFn, saveFn);

  const handleAdd = () => {
    const mapId = Math.max(0, ...items.map((e) => e.mapId)) + 1;
    add({ mapId, mapName: `Map ${mapId}`, tables: [] });
  };

  const handleAddVersion = () => {
    if (!selected) return;
    const versions = items
      .filter((entry) => entry.mapId === selected.mapId && entry.mapVersion != null)
      .map((entry) => entry.mapVersion as number);
    const mapVersion = Math.max(0, ...versions) + 1;
    add({ mapId: selected.mapId, mapVersion, mapName: selected.mapName, tables: [] });
  };

  const addTable = (type: string) => {
    if (!selected) return;
    if (selected.tables.some((t) => t.type === type)) return;
    update(getId(selected), { tables: [...selected.tables, { type, density: ENCOUNTER_TRIGGER_DEFAULTS[type], slots: [] }] });
  };

  const updateTableSlots = (type: string, slots: EncounterSlot[]) => {
    if (!selected) return;
    update(getId(selected), {
      tables: selected.tables.map((t) => t.type === type ? { ...t, slots } : t),
    });
  };

  const updateTableDensity = (type: string, density: number | undefined) => {
    if (!selected) return;
    update(getId(selected), {
      tables: selected.tables.map((t) => t.type === type ? { ...t, density } : t),
    });
  };

  const AVAILABLE_TYPES = [
    "Land", "LandMorning", "LandDay", "LandAfternoon", "LandEvening", "LandNight", "LandDusk",
    "Cave", "CaveDay", "CaveNight", "CaveMorning", "CaveAfternoon", "CaveEvening",
    "Water", "WaterDay", "WaterNight", "WaterMorning", "WaterAfternoon", "WaterEvening",
    "OldRod", "GoodRod", "SuperRod", "RockSmash", "Headbutt", "HeadbuttLow", "HeadbuttHigh", "BugContest", "PokeRadar", "Swarm", "SwarmMorning", "SwarmDay", "SwarmNight",
  ];

  return (
    <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
      <EntityListPanel
        items={items}
        selectedId={selectedId}
        getId={getId}
        getLabel={(e) => `${e.mapId}${e.mapVersion != null ? ` (Version ${e.mapVersion})` : ""} — ${e.mapName}`}
        onSelect={select}
        onAdd={handleAdd}
        onDelete={remove}
        loading={loading}
        addLabel="+ Add Map"
      />

      <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
        {error && <div style={{ color: "#d20f39", fontSize: 12, marginBottom: 8 }}>{error}</div>}
        {!selected && !loading && <div style={{ color: "#8c8fa1", fontSize: 12 }}>Select a map.</div>}
        {selected && (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderBottom: "1px solid #ccd0da", paddingBottom: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#4c4f69" }}>
                Map {selected.mapId}{selected.mapVersion != null ? ` (Version ${selected.mapVersion})` : ""} — {selected.mapName}
              </div>
              <button onClick={handleAddVersion} style={{ fontSize: 10, padding: "3px 8px", background: "var(--color-surface0)", color: "var(--color-text)", border: "1px solid var(--color-surface1)", borderRadius: 3, cursor: "pointer" }}>
                + Add map version
              </button>
            </div>

            {/* Add encounter type */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
              {AVAILABLE_TYPES.filter((t) => !selected.tables.some((tb) => tb.type === t)).map((t) => (
                <button key={t} onClick={() => addTable(t)} style={{
                  fontSize: 10, padding: "2px 8px", background: "var(--color-surface0)",
                  color: "var(--color-text)", border: "1px solid var(--color-surface1)", borderRadius: 3, cursor: "pointer",
                }}>
                  + {t}
                </button>
              ))}
            </div>

            {selected.tables.map((table) => (
              <ProbabilityBar
                key={table.type}
                table={table}
                pokemonNames={pokemonNames}
                onUpdate={(slots) => updateTableSlots(table.type, slots)}
                onDensityChange={(density) => updateTableDensity(table.type, density)}
                onRemove={() => update(getId(selected), { tables: selected.tables.filter((t) => t.type !== table.type) })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const slotInp: React.CSSProperties = {
  padding: "2px 4px", fontSize: 11, border: "1px solid var(--color-surface1)", borderRadius: 3,
  background: "var(--color-mantle)", color: "var(--color-text)", boxSizing: "border-box",
};
