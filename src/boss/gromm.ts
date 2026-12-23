// Gromm — le Foreur des Profondeurs : la mine (galerie qui s'effondre, mèche de dynamite, éboulement, trains de wagonnets, moulinet)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { angleDiff, angleTo, clamp, dist, rand } from '../math';
import type { BulletOpts } from '../types';
import { castRay } from '../zones';
import { Boss, Gr, type Gen, type PatternDef } from './base';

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
      { id: 'carts', w: GR.w.carts, p2: true, run: () => this.carts() },
      { id: 'sweep', w: GR.w.sweep, range: 'near', run: () => this.sweep() },
      { id: 'summon', w: GR.w.summon, run: () => this.summonPattern() },
    ];
  }

  /** Digs in and hunts the player underground; the ground caves in along his path. Then he bursts out. */
  private *drill(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = GR.drill;
    audio.play('slam', 0.5);
    g.fx.burst(this.x, this.y, 20, '#a08060', 260, 5, 0.5, 'smoke', false);
    yield* this.during(D.sink, (dt) => { this.hidden = Math.min(1, this.hidden + dt / D.sink); });
    // under the floor: pillars do not stop him
    this.airborne = 1;
    let ang = this.angP();
    let drop = 0;
    yield* this.during(this.ph(D.time), (dt) => {
      const turn = D.turn * dt;
      if (this.distP() > 20) ang += clamp(angleDiff(ang, this.angP()), -turn, turn);
      this.x = clamp(this.x + Math.cos(ang) * D.speed * dt, 60, room.w - 60);
      this.y = clamp(this.y + Math.sin(ang) * D.speed * dt, 70, room.h - 60);
      drop -= dt;
      if (drop <= 0) {
        drop = D.every;
        g.zone('circle', this.x, this.y, D.r, { delay: D.delay, dmg: Gr.tunnel.dmg, color: '220,170,90', by: this.name });
        if (Math.random() < 0.35) audio.play('slam', 0.2);
      }
      for (let i = 0; i < 2; i++) g.fx.particle({ x: this.x + rand(-26, 26), y: this.y + rand(-14, 14), vy: -90, color: 'rgba(170,130,90,0.8)', size: 6, life: 0.5, kind: 'smoke', glow: false });
    });
    this.unstick();
    g.zone('circle', this.x, this.y, D.burstR, { delay: D.burstDelay * this.k, dmg: Gr.drill.dmg, color: '255,160,60', by: this.name });
    g.shake(5, D.burstDelay * this.k);
    yield D.burstDelay * this.k;
    this.hidden = 0;
    this.airborne = 0;
    g.shake(12, 0.35);
    audio.play('slam', 1);
    g.fx.burst(this.x, this.y, 40, '#b09070', 420, 6, 0.7, 'smoke', false);
    yield D.recover * this.k;
  }

  /** A winding line of dynamite on one fuse: the blasts run along it. Phase 2 lights both ends. */
  private *dynamite(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = GR.dynamite;
    const n = this.ph(D.count);
    const p = g.player;
    const pts: [number, number][] = [];
    let x = this.x;
    let y = this.y;
    let ang = this.angP();
    let reached = false;
    for (let i = 0; i < n; i++) {
      // snakes toward the player, then wherever it likes
      if (dist(x, y, p.x, p.y) < D.spacing) reached = true;
      ang += reached ? rand(-D.bend, D.bend) : clamp(angleDiff(ang, angleTo(x, y, p.x, p.y)), -D.bend, D.bend) + rand(-0.25, 0.25);
      // turns away from the walls
      for (let k = 0; k < 12; k++) {
        const nx = x + Math.cos(ang) * D.spacing;
        const ny = y + Math.sin(ang) * D.spacing;
        if (nx > 60 && ny > 70 && nx < room.w - 60 && ny < room.h - 60) break;
        ang += Math.PI / 6;
      }
      x = clamp(x + Math.cos(ang) * D.spacing, 50, room.w - 50);
      y = clamp(y + Math.sin(ang) * D.spacing, 60, room.h - 50);
      pts.push([x, y]);
    }
    const step = D.step * this.k;
    const fuse = D.flight + D.fuse * this.k;
    // from him, or from both ends at once
    const order = (i: number) => (this.phase === 2 ? Math.min(i, n - 1 - i) : i);
    const last = this.phase === 2 ? Math.ceil(n / 2) : n;
    g.addTelegraph({ kind: 'path', x: this.x, y: this.y, r: 1, ang: 0, w: 2, pts: [[this.x, this.y], ...pts], t: 0, max: n * D.throw + fuse + last * step, color: '255,210,120' });
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const [tx, ty] = pts[i];
      // thrown one after the other, but the fuse burns from the same moment for all
      const delay = (n - i) * D.throw + fuse + order(i) * step;
      g.lob(this.x, this.y - 60, tx, ty, D.flight, '#ff5a3a', 90, 9, { shape: 'stick', stay: delay - D.flight });
      g.zone('circle', tx, ty, D.r, {
        delay, dmg: Gr.dynamite.dmg, color: '255,140,50', by: this.name,
        onBoom: () => { g.shake(5, 0.15); audio.play('explode', 0.45); g.fx.burst(tx, ty, 16, '#b09070', 300, 5, 0.5, 'smoke', false); },
      });
      if (i % 2 === 0) audio.play('shoot', 0.5);
      yield D.throw;
    }
    this.raise = 0;
    // he does not wait for the end of the fuse
    yield fuse * 0.6 + D.end;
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

  /** Rails light up across the arena, then trains run along them, every other one the other way. */
  private *carts(): Gen {
    const g = this.g;
    const room = g.room!;
    const C = GR.carts;
    const run = g.asNow((x: number, y: number, ang: number, len: number) => {
      g.addBullet(x, y, ang, C.speed, Gr.carts.dmg, '#ffc070', C.r, { shape: 'cart', hard: true, life: len / C.speed });
    });
    for (let r = 0; r < C.reps; r++) {
      const vertical = r % 2 === 0;
      const q = this.predict(C.lead);
      const rails: { x: number; y: number; ang: number; len: number }[] = [];
      for (let j = 0; j < C.lines; j++) {
        const off = (vertical ? q.x : q.y) + (j - (C.lines - 1) / 2) * C.spacing;
        const back = j % 2 === 1;
        const span = vertical ? room.w : room.h;
        if (off < 40 || off > span - 40) continue;
        const len = (vertical ? room.h : room.w) - 60;
        const ang = (vertical ? Math.PI / 2 : 0) + (back ? Math.PI : 0);
        const from = back ? len + 30 : 30;
        rails.push(vertical ? { x: off, y: from, ang, len } : { x: from, y: off, ang, len });
      }
      this.raise = 1;
      const pass = C.warn * this.k + C.trains * C.trainGap;
      for (const l of rails) {
        // a pillar stops the train
        const len = castRay(l.x, l.y, l.ang, l.len, room.obstacles);
        for (const side of [-9, 9]) g.zone('line', l.x - Math.sin(l.ang) * side, l.y + Math.cos(l.ang) * side, len, { ang: l.ang, w: 3, delay: pass, dmg: 0, color: '255,190,90' });
        this.warnBurst(l.x, l.y, [l.ang], C.warn * this.k, '255,240,190', 0);
      }
      audio.play('charge', 0.5);
      yield C.warn * this.k;
      this.raise = 0;
      const cars = Array.from({ length: C.trains * C.cars }, (_, i) => Math.floor(i / C.cars) * C.trainGap + (i % C.cars) * (C.carGap / C.speed));
      let sent = 0;
      audio.play('dash');
      g.shake(4, 0.4);
      yield* this.during(C.between, (_dt, e) => {
        while (sent < cars.length && e >= cars[sent]) { for (const l of rails) run(l.x, l.y, l.ang, l.len); sent++; }
      });
    }
    yield C.end;
  }

  /** Spins toward the player, wider at each turn. */
  private *sweep(): Gen {
    const g = this.g;
    const S = GR.sweep;
    const n = this.ph(S.spins);
    for (let i = 0; i < n; i++) {
      const T = S.windup * this.k;
      this.raise = 1;
      g.zone('circle', this.x, this.y, S.r[i], { delay: T, dmg: Gr.sweep.dmg, color: '255,160,60', follow: this, by: this.name });
      yield* this.during(T, (dt) => {
        this.face = this.angP();
        if (this.distP() > this.r + 20) this.stepTo(g.player.x, g.player.y, S.chase, dt);
      });
      this.raise = -1;
      audio.play('swingHeavy');
      g.shake(6, 0.2);
      yield S.gap * this.k;
    }
    this.raise = 0;
    yield S.recover * this.k;
  }
}
