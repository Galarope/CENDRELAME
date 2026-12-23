// Shared drawing helpers: shades of a colour and halos.
import { TAU } from './math';

const cache = new Map<string, string>();

function parse(hex: string): [number, number, number] {
  const h = hex.length === 4 ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex;
  const n = parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. Returns #rrggbb. */
export function shade(hex: string, amt: number): string {
  const k = hex + '|' + amt;
  const c = cache.get(k);
  if (c) return c;
  const [r, g, b] = parse(hex);
  const out = amt < 0
    ? toHex(r * (1 + amt), g * (1 + amt), b * (1 + amt))
    : toHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  cache.set(k, out);
  return out;
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
}

const glowTex = new Map<string, HTMLCanvasElement>();

/** A soft radial light texture for a colour (#rrggbb or 'rgba(r,g,b,' prefix), built once. */
export function glowTexture(col: string): HTMLCanvasElement {
  let c = glowTex.get(col);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  const stop = (a: number) => (col.startsWith('#') ? rgba(col, a) : col + a + ')');
  g.addColorStop(0, stop(1));
  g.addColorStop(1, stop(0));
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowTex.set(col, c);
  return c;
}

/** Additive radial glow. `col` is #rrggbb. Uses a cached texture (much cheaper than a gradient per call). */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, a = 0.5) {
  if (r <= 0 || a <= 0) return;
  const op = ctx.globalCompositeOperation;
  const ga = ctx.globalAlpha;
  const sm = ctx.imageSmoothingEnabled;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = ga * Math.min(1, a);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(glowTexture(col), x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = ga;
  ctx.imageSmoothingEnabled = sm;
}

export function ellipsePath(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}
