import { useEffect, useRef, useState } from "react";
import { loadCharacterImage, loadTilesetImage } from "../../../services/imageLoader";
import { getRegularTilePos, TILE_SIZE } from "../../../types";

/** Renders either a character frame or a regular tileset tile in the event preview. */
export function SpritePreview({
  projectPath,
  characterName,
  direction,
  tileId,
  tilesetName,
}: {
  projectPath: string;
  characterName: string;
  direction: number;
  tileId: number;
  tilesetName: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if ((!characterName && tileId <= 0) || !canvasRef.current) {
      setError(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const img = tileId > 0
          ? await loadTilesetImage(projectPath, tilesetName)
          : await loadCharacterImage(projectPath, characterName);
        if (cancelled || !img || !canvasRef.current) return;

        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        const displaySize = 46;
        canvas.width = displaySize * dpr;
        canvas.height = displaySize * dpr;
        canvas.style.width = `${displaySize}px`;
        canvas.style.height = `${displaySize}px`;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;

        if (tileId >= 384) {
          const tilePos = getRegularTilePos(tileId);
          sx = tilePos.x * TILE_SIZE;
          sy = tilePos.y * TILE_SIZE;
          sw = TILE_SIZE;
          sh = TILE_SIZE;
          if (sy + sh > img.height || sx + sw > img.width) throw new Error("Tile is outside the tileset image");
        } else {
          const isSingle = img.width <= 32 && img.height <= 32;
          const cols = isSingle ? 1 : 4;
          const rows = isSingle ? 1 : 4;
          sw = img.width / cols;
          sh = img.height / rows;
          const dirRow: Record<number, number> = { 2: 0, 4: 1, 6: 2, 8: 3 };
          const row = isSingle ? 0 : (dirRow[direction] ?? 0);
          const col = isSingle ? 0 : 1;
          sx = col * sw;
          sy = row * sh;
        }

        const scale = Math.min((displaySize * dpr) / sw, (displaySize * dpr) / sh);
        const destW = sw * scale;
        const destH = sh * scale;
        const destX = (displaySize * dpr - destW) / 2;
        const destY = (displaySize * dpr - destH) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, destX, destY, destW, destH);
        setError(false);
      } catch {
        setError(true);
      }
    })();

    return () => { cancelled = true; };
  }, [projectPath, characterName, direction, tileId, tilesetName]);

  if (!characterName && tileId <= 0) return <span>(none)</span>;
  if (!characterName && tileId > 0 && tileId < 384) return <span>Autotile {tileId}</span>;
  if (error) {
    return (
      <span style={{ fontSize: 8, textAlign: "center", padding: 2 }}>
        {tileId >= 384 ? `Tile ${tileId}` : characterName.split("_").pop()}
      </span>
    );
  }
  return <canvas ref={canvasRef} style={{ imageRendering: "pixelated" }} />;
}
