import { convertFileSrc } from "@tauri-apps/api/core";

/**
 * Build a platform-correct Tauri asset-protocol URL from an absolute file path.
 * convertFileSrc selects the correct protocol/host for the current platform
 * (including Windows' https://asset.localhost origin).
 */
export function buildAssetUrl(path: string): string {
  return convertFileSrc(path);
}

/** Convenience: asset URL for a project Graphics subdir asset, e.g. (proj, "Tilesets", "Outside"). */
export function graphicAssetUrl(projectPath: string, subdir: string, name: string): string {
  return buildAssetUrl(`${projectPath}/Graphics/${subdir}/${name}.png`);
}
