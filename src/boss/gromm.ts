// Gromm — le Foreur des Profondeurs : forage, dynamite, éboulement, wagonnets, moulinet
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, clamp, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, Gr, pickIn, type Gen, type PatternDef } from './base';

const GR = BOSS_AI.guardians[6];
export class Gromm extends Boss {
  name = 'Gromm';
  title = 'le Foreur des Profondeurs';
  protected shotColor = '#ffc070';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 6, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'drill', w: GR.w.drill, range: 'far', run: () => this.drill() },
      { id: 'dynamite', w: GR.w.dynamite, range: 'far', run: () => this.dynamite() },
      { id: 'cavein', w: GR.w.cavein, run: () => this.cavein() },
      { id: 'carts', w: GR.w.carts, run: () => this.carts() },
      { id: 'sweep', w: GR.w.sweep, range: 'near', run: () => this.sweep() },
      { id: 'summon', w: GR.w.summon, run: () => this.summonPattern() },
    ];
  }

  /** Digs in; his mound follows the player for a moment, then he bursts out. */
  private *drill(): Gen {
    const g = this.g;
    const D = GR.drill;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      audio.play('slam', 0.5);
      g.fx.burst(this.x, this.y, 20, '#a08060', 260, 5, 0.5, 'smoke', false);
      yield* this.during(D.sink, (dt) => { this.hidden = Math.min(1, this.hidden + dt / D.sink); });
      const p = g.player;
      const T = D.time * this.k;
      const z = g.zone('circle', p.x, p.y, D.r, { delay: T, dmg: Gr.drill.dmg, color: '220,170,90', by: this.name });
      const ring = Array.from({ length: D.ring }, (_, j) => (j / D.ring) * TAU + i * D.ringTwist);
      const lanes = this.warnBurst(z.x, z.y, ring, T, '255,192,112', this.r * 0.5);
      yield* this.during(T, (_dt, e) => {
        if (e < T * D.follow) { z.x += (p.x - z.x) * 0.11; z.y += (p.y - z.y) * 0.11; }
        this.x = z.x;
        this.y = z.y;
        lanes.x = z.x;
        lanes.y = z.y;
        if (Math.random() < 0.5) g.fx.particle({ x: z.x + rand(-40, 40), y: z.y + rand(-20, 20), vy: -60, color: 'rgba(170,130,90,0.7)', size: 4, life: 0.5, kind: 'smoke', glow: false });
      });
      if (!g.room!.isFree(this.x, this.y, this.r)) { this.x = g.room!.w / 2; this.y = g.room!.h / 2; }
      this.hidden = 0;
      g.shake(12, 0.35);
      audio.play('slam', 1);
      g.fx.burst(this.x, this.y, 40, '#b09070', 420, 6, 0.7, 'smoke', false);
      for (const a of ring) g.addBullet(this.x, this.y, a, D.ringSpeed, Gr.drillRing.dmg, '#ffc070', D.ringR, { shape: 'shard' });
      yield D.recover * this.k;
    }
  }

  private *dynamite(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = GR.dynamite;
    const n = this.ph(D.count);
    const shards = this.ph(D.shards);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const d = pickIn(D.flight);
      const aimed = i < 2;
      const c = aimed ? this.predict(D.lead[i]) : g.player;
      const off = aimed ? 0 : pickIn(D.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(this.x, this.y - 60, tx, ty, d, '#ff5a3a', 150, 7);
      g.zone('circle', tx, ty, D.r, {
        delay: d + D.fuse, dmg: Gr.dynamite.dmg, color: '255,140,50', by: this.name,
        onBoom: () => {
          g.shake(5, 0.15);
          g.fx.burst(tx, ty, 20, '#b09070', 300, 5, 0.5, 'smoke', false);
          for (let j = 0; j < shards; j++) g.addBullet(tx, ty, (j / shards) * TAU + rand(0, 0.5), D.shardSpeed, Gr.dynamiteShard.dmg, '#ffc070', D.shardR, { shape: 'shard' });
        },
      });
      audio.play('shoot', 0.6);
      yield D.gap * this.k;
    }
    this.raise = 0;
    yield D.end;
  }

  /** Rows of falling rock across the arena, each with a way through. */
  private *cavein(): Gen {
    const g = this.g;
    const room = g.room!;
    const C = GR.cavein;
    const rows = this.ph(C.rows);
    const p = g.player;
    audio.play('roar', 0.4);
    g.shake(6, 0.6);
    this.raise = 1;
    for (let i = 0; i < rows; i++) {
      const y = clamp(p.y + (i - (rows - 1) / 2) * C.spacing, 60, room.h - 60);
      const gx = clamp(p.x + rand(-C.gapSpread, C.gapSpread), C.gap + 40, room.w - C.gap - 40);
      const delay = C.delay * this.k + i * C.stepDelay;
      const boom = () => { for (let k = 0; k < 6; k++) g.fx.burst(rand(0, room.w), y, 4, '#a08060', 160, 4, 0.4, 'smoke', false); };
      g.zone('line', 0, y, gx - C.gap, { ang: 0, w: C.width, delay, dmg: Gr.cavein.dmg, color: '220,170,90', by: this.name, onBoom: boom });
      g.zone('line', gx + C.gap, y, room.w - gx - C.gap, { ang: 0, w: C.width, delay, dmg: Gr.cavein.dmg, color: '220,170,90', by: this.name });
    }
    yield C.delay * this.k + rows * C.stepDelay;
    this.raise = 0;
    yield C.end;
  }

  /** Rails across the arena light up, then the carts pass: up and down, then side to side. */
  private *carts(): Gen {
    const g = this.g;
    const room = g.room!;
    const C = GR.carts;
    for (let r = 0; r < C.reps; r++) {
      const n = this.ph(C.lines);
      const q = this.predict(C.lead);
      const vertical = r % 2 === 0;
      this.raise = 1;
      for (let j = 0; j < n; j++) {
        const off = (j - (n - 1) / 2) * C.spacing;
        if (vertical) {
          const x = q.x + off;
          if (x > 20 && x < room.w - 20) g.zone('line', x, 0, room.h, { ang: Math.PI / 2, w: C.width, delay: C.delay * this.k, dmg: Gr.carts.dmg, color: '255,180,80', by: this.name });
        } else {
          const y = q.y + off;
          if (y > 20 && y < room.h - 20) g.zone('line', 0, y, room.w, { ang: 0, w: C.width, delay: C.delay * this.k, dmg: Gr.carts.dmg, color: '255,180,80', by: this.name });
        }
      }
      audio.play('charge', 0.5);
      yield C.delay * this.k;
      audio.play('dash');
      g.shake(5, 0.2);
      yield C.gap * this.k;
    }
    this.raise = 0;
    yield C.end;
  }

  private *sweep(): Gen {
    const g = this.g;
    const S = GR.sweep;
    const n = this.ph(S.spins);
    for (let i = 0; i < n; i++) {
      this.raise = 1;
      g.zone('circle', this.x, this.y, S.r, { delay: S.windup * this.k, dmg: Gr.sweep.dmg, color: '255,160,60', follow: this, by: this.name });
      yield S.windup * this.k;
      this.raise = -1;
      audio.play('swingHeavy');
      g.shake(6, 0.2);
      yield S.gap * this.k;
    }
    this.raise = 0;
    yield S.recover * this.k;
  }
}
