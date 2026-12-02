import { audio } from './audio';
import { BIOMES } from './data';
import { Enemy } from './enemies';
import { TAU, angleDiff, angleTo, clamp, dist, rand, randInt, weightedPick } from './math';
import type { Game } from './game';

/** A boss attack is a generator: it yields seconds to wait (0 = resume next frame, receiving dt). */
type Gen = Generator<number, void, number>;
interface PatternDef { id: string; w: number; p2?: boolean; run: () => Gen }

export abstract class Boss extends Enemy {
  kind = 'boss' as const;
  abstract title: string;
  biome: number;
  phase = 1;
  airborne = 0;
  airH = 0;
  invulnerable = 0;
  hidden = 0;
  raise = 0; // weapon wind-up pose, 0..1
  /** grammatical gender for the victory banner */
  feminine = false;
  protected g!: Game;
  private co: Gen | null = null;
  private wait = 0;
  private last = '';
  private idleT = 1.4;

  constructor(x: number, y: number, biome: number, hp: number, r: number, speed: number) {
    super(x, y, hp, r, speed, biome);
    this.biome = biome;
    this.isBoss = true;
    this.heavy = 0.92;
    this.ash = 20 + biome * 15;
    this.gold = 0;
    this.state = 'idle';
    this.spawnT = this.spawnDur = 1.2;
  }

  get untargetable() { return this.airborne > 0 || this.invulnerable > 0 || this.hidden > 0.5; }
  get visAlpha() { return 1 - this.hidden; }
  get lift() { return this.airH; }
  /** Timing multiplier: phase 2 is faster. */
  protected get k() { return (this.phase === 2 ? 0.78 : 1) * 0.84; }
  protected abstract patterns(): PatternDef[];

  protected angP() { return angleTo(this.x, this.y, this.g.player.x, this.g.player.y); }
  protected distP() { return dist(this.x, this.y, this.g.player.x, this.g.player.y); }
  protected stepTo(tx: number, ty: number, speed: number, dt: number) { this.moveToward(tx, ty, speed, dt); }

  protected *during(t: number, fn: (dt: number, elapsed: number) => void): Gen {
    let e = 0;
    while (e < t) {
      const dt: number = yield 0;
      e += dt;
      fn(dt, e);
    }
  }

  protected summon(n: number) {
    const g = this.g;
    const kinds = BIOMES[this.biome].summons;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      let x = this.x + Math.cos(a) * 150;
      let y = this.y + Math.sin(a) * 150;
      if (!g.room!.isFree(x, y, 20)) { x = rand(100, g.room!.w - 100); y = rand(140, g.room!.h - 140); }
      if (!g.room!.isFree(x, y, 20)) continue;
      g.spawnEnemy(kinds[i % kinds.length], x, y, true);
    }
  }

  protected *summonPattern(): Gen {
    audio.play('spawn');
    this.g.fx.ring(this.x, this.y, 10, 140, '#d070ff', 0.8, 6);
    this.raise = 1;
    yield 0.6;
    this.summon(this.phase === 2 ? 3 : 2);
    this.raise = 0;
    yield 0.6;
  }

  private *roar(): Gen {
    const g = this.g;
    this.invulnerable = 1.6;
    audio.play('roar');
    g.shake(12, 0.8);
    g.fx.ring(this.x, this.y, 20, 420, '#ff4a4a', 0.8, 10);
    g.fx.text(this.x, this.y - 110, 'FUREUR !', '#ff5050', 30, 1.4);
    yield* this.during(1.3, () => { if (Math.random() < 0.5) g.fx.burst(this.x, this.y - 40, 2, '#ff5050', 300, 3, 0.5); });
    this.summon(2);
    yield 0.3;
  }

  think(dt: number, g: Game) {
    this.g = g;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    if (this.phase === 1 && this.hp < this.maxHp * 0.5) {
      this.phase = 2;
      this.airborne = 0;
      this.airH = 0;
      this.hidden = 0;
      this.raise = 0;
      this.co = this.roar();
      this.wait = 0;
    }
    if (this.co) { this.runCo(dt); return; }
    // idle: drift to a comfortable distance and face the player
    this.face = this.angP();
    const d = this.distP();
    const p = g.player;
    if (d > 240) this.stepTo(p.x, p.y, this.speed, dt);
    else if (d < 150) this.stepTo(this.x - Math.cos(this.face) * 100, this.y - Math.sin(this.face) * 100, this.speed * 0.6, dt);
    this.idleT -= dt;
    if (this.idleT <= 0) {
      let opts = this.patterns().filter((p) => (!p.p2 || this.phase === 2) && p.id !== this.last);
      if (g.enemies.length > 5) opts = opts.filter((p) => p.id !== 'summon');
      const def = weightedPick(opts.map((o) => ({ item: o, w: o.w })));
      this.last = def.id;
      this.co = def.run();
      this.wait = 0;
    }
  }

  private runCo(dt: number) {
    this.wait -= dt;
    let guard = 0;
    while (this.co && this.wait <= 0 && guard++ < 30) {
      const r = this.co.next(dt);
      if (r.done) {
        this.co = null;
        this.airborne = 0;
        this.airH = 0;
        this.hidden = 0;
        this.raise = 0;
        this.idleT = (this.phase === 2 ? rand(0.5, 0.85) : rand(0.9, 1.3)) * 0.84;
        break;
      }
      if (r.value <= 0) { this.wait = 0; break; }
      this.wait += r.value;
    }
  }

}

// ======================================================================
// Morthra — Gardienne des Cryptes : faux, téléportation, âmes, tombes
// ======================================================================
class Morthra extends Boss {
  name = 'Morthra';
  title = 'Gardienne des Cryptes';
  feminine = true;
  constructor(x: number, y: number, s: number) { super(x, y, 0, Math.round(5175 * s), 40, 120); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'reap', w: 3, run: () => this.reap() },
      { id: 'blink', w: 2, run: () => this.blink() },
      { id: 'souls', w: 2, run: () => this.souls() },
      { id: 'graves', w: 2, run: () => this.graves() },
      { id: 'summon', w: 1, run: () => this.summonPattern() },
      { id: 'nova', w: 2, p2: true, run: () => this.nova() },
    ];
  }

  private *reap(): Gen {
    const g = this.g;
    const reps = this.phase === 2 ? 2 : 1;
    for (let i = 0; i < reps; i++) {
      yield* this.during(0.45 * this.k, (dt) => {
        this.face = this.angP();
        if (this.distP() > 130) this.stepTo(g.player.x, g.player.y, 340, dt);
      });
      this.face = this.angP();
      const d = 0.65 * this.k;
      this.raise = 1;
      g.zone('cone', this.x, this.y, 250, { ang: this.face, w: 1.2, delay: d, dmg: 14, color: '190,90,255', follow: this, by: this.name, onBoom: () => { audio.play('swingHeavy'); g.shake(6, 0.15); } });
      yield d;
      this.raise = -1;
      yield 0.35 * this.k;
      this.raise = 0;
    }
  }

  private *blink(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      audio.play('doom', 0.5);
      yield* this.during(0.3, (dt) => { this.hidden = Math.min(1, this.hidden + dt / 0.3); });
      const p = g.player;
      for (let k = 0; k < 14; k++) {
        const a = p.facing + Math.PI + (k ? rand(-1.6, 1.6) : 0);
        const tx = p.x + Math.cos(a) * 140;
        const ty = p.y + Math.sin(a) * 140;
        if (g.room!.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
      }
      g.fx.burst(this.x, this.y - 40, 24, '#b56cff', 260, 3, 0.5);
      this.face = this.angP();
      this.raise = 1;
      const d = 0.55 * this.k;
      g.zone('cone', this.x, this.y, 215, { ang: this.face, w: 1.0, delay: d, dmg: 12, color: '190,90,255', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy') });
      yield* this.during(0.22, (dt) => { this.hidden = Math.max(0, this.hidden - dt / 0.22); });
      this.hidden = 0;
      yield Math.max(0.05, d - 0.22);
      this.raise = -1;
      yield 0.3 * this.k;
      this.raise = 0;
    }
  }

  private *souls(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 8 : 5;
    const base = this.angP();
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.38;
      g.addBullet(this.x, this.y - 60, a, 165, 11, '#c58cff', 11, { turn: 1.7, life: 5, shape: 'skull' });
      audio.play('shoot');
      yield 0.1;
    }
    this.raise = 0;
    yield 0.8;
  }

  private *graves(): Gen {
    const g = this.g;
    const boom = (x: number, y: number) => () => {
      g.fx.burst(x, y, 12, '#efe6d0', 260, 3, 0.5, 'shard', false);
      for (let i = 0; i < 4; i++) g.fx.particle({ x: x + rand(-25, 25), y, vy: -220, color: '#e8dcc4', size: 4, life: 0.4, kind: 'shard', glow: false });
    };
    if (this.phase === 2) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const x = this.x + Math.cos(a) * 200;
        const y = this.y + Math.sin(a) * 200;
        g.zone('circle', x, y, 66, { delay: 0.9, dmg: 12, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      }
    }
    this.raise = 1;
    const count = this.phase === 2 ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const p = g.player;
      const x = p.x + p.vx * 0.2;
      const y = p.y + p.vy * 0.2;
      g.zone('circle', x, y, 68, { delay: 0.75, dmg: 12, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      yield 0.3 * this.k;
    }
    this.raise = 0;
    yield 0.8;
  }

  private *nova(): Gen {
    const g = this.g;
    for (let b = 0; b < 3; b++) {
      const n = 20;
      for (let i = 0; i < n; i++) g.addBullet(this.x, this.y - 40, (i / n) * TAU + b * 0.16, 210, 10, '#c070ff', 9);
      g.fx.ring(this.x, this.y - 40, 20, 90, '#c070ff', 0.3, 6);
      audio.play('shoot');
      yield 0.5;
    }
    yield 0.4;
  }

}

// ======================================================================
// Vulkar — Colosse de Braise : bonds, pluie de météores, vagues de lave, souffle
// ======================================================================
class Vulkar extends Boss {
  name = 'Vulkar';
  title = 'Colosse de Braise';
  constructor(x: number, y: number, s: number) { super(x, y, 1, Math.round(8280 * s), 48, 95); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'leap', w: 3, run: () => this.leap() },
      { id: 'meteors', w: 2, run: () => this.meteors() },
      { id: 'wave', w: 2, run: () => this.lavaWave() },
      { id: 'breath', w: 2, run: () => this.breath() },
      { id: 'quake', w: 2, run: () => this.quake() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *leap(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = g.player;
      const tx = p.x;
      const ty = p.y;
      const sx = this.x;
      const sy = this.y;
      const T = 0.95 * this.k;
      g.zone('circle', tx, ty, 160, { delay: T, dmg: 22, color: '255,60,20', by: this.name });
      audio.play('swingHeavy');
      this.raise = 1;
      yield* this.during(T, (_dt, e) => {
        const t = Math.min(1, e / T);
        this.x = sx + (tx - sx) * t;
        this.y = sy + (ty - sy) * t;
        this.airborne = 1;
        this.airH = Math.sin(t * Math.PI) * 170;
      });
      this.airborne = 0;
      this.airH = 0;
      this.raise = 0;
      g.fx.burst(this.x, this.y, 40, '#b09070', 400, 7, 0.7, 'smoke', false);
      g.shake(14, 0.35);
      audio.play('slam');
      const nb = 14;
      for (let j = 0; j < nb; j++) g.addBullet(this.x, this.y, (j / nb) * TAU, 250, 10, '#ff8030', 9, { shape: 'fire' });
      g.addPool(this.x, this.y, 110, 3.5, 6, '#ff5a10');
      yield 0.65 * this.k;
    }
  }

  private *meteors(): Gen {
    const g = this.g;
    const room = g.room!;
    audio.play('roar', 0.5);
    this.raise = 1;
    const n = this.phase === 2 ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const p = g.player;
      const off = i === 0 ? 0 : rand(50, 290);
      const a = rand(0, TAU);
      const tx = clamp(p.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(p.y + Math.sin(a) * off, 40, room.h - 40);
      const d = rand(0.95, 1.3);
      g.lob(tx + 200, ty - 760, tx, ty, d, '#ff7a2a', 0, 15);
      g.zone('circle', tx, ty, 78, { delay: d, dmg: 14, color: '255,110,30', by: this.name, onBoom: () => g.addPool(tx, ty, 50, 2, 5, '#ff6a1a') });
      yield 0.13 * this.k;
    }
    this.raise = 0;
    yield 1.0;
  }

  private *lavaWave(): Gen {
    const g = this.g;
    const waves = this.phase === 2 ? 3 : 2;
    for (let w = 0; w < waves; w++) {
      this.raise = 1;
      yield 0.35;
      this.raise = -1;
      const gap = rand(0, TAU);
      const n = 46;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU;
        if (Math.abs(angleDiff(a, gap)) < 0.42) continue;
        g.addBullet(this.x, this.y, a, 185, 12, '#ff6a1a', 10, { shape: 'fire' });
      }
      g.fx.ring(this.x, this.y, 20, 140, '#ffb070', 0.4, 10);
      g.shake(7, 0.2);
      audio.play('slam');
      yield 0.85 * this.k;
    }
    this.raise = 0;
    yield 0.5;
  }

  private *breath(): Gen {
    const g = this.g;
    this.face = this.angP();
    g.zone('cone', this.x, this.y, 400, { ang: this.face, w: 0.55, delay: 0.65 * this.k, dmg: 0, color: '255,150,40', follow: this });
    yield 0.65 * this.k;
    let emit = 0;
    yield* this.during(1.9, (dt) => {
      this.face += clamp(angleDiff(this.face, this.angP()), -0.9 * dt, 0.9 * dt);
      emit -= dt;
      if (emit <= 0) {
        emit = 0.045;
        const a = this.face + rand(-0.17, 0.17);
        g.addBullet(this.x + Math.cos(this.face) * 40, this.y - 20 + Math.sin(this.face) * 30, a, rand(380, 460), 9, '#ffa030', 9, { life: 0.95, shape: 'fire' });
      }
      if (Math.random() < 0.15) audio.play('burn', 0.5);
    });
    yield 0.45;
  }

  private *quake(): Gen {
    const g = this.g;
    const sets = this.phase === 2 ? 3 : 2;
    const base = rand(0, TAU);
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      for (let i = 0; i < 6; i++) {
        const a = base + (i * TAU) / 6 + (s * TAU) / 12;
        g.zone('line', this.x, this.y, 820, { ang: a, w: 30, delay: 0.85 * this.k, dmg: 14, color: '255,90,30', by: this.name });
      }
      audio.play('slam', 0.6);
      g.shake(5, 0.15);
      yield 0.6 * this.k;
      this.raise = 0;
    }
    yield 0.7;
  }

}

// ======================================================================
// Nérëa — Reine des Abysses : marées, tourbillon, tentacules, bulles, plongeon
// ======================================================================
class Nerea extends Boss {
  name = 'Nérëa';
  title = 'Reine des Abysses';
  feminine = true;
  constructor(x: number, y: number, s: number) { super(x, y, 2, Math.round(9600 * s), 40, 115); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'tide', w: 3, run: () => this.tide() },
      { id: 'whirl', w: 2, run: () => this.whirlpool() },
      { id: 'tentacles', w: 2, run: () => this.tentacles() },
      { id: 'bubbles', w: 2, run: () => this.bubbles() },
      { id: 'dive', w: 2, run: () => this.dive() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  /** A wall of water crossing the room, with a gap to slip through. */
  private *tide(): Gen {
    const g = this.g;
    const room = g.room!;
    const waves = this.phase === 2 ? 2 : 1;
    let horiz = Math.random() < 0.5;
    for (let w = 0; w < waves; w++) {
      const fromStart = Math.random() < 0.5;
      const span = horiz ? room.h : room.w;
      const len = horiz ? room.w : room.h;
      const gapAt = rand(span * 0.2, span * 0.8);
      const gap = 150;
      // telegraph the edge the tide comes from
      const ex = horiz ? (fromStart ? 30 : room.w - 30) : 0;
      const ey = horiz ? 0 : (fromStart ? 30 : room.h - 30);
      g.zone('line', ex, ey, span, { ang: horiz ? Math.PI / 2 : 0, w: 22, delay: 0.75 * this.k, dmg: 0, color: '80,255,210' });
      this.raise = 1;
      audio.play('splash');
      yield 0.75 * this.k;
      const ang = horiz ? (fromStart ? 0 : Math.PI) : (fromStart ? Math.PI / 2 : -Math.PI / 2);
      const sp = 235;
      for (let s = 24; s < span - 10; s += 44) {
        if (Math.abs(s - gapAt) < gap / 2) continue;
        const x = horiz ? ex : s;
        const y = horiz ? s : ey;
        g.addBullet(x, y, ang, sp, 12, '#5affd8', 11, { life: len / sp + 0.3, shape: 'bubble' });
      }
      this.raise = 0;
      horiz = !horiz;
      yield 1.1 * this.k;
    }
    yield 0.5;
  }

  /** Vortex: pulls the player in while two spiral arms whirl out of it. */
  private *whirlpool(): Gen {
    const g = this.g;
    const room = g.room!;
    const cx = clamp(this.x, 160, room.w - 160);
    const cy = clamp(this.y + 40, 160, room.h - 160);
    g.zone('circle', cx, cy, 90, { delay: 0.7, dmg: 0, color: '80,255,210' });
    this.raise = 1;
    yield 0.7;
    const dur = this.phase === 2 ? 3.2 : 2.6;
    g.addPool(cx, cy, 80, dur, 8, '#2affc0', 'le tourbillon de Nérëa');
    audio.play('wind');
    let emit = 0;
    let rot = rand(0, TAU);
    const arms = this.phase === 2 ? 3 : 2;
    yield* this.during(dur, (dt) => {
      const p = g.player;
      const d = dist(p.x, p.y, cx, cy);
      if (p.alive && d > 20 && p.dashing <= 0) {
        const pull = 62 * dt;
        p.x += ((cx - p.x) / d) * pull;
        p.y += ((cy - p.y) / d) * pull;
      }
      rot += dt * 1.6;
      emit -= dt;
      if (emit <= 0) {
        emit = 0.16;
        for (let k = 0; k < arms; k++) g.addBullet(cx, cy, rot + (k / arms) * TAU, 190, 10, '#7affe0', 8, { life: 3, shape: 'bubble' });
      }
      if (Math.random() < 0.5) {
        const a = rand(0, TAU);
        g.fx.particle({ x: cx + Math.cos(a) * 110, y: cy + Math.sin(a) * 110, vx: -Math.sin(a) * 120 - Math.cos(a) * 80, vy: Math.cos(a) * 120 - Math.sin(a) * 80, color: '#bfffee', size: 2, life: 0.6, kind: 'ember' });
      }
    });
    this.raise = 0;
    yield 0.6;
  }

  /** Tentacles lash across the arena through the player's position. */
  private *tentacles(): Gen {
    const g = this.g;
    const room = g.room!;
    const n = this.phase === 2 ? 7 : 5;
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const p = g.player;
      const a = rand(0, TAU);
      // start outside the player's spot so the line passes through it
      const sx = clamp(p.x - Math.cos(a) * 420, 10, room.w - 10);
      const sy = clamp(p.y - Math.sin(a) * 420, 10, room.h - 10);
      const ang = angleTo(sx, sy, p.x + p.vx * 0.25, p.y + p.vy * 0.25);
      g.zone('line', sx, sy, 860, {
        ang, w: 26, delay: 0.85 * this.k, dmg: 14, color: '80,255,200', by: 'un tentacule de Nérëa',
        onBoom: () => { audio.play('splash', 0.5); g.shake(3, 0.1); },
      });
      yield 0.3 * this.k;
    }
    this.raise = 0;
    yield 0.9;
  }

  /** Big bubbles that burst into rings. */
  private *bubbles(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 5 : 3;
    this.raise = 1;
    yield 0.4;
    const base = this.angP();
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.42;
      g.addBullet(this.x, this.y - 50, a, 165, 14, '#5affd8', 18, {
        life: rand(1.3, 1.9), shape: 'bubble', hard: true,
        burst: { n: 10, speed: 190, dmg: 9, color: '#9affe8', r: 7 },
      });
      audio.play('pop', 0.6);
      yield 0.18;
    }
    this.raise = 0;
    yield 1.1;
  }

  /** Sinks out of sight, then erupts under the player. */
  private *dive(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      audio.play('splash');
      g.fx.ring(this.x, this.y, 10, 120, '#5affd8', 0.5, 5);
      yield* this.during(0.4, (dt) => { this.hidden = Math.min(1, this.hidden + dt / 0.4); });
      const p = g.player;
      const T = 1.05 * this.k;
      const z = g.zone('circle', p.x, p.y, 120, { delay: T, dmg: 18, color: '80,255,210', by: this.name });
      // the shadow follows the player for a moment, then locks in
      yield* this.during(T, (_dt, e) => {
        if (e < T * 0.55) { z.x += (p.x - z.x) * 0.08; z.y += (p.y - z.y) * 0.08; }
        this.x = z.x;
        this.y = z.y;
        if (Math.random() < 0.4) g.fx.particle({ x: z.x + rand(-60, 60), y: z.y + rand(-30, 30), vy: -50, color: '#bfffee', size: 2, life: 0.5, kind: 'ember' });
      });
      if (!g.room!.isFree(this.x, this.y, this.r)) { this.x = g.room!.w / 2; this.y = g.room!.h / 2; }
      this.hidden = 0;
      g.shake(10, 0.3);
      audio.play('splash', 1);
      g.fx.burst(this.x, this.y, 40, '#7affe0', 420, 4, 0.7);
      const nb = 14;
      for (let j = 0; j < nb; j++) g.addBullet(this.x, this.y, (j / nb) * TAU + i * 0.2, 230, 10, '#7affe0', 8, { shape: 'bubble' });
      yield 0.7 * this.k;
    }
  }

}

// ======================================================================
// Hrimgar — Roi de l'Hiver Éternel : pluie de stalactites, souffle, prison, pics, avalanche
// ======================================================================
class Hrimgar extends Boss {
  name = 'Hrimgar';
  title = 'Roi de l’Hiver Éternel';
  constructor(x: number, y: number, s: number) { super(x, y, 3, Math.round(10900 * s), 46, 100); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'icicles', w: 3, run: () => this.icicles() },
      { id: 'breath', w: 2, run: () => this.breath() },
      { id: 'prison', w: 2, run: () => this.prison() },
      { id: 'spikes', w: 2, run: () => this.spikes() },
      { id: 'avalanche', w: 2, p2: true, run: () => this.avalanche() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *icicles(): Gen {
    const g = this.g;
    const room = g.room!;
    this.raise = 1;
    audio.play('freeze');
    const n = this.phase === 2 ? 15 : 10;
    for (let i = 0; i < n; i++) {
      const p = g.player;
      const off = i === 0 ? 0 : rand(40, 260);
      const a = rand(0, TAU);
      const tx = clamp(p.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(p.y + Math.sin(a) * off, 40, room.h - 40);
      const d = rand(0.9, 1.2);
      g.lob(tx, ty - 700, tx, ty, d, '#dff4ff', 0, 12);
      g.zone('circle', tx, ty, 62, {
        delay: d, dmg: 13, color: '170,220,255', by: 'une stalactite',
        onBoom: () => { g.fx.burst(tx, ty, 10, '#e8f6ff', 240, 3, 0.4, 'shard'); audio.play('shatter', 0.3); },
      });
      yield 0.12 * this.k;
    }
    this.raise = 0;
    yield 0.9;
  }

  /** A sweeping arc of frost shards (it does not track: read the sweep). */
  private *breath(): Gen {
    const g = this.g;
    this.face = this.angP();
    const dir = Math.random() < 0.5 ? 1 : -1;
    const from = this.face - dir * 0.95;
    const to = this.face + dir * 0.95;
    g.zone('cone', this.x, this.y, 380, { ang: this.face, w: 1.0, delay: 0.7 * this.k, dmg: 0, color: '170,220,255', follow: this });
    yield 0.7 * this.k;
    let emit = 0;
    const T = 1.7;
    audio.play('wind');
    yield* this.during(T, (dt, e) => {
      this.face = from + (to - from) * Math.min(1, e / T);
      emit -= dt;
      if (emit <= 0) {
        emit = 0.04;
        const a = this.face + rand(-0.1, 0.1);
        g.addBullet(this.x + Math.cos(this.face) * 44, this.y - 30 + Math.sin(this.face) * 30, a, rand(360, 430), 10, '#cfeeff', 8, { life: 1.0, shape: 'shard' });
      }
    });
    yield 0.5;
  }

  /** Walls of ice close around the player, then the inside shatters. */
  private *prison(): Gen {
    const g = this.g;
    const p = g.player;
    const cx = p.x;
    const cy = p.y;
    const h = 125;
    this.raise = 1;
    audio.play('freeze');
    const T = 1.0 * this.k;
    const sides: [number, number, number][] = [[cx - h, cy - h, 0], [cx + h, cy - h, Math.PI / 2], [cx + h, cy + h, Math.PI], [cx - h, cy + h, -Math.PI / 2]];
    for (const [sx, sy, a] of sides) g.zone('line', sx, sy, h * 2, { ang: a, w: 18, delay: T, dmg: 14, color: '170,220,255', by: 'un mur de glace' });
    g.zone('circle', cx, cy, h * 0.95, {
      delay: T + 0.45, dmg: 17, color: '200,235,255', by: this.name,
      onBoom: () => { audio.play('shatter'); g.fx.burst(cx, cy, 30, '#e8f6ff', 360, 4, 0.6, 'shard'); g.shake(6, 0.2); },
    });
    yield T + 0.45;
    if (this.phase === 2) {
      const n = 10;
      for (let i = 0; i < n; i++) g.addBullet(cx, cy, (i / n) * TAU, 210, 9, '#cfeeff', 8, { shape: 'shard' });
    }
    this.raise = 0;
    yield 0.6;
  }

  /** Lines of ice spikes march outward from the king. */
  private *spikes(): Gen {
    const g = this.g;
    const dirs = this.phase === 2 ? 8 : 6;
    const sets = this.phase === 2 ? 2 : 1;
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      g.shake(5, 0.2);
      audio.play('slam', 0.6);
      const base = this.angP() + s * (Math.PI / dirs);
      for (let i = 0; i < dirs; i++) {
        const a = base + (i / dirs) * TAU;
        for (let k = 1; k <= 8; k++) {
          const x = this.x + Math.cos(a) * k * 78;
          const y = this.y + Math.sin(a) * k * 78;
          if (!g.room!.isFree(x, y, 4)) break;
          g.zone('circle', x, y, 42, {
            delay: 0.55 + k * 0.1, dmg: 13, color: '170,220,255', by: 'un pic de glace',
            onBoom: () => { for (let j = 0; j < 3; j++) g.fx.particle({ x: x + rand(-14, 14), y, vy: -200, color: '#e8f6ff', size: 4, life: 0.35, kind: 'shard' }); },
          });
        }
      }
      yield 0.55 + 0.9;
      this.raise = 0;
    }
    yield 0.6;
  }

  /** Huge snowballs roll down the arena and shatter against the walls. */
  private *avalanche(): Gen {
    const g = this.g;
    const room = g.room!;
    this.raise = 1;
    audio.play('roar', 0.5);
    g.shake(8, 0.6);
    yield 0.5;
    const n = 6;
    const lanes = Array.from({ length: n }, (_, i) => (i + 0.5) / n).sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      const x = 60 + lanes[i] * (room.w - 120);
      g.zone('line', x, 20, room.h - 40, { ang: Math.PI / 2, w: 26, delay: 0.55, dmg: 0, color: '200,235,255' });
      yield 0.25;
      const life = (room.h - 40) / 260;
      g.addBullet(x, 10, Math.PI / 2 + rand(-0.06, 0.06), 260, 18, '#f4faff', 22, {
        life, shape: 'orb', hard: true, burst: { n: 7, speed: 230, dmg: 9, color: '#cfeeff', r: 7 },
      });
    }
    this.raise = 0;
    yield 1.2;
  }

}

// ======================================================================
// Aethon — le Souverain Déchu : lames spectrales, rayons, jugement, ruées
// ======================================================================
class Aethon extends Boss {
  name = 'Aethon';
  title = 'le Souverain Déchu';
  constructor(x: number, y: number, s: number) { super(x, y, 4, Math.round(12650 * s), 42, 125); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'blades', w: 3, run: () => this.blades() },
      { id: 'beams', w: 2, run: () => this.beams() },
      { id: 'judgment', w: 2, run: () => this.judgment() },
      { id: 'dash', w: 2, run: () => this.dashSlash() },
      { id: 'halo', w: 2, run: () => this.halo() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *blades(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 12 : 8;
    const p = g.player;
    const R = 270;
    const rot = rand(0, TAU);
    this.raise = 1;
    audio.play('charge');
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const bx = p.x + Math.cos(a) * R;
      const by = p.y + Math.sin(a) * R;
      if (!g.room!.isFree(bx, by, 6)) continue;
      g.addBullet(bx, by, 0, 0, 12, '#ffe9a0', 9, { delay: 0.9 * this.k + i * 0.06, launch: 650, shape: 'blade', life: 4 });
      g.fx.burst(bx, by, 5, '#fff2c0', 120, 2, 0.4);
    }
    yield 0.4;
    this.raise = 0;
    yield 1.3;
  }

  private *beams(): Gen {
    const g = this.g;
    const lines = this.phase === 2 ? 6 : 4;
    const reps = this.phase === 2 ? 4 : 3;
    let base = this.angP();
    this.raise = 1;
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < lines; i++) {
        g.zone('line', this.x, this.y, 1150, { ang: base + (i * TAU) / lines, w: 26, delay: 0.75 * this.k, dmg: 15, color: '255,225,120', by: this.name });
      }
      base += TAU / lines / 2;
      audio.play('charge', 0.5);
      yield 0.5 * this.k;
    }
    this.raise = 0;
    yield 0.7;
  }

  private *judgment(): Gen {
    const g = this.g;
    const room = g.room!;
    const cell = 180;
    const parity0 = randInt(0, 1);
    this.raise = 1;
    for (let pass = 0; pass < 2; pass++) {
      const parity = parity0 ^ pass;
      for (let i = 0; i * cell < room.w; i++) {
        for (let j = 0; j * cell < room.h; j++) {
          if ((i + j) % 2 !== parity) continue;
          const cx = (i + 0.5) * cell;
          const cy = (j + 0.5) * cell;
          if (cx > room.w - 20 || cy > room.h - 20) continue;
          g.zone('circle', cx, cy, 82, {
            delay: 1.1 * this.k, dmg: 16, color: '255,240,170', by: this.name,
            onBoom: () => g.fx.beam(cx, cy + 10, -Math.PI / 2, 300, 22, 'rgba(255,240,190,0.75)', 0.4),
          });
        }
      }
      audio.play('charge', 0.7);
      yield 1.0 * this.k;
    }
    this.raise = 0;
    yield 0.6;
  }

  private *dashSlash(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      this.face = this.angP();
      this.raise = 1;
      g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 640, ang: this.face, w: this.r, t: 0, max: 0.5 * this.k, color: '255,220,120', follow: this });
      yield 0.5 * this.k;
      this.raise = -1;
      const dx = Math.cos(this.face);
      const dy = Math.sin(this.face);
      let hit = false;
      let stopped = false;
      this.hitWall = false;
      audio.play('dash');
      yield* this.during(0.36, (dt) => {
        if (stopped || this.hitWall) { stopped = true; return; }
        this.x += dx * 1500 * dt;
        this.y += dy * 1500 * dt;
        g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 40 + rand(-20, 20), color: '#fff2c0', size: 3, life: 0.35 });
        if (!hit && this.touchPlayer(g, 8)) { hit = true; g.damagePlayer(16, this.x, this.y, this.name); }
      });
      this.raise = 0;
      yield 0.25 * this.k;
    }
    yield 0.4;
  }

  private *halo(): Gen {
    const g = this.g;
    let spin = rand(0, TAU);
    let emit = 0;
    this.raise = 1;
    audio.play('charge');
    yield* this.during(2.6, (dt) => {
      spin += dt * 2.0;
      emit -= dt;
      if (emit <= 0) {
        emit = 0.09;
        for (let k = 0; k < 4; k++) g.addBullet(this.x, this.y - 40, spin + (k / 4) * TAU, 225, 12, '#ff3fa8', 8);
        if (this.phase === 2) for (let k = 0; k < 3; k++) g.addBullet(this.x, this.y - 40, -spin * 1.3 + (k / 3) * TAU, 175, 12, '#ffb000', 7);
      }
    });
    this.raise = 0;
    yield 0.5;
  }

}

export function createBoss(biome: number, x: number, y: number, hpScale: number): Boss {
  if (biome === 0) return new Morthra(x, y, hpScale);
  if (biome === 1) return new Vulkar(x, y, hpScale);
  if (biome === 2) return new Nerea(x, y, hpScale);
  if (biome === 3) return new Hrimgar(x, y, hpScale);
  return new Aethon(x, y, hpScale);
}
