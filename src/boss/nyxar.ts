// Nyxar — l'Œil du Néant : le regard et la gravité (regard à fuir derrière un pilier, puits qui dévie les tirs, échos, couronne, bascule)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, clamp, dist, rand } from '../math';
import type { BulletOpts } from '../types';
import { halfRoom, sight } from '../zones';
import { Boss, Ny, type Gen, type PatternDef } from './base';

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
      { id: 'gaze', w: NY.w.gaze, range: 'far', run: () => this.gaze() },
      { id: 'echoes', w: NY.w.echoes, run: () => this.echoes() },
      { id: 'crown', w: NY.w.crown, range: 'near', run: () => this.crown() },
      { id: 'split', w: NY.w.split, p2: true, run: () => this.split() },
    ];
  }

  /** A well that pulls the player in and bends his own shots around it, then implodes. */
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
    let open = true;
    try {
      g.zone('circle', cx, cy, W.implodeR, { delay: dur + W.implodeDelay, dmg: Ny.implode.dmg, color: '200,120,255', by: this.name, onBoom: () => { g.shake(10, 0.3); audio.play('explode', 0.7); } });
      yield* this.during(dur, (dt) => {
        const p = g.player;
        const d = dist(p.x, p.y, cx, cy);
        if (p.alive && d > 20 && p.dashing <= 0) {
          p.x += ((cx - p.x) / d) * W.pull * dt;
          p.y += ((cy - p.y) / d) * W.pull * dt;
        }
        this.face = this.angP();
        emit -= dt;
        if (emit <= 0) {
          emit = W.every * this.k;
          const base = this.angP();
          for (let k = 0; k < W.shots; k++) {
            g.addBullet(this.x, this.y - 30, base + (k / (W.shots - 1) - 0.5) * W.fan, W.speed, Ny.well.dmg, '#c890ff', W.bulletR, {
              life: W.life,
              step: (b, bdt) => {
                if (!open) return;
                const bd = dist(b.x, b.y, cx, cy);
                if (bd < W.swallow) { b.life = 0; return; }
                const pull = W.bend * clamp(1 - bd / W.reach, 0, 1) * bdt;
                b.vx += ((cx - b.x) / bd) * pull;
                b.vy += ((cy - b.y) / bd) * pull;
                const v = Math.hypot(b.vx, b.vy);
                if (v > W.maxSpeed) { b.vx *= W.maxSpeed / v; b.vy *= W.maxSpeed / v; }
              },
            });
          }
          audio.play('shoot', 0.5);
        }
        for (let i = 0; i < 2; i++) if (Math.random() < 0.6) {
          const a = rand(0, TAU);
          const r = rand(120, W.reach * 0.6);
          g.fx.particle({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: -Math.cos(a) * 260, vy: -Math.sin(a) * 260, color: '#d8b0ff', size: 2, life: 0.6, kind: 'ember' });
        }
      });
      yield W.implodeDelay;
    } finally {
      open = false;
      this.raise = 0;
    }
    yield W.end;
  }

  /** He looks at the player, and all he sees burns: pillars cast a shadow where he sees nothing. */
  private *gaze(): Gen {
    const g = this.g;
    const room = g.room!;
    const G = NY.gaze;
    const n = this.ph(G.reps);
    for (let i = 0; i < n; i++) {
      this.face = this.angP();
      this.raise = 1;
      const delay = G.windup * this.k;
      const pts = sight(this.x, this.y, this.face, G.half, G.length, [...room.obstacles, ...room.walls]);
      g.zone('poly', this.x, this.y, G.length, { pts, delay, dmg: Ny.gaze.dmg, color: '200,110,255', by: 'le regard de Nyxar', onBoom: () => { audio.play('explode', 0.7); g.shake(10, 0.3); } });
      audio.play('charge');
      yield* this.during(delay, () => {
        const a = this.face + rand(-0.4, 0.4);
        if (Math.random() < 0.5) g.fx.particle({ x: this.x + Math.cos(a) * 130, y: this.y - 20 + Math.sin(a) * 130, vx: -Math.cos(a) * 220, vy: -Math.sin(a) * 220, color: '#ff90d0', size: 3, life: 0.5, kind: 'ember' });
      });
      this.raise = 0;
      yield G.between * this.k;
    }
    yield G.end;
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

  /** First everything around him but his feet, then his feet: in, then out. */
  private *crown(): Gen {
    const g = this.g;
    const R = NY.crown;
    const { x, y } = this;
    const boom = () => { audio.play('slam', 0.8); g.shake(8, 0.2); };
    this.raise = 1;
    g.zone('ring', x, y, R.r, { inner: R.inner, delay: R.windup * this.k, dmg: Ny.crown.dmg, color: '190,110,255', by: this.name, onBoom: boom });
    audio.play('charge', 0.7);
    yield R.windup * this.k;
    this.raise = -1;
    g.zone('circle', x, y, R.inner, { delay: R.then * this.k, dmg: Ny.crown.dmg, color: '255,110,220', by: this.name, onBoom: boom });
    yield R.then * this.k;
    this.raise = 0;
    yield R.recover * this.k;
  }

  /** The room tears in two just behind the player: their side bursts, then the other. */
  private *split(): Gen {
    const g = this.g;
    const room = g.room!;
    const S = NY.split;
    const boom = () => { audio.play('explode', 0.6); g.shake(9, 0.25); };
    for (let i = 0; i < S.reps; i++) {
      this.raise = 1;
      const p = this.predict(S.lead);
      const a = rand(0, TAU);
      const x = clamp(p.x - Math.cos(a) * S.offset, 80, room.w - 80);
      const y = clamp(p.y - Math.sin(a) * S.offset, 80, room.h - 80);
      const half = (ang: number, delay: number) => g.zone('poly', x, y, 100, { pts: halfRoom(room.w, room.h, x, y, ang), delay, dmg: Ny.split.dmg, color: '180,110,255', by: this.name, onBoom: boom });
      audio.play('doom', 0.7);
      half(a, S.delay * this.k);
      yield S.delay * this.k;
      half(a + Math.PI, S.then * this.k);
      yield S.then * this.k;
      this.raise = 0;
      yield S.between * this.k;
    }
    yield S.end;
  }
}

/** The guardian of a biome (BIOMES index), guarding circle `tier`: its HP and ash follow the circle. */