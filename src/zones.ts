// Geometry of the danger zones: who stands inside, and the shapes some guardians cut out of the room.
// Pure functions: no randomness, and no drawing beyond the outline of a zone.
import { HIT_GRACE } from './balance';
import type { Rect } from './math';
import { TAU, angleDiff, angleTo, dist, distToSegment } from './math';
import type { Telegraph } from './types';

export type Pt = readonly [number, number];

export function inPolygon(x: number, y: number, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Does the zone reach a player of radius `r` standing at (x, y)? Forgiving on the edges (HIT_GRACE). */
export function zoneHits(t: Telegraph, x: number, y: number, r: number): boolean {
  const d = dist(t.x, t.y, x, y);
  switch (t.kind) {
    case 'circle': return d < t.r + r * HIT_GRACE.circle;
    case 'ring': return d > (t.inner ?? 0) - r * HIT_GRACE.ring && d < t.r + r * HIT_GRACE.ring;
    case 'line': return distToSegment(x, y, t.x, t.y, t.x + Math.cos(t.ang) * t.r, t.y + Math.sin(t.ang) * t.r) < t.w + r * HIT_GRACE.line;
    case 'cone': return d < t.r + r * HIT_GRACE.cone && (d < r + 10 || Math.abs(angleDiff(t.ang, angleTo(t.x, t.y, x, y))) < t.w + Math.asin(Math.min(1, r / Math.max(d, 1))) * 0.6);
    case 'poly': return inPolygon(x, y, t.pts ?? []);
    case 'dark': return d < t.r && !(t.safe ?? []).some((s) => dist(s.x, s.y, x, y) < s.r + r * HIT_GRACE.circle);
    default: return false; // rays, path: warnings only
  }
}

/** Length of the segment from (x, y) at this angle before it meets a rectangle; `len` when nothing is in the way. */
export function castRay(x: number, y: number, ang: number, len: number, rects: readonly Rect[]): number {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  let best = len;
  for (const o of rects) {
    let t0 = 0;
    let t1 = best;
    for (const [p, v, lo, hi] of [[x, c, o.x, o.x + o.w], [y, s, o.y, o.y + o.h]] as const) {
      if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) t1 = -1; continue; }
      const a = (lo - p) / v;
      const b = (hi - p) / v;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1) best = Math.min(best, t0);
  }
  return best;
}

/** What an eye at (x, y) sees within ±half of `ang`: a fan with the shadow of every obstacle cut out. */
export function sight(x: number, y: number, ang: number, half: number, len: number, rects: readonly Rect[], steps = 90): Pt[] {
  const pts: Pt[] = [[x, y]];
  for (let i = 0; i <= steps; i++) {
    const a = ang - half + (i / steps) * half * 2;
    const d = castRay(x, y, a, len, rects);
    pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
  }
  return pts;
}

/** The part of a w × h room on the side of the line through (x, y) that `ang` points to. */
export function halfRoom(w: number, h: number, x: number, y: number, ang: number): Pt[] {
  const nx = Math.cos(ang);
  const ny = Math.sin(ang);
  const side = (p: Pt) => (p[0] - x) * nx + (p[1] - y) * ny;
  const room: Pt[] = [[0, 0], [w, 0], [w, h], [0, h]];
  const out: Pt[] = [];
  room.forEach((a, i) => {
    const b = room[(i + 1) % 4];
    const da = side(a);
    const db = side(b);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
  });
  return out;
}

/** Outline of a zone on a canvas; `r`: how far it has filled (its full reach by default). */
export function telegraphPath(ctx: CanvasRenderingContext2D, t: Telegraph, r = t.r) {
  ctx.beginPath();
  switch (t.kind) {
    case 'cone': ctx.moveTo(t.x, t.y); ctx.arc(t.x, t.y, r, t.ang - t.w, t.ang + t.w); ctx.closePath(); break;
    case 'line': {
      const w = Math.max(3, t.w);
      const c = Math.cos(t.ang);
      const s = Math.sin(t.ang);
      ctx.moveTo(t.x - s * w, t.y + c * w);
      ctx.lineTo(t.x + c * r - s * w, t.y + s * r + c * w);
      ctx.lineTo(t.x + c * r + s * w, t.y + s * r - c * w);
      ctx.lineTo(t.x + s * w, t.y - c * w);
      ctx.closePath();
      break;
    }
    case 'rays': {
      const r0 = t.inner ?? 0;
      for (const a of t.angs ?? []) { ctx.moveTo(t.x + Math.cos(a) * r0, t.y + Math.sin(a) * r0); ctx.lineTo(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r); }
      break;
    }
    case 'ring': {
      // two circles turning opposite ways: the middle stays empty
      const r0 = t.inner ?? 0;
      const r1 = r0 + (t.r - r0) * (t.r > 0 ? r / t.r : 1);
      ctx.arc(t.x, t.y, r1, 0, TAU);
      ctx.closePath();
      ctx.moveTo(t.x + r0, t.y);
      ctx.arc(t.x, t.y, r0, TAU, 0, true);
      ctx.closePath();
      break;
    }
    case 'poly':
    case 'path': {
      const k = t.kind === 'poly' && t.r > 0 ? r / t.r : 1;
      (t.pts ?? []).forEach(([px, py], i) => { const x = t.x + (px - t.x) * k; const y = t.y + (py - t.y) * k; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      if (t.kind === 'poly') ctx.closePath();
      break;
    }
    case 'dark':
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.closePath();
      for (const s of t.safe ?? []) { ctx.moveTo(s.x + s.r, s.y); ctx.arc(s.x, s.y, s.r, TAU, 0, true); ctx.closePath(); }
      break;
    default: ctx.arc(t.x, t.y, r, 0, TAU);
  }
}
