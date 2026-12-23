// Hrimgar — Roi de l'Hiver Éternel : la glace qui reste (stalactites plantées puis brisées, souffle, prison, pics, avalanche)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, clamp, rand } from '../math';
import type { Bullet, BulletOpts } from '../types';
import { Boss, H, pickIn, type Gen, type PatternDef } from './base';

const HR = BOSS_AI.guardians[3];
export class Hrimgar extends Boss {
  name = 'Hrimgar';
  title = 'Roi de l’Hiver Éternel';
  protected shotColor = '#cfeeff';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 3, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'icicles', w: HR.w.icicles, range: 'far', run: () => this.icicles() },
      { id: 'breath', w: HR.w.breath, range: 'near', run: () => this.breath() },
      { id: 'prison', w: HR.w.prison, range: 'far', run: () => this.prison() },
      { id: 'spikes', w: HR.w.spikes, run: () => this.spikes() },
      { id: 'avalanche', w: HR.w.avalanche, p2: true, range: 'far', run: () => this.avalanche() },
    ];
  }

  /** Stalactites fall and stay planted in the floor; once they are all there, he shatters them in the same order. */
  private *icicles(): Gen {
    const g = this.g;
    const I = HR.icicles;
    const n = this.ph(I.count);
    const arms = this.ph(I.shards);
    const standing: Bullet[] = [];
    let going = true;
    this.raise = 1;
    audio.play('freeze');
    try {
      for (let i = 0; i < n; i++) {
        // one in aimedEvery drops where the player is heading, the others around them
        const c = this.predict(I.fall * I.lead);
        const { x, y } = i % I.aimedEvery === 0 ? this.spotNear(c.x, c.y, [0, 30], 20) : this.spotNear(g.player.x, g.player.y, I.scatter, 20);
        g.lob(x, y - 700, x, y, I.fall, '#dff4ff', 0, 12);
        g.zone('circle', x, y, I.r, {
          delay: I.fall, dmg: H.icicles.dmg, color: '170,220,255', by: 'une stalactite',
          onBoom: () => {
            g.fx.burst(x, y, 10, '#e8f6ff', 240, 3, 0.4, 'shard');
            audio.play('shatter', 0.3);
            standing.push(g.addBullet(x, y, 0, 0, H.icicles.dmg, '#a8dcff', I.standR, { shape: 'icicle', hard: true, life: going ? 20 : 0.3 }));
          },
        });
        yield I.gap * this.k;
      }
      this.raise = -1;
      yield I.fall + I.wait;
      audio.play('roar', 0.4);
      // each one shows its lanes, then breaks along them
      const step = I.step * this.k;
      const warn = I.warn * this.k;
      const lanes = standing.map((_, i) => Array.from({ length: arms }, (_, j) => ((j + (i % 2) / 2) / arms) * TAU));
      let shown = 0;
      let broken = 0;
      yield* this.during(warn + step * standing.length, (_dt, e) => {
        while (shown < standing.length && e >= shown * step) { const q = standing[shown]; this.warnBurst(q.x, q.y, lanes[shown], warn, '207,238,255', 14); shown++; }
        while (broken < shown && e >= broken * step + warn) {
          const q = standing[broken];
          q.life = 0;
          for (const a of lanes[broken]) g.addBullet(q.x, q.y, a, I.shardSpeed, H.icicleShards.dmg, '#cfeeff', I.shardR, { shape: 'shard' });
          g.fx.burst(q.x, q.y, 14, '#e8f6ff', 280, 3, 0.4, 'shard');
          audio.play('shatter', 0.4);
          broken++;
        }
      });
    } finally {
      // interrupted (phase 2): those still standing crumble, and those still falling will too
      going = false;
      for (const q of standing) q.life = Math.min(q.life, 0.3);
      this.raise = 0;
    }
    yield I.end;
  }

  /** A sweeping arc of frost shards (it does not track: read the sweep). */
  private *breath(): Gen {
    const g = this.g;
    const B = HR.breath;
    this.face = this.angP();
    const dir = Math.random() < 0.5 ? 1 : -1;
    const from = this.face - dir * B.sweep;
    const to = this.face + dir * B.sweep;
    g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: B.windup * this.k, dmg: 0, color: '170,220,255', follow: this });
    yield B.windup * this.k;
    let emit = 0;
    const T = B.time;
    audio.play('wind');
    yield* this.during(T, (dt, e) => {
      this.face = from + (to - from) * Math.min(1, e / T);
      emit -= dt;
      if (emit <= 0) {
        emit = B.every;
        const a = this.face + rand(-B.jitter, B.jitter);
        g.addBullet(this.x + Math.cos(this.face) * 44, this.y - 30 + Math.sin(this.face) * 30, a, pickIn(B.speed), H.breath.dmg, '#cfeeff', B.r, { life: B.life, shape: 'shard' });
      }
    });
    yield B.end;
  }

  /** Walls of ice close around the player, then the inside shatters. */
  private *prison(): Gen {
    const g = this.g;
    const P = HR.prison;
    const T = P.time * this.k;
    // closes around where the player is heading, not where they stood
    const { x: cx, y: cy } = this.predict(P.lead);
    const h = P.half;
    this.raise = 1;
    audio.play('freeze');
    const sides: [number, number, number][] = [[cx - h, cy - h, 0], [cx + h, cy - h, Math.PI / 2], [cx + h, cy + h, Math.PI], [cx - h, cy + h, -Math.PI / 2]];
    for (const [sx, sy, a] of sides) g.zone('line', sx, sy, h * 2, { ang: a, w: P.wallWidth, delay: T, dmg: H.prisonWalls.dmg, color: '170,220,255', by: 'un mur de glace' });
    g.zone('circle', cx, cy, h * P.centerR, {
      delay: T + P.shatter, dmg: H.prisonCenter.dmg, color: '200,235,255', by: this.name,
      onBoom: () => { audio.play('shatter'); g.fx.burst(cx, cy, 30, '#e8f6ff', 360, 4, 0.6, 'shard'); g.shake(6, 0.2); },
    });
    const ring = Array.from({ length: P.ring }, (_, i) => (i / P.ring) * TAU);
    if (this.phase === 2) this.warnBurst(cx, cy, ring, T + P.shatter, '207,238,255', 0);
    yield T + P.shatter;
    if (this.phase === 2) {
      for (const a of ring) g.addBullet(cx, cy, a, P.ringSpeed, H.prisonRing.dmg, '#cfeeff', P.ringR, { shape: 'shard' });
    }
    this.raise = 0;
    yield P.end;
  }

  /** Lines of ice spikes march outward from the king. */
  private *spikes(): Gen {
    const g = this.g;
    const S = HR.spikes;
    const dirs = this.ph(S.dirs);
    const sets = this.ph(S.sets);
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      g.shake(5, 0.2);
      audio.play('slam', 0.6);
      const base = this.angP() + s * (Math.PI / dirs);
      for (let i = 0; i < dirs; i++) {
        const a = base + (i / dirs) * TAU;
        for (let k = 1; k <= S.steps; k++) {
          const x = this.x + Math.cos(a) * k * S.spacing;
          const y = this.y + Math.sin(a) * k * S.spacing;
          if (!g.room!.isFree(x, y, 4)) break;
          g.zone('circle', x, y, S.r, {
            delay: S.delay + k * S.stepDelay, dmg: H.spikes.dmg, color: '170,220,255', by: 'un pic de glace',
            onBoom: () => { for (let j = 0; j < 3; j++) g.fx.particle({ x: x + rand(-14, 14), y, vy: -200, color: '#e8f6ff', size: 4, life: 0.35, kind: 'shard' }); },
          });
        }
      }
      yield S.delay + S.between;
      this.raise = 0;
    }
    yield S.end;
  }

  /** Huge snowballs roll down the arena and shatter against the walls. */
  private *avalanche(): Gen {
    const g = this.g;
    const room = g.room!;
    const A2 = HR.avalanche;
    this.raise = 1;
    audio.play('roar', 0.5);
    g.shake(8, 0.6);
    yield A2.windup;
    const n = A2.balls;
    const lanes = Array.from({ length: n }, (_, i) => (i + 0.5) / n).sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      // every other snowball rolls down the player's lane
      const x = i % 2 ? clamp(this.predict(A2.lead).x, 60, room.w - 60) : 60 + lanes[i] * (room.w - 120);
      g.zone('line', x, 20, room.h - 40, { ang: Math.PI / 2, w: A2.laneWidth, delay: A2.warn, dmg: 0, color: '200,235,255' });
      yield A2.gap;
      const life = (room.h - 40) / A2.speed;
      g.addBullet(x, 10, Math.PI / 2 + rand(-A2.jitter, A2.jitter), A2.speed, H.avalanche.dmg, '#f4faff', A2.r, {
        life, shape: 'orb', hard: true, burst: { n: A2.burst, speed: A2.burstSpeed, dmg: H.avalancheBurst.dmg, color: '#cfeeff', r: A2.burstR },
      });
    }
    this.raise = 0;
    yield A2.end;
  }

}
