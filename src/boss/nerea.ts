// Nérëa — Reine des Abysses : marées, tourbillon, tentacules, bulles, plongeon, et le courant qui emporte tout
import { audio } from '../audio';
import { BOSS_AI } from '../balance';
import { TAU, angleTo, clamp, dist, rand } from '../math';
import type { BulletOpts } from '../types';
import { halfRoom } from '../zones';
import { Boss, N, pickIn, type Gen, type PatternDef } from './base';

const NE = BOSS_AI.guardians[2];
export class Nerea extends Boss {
  name = 'Nérëa';
  title = 'Reine des Abysses';
  feminine = true;
  protected shotColor = '#5affd8';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 2, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'tide', w: NE.w.tide, range: 'far', run: () => this.tide() },
      { id: 'whirl', w: NE.w.whirl, range: 'far', run: () => this.whirlpool() },
      { id: 'tentacles', w: NE.w.tentacles, range: 'far', run: () => this.tentacles() },
      { id: 'bubbles', w: NE.w.bubbles, range: 'far', run: () => this.bubbles() },
      { id: 'dive', w: NE.w.dive, run: () => this.dive() },
      { id: 'surge', w: NE.w.surge, p2: true, run: () => this.surge() },
      { id: 'summon', w: NE.w.summon, p2: true, run: () => this.summonPattern() },
    ];
  }

  /** A wall of water crossing the room, with a gap to slip through. */
  private *tide(): Gen {
    const g = this.g;
    const room = g.room!;
    const T = NE.tide;
    const waves = this.ph(T.waves);
    let horiz = Math.random() < 0.5;
    for (let w = 0; w < waves; w++) {
      const fromStart = Math.random() < 0.5;
      const span = horiz ? room.h : room.w;
      const len = horiz ? room.w : room.h;
      // the gap is never in front of the player: they have to run for it
      const pc = horiz ? g.player.y : g.player.x;
      let gapAt = rand(span * 0.15, span * 0.85);
      for (let k = 0; k < 8 && Math.abs(gapAt - pc) < T.gapAway; k++) gapAt = rand(span * 0.15, span * 0.85);
      // telegraph the edge the tide comes from
      const ex = horiz ? (fromStart ? 30 : room.w - 30) : 0;
      const ey = horiz ? 0 : (fromStart ? 30 : room.h - 30);
      g.zone('line', ex, ey, span, { ang: horiz ? Math.PI / 2 : 0, w: 22, delay: T.warn * this.k, dmg: 0, color: '80,255,210' });
      this.raise = 1;
      audio.play('splash');
      yield T.warn * this.k;
      const ang = horiz ? (fromStart ? 0 : Math.PI) : (fromStart ? Math.PI / 2 : -Math.PI / 2);
      for (let s = 24; s < span - 10; s += T.spacing) {
        if (Math.abs(s - gapAt) < T.gap / 2) continue;
        const x = horiz ? ex : s;
        const y = horiz ? s : ey;
        g.addBullet(x, y, ang, T.speed, N.tide.dmg, '#5affd8', T.r, { life: len / T.speed + 0.3, shape: 'bubble' });
      }
      this.raise = 0;
      horiz = !horiz;
      yield T.between * this.k;
    }
    yield T.end;
  }

  /** A current drags the player to one side of the arena, where the sea breaks, then to the other: walk against it. */
  private *surge(): Gen {
    const g = this.g;
    const room = g.room!;
    const p = g.player;
    const U = NE.surge;
    // first toward the farthest wall of a random axis, then back
    const horiz = Math.random() < 0.5;
    const at = horiz ? p.x : p.y;
    const span = horiz ? room.w : room.h;
    let side = at < span / 2 ? 1 : -1;
    for (let i = 0; i < U.reps; i++) {
      const T = U.time * this.k;
      const ang = (horiz ? 0 : Math.PI / 2) + (side < 0 ? Math.PI : 0);
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      // the sea breaks past a line just behind the player, and never on less than a strip along the wall
      const here = horiz ? p.x : p.y;
      const line = side > 0 ? Math.min(here + U.edge, span - U.strip) : Math.max(here - U.edge, U.strip);
      const lx = horiz ? line : p.x;
      const ly = horiz ? p.y : line;
      g.zone('poly', lx, ly, 100, {
        pts: halfRoom(room.w, room.h, lx, ly, ang), delay: T, dmg: N.surge.dmg, color: '60,220,200', by: 'le reflux de Nérëa',
        onBoom: () => { audio.play('splash', 1); g.shake(8, 0.3); },
      });
      // what the current carries: bubbles spread across it, coming from upstream
      const off = rand(-0.5, 0.5);
      for (let k = 0; k < U.drift; k++) {
        const w = (k - (U.drift - 1) / 2 + off) * U.gap;
        const up = U.from + (k % 2) * U.stagger;
        g.addBullet(p.x - c * up - s * w, p.y - s * up + c * w, ang, U.speed, N.surgeDrift.dmg, '#5affd8', U.r, { shape: 'bubble', life: T + 0.3 });
      }
      this.raise = 1;
      audio.play('wind');
      yield* this.during(T, (dt, e) => {
        // the current swells, then holds
        const pull = U.push * Math.min(1, e / U.swell) * dt;
        if (p.alive && p.dashing <= 0) g.movePlayer(c * pull, s * pull);
        for (let k = 0; k < 2; k++) if (Math.random() < 0.6) {
          const w = rand(-420, 420);
          const u = rand(-420, 260);
          g.fx.particle({ x: p.x + c * u - s * w, y: p.y + s * u + c * w, vx: c * 420, vy: s * 420, color: '#bfffee', size: 3, life: 0.5, kind: 'ember' });
        }
      });
      this.raise = 0;
      side = -side;
      yield U.between * this.k;
    }
    yield U.end;
  }

  /** Vortex: pulls the player in while two spiral arms whirl out of it. */
  private *whirlpool(): Gen {
    const g = this.g;
    const room = g.room!;
    const W = NE.whirl;
    const cx = clamp(this.x, 160, room.w - 160);
    const cy = clamp(this.y + 40, 160, room.h - 160);
    g.zone('circle', cx, cy, W.warnR, { delay: W.warn, dmg: 0, color: '80,255,210' });
    this.raise = 1;
    yield W.warn;
    const dur = this.ph(W.time);
    g.addPool(cx, cy, W.poolR, dur, N.whirlPool.dmg, '#2affc0', 'le tourbillon de Nérëa');
    audio.play('wind');
    let emit = 0;
    let rot = rand(0, TAU);
    const arms = this.ph(W.arms);
    yield* this.during(dur, (dt) => {
      const p = g.player;
      const d = dist(p.x, p.y, cx, cy);
      if (p.alive && d > 20 && p.dashing <= 0) {
        const pull = W.pull * dt;
        p.x += ((cx - p.x) / d) * pull;
        p.y += ((cy - p.y) / d) * pull;
      }
      rot += dt * W.spin;
      emit -= dt;
      if (emit <= 0) {
        emit = W.every;
        for (let k = 0; k < arms; k++) g.addBullet(cx, cy, rot + (k / arms) * TAU, W.speed, N.whirlArms.dmg, '#7affe0', W.r, { life: W.life, shape: 'bubble' });
      }
      if (Math.random() < 0.5) {
        const a = rand(0, TAU);
        g.fx.particle({ x: cx + Math.cos(a) * 110, y: cy + Math.sin(a) * 110, vx: -Math.sin(a) * 120 - Math.cos(a) * 80, vy: Math.cos(a) * 120 - Math.sin(a) * 80, color: '#bfffee', size: 2, life: 0.6, kind: 'ember' });
      }
    });
    this.raise = 0;
    yield W.end;
  }

  /** Tentacles lash across the arena through the player's position. */
  private *tentacles(): Gen {
    const g = this.g;
    const room = g.room!;
    const T = NE.tentacles;
    const n = this.ph(T.count);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      // aim at where the player will be when it lands (every other one), or where they stand
      const q = this.predict(i % 2 ? T.lead[1] * this.k : T.lead[0]);
      const a = rand(0, TAU);
      // start outside the target spot so the line passes through it
      const sx = clamp(q.x - Math.cos(a) * T.back, 10, room.w - 10);
      const sy = clamp(q.y - Math.sin(a) * T.back, 10, room.h - 10);
      const ang = angleTo(sx, sy, q.x, q.y);
      g.zone('line', sx, sy, T.length, {
        ang, w: T.width, delay: T.delay * this.k, dmg: N.tentacles.dmg, color: '80,255,200', by: 'un tentacule de Nérëa',
        onBoom: () => { audio.play('splash', 0.5); g.shake(3, 0.1); },
      });
      yield T.gap * this.k;
    }
    this.raise = 0;
    yield T.end;
  }

  /** Big bubbles that burst into rings. */
  private *bubbles(): Gen {
    const g = this.g;
    const B = NE.bubbles;
    const n = this.ph(B.count);
    this.raise = 1;
    yield B.windup;
    const base = this.lead(this.x, this.y - 50, B.speed, B.lead);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * B.spread;
      g.addBullet(this.x, this.y - 50, a, B.speed, N.bubble.dmg, '#5affd8', B.r, {
        life: pickIn(B.life), shape: 'bubble', hard: true,
        burst: { n: B.burst, speed: B.burstSpeed, dmg: N.bubbleBurst.dmg, color: '#9affe8', r: B.burstR },
      });
      audio.play('pop', 0.6);
      yield B.gap;
    }
    this.raise = 0;
    yield B.end;
  }

  /** Sinks out of sight, then erupts under the player. */
  private *dive(): Gen {
    const g = this.g;
    const D = NE.dive;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      audio.play('splash');
      g.fx.ring(this.x, this.y, 10, 120, '#5affd8', 0.5, 5);
      yield* this.during(D.sink, (dt) => { this.hidden = Math.min(1, this.hidden + dt / D.sink); });
      const p = g.player;
      const T = D.time * this.k;
      const z = g.zone('circle', p.x, p.y, D.r, { delay: T, dmg: N.dive.dmg, color: '80,255,210', by: this.name });
      const ring = Array.from({ length: D.ring }, (_, j) => (j / D.ring) * TAU + i * D.ringTwist);
      const lanes = this.warnBurst(z.x, z.y, ring, T, '122,255,224', this.r * 0.5);
      // the shadow follows the player for a moment, then locks in
      yield* this.during(T, (_dt, e) => {
        if (e < T * D.follow) { z.x += (p.x - z.x) * 0.11; z.y += (p.y - z.y) * 0.11; }
        this.x = z.x;
        this.y = z.y;
        lanes.x = z.x;
        lanes.y = z.y;
        if (Math.random() < 0.4) g.fx.particle({ x: z.x + rand(-60, 60), y: z.y + rand(-30, 30), vy: -50, color: '#bfffee', size: 2, life: 0.5, kind: 'ember' });
      });
      if (!g.room!.isFree(this.x, this.y, this.r)) { this.x = g.room!.w / 2; this.y = g.room!.h / 2; }
      this.hidden = 0;
      g.shake(10, 0.3);
      audio.play('splash', 1);
      g.fx.burst(this.x, this.y, 40, '#7affe0', 420, 4, 0.7);
      for (const a of ring) g.addBullet(this.x, this.y, a, D.ringSpeed, N.diveRing.dmg, '#7affe0', D.ringR, { shape: 'bubble' });
      yield D.recover * this.k;
    }
  }

}
