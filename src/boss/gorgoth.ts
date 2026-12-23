// Gorgoth — Ogre des Ronces : la brute (ronces, piétinement, boules qui rebondissent, charge à faire finir dans un mur, spores)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, dist, rand } from '../math';
import type { Bullet, BulletOpts } from '../types';
import { castRay } from '../zones';
import { Boss, Go, type Gen, type PatternDef } from './base';

const GO = BOSS_AI.guardians[5];
export class Gorgoth extends Boss {
  name = 'Gorgoth';
  title = 'Ogre des Ronces';
  protected shotColor = '#a8e050';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 5, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'vines', w: GO.w.vines, run: () => this.vines() },
      { id: 'stomp', w: GO.w.stomp, range: 'near', run: () => this.stomp() },
      { id: 'balls', w: GO.w.balls, range: 'far', run: () => this.balls() },
      { id: 'charge', w: GO.w.charge, range: 'far', run: () => this.charge() },
      { id: 'spores', w: GO.w.spores, p2: true, run: () => this.spores() },
    ];
  }

  /** Lines of thorns burst from the ground toward the player. */
  private *vines(): Gen {
    const g = this.g;
    const V = GO.vines;
    const reps = this.ph(V.reps);
    for (let r = 0; r < reps; r++) {
      const n = this.ph(V.lines);
      const base = this.angP() + (r % 2) * V.spread * 0.5;
      this.face = base;
      this.raise = 1;
      for (let i = 0; i < n; i++) {
        g.zone('line', this.x, this.y, V.length, { ang: base + (i - (n - 1) / 2) * V.spread, w: V.width, delay: V.delay * this.k, dmg: Go.vines.dmg, color: '130,200,60', by: this.name });
      }
      audio.play('charge', 0.5);
      yield V.delay * this.k;
      this.raise = -1;
      g.shake(6, 0.2);
      audio.play('slam', 0.6);
      yield V.gap * this.k;
    }
    this.raise = 0;
    yield V.end;
  }

  private *stomp(): Gen {
    const g = this.g;
    const S = GO.stomp;
    const n = this.ph(S.ring);
    const ring = Array.from({ length: n }, (_, j) => (j / Math.max(1, n)) * TAU + rand(0, 0.3));
    this.raise = 1;
    g.zone('circle', this.x, this.y, S.r, { delay: S.windup * this.k, dmg: Go.stomp.dmg, color: '150,210,70', follow: this, by: this.name });
    if (n > 0) this.warnBurst(this.x, this.y, ring, S.windup * this.k, '168,224,80');
    yield S.windup * this.k;
    this.raise = -1;
    g.shake(12, 0.3);
    audio.play('slam');
    g.fx.burst(this.x, this.y, 30, '#8a7a50', 380, 6, 0.6, 'smoke', false);
    for (const a of ring) g.addBullet(this.x, this.y, a, S.ringSpeed, Go.stompRing.dmg, '#a8e050', S.ringR, { shape: 'shard' });
    yield S.recover * this.k;
    this.raise = 0;
  }

  /** Balls of brambles that bounce around the arena, shedding thorn patches on their way. */
  private *balls(): Gen {
    const g = this.g;
    const B = GO.balls;
    const n = this.ph(B.count);
    this.raise = 1;
    const oy = this.y - 20;
    const base = this.lead(this.x, oy, B.speed, B.lead);
    const angs = Array.from({ length: n }, (_, i) => base + (i - (n - 1) / 2) * B.spread);
    this.face = base;
    this.warnBurst(this.x, oy, angs, B.windup * this.k, '150,210,70');
    yield B.windup * this.k;
    this.raise = -1;
    for (const a of angs) {
      let shed: number = B.trail;
      const patch = g.asNow((q: Bullet) => { g.addPool(q.x, q.y + 6, B.poolR, B.poolLife, Go.ballTrail.dmg, '#5a9a2a', 'les ronces de Gorgoth'); });
      g.addBullet(this.x, oy, a, B.speed, Go.balls.dmg, '#7fae3c', B.r, {
        shape: 'thorn', hard: true, bounce: B.bounces, life: B.life,
        step: (q, dt) => { shed -= dt; if (shed <= 0) { shed = B.trail; patch(q); } },
      });
      audio.play('swingHeavy', 0.6);
      yield B.gap * this.k;
    }
    this.raise = 0;
    yield B.end;
  }

  /** Charges straight ahead, again and again, until a wall or a pillar stops him: then he is dazed. */
  private *charge(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = GO.charge;
    const n = this.ph(D.reps);
    /** how far he can run at this angle */
    const reach = () => Math.min(D.max, castRay(this.x, this.y, this.face, D.max, [...room.obstacles, ...room.walls]));
    for (let i = 0; i < n; i++) {
      const T = D.aim * this.k;
      this.face = this.angP();
      this.raise = 1;
      const lane = g.zone('line', this.x, this.y, reach(), { ang: this.face, w: this.r, delay: T, dmg: 0, color: '150,210,70', follow: this });
      yield* this.during(T, (_dt, e) => {
        if (e > T * D.lockAt) return;
        const q = this.predict(D.lead);
        this.face = angleTo(this.x, this.y, q.x, q.y);
        lane.r = reach();
      });
      this.raise = -1;
      const dx = Math.cos(this.face);
      const dy = Math.sin(this.face);
      let hit = false;
      let left: number = D.max;
      this.hitWall = false;
      audio.play('dash');
      while (left > 0 && !this.hitWall) {
        const dt: number = yield 0;
        // hitWall is set by the collisions of the step before
        if (this.hitWall) break;
        const d = Math.min(left, D.speed * dt);
        left -= d;
        this.x += dx * d;
        this.y += dy * d;
        g.fx.particle({ x: this.x + rand(-14, 14), y: this.y + 10, color: 'rgba(140,170,70,0.6)', size: 6, kind: 'smoke', glow: false, life: 0.4 });
        if (!hit && this.touchPlayer(g, D.hitPad)) { hit = true; g.damagePlayer(Go.charge.dmg, this.x, this.y, this.name); }
      }
      this.raise = 0;
      if (this.hitWall) {
        g.shake(14, 0.35);
        audio.play('slam');
        g.fx.burst(this.x + dx * this.r, this.y + dy * this.r, 30, '#b0a070', 380, 6, 0.6, 'smoke', false);
        g.fx.text(this.x, this.y - 120, 'Sonné !', '#ffe080', 22, 1.2);
        yield* this.during(D.daze, (_dt, e) => {
          if (Math.random() < 0.25) g.fx.particle({ x: this.x + Math.cos(e * 7) * 30, y: this.y - 105 + Math.sin(e * 7) * 9, color: '#ffe080', size: 3, life: 0.4 });
        });
        return;
      }
      yield D.recover * this.k;
    }
    yield D.end;
  }

  /** Spores drift out and hang in the air: coming close arms them, a melee swing pops them. */
  private *spores(): Gen {
    const g = this.g;
    const S = GO.spores;
    this.raise = 1;
    audio.play('charge');
    g.zone('circle', this.x, this.y, 60, { delay: S.windup * this.k, dmg: 0, color: '168,224,80', follow: this });
    yield S.windup * this.k;
    this.raise = -1;
    const arm = g.asNow((q: Bullet) => {
      audio.play('charge', 0.3);
      g.zone('circle', q.x, q.y, S.blast, { delay: S.fuse, dmg: Go.sporeBlast.dmg, color: '200,255,106', by: 'les spores de Gorgoth', onBoom: () => audio.play('pop', 0.7) });
    });
    for (let i = 0; i < S.count; i++) {
      const to = this.spotNear(this.x, this.y, S.dist, 16, ((i + rand(0, 0.6)) / S.count) * TAU);
      let armed = false;
      g.addBullet(this.x, this.y - 20, 0, 0, Go.spores.dmg, '#a8d850', S.r, {
        shape: 'spore', hard: false, life: S.life,
        step: (q) => {
          // slows down as it nears its spot
          const d = dist(q.x, q.y, to.x, to.y);
          const v = armed ? 0 : Math.min(S.speed, d * S.drift);
          q.vx = d > 1 ? ((to.x - q.x) / d) * v : 0;
          q.vy = d > 1 ? ((to.y - q.y) / d) * v : 0;
          if (!armed && d < 40 && g.player.alive && dist(q.x, q.y, g.player.x, g.player.y) < S.trigger) { armed = true; q.life = S.fuse; arm(q); }
        },
      });
    }
    audio.play('pop');
    this.raise = 0;
    yield S.end;
  }
}
