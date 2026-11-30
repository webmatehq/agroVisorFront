/**
 * NDVI painting: one palette for the map, the legend and the vigor classes, and a renderer that turns the
 * raw per-pixel NDVI values (PNG: band 1 = (ndvi + 1) * 127.5, alpha = valid) into the map overlay.
 */

/** Plain-language vigor classes. Boundaries 0.2 / 0.4 / 0.6 / 0.8; each colour is the palette at the class centre. */
export const classes = [
  { key: 'bare', label: 'Suelo o vegetación escasa', short: 'Escasa', from: -1, to: 0.2, color: '#a4143c' },
  { key: 'low', label: 'Vigor bajo', short: 'Bajo', from: 0.2, to: 0.4, color: '#ffa21c' },
  { key: 'mid', label: 'Vigor moderado', short: 'Moderado', from: 0.4, to: 0.6, color: '#c4d600' },
  { key: 'high', label: 'Vigor alto', short: 'Alto', from: 0.6, to: 0.8, color: '#2fae6a' },
  { key: 'top', label: 'Vigor muy alto', short: 'Muy alto', from: 0.8, to: 1.01, color: '#00734f' },
];
export const classOf = (v: number) => classes.find(c => v >= c.from && v < c.to) || classes[classes.length - 1];

/** Absolute palette stops: the class colours at the class centres. */
const STOPS: [number, [number, number, number]][] = [
  [0.1, [0xa4, 0x14, 0x3c]], [0.3, [0xff, 0xa2, 0x1c]], [0.5, [0xc4, 0xd6, 0x00]], [0.7, [0x2f, 0xae, 0x6a]], [0.9, [0x00, 0x73, 0x4f]],
];
export const ABS_MIN = STOPS[0][0], ABS_MAX = STOPS[STOPS.length - 1][0];

function ramp(t: number): [number, number, number] {
  // t in 0..1 across the stop list
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  const a = STOPS[i][1], b = STOPS[i + 1][1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export type Scale = { mode: 'absolute' | 'relative'; lo: number; hi: number };
export const colorFor = (v: number, scale: Scale) => ramp((v - scale.lo) / Math.max(1e-6, scale.hi - scale.lo));
/** CSS gradient matching the map, for legends. */
export const legendGradient = `linear-gradient(90deg, ${STOPS.map(([, c], i) => `rgb(${c.join(',')}) ${(i / (STOPS.length - 1)) * 100}%`).join(', ')})`;

export type Grid = { w: number; h: number; values: Float32Array }; // NaN = no valid pixel

/** Decodes the raw-values PNG. Requires a CORS-enabled URL (Supabase signed URLs are). */
export async function loadGrid(url: string): Promise<Grid> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('No se pudo descargar la capa NDVI');
  const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const values = new Float32Array(c.width * c.height);
  for (let i = 0; i < values.length; i++) values[i] = px[i * 4 + 3] > 127 ? px[i * 4] / 127.5 - 1 : NaN;
  return { w: c.width, h: c.height, values };
}

/** Robust range (2nd–98th percentile) of the valid pixels, for the relative scale. */
export function gridRange(grid: Grid) {
  const v = Array.from(grid.values).filter(x => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const q = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  let lo = q(0.02), hi = q(0.98);
  if (hi - lo < 0.04) { const m = (hi + lo) / 2; lo = m - 0.02; hi = m + 0.02; }
  return { lo, hi, min: v[0], max: v[v.length - 1] };
}

type Bounds = [number, number, number, number]; // lon/lat: x1, y1, x2, y2

/**
 * Paints the grid into a data URL: values are interpolated bilinearly between real pixel centres (never extrapolated
 * into cloud gaps), coloured with the palette, and clipped exactly to the parcel outline.
 */
export function paintGrid(grid: Grid, bounds: Bounds, geometry: any, scale: Scale): string {
  const { w, h, values } = grid;
  const s = Math.max(1, Math.min(96, Math.ceil(640 / Math.max(w, h))));
  const W = w * s, H = h * s;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const at = (x: number, y: number) => values[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let py = 0; py < H; py++) {
    const gy = (py + 0.5) / s - 0.5, y0 = Math.floor(gy), fy = gy - y0;
    for (let px = 0; px < W; px++) {
      const gx = (px + 0.5) / s - 0.5, x0 = Math.floor(gx), fx = gx - x0;
      const near = at(Math.round(gx), Math.round(gy));
      let sum = 0, wsum = 0;
      for (const [dx, dy, wt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
        const v = at(x0 + dx, y0 + dy);
        if (!Number.isNaN(v) && wt > 0) { sum += v * wt; wsum += wt; }
      }
      // A point whose own pixel has no data is only filled from valid neighbours (at most half a pixel away),
      // which closes the parcel edge without painting over cloud gaps.
      if (Number.isNaN(near) && wsum < 0.25) continue;
      if (wsum === 0) continue;
      const v = sum / wsum;
      const [r, g, b] = colorFor(v, scale);
      const o = (py * W + px) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Clip to the parcel outline so the edge follows the real boundary, not the 10 m pixel staircase.
  const [x1, y1, x2, y2] = bounds;
  const rings: number[][][] = geometry?.type === 'Polygon' ? geometry.coordinates : geometry?.type === 'MultiPolygon' ? geometry.coordinates.flat() : [];
  if (rings.length) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    for (const ring of rings) ring.forEach(([lon, lat], i) => {
      const X = (lon - x1) / (x2 - x1) * W, Y = (y2 - lat) / (y2 - y1) * H;
      i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
    });
    ctx.closePath();
    ctx.fill('evenodd');
  }
  return c.toDataURL('image/png');
}

/** NDVI of the real pixel under a map point, or null outside the data. */
export function valueAt(grid: Grid, bounds: Bounds, lat: number, lng: number) {
  const [x1, y1, x2, y2] = bounds;
  if (lng < x1 || lng > x2 || lat < y1 || lat > y2) return null;
  const col = Math.min(grid.w - 1, Math.floor((lng - x1) / (x2 - x1) * grid.w));
  const row = Math.min(grid.h - 1, Math.floor((y2 - lat) / (y2 - y1) * grid.h));
  const v = grid.values[row * grid.w + col];
  return Number.isNaN(v) ? null : v;
}
