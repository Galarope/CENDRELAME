// Malvoisin — Médecin de la Peste : fioles, nuée, seringues, repli, peste
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, clamp, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, Ma, pickIn, type Gen, type PatternDef } from './base';

const MA = BOSS_AI.guardians[7];
export class Malvoisin extends Boss {
  name = 'Malvoisin';
  title = 'Médecin de la Peste';
  protected shotColor = '#b0ff6a';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 7, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'flasks', w: MA.w.flasks, range: 'far', run: () => this.flasks() },
      { id: 'swarm', w: MA.w.swarm, range: 'far', run: () => this.swarm() },
      { id: 'syringes', w: MA.w.syringes, run: () => this.syringes() },
      { id: 'retreat', w: MA.w.retreat, range: 'near', run: () => this.retreat() },
      { id: 'plague', w: MA.w.plague, p2: true, run: () => this.plague() },
      { id: 'summon', w: MA.w.summon, run: () => this.summonPattern() },
    ];
  }

  private *flasks(): Gen {
    const g = this.g;
    const room = g.room!;
    const F = MA.flasks;
    const n = this.ph(F.count);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const d = pickIn(F.flight);
      const aimed = i < 2;
      const c = aimed ? this.predict(F.lead[i]) : g.player;
      const off = aimed ? 0 : pickIn(F.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(this.x, this.y - 70, tx, ty, d, '#b0ff6a', 160, 9);
      g.zone('circle', tx, ty, F.r, { delay: d, dmg: Ma.flasks.dmg, color: '170,230,90', by: this.name, onBoom: () => { g.addPool(tx, ty, F.poolR, F.poolLife, Ma.flaskPool.dmg, '#7ab030', 'les fioles de Malvoisin'); audio.play('pop', 0.5); } });
      yield F.gap * this.k;
    }
    this.raise = 0;
    yield F.end;
  }

  /** Slow homing bubbles. */
  private *swarm(): Gen {
    const g = this.g;
    const S = MA.swarm;
    const v = this.ph(S.volleys);
    this.raise = 1;
    for (let i = 0; i < v; i++) {
      const base = this.angP();
      for (let j = 0; j < S.n; j++) g.addBullet(this.x, this.y - 50, base + (j - (S.n - 1) / 2) * S.spread, S.speed, Ma.swarm.dmg, '#b0ff6a', S.r, { turn: S.turn, life: S.life, shape: 'bubble' });
      audio.play('pop', 0.6);
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  private *syringes(): Gen {
    const g = this.g;
    const S = MA.syringes;
    const v = this.ph(S.volleys);
    for (let i = 0; i < v; i++) {
      const base = this.lead(this.x, this.y - 40, S.speed, S.lead) + (i % 2) * S.spread * 0.5;
      this.face = base;
      this.raise = 1;
      for (let j = 0; j < S.n; j++) g.addBullet(this.x, this.y - 40, base + (j - (S.n - 1) / 2) * S.spread, S.speed, Ma.syringes.dmg, '#e0ffd0', S.r, { shape: 'blade' });
      audio.play('shoot');
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  /** Leaps away from the player; where he stood, a pool and a ring of bubbles. */
  private *retreat(): Gen {
    const g = this.g;
    const room = g.room!;
    const R = MA.retreat;
    this.raise = 1;
    yield R.windup * this.k;
    const sx = this.x;
    const sy = this.y;
    let tx = sx;
    let ty = sy;
    for (let k = 0; k < 10; k++) {
      const a = this.angP() + Math.PI + rand(-R.spread, R.spread);
      const x = clamp(sx + Math.cos(a) * R.dist, 120, room.w - 120);
      const y = clamp(sy + Math.sin(a) * R.dist, 140, room.h - 140);
      if (room.isFree(x, y, this.r)) { tx = x; ty = y; break; }
    }
    const ring = Array.from({ length: R.ring }, (_, j) => (j / R.ring) * TAU + rand(0, 0.3));
    this.warnBurst(sx, sy, ring, R.time, '176,255,106', 20);
    g.addPool(sx, sy, R.poolR, R.poolLife, Ma.retreatPool.dmg, '#7ab030', 'la flaque de Malvoisin');
    audio.play('dash');
    yield* this.during(R.time, (_dt, e) => {
      const t = Math.min(1, e / R.time);
      this.x = sx + (tx - sx) * t;
      this.y = sy + (ty - sy) * t;
      this.airborne = 1;
      this.airH = Math.sin(t * Math.PI) * 120;
    });
    this.airborne = 0;
    this.airH = 0;
    for (const a of ring) g.addBullet(sx, sy, a, R.ringSpeed, Ma.retreatRing.dmg, '#b0ff6a', R.ringR, { shape: 'bubble' });
    audio.play('pop');
    this.raise = 0;
    yield R.end;
  }

  private *plague(): Gen {
    const g = this.g;
    const S = MA.plague;
    const rings = this.ph(S.rings);
    const ring = (b: number) => Array.from({ length: S.bullets }, (_, i) => (i / S.bullets) * TAU + b * S.twist);
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, ring(0), S.warn * this.k, '176,255,106');
    yield S.warn * this.k;
    for (let b = 0; b < rings; b++) {
      for (const a of ring(b)) g.addBullet(this.x, this.y - 40, a, S.speed, Ma.plague.dmg, '#b0ff6a', S.r, { shape: 'bubble' });
      if (b + 1 < rings) this.warnBurst(this.x, this.y - 40, ring(b + 1), S.gap, '176,255,106');
      audio.play('pop', 0.6);
      yield S.gap;
    }
    this.raise = 0;
    yield S.end;
  }
}
