// Malvoisin — Médecin de la Peste : ses flaques servent à tout (fioles, mouches qui en naissent, seringues, repli, catalyse)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, clamp, rand } from '../math';
import type { BulletOpts, Pool } from '../types';
import { Boss, Ma, pickIn, type Gen, type PatternDef } from './base';

const MA = BOSS_AI.guardians[7];
export class Malvoisin extends Boss {
  name = 'Malvoisin';
  title = 'Médecin de la Peste';
  protected shotColor = '#b0ff6a';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 7, s, tier); }

  /** puddles he left on the floor: flies hatch from them, the Catalyse blows them up */
  private puddles: Pool[] = [];
  private fresh() { return (this.puddles = this.puddles.filter((q) => q.life > 0.4)); }
  private puddle(x: number, y: number, r: number, life: number, dmg: number, name: string) { this.puddles.push(this.g.addPool(x, y, r, life, dmg, '#7ab030', name)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'flasks', w: MA.w.flasks, range: 'far', run: () => this.flasks() },
      { id: 'swarm', w: MA.w.swarm, range: 'far', run: () => this.swarm() },
      { id: 'syringes', w: MA.w.syringes, run: () => this.syringes() },
      { id: 'retreat', w: MA.w.retreat, range: 'near', run: () => this.retreat() },
      { id: 'catalyst', w: MA.w.catalyst, p2: true, run: () => this.catalyst() },
    ];
  }

  /** A flask that leaves a puddle where it breaks. */
  private flask(tx: number, ty: number, flight: number) {
    const g = this.g;
    const F = MA.flasks;
    g.lob(this.x, this.y - 70, tx, ty, flight, '#b0ff6a', 160, 9);
    g.zone('circle', tx, ty, F.r, {
      delay: flight, dmg: Ma.flasks.dmg, color: '170,230,90', by: this.name,
      onBoom: () => { this.puddle(tx, ty, F.poolR, F.poolLife, Ma.flaskPool.dmg, 'les fioles de Malvoisin'); audio.play('pop', 0.5); },
    });
  }

  /** Flasks in an arc behind the player: the way back is cut off, the way to him stays open. */
  private *flasks(): Gen {
    const g = this.g;
    const room = g.room!;
    const F = MA.flasks;
    const n = this.ph(F.count);
    const c = this.predict(F.lead);
    const away = angleTo(this.x, this.y, c.x, c.y);
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const a = away + dir * (i / (n - 1) - 0.5) * F.arc;
      this.flask(clamp(c.x + Math.cos(a) * F.dist, 40, room.w - 40), clamp(c.y + Math.sin(a) * F.dist, 40, room.h - 40), F.flight);
      audio.play('shoot', 0.6);
      yield F.gap * this.k;
    }
    this.raise = 0;
    yield F.end;
  }

  /** Flies hatch from his puddles, wherever they are, and chase the player. */
  private *swarm(): Gen {
    const g = this.g;
    const S = MA.swarm;
    const from: { x: number; y: number }[] = this.fresh().slice(-S.sources);
    const nests = from.length ? from.map((q) => ({ x: q.x, y: q.y })) : [{ x: this.x, y: this.y - 50 }];
    this.raise = 1;
    audio.play('charge', 0.4);
    for (const q of nests) g.zone('circle', q.x, q.y, 34, { delay: S.warn, dmg: 0, color: '230,255,160' });
    yield S.warn;
    const n = this.ph(S.flies);
    for (let i = 0; i < n; i++) {
      const q = nests[i % nests.length];
      const a = angleTo(q.x, q.y, g.player.x, g.player.y) + rand(-1, 1);
      g.addBullet(q.x, q.y, a, pickIn(S.speed), Ma.swarm.dmg, '#b0ff6a', S.r, { turn: S.turn, life: S.life, shape: 'fly' });
      if (i % 3 === 0) audio.play('pop', 0.4);
      yield S.stagger;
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
    this.puddle(sx, sy, R.poolR, R.poolLife, Ma.retreatPool.dmg, 'la flaque de Malvoisin');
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

  /** Every puddle boils, then blows up in a ring of bubbles. */
  private *catalyst(): Gen {
    const g = this.g;
    const S = MA.catalyst;
    this.raise = 1;
    const missing = S.min - this.fresh().length;
    if (missing > 0) {
      for (let i = 0; i < missing; i++) { const q = this.spotNear(g.player.x, g.player.y, S.scatter, 20); this.flask(q.x, q.y, S.flight); }
      audio.play('shoot', 0.6);
      yield S.flight + 0.2;
    }
    audio.play('charge');
    const list = this.fresh().slice(-S.max);
    const warn = S.warn * this.k;
    list.forEach((q, i) => {
      const delay = warn + i * S.stagger * this.k;
      const ring = Array.from({ length: S.ring }, (_, j) => ((j + (i % 2) / 2) / S.ring) * TAU);
      // it boils until it blows
      q.life = Math.max(q.life, delay + 0.3);
      this.warnBurst(q.x, q.y, ring, delay, '176,255,106', q.r * S.grow);
      g.zone('circle', q.x, q.y, q.r * S.grow, {
        delay, dmg: Ma.catalyst.dmg, color: '210,255,90', by: this.name,
        onBoom: () => {
          q.life = 0;
          for (const a of ring) g.addBullet(q.x, q.y, a, S.ringSpeed, Ma.catalystRing.dmg, '#b0ff6a', S.ringR, { shape: 'bubble' });
          g.shake(5, 0.15);
          audio.play('explode', 0.4);
        },
      });
    });
    yield warn + list.length * S.stagger * this.k;
    this.raise = 0;
    yield S.end;
  }
}
