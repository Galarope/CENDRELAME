// Gorgoth — Ogre des Ronces : ronces, piétinement, graines, charge, spores
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, clamp, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, Go, pickIn, type Gen, type PatternDef } from './base';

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
      { id: 'seeds', w: GO.w.seeds, range: 'far', run: () => this.seeds() },
      { id: 'charge', w: GO.w.charge, range: 'far', run: () => this.charge() },
      { id: 'spores', w: GO.w.spores, p2: true, run: () => this.spores() },
      { id: 'summon', w: GO.w.summon, run: () => this.summonPattern() },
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

  /** Seeds at the player, where they are heading and around: each leaves a thorn patch. */
  private *seeds(): Gen {
    const g = this.g;
    const room = g.room!;
    const S = GO.seeds;
    const n = this.ph(S.count);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const d = pickIn(S.flight);
      const aimed = i < 2;
      const c = aimed ? this.predict(S.lead[i]) : g.player;
      const off = aimed ? 0 : pickIn(S.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(this.x, this.y - 60, tx, ty, d, '#9ad04a', 170, 10);
      g.zone('circle', tx, ty, S.r, { delay: d, dmg: Go.seeds.dmg, color: '150,210,70', by: this.name, onBoom: () => g.addPool(tx, ty, S.poolR, S.poolLife, Go.seedPool.dmg, '#5a9a2a', 'les ronciers de Gorgoth') });
      audio.play('shoot', 0.6);
      yield S.gap * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  private *charge(): Gen {
    const g = this.g;
    const D = GO.charge;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      const T = D.aim * this.k;
      this.face = this.angP();
      this.raise = 1;
      g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: D.speed * D.time + this.r + D.hitPad, ang: this.face, w: this.r, t: 0, max: T, color: '150,210,70', follow: this });
      yield* this.during(T, (_dt, e) => {
        if (e > T * D.lockAt) return;
        const q = this.predict(D.lead);
        this.face = angleTo(this.x, this.y, q.x, q.y);
      });
      this.raise = -1;
      const dx = Math.cos(this.face);
      const dy = Math.sin(this.face);
      let hit = false;
      let stopped = false;
      this.hitWall = false;
      audio.play('dash');
      yield* this.during(D.time, (dt) => {
        if (stopped || this.hitWall) { stopped = true; return; }
        this.x += dx * D.speed * dt;
        this.y += dy * D.speed * dt;
        g.fx.particle({ x: this.x + rand(-14, 14), y: this.y + 10, color: 'rgba(140,170,70,0.6)', size: 6, kind: 'smoke', glow: false, life: 0.4 });
        if (!hit && this.touchPlayer(g, D.hitPad)) { hit = true; g.damagePlayer(Go.charge.dmg, this.x, this.y, this.name); }
      });
      if (stopped) { g.shake(8, 0.2); audio.play('slam', 0.6); }
      this.raise = 0;
      yield D.recover * this.k;
    }
    yield D.end;
  }

  private *spores(): Gen {
    const g = this.g;
    const S = GO.spores;
    const ring = (b: number) => Array.from({ length: S.bullets }, (_, i) => (i / S.bullets) * TAU + b * S.twist);
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, ring(0), S.warn * this.k, '168,224,80');
    yield S.warn * this.k;
    for (let b = 0; b < S.rings; b++) {
      for (const a of ring(b)) g.addBullet(this.x, this.y - 40, a, S.speed, Go.spores.dmg, '#c8ff6a', S.r, { shape: 'bubble' });
      if (b + 1 < S.rings) this.warnBurst(this.x, this.y - 40, ring(b + 1), S.gap, '168,224,80');
      audio.play('pop', 0.6);
      yield S.gap;
    }
    this.raise = 0;
    yield S.end;
  }
}
