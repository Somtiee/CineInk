/**
 * Visual Consistency Inspector — DEMO heuristic.
 * Compares colour histograms (8×8×8 RGB bins, histogram intersection) between an
 * anchor and candidates. This is NOT CLIP; the UI labels it "palette heuristic".
 * Live mode uses OpenCLIP on the worker.
 */
export type Histogram = Float32Array;

export function histogramFromRGBA(data: Uint8ClampedArray | Uint8Array, bins = 8): Histogram {
  const h = new Float32Array(bins * bins * bins);
  const step = 256 / bins;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    const r = Math.floor(data[i] / step);
    const g = Math.floor(data[i + 1] / step);
    const b = Math.floor(data[i + 2] / step);
    h[r * bins * bins + g * bins + b]++;
    n++;
  }
  if (n) for (let i = 0; i < h.length; i++) h[i] /= n;
  return h;
}

export function histogramIntersection(a: Histogram, b: Histogram): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]);
  return s; // 0..1
}

export function hexPaletteHistogram(palette: string[], bins = 8): Histogram {
  const px = new Uint8Array(palette.length * 4);
  palette.forEach((hex, i) => {
    px[i * 4] = parseInt(hex.slice(1, 3), 16);
    px[i * 4 + 1] = parseInt(hex.slice(3, 5), 16);
    px[i * 4 + 2] = parseInt(hex.slice(5, 7), 16);
    px[i * 4 + 3] = 255;
  });
  return histogramFromRGBA(px, bins);
}

/** Browser-only: load image URL to histogram via canvas. */
export async function imageHistogram(url: string, size = 64, box?: { x: number; y: number; w: number; h: number } | null): Promise<Histogram> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const W = img.naturalWidth || size;
  const H = img.naturalHeight || size;
  const b = box ?? { x: 0, y: 0, w: 1, h: 1 };
  // Region crop: only the character's box is compared, not the whole panel.
  ctx.drawImage(img, b.x * W, b.y * H, b.w * W, b.h * H, 0, 0, size, size);
  return histogramFromRGBA(ctx.getImageData(0, 0, size, size).data);
}
