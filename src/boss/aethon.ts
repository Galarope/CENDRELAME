// Aethon — le Souverain Déchu : la lumière qui tranche (lames suspendues, jugement, croisée d'éclairs, halo, rayons tournants)
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, dist, rand, randInt } from '../math';
import type { BulletOpts, Telegraph } from '../types';
import { castRay, zoneHits } from '../zones';
import { Ae, Boss, type Gen, type PatternDef } from './base';

const AE = BOSS_AI.guardians[4];
export class Aethon extends Boss {
  name = 'Aethon';
  title = 'le Souverain Déchu';
  protected shotColor = '#ffe9a0';
  protected shotShape: BulletOpts['shape'] = 'blade';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 4, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'blades', w: AE.w.blades, range: 'far', run: () => this.blades() },
      { id: 'beams', w: AE.w.beams, p2: true, run: () => this.beams() },
      { id: 'judgment', w: AE.w.judgment, run: () => this.judgment() },
      { id: 'dash', w: AE.w.dash, range: 'far', run: () => this.dashSlash() },
      { id: 'halo', w: AE.w.halo, range: 'near', run: () => this.halo() },
      { id: 'summon', w: AE.w.summon, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *blades(): Gen {
    const g = this.g;
    const B = AE.blades;
    const n = this.ph(B.count);
    const p = g.player;
    const rot = rand(0, TAU);
    this.raise = 1;
    audio.play('charge');
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const bx = p.x + Math.cos(a) * B.dist;
      const by = p.y + Math.sin(a) * B.dist;
      if (!g.room!.isFree(bx, by, 6)) continue;
      // half the blades aim ahead of the player: running in a straight line no longer dodges them all
      g.addBullet(bx, by, 0, 0, Ae.blades.dmg, '#ffe9a0', B.r, { delay: B.delay * this.k + i * B.stagger, launch: B.launch, lead: i % 2 ? B.lead : 0, shape: 'blade', life: B.life });
      g.fx.burst(bx, by, 5, '#fff2c0', 120, 2, 0.4);
    }
    yield B.windup;
    this.raise = 0;
    yield B.end;
  }

  /** Beams that burn while they turn around him, then turn back: walk with them. */
  private *beams(): Gen {
    const g = this.g;
    const B = AE.beams;
    const at = (a0: number, i: number) => a0 + (i / B.arms) * TAU;
    // the first beams never start on the player
    let a0 = this.angP() + Math.PI / B.arms;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const color = '255,225,120';
    this.raise = 1;
    audio.play('charge');
    for (let i = 0; i < B.arms; i++) g.zone('line', this.x, this.y, B.length, { ang: at(a0, i), w: B.width, delay: B.warn * this.k, dmg: 0, color });
    // where they are about to turn
    const hint = Array.from({ length: 9 }, (_, i) => i / 8);
    for (let i = 0; i < B.arms; i++) {
      const pts = hint.map((u) => { const a = at(a0, i) + dir * u * 0.6; return [this.x + Math.cos(a) * 190, this.y + Math.sin(a) * 190] as const; });
      g.addTelegraph({ kind: 'path', x: this.x, y: this.y, r: 1, ang: 0, w: 3, pts, t: 0, max: B.warn * this.k, color });
    }
    yield B.warn * this.k;
    const beams: Telegraph[] = Array.from({ length: B.arms }, (_, i) => ({ kind: 'line', x: this.x, y: this.y, r: B.length, ang: at(a0, i), w: B.width, t: 0, max: B.time + 1, color, live: true, follow: this.anchor }));
    for (const t of beams) g.addTelegraph(t);
    audio.play('explode', 0.5);
    g.shake(6, 0.3);
    let spin = 0;
    try {
      yield* this.during(B.time, (dt, e) => {
        const want = dir * B.spin * (e > B.time * B.turnAt ? -1 : 1);
        const step = (B.spin / B.spinUp) * dt;
        spin += Math.max(-step, Math.min(step, want - spin));
        a0 += spin * dt;
        const p = g.player;
        beams.forEach((t, i) => {
          t.ang = at(a0, i);
          if (p.alive && zoneHits(t, p.x, p.y, p.r)) g.damagePlayer(Ae.beams.dmg, this.x, this.y, this.name);
        });
        if (Math.random() < 0.2) audio.play('burn', 0.3);
      });
    } finally {
      for (const t of beams) t.t = t.max;
      this.raise = 0;
    }
    yield B.end;
  }

  private *judgment(): Gen {
    const g = this.g;
    const room = g.room!;
    const J = AE.judgment;
    const cell = J.cell;
    const parity0 = randInt(0, 1);
    this.raise = 1;
    for (let pass = 0; pass < J.passes; pass++) {
      const parity = (parity0 + pass) % 2;
      for (let i = 0; i * cell < room.w; i++) {
        for (let j = 0; j * cell < room.h; j++) {
          if ((i + j) % 2 !== parity) continue;
          const cx = (i + 0.5) * cell;
          const cy = (j + 0.5) * cell;
          if (cx > room.w - 20 || cy > room.h - 20) continue;
          g.zone('circle', cx, cy, J.r, {
            delay: J.delay * this.k, dmg: Ae.judgment.dmg, color: '255,240,170', by: this.name,
            onBoom: () => g.fx.beam(cx, cy + 10, -Math.PI / 2, 300, 22, 'rgba(255,240,190,0.75)', 0.4),
          });
        }
      }
      audio.play('charge', 0.7);
      yield J.gap * this.k;
    }
    this.raise = 0;
    yield J.end;
  }

  /** Draws lines that cross on the player, each at another angle, then flashes along all of them, in the order they were drawn. */
  private *dashSlash(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = AE.dash;
    const n = this.ph(D.lanes);
    const show = D.show * this.k;
    const hold = D.hold * this.k;
    const web: { x0: number; y0: number; x1: number; y1: number; ang: number; len: number }[] = [];
    const pad = this.r + 8;
    const pillars = room.obstacles.map((o) => ({ x: o.x - pad, y: o.y - pad, w: o.w + pad * 2, h: o.h + pad * 2 }));
    /** how far he can go from there, short of walls and pillars */
    const reach = (x: number, y: number, ang: number, max: number) => {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const edge = Math.min(c > 0 ? (room.w - 70 - x) / c : c < 0 ? (70 - x) / c : Infinity, s > 0 ? (room.h - 70 - y) / s : s < 0 ? (80 - y) / s : Infinity);
      return Math.max(0, Math.min(edge, castRay(x, y, ang, max, pillars)));
    };
    const base = this.angP();
    let x0 = this.x;
    let y0 = this.y;
    let start = n * show + hold; // time from the first line to the dash along each
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const q = this.predict(D.lead);
      let lane = { x0, y0, x1: x0, y1: y0, ang: base, len: 0 };
      for (let k = 0; k < 10 && lane.len < D.minLen; k++) {
        const c = this.spotNear(q.x, q.y, [0, D.spread * (1 + k * 0.6)], this.r);
        // the first line leaves from him; the next ones share out the half-turn, never two neighbours in a row
        const ang = i === 0 ? angleTo(x0, y0, c.x, c.y) : base + ((i % 2) * Math.ceil(n / 2) + Math.floor(i / 2)) * (Math.PI / n) + rand(-D.jitter, D.jitter) * (1 + k);
        const back = i === 0 ? 0 : reach(c.x, c.y, ang + Math.PI, D.half);
        const fore = i === 0 ? reach(x0, y0, ang, dist(x0, y0, c.x, c.y) + D.half) : reach(c.x, c.y, ang, D.half);
        const len = back + fore;
        if (len <= lane.len) continue;
        const from = i === 0 ? { x: x0, y: y0 } : c;
        const ends = [-back, fore].map((d) => ({ x: from.x + Math.cos(ang) * d, y: from.y + Math.sin(ang) * d }));
        // starts at the end closest to where the last line leaves him
        const flip = i > 0 && dist(x0, y0, ends[1].x, ends[1].y) < dist(x0, y0, ends[0].x, ends[0].y);
        if (flip) ends.reverse();
        lane = { x0: ends[0].x, y0: ends[0].y, x1: ends[1].x, y1: ends[1].y, ang: flip ? ang + Math.PI : ang, len };
      }
      web.push(lane);
      g.zone('line', lane.x0, lane.y0, lane.len, { ang: lane.ang, w: this.r, delay: Math.max(0.05, start - i * show), dmg: 0, color: '255,220,120' });
      start += lane.len / D.speed + D.gap;
      this.face = lane.ang;
      g.fx.burst(lane.x1, lane.y1, 6, '#fff2c0', 140, 2, 0.4);
      audio.play('charge', 0.35);
      x0 = lane.x1;
      y0 = lane.y1;
      yield show;
    }
    yield hold;
    this.raise = -1;
    for (const l of web) {
      this.face = l.ang;
      let hit = false;
      const dur = l.len / D.speed;
      audio.play('dash');
      // a flash to the start of the next line
      const hop = dist(this.x, this.y, l.x0, l.y0);
      if (hop > 20) g.fx.beam(this.x, this.y - 20, angleTo(this.x, this.y, l.x0, l.y0), hop, 3, '#fff8dc', 0.2);
      g.fx.beam(l.x0, l.y0 - 20, l.ang, l.len, 10, '#ffe9a0', 0.25);
      yield* this.during(dur, (_dt, e) => {
        const u = Math.min(1, e / dur);
        this.x = l.x0 + (l.x1 - l.x0) * u;
        this.y = l.y0 + (l.y1 - l.y0) * u;
        if (!hit && this.touchPlayer(g, D.hitPad)) { hit = true; g.damagePlayer(Ae.dash.dmg, this.x, this.y, this.name); }
      });
      yield D.gap;
    }
    this.raise = 0;
    yield D.recover;
  }

  private *halo(): Gen {
    const g = this.g;
    const S = AE.halo;
    let spin = rand(0, TAU);
    let emit = 0;
    this.raise = 1;
    audio.play('charge');
    // where the arms start; the spiral then turns at a steady pace
    const arms = (n: number, a0: number) => Array.from({ length: n }, (_, k) => a0 + (k / n) * TAU);
    this.warnBurst(this.x, this.y - 40, arms(S.arms, spin), S.warn * this.k, '255,63,168');
    if (this.phase === 2) this.warnBurst(this.x, this.y - 40, arms(S.arms2, -spin * S.spin2), S.warn * this.k, '255,176,0');
    yield S.warn * this.k;
    yield* this.during(S.time, (dt) => {
      spin += dt * S.spin;
      emit -= dt;
      if (emit <= 0) {
        emit = S.every;
        for (let k = 0; k < S.arms; k++) g.addBullet(this.x, this.y - 40, spin + (k / S.arms) * TAU, S.speed, Ae.halo.dmg, '#ff3fa8', S.r);
        if (this.phase === 2) for (let k = 0; k < S.arms2; k++) g.addBullet(this.x, this.y - 40, -spin * S.spin2 + (k / S.arms2) * TAU, S.speed2, Ae.halo.dmg, '#ffb000', S.r2);
      }
    });
    this.raise = 0;
    yield S.end;
  }

}
