/**
 * Reusable left-panel list for all entity editors.
 * Shows a searchable list with add/delete controls.
 */
import { useMemo, useRef, useState } from "react";

interface Props<T> {
  items: T[];
  selectedId: string | null;
  getId: (item: T) => string;
  getLabel: (item: T) => string;
  /** Optional render function for item prefix (e.g. sprite icon) */
  renderPrefix?: (item: T) => React.ReactNode;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  loading?: boolean;
  dirty?: boolean;
  addLabel?: string;
}

export function EntityListPanel<T>({
  items, selectedId, getId, getLabel, renderPrefix,
  onSelect, onAdd, onDelete, loading, addLabel = "+ Add",
}: Props<T>) {
  const [search, setSearch] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? items.filter((item) => getLabel(item).toLowerCase().includes(query)) : items;
  }, [items, search, getLabel]);

  // Keep large PBS lists responsive by only mounting the visible rows.
  const rowHeight = renderPrefix ? 42 : 28;
  const overscan = 8;
  const virtualize = filtered.length > 60;
  const startIndex = virtualize ? Math.max(0, Math.floor(scrollTop / rowHeight) - overscan) : 0;
  const visibleCount = virtualize ? Math.ceil(viewportHeight / rowHeight) + overscan * 2 : filtered.length;
  const visibleItems = filtered.slice(startIndex, startIndex + visibleCount);
  const topSpacer = virtualize ? startIndex * rowHeight : 0;
  const bottomSpacer = virtualize ? Math.max(0, (filtered.length - startIndex - visibleItems.length) * rowHeight) : 0;

  return (
    <div style={{
      width: 220, flexShrink: 0,
      display: "flex", flexDirection: "column",
      borderRight: "1px solid var(--color-surface1)",
      background: "var(--color-mantle)",
    }}>
      {/* Search */}
      <div style={{ padding: "6px 8px", borderBottom: "1px solid var(--color-surface0)" }}>
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setScrollTop(0); if (listRef.current) listRef.current.scrollTop = 0; }}
          placeholder="Search..."
          style={{
            width: "100%", padding: "3px 6px", fontSize: 11,
            border: "1px solid var(--color-surface1)", borderRadius: 3,
            background: "var(--color-base)", color: "var(--color-text)", boxSizing: "border-box",
          }}
        />
      </div>

      {/* List */}
      <div ref={listRef} onScroll={(e) => { setScrollTop(e.currentTarget.scrollTop); setViewportHeight(e.currentTarget.clientHeight); }} style={{ flex: 1, overflowY: "auto" }}>
        {loading && (
          <div style={{ padding: 12, fontSize: 11, color: "#8c8fa1" }}>Loading...</div>
        )}
        {!loading && filtered.length === 0 && (
          <div style={{ padding: 12, fontSize: 11, color: "#8c8fa1" }}>
            {search ? "No matches." : "Empty."}
          </div>
        )}
        {topSpacer > 0 && <div aria-hidden="true" style={{ height: topSpacer }} />}
        {visibleItems.map((item) => {
          const id = getId(item);
          const isSelected = id === selectedId;
          return (
            <div
              key={id}
              role="option"
              tabIndex={0}
              aria-selected={isSelected}
              onClick={() => onSelect(id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); }
              }}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "5px 8px", cursor: "pointer",
                height: renderPrefix ? 42 : 28, boxSizing: "border-box",
                background: isSelected ? "var(--color-accent)" : "transparent",
                color: isSelected ? "#fff" : "var(--color-text)",
                fontSize: 11,
              }}
            >
              {renderPrefix && (
                <span style={{ flexShrink: 0 }}>{renderPrefix(item)}</span>
              )}
              <span style={{
                flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {getLabel(item)}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(id); }}
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  color: isSelected ? "rgba(255,255,255,0.6)" : "#acb0be",
                  fontSize: 13, padding: "0 2px", lineHeight: 1, flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>
          );
        })}
        {bottomSpacer > 0 && <div aria-hidden="true" style={{ height: bottomSpacer }} />}
      </div>

      {/* Add button */}
      <div style={{ padding: "6px 8px", borderTop: "1px solid var(--color-surface0)" }}>
        <button
          onClick={onAdd}
          style={{
            width: "100%", padding: "4px 0", fontSize: 11,
            background: "#1e66f5", color: "#fff", border: "none",
            borderRadius: 3, cursor: "pointer",
          }}
        >
          {addLabel}
        </button>
      </div>
    </div>
  );
}
