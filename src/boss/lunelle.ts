// Lunelle — Reine des Bois : la nuit (éclipse, croissants qui reviennent, racines, envol, constellation)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleDiff, angleTo, clamp, dist, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, Lu, pickIn, type Gen, type PatternDef } from './base';

const LU = BOSS_AI.guardians[8];
export class Lunelle extends Boss {
  name = 'Lunelle';
  title = 'Reine des Bois';
  feminine = true;
  protected shotColor = '#c8d8ff';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 8, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'eclipse', w: LU.w.eclipse, run: () => this.eclipse() },
      { id: 'crescents', w: LU.w.crescents, range: 'far', run: () => this.crescents() },
      { id: 'roots', w: LU.w.roots, run: () => this.roots() },
      { id: 'flit', w: LU.w.flit, range: 'near', run: () => this.flit() },
      { id: 'constellation', w: LU.w.constellation, p2: true, run: () => this.constellation() },
    ];
  }

  /** Night falls on the whole arena: only the circles of moonlight are safe. */
  private *eclipse(): Gen {
    const g = this.g;
    const E = LU.eclipse;
    const reps = this.ph(E.reps);
    this.raise = 1;
    for (let r = 0; r < reps; r++) {
      const p = g.player;
      const safe = Array.from({ length: this.ph(E.lights) }, (_, i) => ({ ...this.spotNear(p.x, p.y, i ? E.far : E.near, 30), r: E.lightR }));
      audio.play('doom', 0.7);
      g.zone('dark', this.x, this.y, E.reach, {
        safe, delay: E.warn * this.k, dmg: Lu.eclipse.dmg, color: '20,22,64', by: 'l’éclipse de Lunelle',
        onBoom: () => {
          audio.play('explode', 0.6);
          g.shake(8, 0.3);
          for (const s of safe) g.fx.beam(s.x, s.y + 10, -Math.PI / 2, 420, s.r * 0.5, 'rgba(220,230,255,0.5)', 0.5);
        },
      });
      yield E.warn * this.k + E.between * this.k;
    }
    this.raise = 0;
    yield E.end;
  }

  /** Pairs of blades on two circles that both pass through her and through where the player is heading: they cross there, then come back. */
  private *crescents(): Gen {
    const g = this.g;
    const C = LU.crescents;
    const waves = this.ph(C.waves);
    for (let w = 0; w < waves; w++) {
      const ox = this.x;
      const oy = this.y - 30;
      const q = this.predict(C.lead);
      const base = angleTo(ox, oy, q.x, q.y);
      const d = clamp(dist(ox, oy, q.x, q.y), C.dist[0], C.dist[1]);
      this.face = base;
      this.raise = 1;
      const blades = [-1, 1].flatMap((side) => C.spread.map((th) => ({ ang: base + side * th, R: d / (2 * Math.sin(th)), side })));
      for (const b of blades) {
        // the whole loop shows on the ground
        const cx = ox - Math.sin(b.ang) * -b.side * b.R;
        const cy = oy + Math.cos(b.ang) * -b.side * b.R;
        const a0 = angleTo(cx, cy, ox, oy);
        const pts = Array.from({ length: 49 }, (_, i) => { const a = a0 - b.side * (i / 48) * TAU; return [cx + Math.cos(a) * b.R, cy + Math.sin(a) * b.R] as const; });
        g.addTelegraph({ kind: 'path', x: ox, y: oy, r: 1, ang: 0, w: 4, pts, t: 0, max: C.windup * this.k, color: '200,216,255' });
      }
      audio.play('charge', 0.4);
      yield C.windup * this.k;
      this.raise = -1;
      for (const b of blades) {
        const turn = (-b.side * C.speed) / b.R;
        g.addBullet(ox, oy, b.ang, C.speed, Lu.crescents.dmg, '#dfe8ff', C.r, {
          shape: 'crescent', hard: true, life: Math.min(C.life, (TAU * b.R) / C.speed),
          step: (s, dt) => {
            const a = Math.atan2(s.vy, s.vx) + turn * dt;
            s.vx = Math.cos(a) * C.speed;
            s.vy = Math.sin(a) * C.speed;
          },
        });
      }
      audio.play('swingHeavy', 0.6);
      yield C.between * this.k;
    }
    this.raise = 0;
    yield C.end;
  }

  /** Lines of roots march toward the player, turning a little at each step. */
  private *roots(): Gen {
    const g = this.g;
    const R = LU.roots;
    const n = this.ph(R.lines);
    const a0 = this.angP();
    const lines = Array.from({ length: n }, (_, i) => ({ x: this.x, y: this.y, ang: a0 + (i - (n - 1) / 2) * R.spread }));
    this.raise = 1;
    audio.play('charge', 0.4);
    for (let s = 0; s < R.steps; s++) {
      const p = g.player;
      for (const l of lines) {
        l.ang += clamp(angleDiff(l.ang, angleTo(l.x, l.y, p.x, p.y)), -R.turn, R.turn);
        l.x += Math.cos(l.ang) * R.spacing;
        l.y += Math.sin(l.ang) * R.spacing;
        g.zone('circle', l.x, l.y, R.r, { delay: R.delay, dmg: Lu.roots.dmg, color: '120,200,140', by: this.name });
      }
      yield R.stepDelay;
    }
    this.raise = 0;
    yield R.delay + R.end;
  }

  /** Vanishes and reappears away from the player; where she stood, a burst of stars. */
  private *flit(): Gen {
    const g = this.g;
    const room = g.room!;
    const F = LU.flit;
    const n = this.ph(F.reps);
    for (let i = 0; i < n; i++) {
      audio.play('doom', 0.4);
      yield* this.during(F.vanish, (dt) => { this.hidden = Math.min(1, this.hidden + dt / F.vanish); });
      const sx = this.x;
      const sy = this.y;
      const p = g.player;
      for (let k = 0; k < 14; k++) {
        const a = rand(0, TAU);
        const d = pickIn(F.dist);
        const tx = clamp(p.x + Math.cos(a) * d, 120, room.w - 120);
        const ty = clamp(p.y + Math.sin(a) * d, 140, room.h - 140);
        if (room.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
      }
      const ring = Array.from({ length: F.burst }, (_, j) => (j / F.burst) * TAU + rand(0, 0.3));
      this.warnBurst(sx, sy - 30, ring, F.warn, '200,216,255', 16);
      yield* this.during(F.appear, (dt) => { this.hidden = Math.max(0, this.hidden - dt / F.appear); });
      this.hidden = 0;
      yield Math.max(0.05, F.warn - F.appear);
      for (const a of ring) g.addBullet(sx, sy - 30, a, F.burstSpeed, Lu.flit.dmg, '#dfe8ff', F.burstR, { shape: 'shard' });
      g.fx.burst(sx, sy - 30, 20, '#dfe8ff', 260, 3, 0.4);
      audio.play('shatter', 0.5);
      yield F.recover * this.k;
    }
  }

  /** Five stars around a point near the player, then the lines between them light up one after the other. */
  private *constellation(): Gen {
    const g = this.g;
    const room = g.room!;
    const S = LU.constellation;
    this.raise = 1;
    for (let r = 0; r < S.reps; r++) {
      const p = g.player;
      const a = rand(0, TAU);
      const off = pickIn(S.off);
      const cx = p.x + Math.cos(a) * off;
      const cy = p.y + Math.sin(a) * off;
      const rot = rand(0, TAU);
      const stars = Array.from({ length: 5 }, (_, i) => {
        const b = rot + (i * 2 * TAU) / 5;
        return [clamp(cx + Math.cos(b) * S.r[r], 40, room.w - 40), clamp(cy + Math.sin(b) * S.r[r], 40, room.h - 40)] as const;
      });
      const warn = S.warn * this.k;
      const step = S.step * this.k;
      audio.play('charge', 0.6);
      stars.forEach(([x, y], i) => {
        const [x2, y2] = stars[(i + 1) % 5];
        g.zone('circle', x, y, 16, { delay: warn + i * step, dmg: 0, color: '255,255,255' });
        g.zone('line', x, y, dist(x, y, x2, y2), {
          ang: angleTo(x, y, x2, y2), w: S.width, delay: warn + i * step, dmg: Lu.constellation.dmg, color: '190,208,255', by: this.name,
          onBoom: () => { g.fx.burst(x, y, 12, '#ffffff', 240, 3, 0.4); audio.play('shatter', 0.35); },
        });
        g.fx.burst(x, y, 8, '#dfe8ff', 120, 3, 0.5);
      });
      yield warn + 5 * step + S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }
}
