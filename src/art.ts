// Shared drawing helpers: ink outlines, cel shading, glows and soft shadows.
import { TAU } from './math';

export const INK = '#140b12';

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

/** Mix two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const k = a + b + t;
  const c = cache.get(k);
  if (c) return c;
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const out = toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
  cache.set(k, out);
  return out;
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Fill the current path with a vertical light-to-dark gradient and ink it. */
export function inked(ctx: CanvasRenderingContext2D, base: string, top: number, bottom: number, lw = 2.5, lightAmt = 0.22, darkAmt = -0.35) {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, shade(base, lightAmt));
  g.addColorStop(0.55, base);
  g.addColorStop(1, shade(base, darkAmt));
  ctx.fillStyle = g;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/** Flat fill + ink outline. */
export function flat(ctx: CanvasRenderingContext2D, color: string, lw = 2.5) {
  ctx.fillStyle = color;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function softShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.45) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${a})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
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

/** A glowing eye: halo + bright core. */
export function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  glow(ctx, x, y, r * 3.2, col, 0.55);
  ctx.fillStyle = shade(col, 0.6);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function ellipsePath(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}

export function circlePath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}

/** Rounded rectangle path. */
export function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** A tapered limb / bone between two points. */
export function limb(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, color: string) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 3;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

/**
 * The Sort's magic orb: a glowing sphere with a swirling core, a specular highlight and
 * orbiting sparks. (vx, vy) draws a comet trail behind it while it flies.
 */
export function magicOrb(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, col: string, time: number, vx = 0, vy = 0) {
  ctx.save();
  const sp = Math.hypot(vx, vy);
  ctx.globalCompositeOperation = 'lighter';
  if (sp > 1) {
    const ux = vx / sp;
    const uy = vy / sp;
    for (let i = 1; i <= 5; i++) {
      ctx.fillStyle = rgba(col, 0.32 - i * 0.05);
      ctx.beginPath();
      ctx.arc(x - ux * i * R * 0.85, y - uy * i * R * 0.85, R * (1 - i * 0.14), 0, TAU);
      ctx.fill();
    }
  }
  // halo
  const halo = ctx.createRadialGradient(x, y, R * 0.4, x, y, R * 2.6);
  halo.addColorStop(0, rgba(col, 0.55));
  halo.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, R * 2.6, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // sphere body
  const body = ctx.createRadialGradient(x - R * 0.35, y - R * 0.35, R * 0.1, x, y, R);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.35, shade(col, 0.45));
  body.addColorStop(0.8, col);
  body.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = shade(col, -0.6);
  ctx.lineWidth = Math.max(1, R * 0.12);
  ctx.stroke();
  // swirling core
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, R * 0.92, 0, TAU);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(1, R * 0.14);
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const a = time * 5 + k * Math.PI;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * R * 0.25, y + Math.sin(a) * R * 0.25, R * 0.55, a, a + 2.2);
    ctx.stroke();
  }
  ctx.restore();
  // specular highlight
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(x - R * 0.38, y - R * 0.42, R * 0.26, R * 0.15, -0.6, 0, TAU);
  ctx.fill();
  // orbiting sparks
  if (R >= 6) {
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const a = time * 4 + (k / 3) * TAU;
      const ox = x + Math.cos(a) * R * 1.55;
      const oy = y + Math.sin(a) * R * 0.75;
      ctx.fillStyle = rgba(shade(col, 0.5), 0.9);
      ctx.beginPath();
      ctx.arc(ox, oy, Math.max(1.2, R * 0.13), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}
