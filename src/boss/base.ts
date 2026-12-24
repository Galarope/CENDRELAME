// The Boss class every guardian extends: phases, pattern choice, movement and shared attacks.
import { audio } from '../audio';
import { BOSS, BOSS_AI, BOSS_ATK, BULLETS } from '../balance';
import { BIOMES } from '../data';
import type { Element } from '../boons';
import { Enemy } from '../enemies';
import { TAU, angleTo, clamp, dist, rand, weightedPick } from '../math';
import type { Game } from '../game';
import type { BulletOpts } from '../types';

// Every number that changes the fight comes from BOSS / BOSS_AI / BOSS_ATK (balance.ts);
// only drawing, particles, sounds and room margins keep their own.

/** A boss attack is a generator: it yields seconds to wait (0 = resume at the next game step, receiving dt). */
export type Gen = Generator<number, void, number>;
/**
 * range: 'far' patterns are favoured against a player who keeps away (projectiles, gap closers),
 * 'near' ones against a player in melee range.
 */
export interface PatternDef { id: string; w: number; p2?: boolean; range?: 'near' | 'far'; run: () => Gen }

export const C = BOSS_AI.common;
export const SNAP = BOSS_AI.snap;
/** Every boss shrugs off this share of elemental damage (boon procs and bonuses). */
const BOSS_ELEM_RESIST = BOSS.elemResist;
/** Attack damage of each guardian (balance.ts). */
export const [A, V, N, H, Ae, Go, Gr, Ma, Lu, Ny] = BOSS_ATK;
export const pickIn = (r: readonly [number, number]) => rand(r[0], r[1]);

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
  private idleT: number = C.firstPause;
  private snapT: number = SNAP.firstCd;
  private orbitDir = 1;
  private orbitT = 0;
  /** what a zone follows to stay on him without turning with him */
  protected readonly anchor = ((b: Boss) => ({ get x() { return b.x; }, get y() { return b.y; }, get alive() { return b.alive; } }))(this);

  /** biome: which guardian (BIOMES index); tier: the circle it guards, which sets its HP and ash */
  constructor(x: number, y: number, biome: number, s: number, tier: number) {
    const G = BOSS_AI.guardians[biome];
    super(x, y, Math.round(BOSS.hp[Math.min(tier, BOSS.hp.length - 1)] * s), G.r, G.speed, tier);
    this.biome = biome;
    this.isBoss = true;
    this.heavy = C.heavy;
    this.ash = BOSS.ash + Math.min(tier, BOSS.hp.length - 1) * BOSS.ashPerBiome;
    this.gold = 0;
    this.state = 'idle';
    this.spawnT = this.spawnDur = C.spawnTime;
  }

  get untargetable() { return this.airborne > 0 || this.invulnerable > 0 || this.hidden > 0.5; }
  get visAlpha() { return 1 - this.hidden; }
  get lift() { return this.airH; }
  /** Timing multiplier: phase 2 is faster. */
  protected get k() { return (this.phase === 2 ? BOSS.phase2Speed : 1) * C.tempo; }
  /** The phase 1 or phase 2 value. */
  protected ph<P1, P2>(v: readonly [P1, P2]): P1 | P2 { return this.phase === 2 ? v[1] : v[0]; }
  protected abstract patterns(): PatternDef[];
  /** His attacks, for the wiki and the tests. */
  get moves() { return this.patterns().map(({ id, w, p2 }) => ({ id, w, p2: !!p2 })); }

  resistTo(el: Element) { return this.resist[el]; }
  /** Gel slows guardians less than the others. */
  get slow() { return this.chillT > 0 ? 1 - BOSS.chillSlow : 1; }

  protected angP() { return angleTo(this.x, this.y, this.g.player.x, this.g.player.y); }
  protected distP() { return dist(this.x, this.y, this.g.player.x, this.g.player.y); }

  /** Where the player will be in `t` seconds if they keep their course (dashes ignored). */
  protected predict(t: number) {
    const p = this.g.player;
    const room = this.g.room!;
    const vmax = C.predictMaxSpeed;
    const vx = p.dashing > 0 ? 0 : clamp(p.vx, -vmax, vmax);
    const vy = p.dashing > 0 ? 0 : clamp(p.vy, -vmax, vmax);
    return { x: clamp(p.x + vx * t, 40, room.w - 40), y: clamp(p.y + vy * t, 40, room.h - 40) };
  }

  /** Angle from (ox, oy) to intercept the player with a projectile of this speed; k < 1 leads less. */
  protected lead(ox: number, oy: number, speed: number, k: number = C.lead) {
    const p = this.g.player;
    const q = this.predict((dist(ox, oy, p.x, p.y) / speed) * k);
    return angleTo(ox, oy, q.x, q.y);
  }

  /** Salve visée: a quick aimed volley that punishes a player staying out of reach. */
  private snapShot() {
    const g = this.g;
    const n = this.ph(SNAP.shots);
    const oy = this.y - 40;
    const base = this.lead(this.x, oy, SNAP.speed, SNAP.lead);
    this.face = base;
    for (let i = 0; i < n; i++) g.addBullet(this.x, oy, base + (i - (n - 1) / 2) * SNAP.spread, SNAP.speed, SNAP.dmg, this.shotColor, SNAP.r, { shape: this.shotShape, life: SNAP.life });
    g.fx.ring(this.x, oy, 6, 50, this.shotColor, 0.25, 4);
    audio.play('shoot', 0.7);
  }
  /** Shows the lane of each projectile of a burst fired from (x, y) in `delay` seconds. */
  protected warnBurst(x: number, y: number, angs: number[], delay: number, color: string, inner = this.r) {
    return this.g.rays(x, y, angs, { inner, len: BULLETS.rays.length, w: BULLETS.rays.width, delay, color });
  }
  /** A free spot between `range` px from (x, y), or that point itself when nothing is free. */
  protected spotNear(x: number, y: number, range: readonly [number, number], r: number, ang?: number): { x: number; y: number } {
    const room = this.g.room!;
    for (let i = 0; i < 24; i++) {
      const a = (ang ?? 0) + (ang === undefined || i > 8 ? rand(0, TAU) : rand(-0.5, 0.5));
      const d = pickIn(range);
      const q = { x: clamp(x + Math.cos(a) * d, 60, room.w - 60), y: clamp(y + Math.sin(a) * d, 70, room.h - 60) };
      if (room.isFree(q.x, q.y, r)) return q;
    }
    return { x, y };
  }
  /** Moves him to the closest free spot (after a trip underground). */
  protected unstick() {
    const room = this.g.room!;
    for (let d = 0; d < 400; d += 20) for (let k = 0; k < 12; k++) {
      const x = this.x + Math.cos((k / 12) * TAU) * d;
      const y = this.y + Math.sin((k / 12) * TAU) * d;
      if (room.isFree(x, y, this.r)) { this.x = x; this.y = y; return; }
    }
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
      let x = this.x + Math.cos(a) * C.summonDist;
      let y = this.y + Math.sin(a) * C.summonDist;
      if (!g.room!.isFree(x, y, 20)) { x = rand(100, g.room!.w - 100); y = rand(140, g.room!.h - 140); }
      if (!g.room!.isFree(x, y, 20)) continue;
      g.spawnEnemy(kinds[i % kinds.length], x, y, true);
    }
  }

  protected *summonPattern(): Gen {
    audio.play('spawn');
    this.g.fx.ring(this.x, this.y, 10, 140, '#d070ff', 0.8, 6);
    this.raise = 1;
    yield C.summonWindup;
    this.summon(this.ph(C.summons));
    this.raise = 0;
    yield C.summonEnd;
  }

  private *roar(): Gen {
    const g = this.g;
    this.invulnerable = C.roarInvuln;
    audio.play('roar');
    g.shake(12, 0.8);
    g.fx.ring(this.x, this.y, 20, 420, '#ff4a4a', 0.8, 10);
    g.fx.text(this.x, this.y - 110, 'FUREUR !', '#ff5050', 30, 1.4);
    yield* this.during(C.roarTime, () => { if (Math.random() < 0.5) g.fx.burst(this.x, this.y - 40, 2, '#ff5050', 300, 3, 0.5); });
    this.summon(C.roarSummons);
    yield C.roarEnd;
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
      // the attack under way stops there (its `finally` cleans up what it left)
      this.co?.return();
      this.co = this.roar();
      this.wait = 0;
    }
    this.snapT -= dt;
    if (this.co) { this.runCo(dt); return; }
    // idle: keep the distance he likes, facing the player
    this.face = this.angP();
    const d = this.distP();
    const p = g.player;
    const kiting = d > C.far;
    const M = BOSS_AI.guardians[this.biome].move;
    if (d > M.approach) this.stepTo(p.x, p.y, this.speed * (kiting ? C.chaseBoost : 1), dt);
    else if (d < M.retreat) this.stepTo(this.x - Math.cos(this.face) * 100, this.y - Math.sin(this.face) * 100, this.speed * C.backOffSpeed, dt);
    if (M.orbit > 0) {
      this.orbitT -= dt;
      if (this.orbitT <= 0 || this.hitWall) { this.orbitDir *= -1; this.orbitT = pickIn(C.orbitSwitch); this.hitWall = false; }
      const a = this.face + (Math.PI / 2) * this.orbitDir;
      this.stepTo(this.x + Math.cos(a) * 100, this.y + Math.sin(a) * 100, this.speed * M.orbit, dt);
    }
    // a kiting player gets less breathing room and a quick aimed volley
    this.idleT -= dt * (kiting ? C.kitingPause : 1);
    if (kiting && this.snapT <= 0 && this.idleT > SNAP.minPause && this.spawnT <= 0) {
      this.snapShot();
      this.snapT = pickIn(this.ph(SNAP.cd));
    }
    if (this.idleT <= 0) {
      let opts = this.patterns().filter((p) => (!p.p2 || this.phase === 2) && p.id !== this.last);
      if (g.enemies.length > C.summonCap) opts = opts.filter((p) => p.id !== 'summon');
      const rw = (o: PatternDef) => {
        if (kiting) return o.range === 'far' ? C.farVsKiting : o.range === 'near' ? C.nearVsKiting : 1;
        if (d < C.near) return o.range === 'near' ? C.nearVsMelee : o.range === 'far' ? C.farVsMelee : 1;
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
        this.idleT = pickIn(this.ph(C.pause)) * C.tempo;
        break;
      }
      if (r.value <= 0) { this.wait = 0; break; }
      this.wait += r.value;
    }
  }

}
