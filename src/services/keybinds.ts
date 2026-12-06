export const DEFAULT_KEYBINDS: Record<string, string> = {
  pen: "p", rectangle: "r", fill: "b", eraser: "e", select: "m", eyedropper: "i",
  layer1: "1", layer2: "2", layer3: "3", eventsLayer: "4", allLayers: "0",
  tilesTab: "alt+1", autotilesTab: "alt+2", propertiesTab: "alt+3", presetsTab: "alt+4",
  save: "ctrl+s", openProject: "ctrl+o", undo: "ctrl+z", redo: "ctrl+y",
  deleteEvent: "delete", copyEvent: "ctrl+c", cutEvent: "ctrl+x", pasteEvent: "ctrl+v",
};

export const KEYBIND_LABELS: Record<string, string> = {
  pen: "Pen tool", rectangle: "Rectangle tool", fill: "Fill tool", eraser: "Eraser tool",
  select: "Selection tool", eyedropper: "Eyedropper",
  layer1: "Tile layer 1", layer2: "Tile layer 2", layer3: "Tile layer 3",
  eventsLayer: "Events layer", allLayers: "All layers",
  tilesTab: "Assets: Tiles", autotilesTab: "Assets: Autotiles",
  propertiesTab: "Assets: Properties", presetsTab: "Assets: Presets",
  save: "Save all", openProject: "Open project", undo: "Undo map edit", redo: "Redo map edit",
  deleteEvent: "Delete selected event", copyEvent: "Copy selected event",
  cutEvent: "Cut selected event", pasteEvent: "Paste event",
};

export function matchesKeybind(event: KeyboardEvent, binding?: string): boolean {
  if (!binding) return false;
  const parts = binding.toLowerCase().split("+");
  const key = parts[parts.length - 1];
  const ctrl = parts.includes("ctrl");
  const alt = parts.includes("alt");
  const shift = parts.includes("shift");
  const eventCtrl = event.ctrlKey || event.metaKey;
  const actualKey = event.key.toLowerCase() === " " ? "space" : event.key.toLowerCase();
  return actualKey === key && eventCtrl === ctrl && event.altKey === alt && event.shiftKey === shift;
}

export function keybindFromKeyboardEvent(event: KeyboardEvent): string | null {
  const key = event.key.toLowerCase();
  if (["control", "shift", "alt", "meta"].includes(key)) return null;
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("ctrl");
  if (event.altKey) parts.push("alt");
  if (event.shiftKey) parts.push("shift");
  parts.push(key === " " ? "space" : key);
  return parts.join("+");
}

export function formatKeybind(binding?: string): string {
  if (!binding) return "Unassigned";
  return binding.split("+").map(part => {
    if (part === "ctrl") return "Ctrl";
    if (part === "alt") return "Alt";
    if (part === "shift") return "Shift";
    if (part === "space") return "Space";
    return part.length === 1 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1);
  }).join("+");
}
