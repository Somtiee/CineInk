/**
 * Manual artwork: the user's own illustration assigned to a panel, no GPU involved.
 * The file is decoded and re-encoded in the browser (which also strips metadata such as EXIF GPS),
 * downscaled to at most 2048 px, and stored in the project as a data URL. Nothing is uploaded anywhere.
 */
import type { AssetRef } from "./contracts";
import { nowIso } from "./engines/util";

export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
export const UPLOAD_MAX_SIDE = 2048;
export const UPLOAD_PROVIDER = "user-upload";

export function checkUpload(file: { type: string; size: number; name: string }): string | null {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return `“${file.name}” is not a PNG, JPEG or WebP image.`;
  if (file.size > UPLOAD_MAX_BYTES) return `“${file.name}” is larger than 20 MB.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  return null;
}

export function fitWithin(w: number, h: number, max = UPLOAD_MAX_SIDE): { width: number; height: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

export async function importArtwork(file: File): Promise<AssetRef> {
  const problem = checkUpload(file);
  if (problem) throw new Error(problem);
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(`“${file.name}” could not be decoded as an image.`);
  }
  const { width, height } = fitWithin(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this browser.");
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const webp = canvas.toDataURL("image/webp", 0.92);
  const url = webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  return {
    url,
    kind: "image",
    width,
    height,
    provenance: { source: "browser", provider: UPLOAD_PROVIDER, model: file.name.slice(0, 120), createdAt: nowIso() },
  };
}
