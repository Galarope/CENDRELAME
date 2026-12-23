// Pixel-art toolbox: low-resolution grids, shaded shapes, sprite sheets and their recolouring.
// Everything here is deterministic: no use of the game's random stream (Défi du jour).
import { TAU, clamp, hash2 } from './math';

/** Dark → light. */
export type Ramp = readonly [string, string, string, string];
export type Frame = readonly [number, number, number, number];

export const INK = '#140b12';

const ints = new Map<string, number>();
/** #rrggbb → the 32-bit value of an opaque ImageData pixel. */
export function int(hex: string): number {
  let v = ints.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1, 7), 16);
    v = ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
    ints.set(hex, v);
  }
  return v;
}

/** An opaque pixel darkened (k < 1). */
export function dim(c: number, k: number): number {
  const r = (c & 255) * k;
  const g = ((c >> 8) & 255) * k;
  const b = ((c >> 16) & 255) * k;
  return ((c & 0xff000000) | (b << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

export function newCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** A small image, one number per pixel (0 = transparent). */
export class Grid {
  readonly d: Uint32Array;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint32Array(w * h); }
  get(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[y * this.w + x]; }
  set(x: number, y: number, c: number) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  fill(fn: (x: number, y: number) => number) {
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0; x < this.w; x++, i++) this.d[i] = fn(x, y);
    return this;
  }
  /** Inks the empty pixels around the drawing. */
  outline(color = INK) {
    const c = int(color);
    const src = this.d.slice();
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && src[y * this.w + x] !== 0;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) this.set(x, y, c);
    }
    return this;
  }
  canvas() {
    const c = newCanvas(this.w, this.h);
    const x = c.getContext('2d')!;
    const im = x.createImageData(this.w, this.h);
    new Uint32Array(im.data.buffer).set(this.d);
    x.putImageData(im, 0, 0);
    return c;
  }
}

/** Pixels written as text: one character per pixel, '.' or ' ' = transparent. */
export function fromText(rows: readonly string[], pal: Record<string, string>): Grid {
  const g = new Grid(Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) g.set(x, y, int(pal[ch])); }));
  return g;
}

/** Shaded shapes on a grid, lit from the top left in four flat tones. */
export class Sculpt extends Grid {
  /** Paints where `fn` gives a light level (−1..1), NaN elsewhere; `edge` separates it from what is behind. */
  shape(ramp: Ramp, fn: (x: number, y: number) => number, edge = true) {
    const mask: [number, number, number][] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const v = fn(x + 0.5, y + 0.5);
      if (!Number.isNaN(v)) mask.push([x, y, v]);
    }
    if (edge) {
      const c = dim(int(ramp[0]), 0.55);
      for (const [x, y] of mask) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.get(x + dx, y + dy)) this.set(x + dx, y + dy, c);
    }
    for (const [x, y, v] of mask) this.set(x, y, int(ramp[v < -0.1 ? 0 : v < 0.42 ? 1 : v < 0.82 ? 2 : 3]));
    return this;
  }
  ball(cx: number, cy: number, rx: number, ry: number, ramp: Ramp, edge = true, rot = 0) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return this.shape(ramp, (x, y) => {
      const dx = ((x - cx) * c + (y - cy) * s) / rx;
      const dy = (-(x - cx) * s + (y - cy) * c) / ry;
      const q = dx * dx + dy * dy;
      return q > 1 ? NaN : light(dx * c - dy * s, dx * s + dy * c, Math.sqrt(1 - q));
    }, edge);
  }
  /** A limb: thick line whose radius goes from r1 to r2. */
  limb(x1: number, y1: number, x2: number, y2: number, r1: number, r2: number, ramp: Ramp, edge = true) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const l2 = vx * vx + vy * vy || 1;
    return this.shape(ramp, (x, y) => {
      const t = clamp(((x - x1) * vx + (y - y1) * vy) / l2, 0, 1);
      const r = r1 + (r2 - r1) * t;
      const dx = (x - x1 - vx * t) / r;
      const dy = (y - y1 - vy * t) / r;
      const q = dx * dx + dy * dy;
      return q > 1 ? NaN : light(dx, dy, Math.sqrt(1 - q));
    }, edge);
  }
  /** A bent limb through several points. */
  path(pts: readonly (readonly [number, number])[], r1: number, r2: number, ramp: Ramp, edge = true) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) this.limb(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r1 + ((r2 - r1) * i) / n, r1 + ((r2 - r1) * (i + 1)) / n, ramp, edge && i === 0);
    return this;
  }
  /** A flat facet; `v`: its light level, or one that varies over the shape (0..1 across, 0..1 down). */
  poly(pts: readonly (readonly [number, number])[], ramp: Ramp, v: number | ((u: number, w: number) => number) = 0.3, edge = true) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0 || 1;
    const h = Math.max(...ys) - y0 || 1;
    return this.shape(ramp, (x, y) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside ? (typeof v === 'number' ? v : v((x - x0) / w, (y - y0) / h)) : NaN;
    }, edge);
  }
  dots(color: string, ...pts: (readonly [number, number])[]) {
    for (const [x, y] of pts) this.set(Math.round(x), Math.round(y), int(color));
    return this;
  }
  rect(x: number, y: number, w: number, h: number, color: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(Math.round(x) + i, Math.round(y) + j, int(color));
    return this;
  }
}
const light = (nx: number, ny: number, nz: number) => -nx * 0.5 - ny * 0.68 + nz * 0.54;

// ---------------------------------------------------------------------
// Noise (all from hash2: a seed always gives the same picture)
// ---------------------------------------------------------------------
/** Smooth value noise, 0..1, one cell every `size` pixels. */
export function valueNoise(size: number, seed: number) {
  const cache = new Map<number, number>();
  const at = (i: number, j: number) => {
    const k = i * 4099 + j;
    let v = cache.get(k);
    if (v === undefined) { v = hash2(i, j, seed); cache.set(k, v); }
    return v;
  };
  return (x: number, y: number) => {
    const fx = x / size;
    const fy = y / size;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = (fx - i) * (fx - i) * (3 - 2 * (fx - i));
    const v = (fy - j) * (fy - j) * (3 - 2 * (fy - j));
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };
}

/** Two octaves of value noise. */
export function fbm(size: number, seed: number) {
  const a = valueNoise(size, seed);
  const b = valueNoise(size / 2.7, seed + 17);
  return (x: number, y: number) => a(x, y) * 0.65 + b(x, y) * 0.35;
}

/** Cells: `edge` is near 0 on their borders, `id` is a random number per cell. `wrap`: repeats every that many cells. */
export function cells(size: number, seed: number, wrap = 0) {
  const pts = new Map<number, [number, number, number]>();
  const m = (i: number) => (wrap ? ((i % wrap) + wrap) % wrap : i);
  const at = (i: number, j: number) => {
    const k = i * 4099 + j;
    let p = pts.get(k);
    if (!p) { p = [i + 0.15 + hash2(m(i), m(j), seed) * 0.7, j + 0.15 + hash2(m(i), m(j), seed + 5) * 0.7, hash2(m(i), m(j), seed + 9)]; pts.set(k, p); }
    return p;
  };
  const out = { edge: 0, id: 0, dx: 0, dy: 0 };
  return (x: number, y: number) => {
    const fx = x / size;
    const fy = y / size;
    const ci = Math.floor(fx);
    const cj = Math.floor(fy);
    let d1 = 9;
    let d2 = 9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const p = at(i, j);
      const d = Math.hypot(p[0] - fx, p[1] - fy);
      if (d < d1) { d2 = d1; d1 = d; out.id = p[2]; out.dx = fx - p[0]; out.dy = fy - p[1]; } else if (d < d2) d2 = d;
    }
    out.edge = d2 - d1;
    return out;
  };
}

// ---------------------------------------------------------------------
// Sprite sheets
// ---------------------------------------------------------------------
/** An image and where each frame is, with its silhouettes (hit flash, frost, elite outline) made on first use. */
export class Sheet {
  private flats = new Map<string, HTMLCanvasElement>();
  constructor(readonly img: HTMLImageElement | HTMLCanvasElement, readonly frames: Record<string, Frame>) {}
  /** The same sheet, every pixel in one colour. */
  flat(color: string): HTMLCanvasElement {
    let c = this.flats.get(color);
    if (!c) {
      c = newCanvas(this.img.width, this.img.height);
      const x = c.getContext('2d')!;
      x.drawImage(this.img, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      this.flats.set(color, c);
    }
    return c;
  }
  /** One frame, on its own (menus). */
  icon(name: string): HTMLCanvasElement | null {
    const f = this.frames[name];
    if (!f) return null;
    const c = newCanvas(f[2], f[3]);
    c.getContext('2d')!.drawImage(this.img, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    return c;
  }
}

/** Grids side by side in one sheet. */
export function sheetOf(frames: Record<string, Grid>): Sheet {
  const list = Object.entries(frames);
  const c = newCanvas(list.reduce((n, [, g]) => n + g.w + 2, 0), Math.max(...list.map(([, g]) => g.h)));
  const x = c.getContext('2d')!;
  const at: Record<string, Frame> = {};
  let px = 0;
  for (const [name, g] of list) {
    x.drawImage(g.canvas(), px, 0);
    at[name] = [px, 0, g.w, g.h];
    px += g.w + 2;
  }
  return new Sheet(c, at);
}

type Hsl = [number, number, number];
export function hsl(r: number, g: number, b: number): Hsl {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function rgbOf(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}
const turn = (d: number) => ((d + 540) % 360) - 180;

/**
 * Recolours a creature toward `tint` without flattening it: its main colour takes the tint, the
 * others keep part of their difference in hue, shadows cool down, lights warm up, and the eyes,
 * teeth and outlines stay as they are. `bright` lifts dark creatures; `vary`: share of the
 * differences in hue that is kept (0: a single colour).
 */
export function recolour(px: Uint8ClampedArray, tint: string, bright = 0, vary = 0.45) {
  const n = parseInt(tint.slice(1), 16);
  const [th, ts, tl] = hsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
  // the main hue, and how much of the body is white already
  let sx = 0;
  let sy = 0;
  let pale = 0;
  let body = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [h, s, l] = hsl(px[i], px[i + 1], px[i + 2]);
    if (l < 0.13) continue;
    body++;
    if (s < 0.18 && l > 0.7) pale++;
    const w = s * (1 - Math.abs(2 * l - 1));
    sx += Math.cos((h * TAU) / 360) * w;
    sy += Math.sin((h * TAU) / 360) * w;
  }
  const main = (Math.atan2(sy, sx) * 360) / TAU;
  const keepPale = pale < body * 0.3;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [h, s, l] = hsl(px[i], px[i + 1], px[i + 2]);
    if (l < 0.13 || (keepPale && s < 0.18 && l > 0.7)) continue;
    const dh = s < 0.12 ? 0 : turn(h - main);
    const li = clamp(l * (0.72 + tl * 0.55) + bright * 0.55, 0.1, 0.93);
    const [r, g, b] = rgbOf(th + dh * vary + (0.45 - li) * turn(255 - th) * 0.22, clamp(ts * 0.8 + (s - 0.4) * 0.25, 0.08, 0.95), li);
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
}

/** The given frames of a sheet, recoloured, packed in a sheet of their own. */
export function recolouredSheet(src: Sheet, names: string[], tint: string, bright = 0, vary?: number): Sheet {
  const c = newCanvas(names.reduce((n, k) => n + src.frames[k][2], 0), Math.max(...names.map((k) => src.frames[k][3])));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const at: Record<string, Frame> = {};
  let px = 0;
  for (const k of names) {
    const f = src.frames[k];
    x.drawImage(src.img, f[0], f[1], f[2], f[3], px, 0, f[2], f[3]);
    at[k] = [px, 0, f[2], f[3]];
    px += f[2];
  }
  const im = x.getImageData(0, 0, c.width, c.height);
  recolour(im.data, tint, bright, vary);
  x.putImageData(im, 0, 0);
  return new Sheet(c, at);
}

// ---------------------------------------------------------------------
// Ready-made pixel shapes, drawn from cached images
// ---------------------------------------------------------------------
const discs = new Map<string, HTMLCanvasElement>();

/** A cached drawing, made once per key. */
export function cached(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = discs.get(key);
  if (!c) { c = make(); discs.set(key, c); }
  return c;
}

/** Draws a small image centred on (x, y), `s` world units per pixel, without smoothing. */
export function stamp(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, s: number, rot = 0) {
  ctx.imageSmoothingEnabled = false;
  const w = img.width * s;
  const h = img.height * s;
  if (!rot) { ctx.drawImage(img, x - w / 2, y - h / 2, w, h); return; }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}
