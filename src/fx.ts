import { TAU, rand } from './math';
import { options } from './options';

/** Effets réduits: share of particles kept. */
const REDUCED = 0.35;
const count = (n: number) => (options.reducedFx ? Math.ceil(n * REDUCED) : n);

export type PKind = 'dot' | 'spark' | 'smoke' | 'ember' | 'shard';

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: string;
  drag: number; grav: number; kind: PKind; glow: boolean;
}

interface FloatText { x: number; y: number; vy: number; text: string; color: string; size: number; life: number; max: number }
interface Ring { x: number; y: number; r0: number; r1: number; color: string; life: number; max: number; width: number }
interface Slash { x: number; y: number; ang: number; r: number; half: number; color: string; life: number; max: number; inner: number }
interface Bolt { pts: { x: number; y: number }[]; color: string; life: number; max: number; width: number }
interface Beam { x: number; y: number; ang: number; len: number; w: number; color: string; life: number; max: number }
interface Flash { x: number; y: number; r: number; color: string; life: number; max: number }

export class Fx {
  parts: Particle[] = [];
  texts: FloatText[] = [];
  rings: Ring[] = [];
  slashes: Slash[] = [];
  bolts: Bolt[] = [];
  flashes: Flash[] = [];
  beams: Beam[] = [];

  clear() {
    this.parts.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.slashes.length = 0;
    this.bolts.length = 0;
    this.flashes.length = 0;
    this.beams.length = 0;
  }

  burst(x: number, y: number, n: number, color: string, speed = 200, size = 3, life = 0.5, kind: PKind = 'spark', glow = true) {
    n = count(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const s = speed * rand(0.3, 1);
      const l = life * rand(0.6, 1.2);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, size: size * rand(0.6, 1.3), color, drag: 4, grav: 0, kind, glow });
    }
  }

  cone(x: number, y: number, ang: number, spread: number, n: number, color: string, speed = 300, size = 3, life = 0.4, kind: PKind = 'spark') {
    n = count(n);
    for (let i = 0; i < n; i++) {
      const a = ang + rand(-spread, spread);
      const s = speed * rand(0.4, 1);
      const l = life * rand(0.6, 1.2);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, size: size * rand(0.6, 1.3), color, drag: 5, grav: 0, kind, glow: true });
    }
  }

  particle(p: Partial<Particle> & { x: number; y: number }) {
    if (options.reducedFx && Math.random() > REDUCED) return;
    const life = p.life ?? 0.6;
    this.parts.push({
      vx: 0, vy: 0, size: 3, color: '#fff', drag: 2, grav: 0, kind: 'dot', glow: true,
      ...p, life, max: life,
    });
  }

  text(x: number, y: number, text: string, color = '#fff', size = 18, life = 0.8) {
    this.texts.push({ x: x + rand(-10, 10), y, vy: -70, text, color, size, life, max: life });
  }

  ring(x: number, y: number, r0: number, r1: number, color: string, life = 0.35, width = 4) {
    this.rings.push({ x, y, r0, r1, color, life, max: life, width });
  }

  slash(x: number, y: number, ang: number, r: number, half: number, color: string, life = 0.16, inner = 0.45) {
    this.slashes.push({ x, y, ang, r, half, color, life, max: life, inner });
  }

  flash(x: number, y: number, r: number, color: string, life = 0.15) {
    if (options.reducedFx) return;
    this.flashes.push({ x, y, r, color, life, max: life });
  }

  beam(x: number, y: number, ang: number, len: number, w: number, color: string, life = 0.3) {
    this.beams.push({ x, y, ang, len, w, color, life, max: life });
  }

  bolt(x1: number, y1: number, x2: number, y2: number, color = '#fff27a', width = 3, life = 0.18) {
    const pts = [{ x: x1, y: y1 }];
    const segs = Math.max(3, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 24));
    const nx = -(y2 - y1);
    const ny = x2 - x1;
    const nl = Math.hypot(nx, ny) || 1;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = rand(-18, 18);
      pts.push({ x: x1 + (x2 - x1) * t + (nx / nl) * off, y: y1 + (y2 - y1) * t + (ny / nl) * off });
    }
    pts.push({ x: x2, y: y2 });
    this.bolts.push({ pts, color, life, max: life, width });
  }

  update(dt: number) {
    for (const p of this.parts) {
      p.life -= dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    if (this.parts.length > 700) this.parts.splice(0, this.parts.length - 700);
    for (const t of this.texts) { t.life -= dt; t.y += t.vy * dt; t.vy *= Math.exp(-3 * dt); }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);
    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    // slashes
    for (const s of this.slashes) {
      const t = s.life / s.max;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, s.ang - s.half, s.ang + s.half);
      ctx.arc(s.x, s.y, s.r * (s.inner + (1 - t) * 0.35), s.ang + s.half, s.ang - s.half, true);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = Math.min(1, t * 1.6) * 0.9;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, s.ang - s.half * 0.9, s.ang + s.half * 0.9);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const t = f.life / f.max;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, f.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = t;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
    for (const p of this.parts) {
      const t = p.life / p.max;
      ctx.globalAlpha = p.kind === 'smoke' ? t * 0.35 : Math.min(1, t * 1.5);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.kind === 'spark') {
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'smoke') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (2 - t), 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
      } else {
        // pixel squares: cheap to draw and in tune with the sprite art
        const sz = p.kind === 'shard' ? p.size * 1.3 : p.size * (p.kind === 'ember' ? t : 1) * 1.6;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
    }
    for (const r of this.rings) {
      const t = 1 - r.life / r.max;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - (1 - t) * (1 - t)), 0, TAU);
      ctx.stroke();
    }
    for (const b of this.beams) {
      const t = b.life / b.max;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.ang);
      ctx.globalAlpha = t;
      ctx.fillStyle = b.color;
      ctx.fillRect(0, -b.w * (0.6 + t * 0.6), b.len, b.w * 2 * (0.6 + t * 0.6));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, -b.w * 0.3 * t, b.len, b.w * 0.6 * t);
      ctx.restore();
    }
    for (const b of this.bolts) {
      const t = b.life / b.max;
      ctx.globalAlpha = t;
      for (const [w, c] of [[b.width * 3, b.color], [b.width, '#ffffff']] as [number, string][]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(b.pts[0].x, b.pts[0].y);
        for (const p of b.pts) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawTexts(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.life / t.max;
      ctx.globalAlpha = Math.min(1, k * 2);
      const sc = 1 + Math.max(0, (k - 0.8)) * 2;
      ctx.font = `bold ${Math.round(t.size * sc)}px Georgia, serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}
