export interface Vec { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Circle { x: number; y: number; r: number }

export const TAU = Math.PI * 2;

// ---- random source: Math.random by default; a seeded stream while generating the daily run
let source: () => number = Math.random;
/** The current random source (seeded during level generation of a daily run). */
export const random = () => source();
/** Runs fn with another random source, then restores the previous one. */
export function withRandom<T>(src: () => number, fn: () => T): T {
  const prev = source;
  source = src;
  try { return fn(); } finally { source = prev; }
}
/** Small seedable PRNG (mulberry32): same seed, same sequence. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Stable numeric seed from a string (e.g. a date). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const chance = (p: number) => random() < p;
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
export const dist2 = (ax: number, ay: number, bx: number, by: number) => (bx - ax) ** 2 + (by - ay) ** 2;
export const angleTo = (ax: number, ay: number, bx: number, by: number) => Math.atan2(by - ay, bx - ax);
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(random() * arr.length)];
}

export function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function weightedPick<T>(items: { item: T; w: number }[]): T {
  let total = 0;
  for (const it of items) total += Math.max(0, it.w);
  let r = random() * total;
  for (const it of items) {
    r -= Math.max(0, it.w);
    if (r <= 0) return it.item;
  }
  return items[items.length - 1].item;
}

export function angleDiff(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function norm(x: number, y: number): Vec {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function circleRect(cx: number, cy: number, r: number, rc: Rect): boolean {
  const px = clamp(cx, rc.x, rc.x + rc.w);
  const py = clamp(cy, rc.y, rc.y + rc.h);
  return (cx - px) ** 2 + (cy - py) ** 2 < r * r;
}

/** Pushes a circle out of a rect. Returns the push normal if a collision happened. */
export function resolveCircleRect(e: Circle, rc: Rect): Vec | null {
  const px = clamp(e.x, rc.x, rc.x + rc.w);
  const py = clamp(e.y, rc.y, rc.y + rc.h);
  const dx = e.x - px;
  const dy = e.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= e.r * e.r) return null;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    const push = e.r - d;
    e.x += (dx / d) * push;
    e.y += (dy / d) * push;
    return { x: dx / d, y: dy / d };
  }
  const left = e.x - rc.x;
  const right = rc.x + rc.w - e.x;
  const top = e.y - rc.y;
  const bottom = rc.y + rc.h - e.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) { e.x = rc.x - e.r; return { x: -1, y: 0 }; }
  if (m === right) { e.x = rc.x + rc.w + e.r; return { x: 1, y: 0 }; }
  if (m === top) { e.y = rc.y - e.r; return { x: 0, y: -1 }; }
  e.y = rc.y + rc.h + e.r;
  return { x: 0, y: 1 };
}

/** Distance from point to segment. */
export function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

/** Segment vs rect intersection test (Liang–Barsky). */
export function segmentHitsRect(x1: number, y1: number, x2: number, y2: number, rc: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rc.x, rc.x + rc.w - x1, y1 - rc.y, rc.y + rc.h - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return true;
}

export function hexToRgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Deterministic hash noise in [0,1). */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
