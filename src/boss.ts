import { audio } from './audio';
import { BOSS, BOSS_ATK } from './balance';
import { BIOMES } from './data';
import type { Element } from './boons';
import { Enemy } from './enemies';
import { TAU, angleDiff, angleTo, clamp, dist, rand, randInt, weightedPick } from './math';
import type { Game } from './game';
import type { BulletOpts } from './types';

/** A boss attack is a generator: it yields seconds to wait (0 = resume next frame, receiving dt). */
type Gen = Generator<number, void, number>;
/**
 * range: 'far' patterns are favoured against a player who keeps away (projectiles, gap closers),
 * 'near' ones against a player in melee range.
 */
interface PatternDef { id: string; w: number; p2?: boolean; range?: 'near' | 'far'; run: () => Gen }

/** Every boss shrugs off this share of elemental damage (boon procs and bonuses). */
const BOSS_ELEM_RESIST = BOSS.elemResist;
/** Beyond this distance the player counts as kiting. */
const FAR = 360;
const NEAR = 210;
/** Attack damage of each guardian (balance.ts). */
const [A, V, N, H, Ae] = BOSS_ATK;

export abstract class Boss extends Enemy {
  kind = 'boss' as const;
  abstract title: string;
  biome: number;
  phase = 1;
  /** phase 2 starts under this share of HP (Gardiens Implacables raises it) */
  phase2At: number = BOSS.phase2;
  airborne = 0;
  airH = 0;
  invulnerable = 0;
  hidden = 0;
  raise = 0; // weapon wind-up pose, 0..1
  /** grammatical gender for the victory banner */
  feminine = false;
  /** elemental resistances, 0..1 */
  resist: Record<Element, number> = { fire: BOSS_ELEM_RESIST, ice: BOSS_ELEM_RESIST, lightning: BOSS_ELEM_RESIST, wind: BOSS_ELEM_RESIST, shadow: BOSS_ELEM_RESIST };
  /** colour of the quick aimed volley fired at a kiting player */
  protected shotColor = '#ffffff';
  protected shotShape: BulletOpts['shape'] = 'orb';
  protected g!: Game;
  private co: Gen | null = null;
  private wait = 0;
  private last = '';
  private idleT = 1.4;
  private snapT = 1.5;

  constructor(x: number, y: number, biome: number, hp: number, r: number, speed: number) {
    super(x, y, hp, r, speed, biome);
    this.biome = biome;
    this.isBoss = true;
    this.heavy = 0.92;
    this.ash = BOSS.ash + biome * BOSS.ashPerBiome;
    this.gold = 0;
    this.state = 'idle';
    this.spawnT = this.spawnDur = 1.2;
  }

  get untargetable() { return this.airborne > 0 || this.invulnerable > 0 || this.hidden > 0.5; }
  get visAlpha() { return 1 - this.hidden; }
  get lift() { return this.airH; }
  /** Timing multiplier: phase 2 is faster. */
  protected get k() { return (this.phase === 2 ? BOSS.phase2Speed : 1) * 0.84; }
  protected abstract patterns(): PatternDef[];

  resistTo(el: Element) { return this.resist[el]; }

  protected angP() { return angleTo(this.x, this.y, this.g.player.x, this.g.player.y); }
  protected distP() { return dist(this.x, this.y, this.g.player.x, this.g.player.y); }

  /** Where the player will be in `t` seconds if they keep their course (dashes ignored). */
  protected predict(t: number) {
    const p = this.g.player;
    const room = this.g.room!;
    const vx = p.dashing > 0 ? 0 : clamp(p.vx, -360, 360);
    const vy = p.dashing > 0 ? 0 : clamp(p.vy, -360, 360);
    return { x: clamp(p.x + vx * t, 40, room.w - 40), y: clamp(p.y + vy * t, 40, room.h - 40) };
  }

  /** Angle from (ox, oy) to intercept the player with a projectile of this speed; k < 1 leads less. */
  protected lead(ox: number, oy: number, speed: number, k = 0.85) {
    const p = this.g.player;
    const q = this.predict((dist(ox, oy, p.x, p.y) / speed) * k);
    return angleTo(ox, oy, q.x, q.y);
  }

  /** Quick aimed volley that punishes a player staying out of reach. */
  private snapShot() {
    const g = this.g;
    const n = this.phase === 2 ? 5 : 3;
    const sp = 330;
    const oy = this.y - 40;
    const base = this.lead(this.x, oy, sp, 0.9);
    this.face = base;
    for (let i = 0; i < n; i++) g.addBullet(this.x, oy, base + (i - (n - 1) / 2) * 0.17, sp, 8, this.shotColor, 8, { shape: this.shotShape, life: 3.5 });
    g.fx.ring(this.x, oy, 6, 50, this.shotColor, 0.25, 4);
    audio.play('shoot', 0.7);
  }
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
    if (this.phase === 1 && this.hp < this.maxHp * this.phase2At) {
      this.phase = 2;
      this.airborne = 0;
      this.airH = 0;
      this.hidden = 0;
      this.raise = 0;
      this.co = this.roar();
      this.wait = 0;
    }
    this.snapT -= dt;
    if (this.co) { this.runCo(dt); return; }
    // idle: drift to a comfortable distance and face the player
    this.face = this.angP();
    const d = this.distP();
    const p = g.player;
    if (d > 240) this.stepTo(p.x, p.y, this.speed * (d > FAR ? 1.35 : 1), dt);
    else if (d < 150) this.stepTo(this.x - Math.cos(this.face) * 100, this.y - Math.sin(this.face) * 100, this.speed * 0.6, dt);
    // a kiting player gets less breathing room and a quick aimed volley
    this.idleT -= dt * (d > FAR ? 1.6 : 1);
    if (d > FAR && this.snapT <= 0 && this.idleT > 0.25 && this.spawnT <= 0) {
      this.snapShot();
      this.snapT = this.phase === 2 ? rand(1.3, 1.8) : rand(1.9, 2.5);
    }
    if (this.idleT <= 0) {
      let opts = this.patterns().filter((p) => (!p.p2 || this.phase === 2) && p.id !== this.last);
      if (g.enemies.length > 5) opts = opts.filter((p) => p.id !== 'summon');
      const rw = (o: PatternDef) => {
        if (d > FAR) return o.range === 'far' ? 2.2 : o.range === 'near' ? 0.4 : 1;
        if (d < NEAR) return o.range === 'near' ? 1.6 : o.range === 'far' ? 0.8 : 1;
        return 1;
      };
      const def = weightedPick(opts.map((o) => ({ item: o, w: o.w * rw(o) })));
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
        this.idleT = (this.phase === 2 ? rand(0.42, 0.72) : rand(0.75, 1.1)) * 0.84;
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
  protected shotColor = '#c58cff';
  protected shotShape: BulletOpts['shape'] = 'skull';
  constructor(x: number, y: number, s: number) { super(x, y, 0, Math.round(BOSS.hp[0] * s), 40, 120); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'reap', w: 3, range: 'near', run: () => this.reap() },
      { id: 'blink', w: 2, range: 'far', run: () => this.blink() },
      { id: 'souls', w: 2, range: 'far', run: () => this.souls() },
      { id: 'graves', w: 2, range: 'far', run: () => this.graves() },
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
      g.zone('cone', this.x, this.y, 250, { ang: this.face, w: 1.2, delay: d, dmg: A.reap.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => { audio.play('swingHeavy'); g.shake(6, 0.15); } });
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
      g.zone('cone', this.x, this.y, 215, { ang: this.face, w: 1.0, delay: d, dmg: A.blinkSlash.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy') });
      yield* this.during(0.22, (dt) => { this.hidden = Math.max(0, this.hidden - dt / 0.22); });
      this.hidden = 0;
      yield Math.max(0.05, d - 0.22);
      this.raise = -1;
      yield 0.3 * this.k;
      this.raise = 0;
    }
  }

  /** A fan of homing skulls, aimed where the player is heading; phase 2 sends a second, tighter fan. */
  private *souls(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 8 : 6;
    const volleys = this.phase === 2 ? 2 : 1;
    this.raise = 1;
    for (let v = 0; v < volleys; v++) {
      const base = this.lead(this.x, this.y - 60, 190, 0.7);
      const spread = v === 0 ? 0.36 : 0.22;
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * spread;
        g.addBullet(this.x, this.y - 60, a, 190, A.souls.dmg, '#c58cff', 11, { turn: 2.1, life: 4.5, shape: 'skull' });
        audio.play('shoot');
        yield 0.08;
      }
      yield 0.35 * this.k;
    }
    this.raise = 0;
    yield 0.6;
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
        g.zone('circle', x, y, 66, { delay: 0.9, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      }
    }
    this.raise = 1;
    const count = this.phase === 2 ? 8 : 6;
    for (let i = 0; i < count; i++) {
      // alternate between the player's spot and where they are running to
      const { x, y } = this.predict(i % 2 ? 0.55 : 0.15);
      g.zone('circle', x, y, 70, { delay: 0.7, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      yield 0.26 * this.k;
    }
    this.raise = 0;
    yield 0.8;
  }

  private *nova(): Gen {
    const g = this.g;
    for (let b = 0; b < 3; b++) {
      const n = 20;
      for (let i = 0; i < n; i++) g.addBullet(this.x, this.y - 40, (i / n) * TAU + b * 0.16, 210, A.nova.dmg, '#c070ff', 9);
      // a homing skull between rings: standing still in a gap is not enough
      g.addBullet(this.x, this.y - 60, this.lead(this.x, this.y - 60, 240, 0.8), 240, A.novaSkull.dmg, '#c58cff', 11, { turn: 1.5, life: 3, shape: 'skull' });
      g.fx.ring(this.x, this.y - 40, 20, 90, '#c070ff', 0.3, 6);
      audio.play('shoot');
      yield 0.45;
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
  protected shotColor = '#ff8030';
  protected shotShape: BulletOpts['shape'] = 'fire';
  constructor(x: number, y: number, s: number) { super(x, y, 1, Math.round(BOSS.hp[1] * s), 48, 95); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'leap', w: 3, range: 'far', run: () => this.leap() },
      { id: 'meteors', w: 2, range: 'far', run: () => this.meteors() },
      { id: 'wave', w: 2, run: () => this.lavaWave() },
      { id: 'breath', w: 2, range: 'near', run: () => this.breath() },
      { id: 'quake', w: 2, run: () => this.quake() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *leap(): Gen {
    const g = this.g;
    const n = this.phase === 2 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const T = 0.95 * this.k;
      // lands ahead of a running player
      const { x: tx, y: ty } = this.predict(T * 0.45);
      const sx = this.x;
      const sy = this.y;
      g.zone('circle', tx, ty, 160, { delay: T, dmg: V.leap.dmg, color: '255,60,20', by: this.name });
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
      for (let j = 0; j < nb; j++) g.addBullet(this.x, this.y, (j / nb) * TAU, 250, V.leapFire.dmg, '#ff8030', 9, { shape: 'fire' });
      g.addPool(this.x, this.y, 110, 3.5, V.leapPool.dmg, '#ff5a10');
      yield 0.65 * this.k;
    }
  }

  private *meteors(): Gen {
    const g = this.g;
    const room = g.room!;
    audio.play('roar', 0.5);
    this.raise = 1;
    const n = this.phase === 2 ? 16 : 11;
    for (let i = 0; i < n; i++) {
      const d = rand(0.9, 1.2);
      // every third meteor falls where the player will be when it lands
      const c = i % 3 === 0 ? this.predict(d * 0.8) : this.g.player;
      const off = i % 3 === 0 ? 0 : rand(50, 260);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx + 200, ty - 760, tx, ty, d, '#ff7a2a', 0, 15);
      g.zone('circle', tx, ty, 78, { delay: d, dmg: V.meteors.dmg, color: '255,110,30', by: this.name, onBoom: () => g.addPool(tx, ty, 50, 2, V.meteorPool.dmg, '#ff6a1a') });
      yield 0.13 * this.k;
    }
    this.raise = 0;
    yield 1.0;
  }

  private *lavaWave(): Gen {
    const g = this.g;
    const waves = this.phase === 2 ? 3 : 2;
    // the first gap is never where the player stands, the next ones swing across the ring
    let gap = this.angP() + Math.PI * 0.5 * (Math.random() < 0.5 ? 1 : -1) + rand(-0.4, 0.4);
    for (let w = 0; w < waves; w++) {
      this.raise = 1;
      yield 0.35;
      this.raise = -1;
      const n = 46;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU;
        if (Math.abs(angleDiff(a, gap)) < 0.4) continue;
        g.addBullet(this.x, this.y, a, 205, V.wave.dmg, '#ff6a1a', 10, { shape: 'fire' });
      }
      gap += Math.PI * rand(0.6, 1.0) * (Math.random() < 0.5 ? 1 : -1);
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
      this.face += clamp(angleDiff(this.face, this.angP()), -1.3 * dt, 1.3 * dt);
      emit -= dt;
      if (emit <= 0) {
        emit = 0.045;
        const a = this.face + rand(-0.17, 0.17);
        g.addBullet(this.x + Math.cos(this.face) * 40, this.y - 20 + Math.sin(this.face) * 30, a, rand(380, 460), V.breath.dmg, '#ffa030', 9, { life: 0.95, shape: 'fire' });
      }
      if (Math.random() < 0.15) audio.play('burn', 0.5);
    });
    yield 0.45;
  }

  private *quake(): Gen {
    const g = this.g;
    const sets = this.phase === 2 ? 3 : 2;
    // the first set of fissures runs right through the player
    const base = this.angP();
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      for (let i = 0; i < 6; i++) {
        const a = base + (i * TAU) / 6 + (s * TAU) / 12;
        g.zone('line', this.x, this.y, 820, { ang: a, w: 30, delay: 0.85 * this.k, dmg: V.quake.dmg, color: '255,90,30', by: this.name });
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
  protected shotColor = '#5affd8';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number) { super(x, y, 2, Math.round(BOSS.hp[2] * s), 40, 115); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'tide', w: 3, range: 'far', run: () => this.tide() },
      { id: 'whirl', w: 2, range: 'far', run: () => this.whirlpool() },
      { id: 'tentacles', w: 2, range: 'far', run: () => this.tentacles() },
      { id: 'bubbles', w: 2, range: 'far', run: () => this.bubbles() },
      { id: 'dive', w: 2, run: () => this.dive() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  /** A wall of water crossing the room, with a gap to slip through. */
  private *tide(): Gen {
    const g = this.g;
    const room = g.room!;
    const waves = this.phase === 2 ? 3 : 2;
    let horiz = Math.random() < 0.5;
    for (let w = 0; w < waves; w++) {
      const fromStart = Math.random() < 0.5;
      const span = horiz ? room.h : room.w;
      const len = horiz ? room.w : room.h;
      // the gap is never in front of the player: they have to run for it
      const pc = horiz ? g.player.y : g.player.x;
      let gapAt = rand(span * 0.15, span * 0.85);
      for (let k = 0; k < 8 && Math.abs(gapAt - pc) < 220; k++) gapAt = rand(span * 0.15, span * 0.85);
      const gap = 130;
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
        g.addBullet(x, y, ang, sp, N.tide.dmg, '#5affd8', 11, { life: len / sp + 0.3, shape: 'bubble' });
      }
      this.raise = 0;
      horiz = !horiz;
      yield 0.95 * this.k;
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
    g.addPool(cx, cy, 80, dur, N.whirlPool.dmg, '#2affc0', 'le tourbillon de Nérëa');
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
        for (let k = 0; k < arms; k++) g.addBullet(cx, cy, rot + (k / arms) * TAU, 190, N.whirlArms.dmg, '#7affe0', 8, { life: 3, shape: 'bubble' });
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
    const n = this.phase === 2 ? 8 : 6;
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      // aim at where the player will be when it lands (every other one), or where they stand
      const q = this.predict(i % 2 ? 0.6 * this.k : 0.15);
      const a = rand(0, TAU);
      // start outside the target spot so the line passes through it
      const sx = clamp(q.x - Math.cos(a) * 420, 10, room.w - 10);
      const sy = clamp(q.y - Math.sin(a) * 420, 10, room.h - 10);
      const ang = angleTo(sx, sy, q.x, q.y);
      g.zone('line', sx, sy, 860, {
        ang, w: 26, delay: 0.85 * this.k, dmg: N.tentacles.dmg, color: '80,255,200', by: 'un tentacule de Nérëa',
        onBoom: () => { audio.play('splash', 0.5); g.shake(3, 0.1); },
      });
      yield 0.26 * this.k;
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
    const base = this.lead(this.x, this.y - 50, 190, 0.6);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.42;
      g.addBullet(this.x, this.y - 50, a, 190, N.bubble.dmg, '#5affd8', 18, {
        life: rand(1.3, 1.9), shape: 'bubble', hard: true,
        burst: { n: 10, speed: 190, dmg: N.bubbleBurst.dmg, color: '#9affe8', r: 7 },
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
      const z = g.zone('circle', p.x, p.y, 120, { delay: T, dmg: N.dive.dmg, color: '80,255,210', by: this.name });
      // the shadow follows the player for a moment, then locks in
      yield* this.during(T, (_dt, e) => {
        if (e < T * 0.65) { z.x += (p.x - z.x) * 0.11; z.y += (p.y - z.y) * 0.11; }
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
      for (let j = 0; j < nb; j++) g.addBullet(this.x, this.y, (j / nb) * TAU + i * 0.2, 230, N.diveRing.dmg, '#7affe0', 8, { shape: 'bubble' });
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
  protected shotColor = '#cfeeff';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number) { super(x, y, 3, Math.round(BOSS.hp[3] * s), 46, 100); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'icicles', w: 3, range: 'far', run: () => this.icicles() },
      { id: 'breath', w: 2, range: 'near', run: () => this.breath() },
      { id: 'prison', w: 2, range: 'far', run: () => this.prison() },
      { id: 'spikes', w: 2, run: () => this.spikes() },
      { id: 'avalanche', w: 2, p2: true, range: 'far', run: () => this.avalanche() },
      { id: 'summon', w: 1, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *icicles(): Gen {
    const g = this.g;
    const room = g.room!;
    this.raise = 1;
    audio.play('freeze');
    const n = this.phase === 2 ? 15 : 11;
    for (let i = 0; i < n; i++) {
      const d = rand(0.85, 1.15);
      // every third stalactite drops where the player will be
      const c = i % 3 === 0 ? this.predict(d * 0.8) : g.player;
      const off = i % 3 === 0 ? 0 : rand(40, 240);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx, ty - 700, tx, ty, d, '#dff4ff', 0, 12);
      g.zone('circle', tx, ty, 62, {
        delay: d, dmg: H.icicles.dmg, color: '170,220,255', by: 'une stalactite',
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
        g.addBullet(this.x + Math.cos(this.face) * 44, this.y - 30 + Math.sin(this.face) * 30, a, rand(360, 430), H.breath.dmg, '#cfeeff', 8, { life: 1.0, shape: 'shard' });
      }
    });
    yield 0.5;
  }

  /** Walls of ice close around the player, then the inside shatters. */
  private *prison(): Gen {
    const g = this.g;
    const T = 1.0 * this.k;
    // closes around where the player is heading, not where they stood
    const { x: cx, y: cy } = this.predict(0.35);
    const h = 125;
    this.raise = 1;
    audio.play('freeze');
    const sides: [number, number, number][] = [[cx - h, cy - h, 0], [cx + h, cy - h, Math.PI / 2], [cx + h, cy + h, Math.PI], [cx - h, cy + h, -Math.PI / 2]];
    for (const [sx, sy, a] of sides) g.zone('line', sx, sy, h * 2, { ang: a, w: 18, delay: T, dmg: H.prisonWalls.dmg, color: '170,220,255', by: 'un mur de glace' });
    g.zone('circle', cx, cy, h * 0.95, {
      delay: T + 0.45, dmg: H.prisonCenter.dmg, color: '200,235,255', by: this.name,
      onBoom: () => { audio.play('shatter'); g.fx.burst(cx, cy, 30, '#e8f6ff', 360, 4, 0.6, 'shard'); g.shake(6, 0.2); },
    });
    yield T + 0.45;
    if (this.phase === 2) {
      const n = 10;
      for (let i = 0; i < n; i++) g.addBullet(cx, cy, (i / n) * TAU, 210, H.prisonRing.dmg, '#cfeeff', 8, { shape: 'shard' });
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
            delay: 0.55 + k * 0.1, dmg: H.spikes.dmg, color: '170,220,255', by: 'un pic de glace',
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
      // every other snowball rolls down the player's lane
      const x = i % 2 ? clamp(this.predict(0.4).x, 60, room.w - 60) : 60 + lanes[i] * (room.w - 120);
      g.zone('line', x, 20, room.h - 40, { ang: Math.PI / 2, w: 26, delay: 0.55, dmg: 0, color: '200,235,255' });
      yield 0.25;
      const life = (room.h - 40) / 260;
      g.addBullet(x, 10, Math.PI / 2 + rand(-0.06, 0.06), 260, H.avalanche.dmg, '#f4faff', 22, {
        life, shape: 'orb', hard: true, burst: { n: 7, speed: 230, dmg: H.avalancheBurst.dmg, color: '#cfeeff', r: 7 },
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
  protected shotColor = '#ffe9a0';
  protected shotShape: BulletOpts['shape'] = 'blade';
  constructor(x: number, y: number, s: number) { super(x, y, 4, Math.round(BOSS.hp[4] * s), 42, 125); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'blades', w: 3, range: 'far', run: () => this.blades() },
      { id: 'beams', w: 2, run: () => this.beams() },
      { id: 'judgment', w: 2, run: () => this.judgment() },
      { id: 'dash', w: 2, range: 'far', run: () => this.dashSlash() },
      { id: 'halo', w: 2, range: 'near', run: () => this.halo() },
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
      // half the blades aim ahead of the player: running in a straight line no longer dodges them all
      g.addBullet(bx, by, 0, 0, Ae.blades.dmg, '#ffe9a0', 9, { delay: 0.9 * this.k + i * 0.06, launch: 680, lead: i % 2 ? 0.85 : 0, shape: 'blade', life: 4 });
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
        g.zone('line', this.x, this.y, 1150, { ang: base + (i * TAU) / lines, w: 26, delay: 0.75 * this.k, dmg: Ae.beams.dmg, color: '255,225,120', by: this.name });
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
            delay: 1.1 * this.k, dmg: Ae.judgment.dmg, color: '255,240,170', by: this.name,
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
      // tracks the player during most of the wind-up, then locks onto where they are heading
      const T = 0.5 * this.k;
      this.face = this.angP();
      this.raise = 1;
      // the telegraph follows this.face
      g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 640, ang: this.face, w: this.r, t: 0, max: T, color: '255,220,120', follow: this });
      yield* this.during(T, (_dt, e) => {
        if (e > T * 0.7) return;
        const q = this.predict(0.25);
        this.face = angleTo(this.x, this.y, q.x, q.y);
      });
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
        if (!hit && this.touchPlayer(g, 8)) { hit = true; g.damagePlayer(Ae.dash.dmg, this.x, this.y, this.name); }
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
        for (let k = 0; k < 4; k++) g.addBullet(this.x, this.y - 40, spin + (k / 4) * TAU, 225, Ae.halo.dmg, '#ff3fa8', 8);
        if (this.phase === 2) for (let k = 0; k < 3; k++) g.addBullet(this.x, this.y - 40, -spin * 1.3 + (k / 3) * TAU, 175, Ae.halo.dmg, '#ffb000', 7);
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
