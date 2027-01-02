/**
 * Satellite index painting: per index, one palette for the map, the legend and the classes, and a renderer that turns
 * the raw per-pixel values (RGBA PNG: R = NDVI, G = NDMI, B = NDRE, each (v + 1) * 127.5; alpha = valid) into the
 * map overlay. Observations processed before NDMI/NDRE existed have a grey PNG (all channels = NDVI) and no `indices`.
 */

export type IndexKey = 'ndvi' | 'ndmi' | 'ndre';
export type IndexClass = { key: string; label: string; short: string; from: number; to: number; color: string };
type RGB = [number, number, number];

export type IndexDef = {
  key: IndexKey; name: string; topic: string; channel: 0 | 1 | 2;
  /** Class boundaries are multiples of 0.1 so the 0.1-wide histogram bins fall entirely inside one class. */
  classes: IndexClass[];
  /** Palette stops at the class centres; also the absolute colour scale. */
  stops: [number, RGB][];
  /** Y range of the evolution chart and its gridlines. */
  chart: { lo: number; hi: number; ticks: number[] };
  low: string; high: string; note: string; formula: string;
};

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** Stops at the class centres; the open-ended first and last classes get a centre one step beyond their inner neighbour. */
function make(d: Omit<IndexDef, 'stops'>): IndexDef {
  const c = d.classes, n = c.length;
  const centre = (i: number) => i === 0 ? 2 * c[0].to - (c[1].from + c[1].to) / 2 : i === n - 1 ? 2 * c[n - 1].from - (c[n - 2].from + c[n - 2].to) / 2 : (c[i].from + c[i].to) / 2;
  return { ...d, stops: c.map((k, i) => [centre(i), hex(k.color)] as [number, RGB]) };
}

const VIGOR = ['#a4143c', '#ffa21c', '#c4d600', '#2fae6a', '#00734f'];

export const INDICES: Record<IndexKey, IndexDef> = {
  ndvi: make({
    key: 'ndvi', name: 'NDVI', topic: 'Vigor', channel: 0,
    classes: [
      { key: 'bare', label: 'Suelo o vegetación escasa', short: 'Escasa', from: -1, to: 0.2, color: VIGOR[0] },
      { key: 'low', label: 'Vigor bajo', short: 'Bajo', from: 0.2, to: 0.4, color: VIGOR[1] },
      { key: 'mid', label: 'Vigor moderado', short: 'Moderado', from: 0.4, to: 0.6, color: VIGOR[2] },
      { key: 'high', label: 'Vigor alto', short: 'Alto', from: 0.6, to: 0.8, color: VIGOR[3] },
      { key: 'top', label: 'Vigor muy alto', short: 'Muy alto', from: 0.8, to: 1.01, color: VIGOR[4] },
    ],
    chart: { lo: 0, hi: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1] },
    low: 'Menos vigor', high: 'Más vigor',
    note: 'Orientativo: el NDVI mide el verdor, no la causa. Usa las zonas de menor vigor para decidir dónde revisar en campo.',
    formula: 'NDVI = (infrarrojo cercano − rojo) / (infrarrojo cercano + rojo), con las bandas B08 y B04 de Sentinel-2 L2A. En vegetación muy densa el índice puede saturarse.',
  }),
  ndmi: make({
    key: 'ndmi', name: 'NDMI', topic: 'Humedad', channel: 1,
    classes: [
      { key: 'dry', label: 'Muy seco o suelo desnudo', short: 'Muy seco', from: -1, to: -0.2, color: '#8c510a' },
      { key: 'stress', label: 'Estrés hídrico alto', short: 'Estrés', from: -0.2, to: 0, color: '#d8b365' },
      { key: 'mid', label: 'Humedad moderada', short: 'Moderada', from: 0, to: 0.2, color: '#9ecae1' },
      { key: 'good', label: 'Buena humedad', short: 'Buena', from: 0.2, to: 0.4, color: '#4292c6' },
      { key: 'high', label: 'Humedad alta', short: 'Alta', from: 0.4, to: 1.01, color: '#08519c' },
    ],
    chart: { lo: -0.4, hi: 0.6, ticks: [-0.4, -0.2, 0, 0.2, 0.4, 0.6] },
    low: 'Más seco', high: 'Más húmedo',
    note: 'Orientativo: el NDMI mide el agua en las hojas, no en el suelo. Valores bajos con buen NDVI pueden indicar falta de riego; compruébalo en campo.',
    formula: 'NDMI = (infrarrojo cercano − infrarrojo de onda corta) / (infrarrojo cercano + infrarrojo de onda corta), con las bandas B08 y B11 de Sentinel-2 L2A. B11 tiene 20 m de resolución, así que el mapa es algo menos detallado que el de NDVI.',
  }),
  ndre: make({
    key: 'ndre', name: 'NDRE', topic: 'Clorofila', channel: 2,
    classes: [
      { key: 'bare', label: 'Suelo o cultivo incipiente', short: 'Incipiente', from: -1, to: 0.2, color: VIGOR[0] },
      { key: 'low', label: 'Clorofila baja', short: 'Baja', from: 0.2, to: 0.3, color: VIGOR[1] },
      { key: 'mid', label: 'Clorofila moderada', short: 'Moderada', from: 0.3, to: 0.4, color: VIGOR[2] },
      { key: 'high', label: 'Clorofila alta', short: 'Alta', from: 0.4, to: 0.5, color: VIGOR[3] },
      { key: 'top', label: 'Clorofila muy alta', short: 'Muy alta', from: 0.5, to: 1.01, color: VIGOR[4] },
    ],
    chart: { lo: 0, hi: 0.7, ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7] },
    low: 'Menos clorofila', high: 'Más clorofila',
    note: 'Orientativo: el NDRE sigue distinguiendo zonas cuando el cultivo es denso y el NDVI se satura. Sirve para detectar falta de nitrógeno; compruébalo en campo.',
    formula: 'NDRE = (infrarrojo cercano − borde rojo) / (infrarrojo cercano + borde rojo), con las bandas B08 y B05 de Sentinel-2 L2A. B05 tiene 20 m de resolución, así que el mapa es algo menos detallado que el de NDVI.',
  }),
};

/** Back-compat: NDVI classes (used by the overview cards). */
export const classes = INDICES.ndvi.classes;
export const classOfIndex = (def: IndexDef, v: number) => def.classes.find(c => v >= c.from && v < c.to) || def.classes[def.classes.length - 1];
export const classOf = (v: number) => classOfIndex(INDICES.ndvi, v);

/** Summary statistics of one index for one observation (NDVI from its columns, the others from `indices`). */
export type IndexStats = { mean: number | null; min: number | null; max: number | null; median: number | null; stddev: number | null; histogram: { low: number; high: number; count: number }[] | null };
export function statsOf(o: any, key: IndexKey): IndexStats | null {
  if (!o) return null;
  if (key === 'ndvi') return { mean: o.ndvi_mean ?? null, min: o.ndvi_min ?? null, max: o.ndvi_max ?? null, median: o.ndvi_median ?? null, stddev: o.ndvi_stddev ?? null, histogram: o.ndvi_histogram ?? null };
  return o.indices?.[key] ?? null;
}
export type Share = { count: number; pct: number; ha: number | null };
/** Surface per class from the histogram bins (0.1 wide; 0.2 on older observations, NDVI only). Hectares need the latitude. */
export function distribution(def: IndexDef, stats: IndexStats | null, latitude?: number | null): (IndexClass & Share)[] {
  const bins = Array.isArray(stats?.histogram) ? stats!.histogram! : [];
  const total = bins.reduce((s, b) => s + (Number(b.count) || 0), 0);
  // Statistics are computed on a 0.0001 degree grid.
  const cellHa = latitude == null ? null : Math.pow(111320 * 0.0001, 2) * Math.cos(Number(latitude) * Math.PI / 180) / 10000;
  return def.classes.map(c => {
    // The provider's bin edges are off by up to 1e-6 (-0.2000002), hence the tolerance.
    const count = bins.filter(b => Number(b.low) >= c.from - 1e-4 && Number(b.low) < c.to - 1e-4).reduce((s, b) => s + (Number(b.count) || 0), 0);
    return { ...c, count, pct: total ? count / total * 100 : 0, ha: cellHa != null ? count * cellHa : null };
  });
}

/** Traffic-light summary of the same surface: the two lowest classes need checking, the middle one watching. */
export const HEALTH = [
  { key: 'good', label: 'Bien', classes: [3, 4] },
  { key: 'caution', label: 'A vigilar', classes: [2] },
  { key: 'bad', label: 'Posibles problemas', classes: [0, 1] },
] as const;
export function healthOf(dist: (IndexClass & Share)[]) {
  if (!dist.some(d => d.count > 0)) return null;
  return HEALTH.map(h => {
    const parts = h.classes.map(i => dist[i]);
    return { ...h, count: parts.reduce((s, d) => s + d.count, 0), pct: parts.reduce((s, d) => s + d.pct, 0), ha: parts.some(d => d.ha == null) ? null : parts.reduce((s, d) => s + d.ha!, 0) };
  });
}
export const pctLabel = (p: number) => (p > 0 && p < 1 ? '<1 %' : p > 99 && p < 100 ? '>99 %' : `${Math.round(p)} %`);
export const haLabel = (ha: number) => `${ha > 0 && ha < 0.01 ? '<0,01' : `≈ ${ha.toLocaleString('es', { maximumFractionDigits: ha >= 100 ? 0 : 2 })}`} ha`;

/** Whether this observation's values PNG carries this index (older ones only carry NDVI). */
export const hasIndex = (o: any, key: IndexKey) => key === 'ndvi' || !!o?.indices?.[key];

function ramp(stops: [number, RGB][], t: number): RGB {
  // t in 0..1 across the stop list
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = stops[i][1], b = stops[i + 1][1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export type Scale = { mode: 'absolute' | 'relative'; lo: number; hi: number };
export const absoluteScale = (def: IndexDef): Scale => ({ mode: 'absolute', lo: def.stops[0][0], hi: def.stops[def.stops.length - 1][0] });
export const colorFor = (def: IndexDef, v: number, scale: Scale) => ramp(def.stops, (v - scale.lo) / Math.max(1e-6, scale.hi - scale.lo));
/** CSS gradient matching the map, for legends. */
export const legendGradient = (def: IndexDef) => `linear-gradient(90deg, ${def.stops.map(([, c], i) => `rgb(${c.join(',')}) ${(i / (def.stops.length - 1)) * 100}%`).join(', ')})`;

export type Grid = { w: number; h: number; values: Float32Array }; // NaN = no valid pixel

/** Decodes the raw-values PNG into one grid per channel. Requires a CORS-enabled URL (Supabase signed URLs are). */
export async function loadGrids(url: string): Promise<[Grid, Grid, Grid]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('No se pudo descargar la capa del índice');
  const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const n = c.width * c.height;
  const grids = [0, 1, 2].map(() => ({ w: c.width, h: c.height, values: new Float32Array(n) })) as [Grid, Grid, Grid];
  for (let i = 0; i < n; i++) {
    const ok = px[i * 4 + 3] > 127;
    for (let ch = 0; ch < 3; ch++) grids[ch].values[i] = ok ? px[i * 4 + ch] / 127.5 - 1 : NaN;
  }
  return grids;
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
 * into cloud gaps), coloured with the index palette, and clipped exactly to the parcel outline.
 */
export function paintGrid(def: IndexDef, grid: Grid, bounds: Bounds, geometry: any, scale: Scale): string {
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
      const [r, g, b] = colorFor(def, v, scale);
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

/** Value of the real pixel under a map point, or null outside the data. */
export function valueAt(grid: Grid, bounds: Bounds, lat: number, lng: number) {
  const [x1, y1, x2, y2] = bounds;
  if (lng < x1 || lng > x2 || lat < y1 || lat > y2) return null;
  const col = Math.min(grid.w - 1, Math.floor((lng - x1) / (x2 - x1) * grid.w));
  const row = Math.min(grid.h - 1, Math.floor((y2 - lat) / (y2 - y1) * grid.h));
  const v = grid.values[row * grid.w + col];
  return Number.isNaN(v) ? null : v;
}
