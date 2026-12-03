// Nyxar — l'Œil du Néant : puits, lances, échos, déchirure, ondes
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleDiff, angleTo, clamp, dist, rand } from '../math';
import type { BulletOpts } from '../types';
import { Boss, Ny, pickIn, type Gen, type PatternDef } from './base';

const NY = BOSS_AI.guardians[9];
export class Nyxar extends Boss {
  name = 'Nyxar';
  title = 'l’Œil du Néant';
  protected shotColor = '#c890ff';
  protected shotShape: BulletOpts['shape'] = 'orb';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 9, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'well', w: NY.w.well, range: 'far', run: () => this.well() },
      { id: 'lances', w: NY.w.lances, range: 'far', run: () => this.lances() },
      { id: 'echoes', w: NY.w.echoes, run: () => this.echoes() },
      { id: 'rift', w: NY.w.rift, range: 'near', run: () => this.rift() },
      { id: 'nova', w: NY.w.nova, p2: true, run: () => this.nova() },
      { id: 'summon', w: NY.w.summon, run: () => this.summonPattern() },
    ];
  }

  /** A well where the player is heading: it pulls them in and spits rings, then implodes. */
  private *well(): Gen {
    const g = this.g;
    const room = g.room!;
    const W = NY.well;
    const q = this.predict(W.lead);
    const cx = clamp(q.x, 160, room.w - 160);
    const cy = clamp(q.y, 160, room.h - 160);
    this.raise = 1;
    g.zone('circle', cx, cy, W.r, { delay: W.warn * this.k, dmg: 0, color: '180,120,255' });
    audio.play('doom', 0.6);
    yield W.warn * this.k;
    const dur = this.ph(W.time);
    let emit = 0;
    let rot = rand(0, TAU);
    yield* this.during(dur, (dt) => {
      const p = g.player;
      const d = dist(p.x, p.y, cx, cy);
      if (p.alive && d > 20 && p.dashing <= 0) {
        p.x += ((cx - p.x) / d) * W.pull * dt;
        p.y += ((cy - p.y) / d) * W.pull * dt;
      }
      emit -= dt;
      if (emit <= 0) {
        emit = W.ringEvery;
        rot += 0.3;
        for (let k = 0; k < W.ringN; k++) g.addBullet(cx, cy, rot + (k / W.ringN) * TAU, W.ringSpeed, Ny.well.dmg, '#c890ff', W.ringR);
      }
      if (Math.random() < 0.6) {
        const a = rand(0, TAU);
        g.fx.particle({ x: cx + Math.cos(a) * 130, y: cy + Math.sin(a) * 130, vx: -Math.cos(a) * 200, vy: -Math.sin(a) * 200, color: '#d8b0ff', size: 2, life: 0.6, kind: 'ember' });
      }
    });
    g.zone('circle', cx, cy, W.implodeR, { delay: W.implodeDelay, dmg: Ny.implode.dmg, color: '200,120,255', by: this.name, onBoom: () => { g.shake(10, 0.3); audio.play('explode', 0.7); } });
    yield W.implodeDelay;
    this.raise = 0;
    yield W.end;
  }

  /** Two lances crossing where the player stands. */
  private *lances(): Gen {
    const g = this.g;
    const L = NY.lances;
    const n = this.ph(L.reps);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const q = this.predict(L.lead);
      const a0 = rand(0, Math.PI);
      for (const a of [a0, a0 + Math.PI / 2]) {
        g.zone('line', q.x - Math.cos(a) * L.length / 2, q.y - Math.sin(a) * L.length / 2, L.length, { ang: a, w: L.width, delay: L.delay * this.k, dmg: Ny.lances.dmg, color: '180,110,255', by: this.name });
      }
      audio.play('charge', 0.4);
      yield L.gap * this.k;
    }
    yield L.delay * this.k;
    this.raise = 0;
    yield L.end;
  }

  /** Echoes of him appear around the player; each fires an aimed volley along the lanes it shows. */
  private *echoes(): Gen {
    const g = this.g;
    const room = g.room!;
    const E = NY.echoes;
    const n = this.ph(E.count);
    const p = g.player;
    const rot = rand(0, TAU);
    const T = E.windup * this.k;
    const spots: { x: number; y: number; angs: number[] }[] = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const x = clamp(p.x + Math.cos(a) * E.dist, 60, room.w - 60);
      const y = clamp(p.y + Math.sin(a) * E.dist, 80, room.h - 60);
      const q = this.predict(T + (E.dist / E.speed) * E.lead);
      const base = angleTo(x, y, q.x, q.y);
      const angs = Array.from({ length: E.shots }, (_, j) => base + (j - (E.shots - 1) / 2) * E.spread);
      spots.push({ x, y, angs });
      g.zone('circle', x, y, 30, { delay: T, dmg: 0, color: '180,120,255' });
      this.warnBurst(x, y, angs, T, '200,144,255', 20);
      g.fx.burst(x, y - 20, 14, '#b47aff', 200, 3, 0.4);
    }
    this.raise = 1;
    audio.play('doom', 0.5);
    yield T;
    for (const s of spots) for (const a of s.angs) g.addBullet(s.x, s.y, a, E.speed, Ny.echoes.dmg, '#c890ff', E.r);
    audio.play('shoot');
    this.raise = 0;
    yield E.end;
  }

  private *rift(): Gen {
    const g = this.g;
    const R = NY.rift;
    this.face = this.angP();
    this.raise = 1;
    const ring = Array.from({ length: R.rays }, (_, j) => (j / R.rays) * TAU + rand(0, 0.3));
    g.zone('cone', this.x, this.y, R.coneR, { ang: this.face, w: R.coneW, delay: R.windup * this.k, dmg: Ny.rift.dmg, color: '190,110,255', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy') });
    this.warnBurst(this.x, this.y, ring, R.windup * this.k, '200,144,255');
    yield R.windup * this.k;
    this.raise = -1;
    for (const a of ring) g.addBullet(this.x, this.y, a, R.raySpeed, Ny.riftRays.dmg, '#c890ff', R.rayR);
    g.shake(8, 0.2);
    yield R.recover * this.k;
    this.raise = 0;
  }

  /** Rings with a way through, never where the player stands. */
  private *nova(): Gen {
    const g = this.g;
    const N2 = NY.nova;
    const waves = this.ph(N2.waves);
    let gap = this.angP() + Math.PI * 0.5 * (Math.random() < 0.5 ? 1 : -1);
    for (let w = 0; w < waves; w++) {
      const lanes = Array.from({ length: N2.bullets }, (_, j) => (j / N2.bullets) * TAU).filter((a) => Math.abs(angleDiff(a, gap)) >= N2.gap);
      this.raise = 1;
      this.warnBurst(this.x, this.y, lanes, N2.windup, '200,144,255');
      yield N2.windup;
      this.raise = -1;
      for (const a of lanes) g.addBullet(this.x, this.y, a, N2.speed, Ny.nova.dmg, '#c890ff', N2.r);
      gap += Math.PI * pickIn(N2.swing) * (Math.random() < 0.5 ? 1 : -1);
      g.fx.ring(this.x, this.y, 20, 140, '#d8b0ff', 0.4, 10);
      audio.play('slam', 0.6);
      yield N2.between * this.k;
    }
    this.raise = 0;
    yield N2.end;
  }
}

/** The guardian of a biome (BIOMES index), guarding circle `tier`: its HP and ash follow the circle. */