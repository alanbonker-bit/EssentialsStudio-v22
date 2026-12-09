import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapRenderData, TilesetRenderInfo, PaintTool } from "../../types";
import { MapRenderer, type EventMarker, type RenderOptions } from "../../services/mapRenderer";
import { TILE_SIZE } from "../../types";
import {
  paintTile,
  paintTileExact,
  paintRectangle,
  floodFill,
  eraseTile,
  copyTileRegion,
  pasteTileRegion,
  UndoStack,
  applyAction,
  revertAction,
  type MapAction,
  type TileClipboard,
} from "../../services/mapEditor";
import { loadCharacterImage } from "../../services/imageLoader";
import { matchesKeybind } from "../../services/keybinds";
import { MapScrollbars } from "./MapScrollbars";
import { MapToolbar } from "./MapToolbar";
import { MapContextMenu } from "./MapContextMenu";
import "./MapEditor.css";

function getMapUndoStack(
  stacks: Map<string, UndoStack>,
  projectPath: string | undefined,
  mapId: number
): UndoStack {
  const key = `${projectPath ?? ""}::${mapId}`;
  let stack = stacks.get(key);
  if (!stack) {
    stack = new UndoStack();
    stacks.set(key, stack);
  }
  return stack;
}

interface Props {
  mapData: MapRenderData | null;
  tilesetInfo: TilesetRenderInfo | null;
  tilesetImage: HTMLImageElement | null;
  autotileImages: (HTMLImageElement | null)[];
  animateAutotiles?: boolean;
  darkMode?: boolean;
  showMapGridByDefault?: boolean;
  rightClickAction?: "pick" | "erase" | "none";
  defaultZoom?: number;
  keybinds?: Record<string, string>;
  projectPath?: string;
  selectedTileId: number;
  selectedTileBrush?: { width: number; height: number; tiles: number[] } | null;
  selectedAutotilePattern?: boolean;
  onSelectTile: (tileId: number) => void;
  onSelectTileBrush?: (brush: { width: number; height: number; tiles: number[] } | null) => void;
  currentMapId?: number;
  startPosition?: { mapId: number; x: number; y: number };
  hasClipboardEvent?: boolean;
  onMapDirty: () => void;
  onOpenEvent?: (eventId: number, eventName: string) => void;
  onCreateEvent?: (x: number, y: number) => void;
  onDeleteEvent?: (eventId: number, eventName: string) => void;
  onSetStartPosition?: (x: number, y: number) => Promise<void>;
  onCopyEvent?: (eventId: number) => Promise<void>;
  onPasteEvent?: (x: number, y: number) => Promise<void>;
  onMoveEvent?: (eventId: number, x: number, y: number) => Promise<void>;
  onSaveEventPreset?: (eventId: number) => Promise<void>;
}

export function MapEditor({
  mapData,
  tilesetInfo,
  tilesetImage,
  autotileImages,
  animateAutotiles = true,
  darkMode = false,
  showMapGridByDefault = true,
  rightClickAction = "pick",
  defaultZoom = 1,
  keybinds = {},
  projectPath: _projectPath,
  selectedTileId,
  selectedTileBrush = null,
  selectedAutotilePattern = false,
  onSelectTile,
  onSelectTileBrush,
  currentMapId,
  startPosition,
  hasClipboardEvent,
  onMapDirty,
  onOpenEvent,
  onCreateEvent,
  onDeleteEvent,
  onSetStartPosition,
  onCopyEvent,
  onPasteEvent,
  onMoveEvent,
  onSaveEventPreset,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<MapRenderer | null>(null);
  const animFrameRef = useRef<number>(0);
  // Keep undo/redo history isolated per project and map for this editor session.
  const undoStacksRef = useRef(new Map<string, UndoStack>());
  const activeUndoStack = getMapUndoStack(
    undoStacksRef.current,
    _projectPath,
    mapData?.id ?? currentMapId ?? -1
  );

  // Viewport state
  const [viewportX, setViewportX] = useState(0);
  const [viewportY, setViewportY] = useState(0);
  const [zoom, setZoom] = useState(1.0);

  // Editor state
  const [showGrid, setShowGrid] = useState(showMapGridByDefault);
  useEffect(() => {
    setShowGrid(showMapGridByDefault);
    setZoom(defaultZoom);
  }, [currentMapId, showMapGridByDefault, defaultZoom]);
  const [showLayers, _setShowLayers] = useState<[boolean, boolean, boolean]>([
    true,
    true,
    true,
  ]);
  const [selectedLayer, setSelectedLayer] = useState(0);
  const [paintTool, setPaintTool] = useState<PaintTool>("pencil");
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [draggingEvent, setDraggingEvent] = useState<{ id: number; x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const [cursorTile, setCursorTile] = useState<{
    x: number;
    y: number;
  } | null>(null);

  // Painting state
  const isPainting = useRef(false);
  const paintChanges = useRef<MapAction["changes"]>([]);
  const isRightClickErasing = useRef(false);
  const isRightClickPicking = useRef(false);
  const rightClickSelectionStart = useRef<{ x: number; y: number } | null>(null);
  const rightClickSelectionEnd = useRef<{ x: number; y: number } | null>(null);
  const rightClickEraseChanges = useRef<MapAction["changes"]>([]);
  const rectStart = useRef<{ x: number; y: number } | null>(null);

  // Panning state
  const isPanning = useRef(false);
  const panStart = useRef({ x: 0, y: 0 });
  const panViewport = useRef({ x: 0, y: 0 });

  // Selection state (tile select tool)
  const [selectionStart, setSelectionStart] = useState<{ x: number; y: number } | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<{ x: number; y: number } | null>(null);
  const isSelecting = useRef(false);
  const isPickingSelection = useRef(false);
  const [tileClipboard, setTileClipboard] = useState<TileClipboard | null>(null);

  // Force re-render trigger (the value is unused; setting it re-runs the
  // component so the render-params ref and derived UI refresh).
  const [renderTick, setRenderTick] = useState(0);

  // Tile context menu state (right-click on any tile)
  const [contextMenu, setContextMenu] = useState<{
    x: number;           // screen x
    y: number;           // screen y
    tileX: number;       // tile col
    tileY: number;       // tile row
    event: { id: number; name: string } | null;
  } | null>(null);

  // Character sprite cache: graphicName → HTMLImageElement
  const [characterImages, setCharacterImages] = useState<Map<string, HTMLImageElement | null>>(new Map());

  // Initialize renderer — canvas is ALWAYS in the DOM now
  useEffect(() => {
    if (!canvasRef.current) return;
    rendererRef.current = new MapRenderer(canvasRef.current);
  }, []);

  // Clear selection when switching away from select tool
  useEffect(() => {
    if (paintTool !== "select") {
      setSelectionStart(null);
      setSelectionEnd(null);
    }
  }, [paintTool]);

  // Update renderer when the tile buffer or map dimensions change.
  // Event-only updates replace the mapData object but should not reset the viewport.
  useEffect(() => {
    if (!rendererRef.current || !mapData) return;
    rendererRef.current.setMapData(
      mapData.tiles,
      mapData.width,
      mapData.height
    );
    setViewportX(0);
    setViewportY(0);
  }, [mapData?.tiles, mapData?.width, mapData?.height]);

  // Update renderer with tileset image
  useEffect(() => {
    if (!rendererRef.current) return;
    if (tilesetImage) {
      rendererRef.current.setTilesetImage(tilesetImage);
    }
  }, [tilesetImage]);

  // Update renderer with autotile images
  useEffect(() => {
    if (!rendererRef.current) return;
    autotileImages.forEach((img, i) => {
      rendererRef.current!.setAutotileImage(i, img);
    });
  }, [autotileImages]);

  // Update renderer with tileset priorities
  useEffect(() => {
    if (!rendererRef.current || !tilesetInfo) return;
    rendererRef.current.setPriorities(tilesetInfo.priorities);
  }, [tilesetInfo]);

  // Drop cached character sprites when switching maps/projects so the cache
  // doesn't accumulate every sprite visited this session. (Re-loading the same
  // map keeps currentMapId stable, so its sprites are preserved.)
  useEffect(() => {
    setCharacterImages(new Map());
    setSelectedEventId(null);
  }, [currentMapId, _projectPath]);

  // Load character sprite images for events
  useEffect(() => {
    if (!mapData || !_projectPath) return;

    // Collect unique character graphic names from events
    const names = new Set<string>();
    for (const evt of mapData.events) {
      if (evt.graphic_name) names.add(evt.graphic_name);
    }

    if (names.size === 0) return;

    // Load each character image (skip already-loaded ones)
    const toLoad = [...names].filter((n) => !characterImages.has(n));
    if (toLoad.length === 0) return;

    let cancelled = false;
    (async () => {
      const results = await Promise.all(
        toLoad.map(async (name) => {
          const img = await loadCharacterImage(_projectPath, name);
          return [name, img] as [string, HTMLImageElement | null];
        })
      );
      if (cancelled) return;
      setCharacterImages((prev) => {
        const next = new Map(prev);
        for (const [name, img] of results) {
          next.set(name, img);
        }
        return next;
      });
    })();

    return () => { cancelled = true; };
  }, [mapData, _projectPath]);

  // Event markers only depend on the map data and loaded sprite images, not on
  // viewport/zoom — memoize so panning doesn't rebuild this array every frame.
  const events: EventMarker[] = useMemo(
    () =>
      mapData
        ? mapData.events.map((e) => ({
            id: e.id,
            name: e.name,
            x: draggingEvent?.id === e.id ? draggingEvent.x : e.x,
            y: draggingEvent?.id === e.id ? draggingEvent.y : e.y,
            graphicName: e.graphic_name,
            graphicTileId: e.graphic_tile_id,
            graphicDirection: e.graphic_direction,
            graphicPattern: e.graphic_pattern,
            graphicImage: e.graphic_name ? characterImages.get(e.graphic_name) : null,
            selected: selectedEventId === e.id,
          }))
        : [],
    [mapData, characterImages, draggingEvent, selectedEventId]
  );

  // Mirror the latest render params into a ref every render. The persistent RAF
  // loop below reads from this ref, so pan/zoom/selection changes never tear down
  // and recreate the animation loop (which previously happened on every mousemove).
  const renderStateRef = useRef<{ options: RenderOptions; events: EventMarker[] } | null>(null);
  const startMarker =
    currentMapId !== undefined && startPosition && currentMapId === startPosition.mapId
      ? { x: startPosition.x, y: startPosition.y }
      : undefined;
  const selectionRect = (selectionStart && selectionEnd)
    ? { x1: selectionStart.x, y1: selectionStart.y, x2: selectionEnd.x, y2: selectionEnd.y }
    : null;
  const rectanglePreviewRect = paintTool === "rectangle" && isPainting.current && rectStart.current && cursorTile
    ? { x1: rectStart.current.x, y1: rectStart.current.y, x2: cursorTile.x, y2: cursorTile.y }
    : null;
  const brushPreviewRect = cursorTile
    && selectedLayer >= 0 && selectedLayer <= 2
    && selectedTileBrush && selectedTileBrush.width * selectedTileBrush.height > 1
    ? {
        x1: cursorTile.x,
        y1: cursorTile.y,
        x2: cursorTile.x + selectedTileBrush.width - 1,
        y2: cursorTile.y + selectedTileBrush.height - 1,
      }
    : null;
  renderStateRef.current = {
    options: {
      showGrid,
      animateAutotiles,
      showEvents: true,
      showLayer: showLayers,
      activeLayer: selectedLayer,
      zoom,
      viewportX,
      viewportY,
      workspaceBackground: darkMode ? "#252536" : "#e0e2ea",
      startMarker,
      selectionRect,
      rectanglePreviewRect,
      brushPreviewRect,
    },
    events,
  };

  // Only keep a continuous render loop when animated autotiles are enabled.
  // With animations disabled, render once per editor-state change to avoid a
  // needless 60fps canvas redraw loop.
  useEffect(() => {
    if (!rendererRef.current || !mapData) return;
    const renderOnce = () => {
      const st = renderStateRef.current;
      if (st) rendererRef.current?.render(performance.now(), st.options, st.events);
    };
    if (!animateAutotiles) {
      renderOnce();
      return;
    }
    const animate = (time: number) => {
      const st = renderStateRef.current;
      if (st) rendererRef.current?.render(time, st.options, st.events);
      animFrameRef.current = requestAnimationFrame(animate);
    };
    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [mapData, tilesetImage, autotileImages, tilesetInfo, animateAutotiles, showGrid, showLayers, selectedLayer, zoom, viewportX, viewportY, events, startMarker?.x, startMarker?.y, selectionRect?.x1, selectionRect?.y1, selectionRect?.x2, selectionRect?.y2, rectanglePreviewRect?.x1, rectanglePreviewRect?.y1, rectanglePreviewRect?.x2, rectanglePreviewRect?.y2, brushPreviewRect?.x1, brushPreviewRect?.y1, brushPreviewRect?.x2, brushPreviewRect?.y2, renderTick, darkMode]);

  // Resize canvas to fill container
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          canvas.width = width * window.devicePixelRatio;
          canvas.height = height * window.devicePixelRatio;
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
          setRenderTick((tick) => tick + 1);
        }
      }
    });

    observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, []);

  // Keyboard shortcuts (undo/redo + tile copy/paste)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!mapData) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (target?.isContentEditable || tagName === "input" || tagName === "textarea" || tagName === "select") return;

      const layerBindings: Array<[string, number]> = [
        ["layer1", 0], ["layer2", 1], ["layer3", 2], ["eventsLayer", 3], ["allLayers", -1],
      ];
      for (const [action, layer] of layerBindings) {
        if (matchesKeybind(e, keybinds[action])) {
          e.preventDefault();
          setSelectedLayer(layer);
          return;
        }
      }
      const toolBindings: Array<[string, PaintTool]> = [
        ["pen", "pencil"], ["rectangle", "rectangle"], ["fill", "bucket"],
        ["eraser", "eraser"], ["select", "select"], ["eyedropper", "eyedropper"],
      ];
      for (const [action, tool] of toolBindings) {
        if (matchesKeybind(e, keybinds[action])) {
          e.preventDefault();
          setPaintTool(tool);
          return;
        }
      }

      // Event shortcuts are active only while the Events layer is selected.
      if (selectedLayer === 3) {
        const selectedEvent = mapData.events.find((event) => event.id === selectedEventId);
        if (matchesKeybind(e, keybinds.deleteEvent) && selectedEvent) {
          e.preventDefault();
          onDeleteEvent?.(selectedEvent.id, selectedEvent.name);
          setSelectedEventId(null);
          return;
        }
        if (matchesKeybind(e, keybinds.copyEvent) && selectedEvent) {
          e.preventDefault();
          void onCopyEvent?.(selectedEvent.id);
          return;
        }
        if (matchesKeybind(e, keybinds.cutEvent) && selectedEvent) {
          e.preventDefault();
          void (async () => {
            await onCopyEvent?.(selectedEvent.id);
            onDeleteEvent?.(selectedEvent.id, selectedEvent.name);
            setSelectedEventId(null);
          })();
          return;
        }
        if (matchesKeybind(e, keybinds.pasteEvent) && cursorTile && hasClipboardEvent) {
          e.preventDefault();
          void onPasteEvent?.(cursorTile.x, cursorTile.y);
          return;
        }
      }

      if (matchesKeybind(e, keybinds.undo)) {
        e.preventDefault();
        const action = activeUndoStack.undo();
        if (action) {
          revertAction(mapData, action);
          rendererRef.current?.setMapData(mapData.tiles, mapData.width, mapData.height);
          setRenderTick((t) => t + 1);
          onMapDirty();
        }
      }

      if (matchesKeybind(e, keybinds.redo) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && e.shiftKey)) {
        e.preventDefault();
        const action = activeUndoStack.redo();
        if (action) {
          applyAction(mapData, action);
          rendererRef.current?.setMapData(mapData.tiles, mapData.width, mapData.height);
          setRenderTick((t) => t + 1);
          onMapDirty();
        }
      }

      // Ctrl+C — copy tile selection
      if ((e.ctrlKey || e.metaKey) && e.key === "c") {
        setSelectionStart((start) => {
          setSelectionEnd((end) => {
            if (start && end) {
              const clipboard = copyTileRegion(
                mapData,
                { x1: start.x, y1: start.y, x2: end.x, y2: end.y },
                selectedLayer
              );
              setTileClipboard(clipboard);
            }
            return end;
          });
          return start;
        });
      }

      // Ctrl+V — paste tile clipboard
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        setTileClipboard((clipboard) => {
          if (!clipboard) return clipboard;
          setCursorTile((cursor) => {
            setSelectionStart((selStart) => {
              const origin = cursor ?? selStart;
              if (origin) {
                const changes = pasteTileRegion(mapData, clipboard, origin, selectedLayer);
                if (changes.length > 0) {
                  activeUndoStack.push({ type: "paste", changes, timestamp: Date.now() });
                  rendererRef.current?.setMapData(mapData.tiles, mapData.width, mapData.height);
                  setRenderTick((t) => t + 1);
                  onMapDirty();
                }
              }
              return selStart;
            });
            return cursor;
          });
          return clipboard;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapData, _projectPath, activeUndoStack, selectedLayer, onMapDirty, selectedEventId, onDeleteEvent, onCopyEvent, onPasteEvent, cursorTile, hasClipboardEvent, keybinds]);

  // Convert screen position to tile coordinates
  const screenToTile = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !rendererRef.current) return null;

      const rect = canvas.getBoundingClientRect();
      return rendererRef.current.screenToTile(
        clientX - rect.left,
        clientY - rect.top,
        viewportX,
        viewportY,
        zoom
      );
    },
    [viewportX, viewportY, zoom]
  );

  // Drag events with the pointer, including drops onto the Assets > Presets tab.
  useEffect(() => {
    if (!draggingEvent || !mapData) return;
    const handleWindowMove = (event: MouseEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (target?.closest("[data-event-preset-dropzone]")) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX >= rect.right ||
          event.clientY < rect.top || event.clientY >= rect.bottom) return;
      const pos = screenToTile(event.clientX, event.clientY);
      if (!pos || pos.x < 0 || pos.x >= mapData.width || pos.y < 0 || pos.y >= mapData.height) return;
      setDraggingEvent(current => current ? {
        ...current, x: pos.x, y: pos.y,
        moved: current.moved || pos.x !== current.startX || pos.y !== current.startY,
      } : null);
    };
    const handleWindowUp = (event: MouseEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const dropOnPresets = !!target?.closest("[data-event-preset-dropzone]");
      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const droppedOnMap = !!rect &&
        event.clientX >= rect.left && event.clientX < rect.right &&
        event.clientY >= rect.top && event.clientY < rect.bottom;
      const pos = droppedOnMap ? screenToTile(event.clientX, event.clientY) : null;
      if (dropOnPresets) {
        void onSaveEventPreset?.(draggingEvent.id);
        window.dispatchEvent(new CustomEvent("essentials-studio-show-presets"));
      } else if (draggingEvent.moved && pos && pos.x >= 0 && pos.x < mapData.width &&
                 pos.y >= 0 && pos.y < mapData.height) {
        void onMoveEvent?.(draggingEvent.id, pos.x, pos.y);
      }
      setDraggingEvent(null);
    };
    window.addEventListener("mousemove", handleWindowMove);
    window.addEventListener("mouseup", handleWindowUp);
    return () => {
      window.removeEventListener("mousemove", handleWindowMove);
      window.removeEventListener("mouseup", handleWindowUp);
    };
  }, [draggingEvent, mapData, screenToTile, onMoveEvent, onSaveEventPreset]);

  // Apply a paint operation at a position
  const doPaint = useCallback(
    (x: number, y: number) => {
      if (!mapData) return;
      if (selectedLayer < 0 || selectedLayer > 2) return; // Can't paint on Events or All layer

      if (paintTool === "pencil") {
        const changes = selectedTileBrush && selectedTileBrush.width * selectedTileBrush.height > 1
          ? pasteTileRegion(mapData, {
              width: selectedTileBrush.width,
              height: selectedTileBrush.height,
              layers: [[], [], []].map((_, layer) => layer === selectedLayer ? selectedTileBrush.tiles : []),
            }, { x, y }, selectedLayer)
          : selectedAutotilePattern
            ? paintTileExact(mapData, x, y, selectedLayer, selectedTileId)
            : paintTile(mapData, x, y, selectedLayer, selectedTileId);
        if (changes.length > 0) {
          paintChanges.current.push(...changes);
          rendererRef.current?.setMapData(
            mapData.tiles,
            mapData.width,
            mapData.height
          );
          setRenderTick((t) => t + 1);
        }
      } else if (paintTool === "eraser") {
        const changes = eraseTile(mapData, x, y, selectedLayer);
        if (changes.length > 0) {
          paintChanges.current.push(...changes);
          rendererRef.current?.setMapData(
            mapData.tiles,
            mapData.width,
            mapData.height
          );
          setRenderTick((t) => t + 1);
        }
      }
    },
    [mapData, paintTool, selectedLayer, selectedTileId, selectedTileBrush, selectedAutotilePattern]
  );

  // Right-click erase is a continuous stroke, grouped into one undo action.
  const eraseWithRightClick = useCallback((x: number, y: number) => {
    if (!mapData || selectedLayer < 0 || selectedLayer > 2 || x < 0 || x >= mapData.width || y < 0 || y >= mapData.height) return;
    const changes = eraseTile(mapData, x, y, selectedLayer);
    if (changes.length === 0) return;
    rightClickEraseChanges.current.push(...changes);
    rendererRef.current?.setMapData(mapData.tiles, mapData.width, mapData.height);
    setRenderTick((tick) => tick + 1);
  }, [mapData, selectedLayer]);

  const finishRightClickErase = useCallback(() => {
    if (!isRightClickErasing.current) return;
    isRightClickErasing.current = false;
    if (rightClickEraseChanges.current.length > 0) {
      activeUndoStack.push({
        type: "erase",
        changes: [...rightClickEraseChanges.current],
        timestamp: Date.now(),
      });
      rightClickEraseChanges.current = [];
      onMapDirty();
    }
  }, [onMapDirty, activeUndoStack]);

  // Right-click picking mirrors the eyedropper's rectangular region selection.
  const getClampedMapTile = useCallback((clientX: number, clientY: number) => {
    if (!mapData) return null;
    const pos = screenToTile(clientX, clientY);
    if (!pos) return null;
    return {
      x: Math.max(0, Math.min(mapData.width - 1, pos.x)),
      y: Math.max(0, Math.min(mapData.height - 1, pos.y)),
    };
  }, [mapData, screenToTile]);

  const finishRightClickPicking = useCallback(() => {
    if (!isRightClickPicking.current) return;
    isRightClickPicking.current = false;
    const start = rightClickSelectionStart.current;
    const end = rightClickSelectionEnd.current;
    rightClickSelectionStart.current = null;
    rightClickSelectionEnd.current = null;
    if (mapData && start && end && selectedLayer >= 0 && selectedLayer <= 2) {
      const clipboard = copyTileRegion(mapData, {
        x1: start.x, y1: start.y, x2: end.x, y2: end.y,
      }, selectedLayer);
      const tiles = clipboard.layers[selectedLayer] ?? [];
      onSelectTile(tiles[0] ?? 0);
      onSelectTileBrush?.(clipboard.width * clipboard.height > 1
        ? { width: clipboard.width, height: clipboard.height, tiles }
        : null);
    }
    setSelectionStart(null);
    setSelectionEnd(null);
  }, [mapData, selectedLayer, onSelectTile, onSelectTileBrush]);

  const handleRightClickPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 2 || rightClickAction === "none" || !mapData || selectedLayer < 0 || selectedLayer > 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = screenToTile(e.clientX, e.clientY);
    if (rightClickAction === "erase") {
      isRightClickErasing.current = true;
      rightClickEraseChanges.current = [];
      if (pos) eraseWithRightClick(pos.x, pos.y);
    } else {
      const tile = getClampedMapTile(e.clientX, e.clientY);
      if (!tile) return;
      isRightClickPicking.current = true;
      rightClickSelectionStart.current = tile;
      rightClickSelectionEnd.current = tile;
      setSelectionStart(tile);
      setSelectionEnd(tile);
    }
  }, [rightClickAction, mapData, selectedLayer, screenToTile, eraseWithRightClick, getClampedMapTile]);

  const handleRightClickPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isRightClickErasing.current && !isRightClickPicking.current) return;
    e.preventDefault();
    const pos = screenToTile(e.clientX, e.clientY);
    if (!pos) return;
    if (isRightClickErasing.current) eraseWithRightClick(pos.x, pos.y);
    if (isRightClickPicking.current) {
      const tile = getClampedMapTile(e.clientX, e.clientY);
      if (tile) {
        rightClickSelectionEnd.current = tile;
        setSelectionEnd(tile);
      }
    }
  }, [screenToTile, eraseWithRightClick, getClampedMapTile]);

  const handleRightClickPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 2) return;
    finishRightClickPicking();
    finishRightClickErase();
  }, [finishRightClickPicking, finishRightClickErase]);

  const handleRightClickLostPointerCapture = useCallback(() => {
    finishRightClickPicking();
    finishRightClickErase();
  }, [finishRightClickPicking, finishRightClickErase]);

  // Finish the stroke even if the pointer is released outside the canvas or the window loses focus.
  useEffect(() => {
    const handleWindowMouseUp = (event: MouseEvent) => {
      if (event.button === 2) {
        finishRightClickPicking();
        finishRightClickErase();
      }
    };
    const handleWindowBlur = () => {
      finishRightClickPicking();
      finishRightClickErase();
    };
    window.addEventListener("mouseup", handleWindowMouseUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("mouseup", handleWindowMouseUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [finishRightClickPicking, finishRightClickErase]);

  // Fit the whole map into the visible canvas with a small margin.
  const fitMapToView = useCallback(() => {
    if (!mapData || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const availableWidth = Math.max(1, canvas.clientWidth - 48);
    const availableHeight = Math.max(1, canvas.clientHeight - 48);
    const fitZoom = Math.max(
      0.25,
      Math.min(
        4,
        availableWidth / (mapData.width * TILE_SIZE),
        availableHeight / (mapData.height * TILE_SIZE)
      )
    );
    setZoom(fitZoom);
    setViewportX(mapData.width / 2 - canvas.clientWidth / (2 * TILE_SIZE * fitZoom));
    setViewportY(mapData.height / 2 - canvas.clientHeight / (2 * TILE_SIZE * fitZoom));
  }, [mapData]);

  // Mouse wheel: scroll to pan, Ctrl+scroll (pinch-to-zoom) to zoom
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        // Ctrl+scroll or pinch-to-zoom → zoom
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        setZoom((z) => Math.max(0.25, Math.min(4, z * factor)));
      } else {
        // Regular scroll → pan the viewport (in tile units)
        const tilePixels = TILE_SIZE * zoom;
        const dx = e.deltaX / tilePixels;
        const dy = e.deltaY / tilePixels;
        setViewportX((v) => v + dx);
        setViewportY((v) => v + dy);
      }
    },
    [zoom]
  );

  // Mouse down: start painting or panning
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
        isPanning.current = true;
        panStart.current = { x: e.clientX, y: e.clientY };
        panViewport.current = { x: viewportX, y: viewportY };
        return;
      }

      if (e.button === 0 && mapData) {
        const pos = screenToTile(e.clientX, e.clientY);
        if (!pos) return;

        // On Events layer, clicking selects an event instead of painting tiles.
        if (selectedLayer === 3) {
          const event = mapData.events.find((item) => item.x === pos.x && item.y === pos.y);
          setSelectedEventId(event?.id ?? null);
          setDraggingEvent(event ? {
            id: event.id, x: event.x, y: event.y,
            startX: event.x, startY: event.y, moved: false,
          } : null);
          return;
        }

        if (paintTool === "eyedropper" && (selectedLayer < 0 || selectedLayer > 2)) return;
        if (paintTool === "select" || paintTool === "eyedropper") {
          setSelectionStart(pos);
          setSelectionEnd(pos);
          isSelecting.current = true;
          isPickingSelection.current = paintTool === "eyedropper";
          return;
        }

        if (paintTool === "bucket") {
          const changes = floodFill(
            mapData,
            pos.x,
            pos.y,
            selectedLayer,
            selectedTileId
          );
          if (changes.length > 0) {
            activeUndoStack.push({
              type: "fill",
              changes,
              timestamp: Date.now(),
            });
            rendererRef.current?.setMapData(
              mapData.tiles,
              mapData.width,
              mapData.height
            );
            setRenderTick((t) => t + 1);
            onMapDirty();
          }
          return;
        }

        if (paintTool === "rectangle") {
          rectStart.current = pos;
          isPainting.current = true;
          setCursorTile(pos);
          return;
        }

        isPainting.current = true;
        paintChanges.current = [];
        doPaint(pos.x, pos.y);
      }
    },
    [
      mapData,
      viewportX,
      viewportY,
      paintTool,
      selectedLayer,
      selectedTileId,
      onSelectTile,
      screenToTile,
      doPaint,
      onMapDirty,
      rightClickAction,
      eraseWithRightClick,
      activeUndoStack,
    ]
  );

  // Mouse move: continue painting or panning
  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isPanning.current) {
        const dx = (e.clientX - panStart.current.x) / (TILE_SIZE * zoom);
        const dy = (e.clientY - panStart.current.y) / (TILE_SIZE * zoom);
        setViewportX(panViewport.current.x - dx);
        setViewportY(panViewport.current.y - dy);
        return;
      }

      const pos = screenToTile(e.clientX, e.clientY);
      if (pos && mapData) {
        if (
          pos.x >= 0 &&
          pos.x < mapData.width &&
          pos.y >= 0 &&
          pos.y < mapData.height
        ) {
          setCursorTile(pos);
        } else {
          setCursorTile(null);
        }

        if (isSelecting.current && (paintTool === "select" || paintTool === "eyedropper")) {
          setSelectionEnd(pos);
        }

        if (
          isPainting.current &&
          (paintTool === "pencil" || paintTool === "eraser")
        ) {
          doPaint(pos.x, pos.y);
        }
      }
    },
    [mapData, zoom, screenToTile, paintTool, doPaint, eraseWithRightClick]
  );

  // Mouse up: finish painting
  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      if (e.button === 2) {
        finishRightClickErase();
        return;
      }
      if (e.button === 1) {
        isPanning.current = false;
        return;
      }

      if (e.button === 0 && isSelecting.current) {
        isSelecting.current = false;
        if (isPickingSelection.current && mapData && selectionStart && selectionEnd) {
          const clipboard = copyTileRegion(
            mapData,
            { x1: selectionStart.x, y1: selectionStart.y, x2: selectionEnd.x, y2: selectionEnd.y },
            selectedLayer
          );
          const tiles = clipboard.layers[selectedLayer] ?? [];
          onSelectTile(tiles[0] ?? 0);
          onSelectTileBrush?.(clipboard.width * clipboard.height > 1
            ? { width: clipboard.width, height: clipboard.height, tiles }
            : null);
          setPaintTool("pencil");
        }
        isPickingSelection.current = false;
        return;
      }

      if (e.button === 0 && isPainting.current && mapData) {
        isPainting.current = false;

        if (paintTool === "rectangle" && rectStart.current) {
          const pos = screenToTile(e.clientX, e.clientY);
          if (pos) {
            const changes = paintRectangle(
              mapData,
              rectStart.current.x,
              rectStart.current.y,
              pos.x,
              pos.y,
              selectedLayer,
              selectedTileId
            );
            if (changes.length > 0) {
              activeUndoStack.push({
                type: "rectangle",
                changes,
                timestamp: Date.now(),
              });
              rendererRef.current?.setMapData(
                mapData.tiles,
                mapData.width,
                mapData.height
              );
              setRenderTick((t) => t + 1);
              onMapDirty();
            }
          }
          rectStart.current = null;
          setRenderTick((tick) => tick + 1);
        } else if (paintChanges.current.length > 0) {
          activeUndoStack.push({
            type: paintTool === "eraser" ? "erase" : "paint",
            changes: [...paintChanges.current],
            timestamp: Date.now(),
          });
          paintChanges.current = [];
          onMapDirty();
        }
      }
    },
    [
      mapData,
      paintTool,
      selectedLayer,
      selectedTileId,
      screenToTile,
      onMapDirty,
      selectionStart,
      selectionEnd,
      onSelectTile,
      onSelectTileBrush,
      finishRightClickErase,
      activeUndoStack,
    ]
  );

  // ALWAYS render the full layout — the canvas must exist at mount time
  // for the renderer creation and ResizeObserver effects to work.
  return (
    <div className="map-editor">
      {/* Toolbar — only show controls when a map is loaded */}
      {mapData && (
        <MapToolbar
          paintTool={paintTool}
          setPaintTool={setPaintTool}
          tileClipboard={tileClipboard}
          selectedLayer={selectedLayer}
          setSelectedLayer={setSelectedLayer}
          showGrid={showGrid}
          setShowGrid={setShowGrid}
          zoom={zoom}
          setZoom={setZoom}
          onFitMap={fitMapToView}
          keybinds={keybinds}
        />
      )}

      {/* Canvas container — ALWAYS rendered */}
      <div className="map-editor-canvas-container">
        <canvas
          ref={canvasRef}
          className="map-editor-canvas"
          onWheel={handleWheel}
          onPointerDown={handleRightClickPointerDown}
          onPointerMove={handleRightClickPointerMove}
          onPointerUp={handleRightClickPointerUp}
          onLostPointerCapture={handleRightClickLostPointerCapture}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onDoubleClick={(e) => {
            if (!mapData) return;
            const pos = screenToTile(e.clientX, e.clientY);
            if (!pos) return;
            const evt = mapData.events.find(
              (ev) => ev.x === pos.x && ev.y === pos.y
            );
            if (evt) {
              // Double-click existing event → open editor
              if (onOpenEvent) onOpenEvent(evt.id, evt.name);
            } else if (selectedLayer === 3 && onCreateEvent) {
              // Double-click empty tile on Events layer → create new event
              onCreateEvent(pos.x, pos.y);
            }
          }}
          onMouseLeave={() => {
            setCursorTile(null);
            isPanning.current = false;
            finishRightClickErase();
            if (isPainting.current) {
              isPainting.current = false;
              rectStart.current = null;
              setRenderTick((tick) => tick + 1);
              if (paintChanges.current.length > 0) {
                activeUndoStack.push({
                  type: "paint",
                  changes: [...paintChanges.current],
                  timestamp: Date.now(),
                });
                paintChanges.current = [];
                onMapDirty();
              }
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (!mapData) return;
            const pos = screenToTile(e.clientX, e.clientY);
            if (!pos || pos.x < 0 || pos.x >= mapData.width || pos.y < 0 || pos.y >= mapData.height) return;

            // Right-click is configurable in Settings: sample a tile, erase it,
            // or leave the native context action disabled.
            if (selectedLayer >= 0 && selectedLayer <= 2 && rightClickAction !== "none") {
              // Picking and erasing are handled on right-button down/move/up
              // so both actions can be held and dragged across the map.
              return;
            }

            // Event context actions remain available on the Events layer.
            if (selectedLayer !== 3) return;
            const evt = mapData.events.find(ev => ev.x === pos.x && ev.y === pos.y);
            setSelectedEventId(evt?.id ?? null);
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              tileX: pos.x,
              tileY: pos.y,
              event: evt ? { id: evt.id, name: evt.name } : null,
            });
          }}
        />
        {/* Scrollbar overlays */}
        {mapData && (
          <MapScrollbars
            mapWidth={mapData.width}
            mapHeight={mapData.height}
            viewportX={viewportX}
            viewportY={viewportY}
            zoom={zoom}
            canvasRef={canvasRef}
            onViewportChange={(x, y) => {
              setViewportX(x);
              setViewportY(y);
            }}
          />
        )}
        {/* Empty state overlay — shown ON TOP of the canvas */}
        {!mapData && (
          <div className="map-editor-empty-overlay">
            <p>Select a map from the tree to start editing</p>
          </div>
        )}
      </div>

      {/* Tile context menu */}
      {contextMenu && (
        <MapContextMenu
          contextMenu={contextMenu}
          setContextMenu={setContextMenu}
          hasClipboardEvent={hasClipboardEvent}
          onOpenEvent={onOpenEvent}
          onCopyEvent={onCopyEvent}
          onDeleteEvent={onDeleteEvent}
          onPasteEvent={onPasteEvent}
          onSetStartPosition={selectedLayer === 3 ? onSetStartPosition : undefined}
          allowSetStartPosition={selectedLayer === 3}
        />
      )}

      {/* Status bar */}
      {mapData && (
        <div className="map-editor-status">
          <span>
            Map [{String(mapData.id).padStart(3, "0")}] {mapData.width}x
            {mapData.height}
          </span>
          {cursorTile && (
            <span>
              ({cursorTile.x}, {cursorTile.y})
            </span>
          )}
          <span>{selectedLayer === -1 ? "All Layers" : selectedLayer === 3 ? `Events (${mapData.events.length})` : `Layer ${selectedLayer + 1}/3`}</span>
          <span>Tile: {selectedTileId}</span>
          <span className="toolbar-right">
            {activeUndoStack.canUndo() ? "Ctrl+Z: Undo" : ""}
            {activeUndoStack.canRedo() ? " | Ctrl+Y: Redo" : ""}
          </span>
        </div>
      )}
    </div>
  );
}
