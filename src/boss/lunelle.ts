// Lunelle — Reine des Bois : pluie de lune, croissants, racines, envol, ronde d'étoiles
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleDiff, angleTo, clamp, rand } from '../math';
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
      { id: 'moonfall', w: LU.w.moonfall, range: 'far', run: () => this.moonfall() },
      { id: 'crescents', w: LU.w.crescents, range: 'far', run: () => this.crescents() },
      { id: 'roots', w: LU.w.roots, run: () => this.roots() },
      { id: 'flit', w: LU.w.flit, range: 'near', run: () => this.flit() },
      { id: 'stars', w: LU.w.stars, p2: true, run: () => this.stars() },
      { id: 'summon', w: LU.w.summon, run: () => this.summonPattern() },
    ];
  }

  private *moonfall(): Gen {
    const g = this.g;
    const room = g.room!;
    const M = LU.moonfall;
    const n = this.ph(M.count);
    this.raise = 1;
    audio.play('charge', 0.5);
    for (let i = 0; i < n; i++) {
      const d = pickIn(M.fall);
      const aimed = i % M.aimedEvery === 0;
      const c = aimed ? this.predict(d * M.lead) : g.player;
      const off = aimed ? 0 : pickIn(M.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx, ty - 700, tx, ty, d, '#dfe8ff', 0, 8);
      g.zone('circle', tx, ty, M.r, { delay: d, dmg: Lu.moonfall.dmg, color: '200,220,255', by: this.name });
      yield M.gap * this.k;
    }
    this.raise = 0;
    yield M.end;
  }

  /** Arcs of bullets aimed at the player; their lanes show during the wind-up. */
  private *crescents(): Gen {
    const g = this.g;
    const C = LU.crescents;
    const waves = this.ph(C.waves);
    for (let w = 0; w < waves; w++) {
      const base = this.lead(this.x, this.y - 40, C.speed, C.lead);
      const angs = Array.from({ length: C.n }, (_, j) => base + (j / (C.n - 1) - 0.5) * C.arc);
      this.face = base;
      this.raise = 1;
      this.warnBurst(this.x, this.y - 40, angs, C.windup * this.k, '200,216,255');
      yield C.windup * this.k;
      this.raise = -1;
      for (const a of angs) g.addBullet(this.x, this.y - 40, a, C.speed, Lu.crescents.dmg, '#dfe8ff', C.r, { shape: 'shard' });
      audio.play('shoot');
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

  private *stars(): Gen {
    const g = this.g;
    const S = LU.stars;
    let spin = rand(0, TAU);
    let emit = 0;
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, Array.from({ length: S.arms }, (_, k) => spin + (k / S.arms) * TAU), S.warn * this.k, '200,216,255');
    yield S.warn * this.k;
    yield* this.during(S.time, (dt) => {
      spin += dt * S.spin;
      emit -= dt;
      if (emit <= 0) {
        emit = S.every;
        for (let k = 0; k < S.arms; k++) g.addBullet(this.x, this.y - 40, spin + (k / S.arms) * TAU, S.speed, Lu.stars.dmg, '#dfe8ff', S.r, { shape: 'shard' });
      }
    });
    this.raise = 0;
    yield S.end;
  }
}
