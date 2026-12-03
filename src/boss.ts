import { audio } from './audio';
import { BOSS, BOSS_AI, BOSS_ATK, BULLETS } from './balance';
import { BIOMES } from './data';
import type { Element } from './boons';
import { Enemy } from './enemies';
import { TAU, angleDiff, angleTo, clamp, dist, rand, randInt, weightedPick } from './math';
import type { Game } from './game';
import type { BulletOpts } from './types';

// Every number that changes the fight comes from BOSS / BOSS_AI / BOSS_ATK (balance.ts);
// only drawing, particles, sounds and room margins keep their own.

/** A boss attack is a generator: it yields seconds to wait (0 = resume next frame, receiving dt). */
type Gen = Generator<number, void, number>;
/**
 * range: 'far' patterns are favoured against a player who keeps away (projectiles, gap closers),
 * 'near' ones against a player in melee range.
 */
interface PatternDef { id: string; w: number; p2?: boolean; range?: 'near' | 'far'; run: () => Gen }

const C = BOSS_AI.common;
const SNAP = BOSS_AI.snap;
/** Every boss shrugs off this share of elemental damage (boon procs and bonuses). */
const BOSS_ELEM_RESIST = BOSS.elemResist;
/** Attack damage of each guardian (balance.ts). */
const [A, V, N, H, Ae] = BOSS_ATK;
const pickIn = (r: readonly [number, number]) => rand(r[0], r[1]);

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

  constructor(x: number, y: number, biome: number, hp: number) {
    const G = BOSS_AI.guardians[biome];
    super(x, y, hp, G.r, G.speed, biome);
    this.biome = biome;
    this.isBoss = true;
    this.heavy = C.heavy;
    this.ash = BOSS.ash + biome * BOSS.ashPerBiome;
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

  resistTo(el: Element) { return this.resist[el]; }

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
      this.co = this.roar();
      this.wait = 0;
    }
    this.snapT -= dt;
    if (this.co) { this.runCo(dt); return; }
    // idle: drift to a comfortable distance and face the player
    this.face = this.angP();
    const d = this.distP();
    const p = g.player;
    const kiting = d > C.far;
    if (d > C.approach) this.stepTo(p.x, p.y, this.speed * (kiting ? C.chaseBoost : 1), dt);
    else if (d < C.retreat) this.stepTo(this.x - Math.cos(this.face) * 100, this.y - Math.sin(this.face) * 100, this.speed * C.backOffSpeed, dt);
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

// ======================================================================
// Morthra — Gardienne des Cryptes : faux, téléportation, âmes, tombes
// ======================================================================
const MO = BOSS_AI.guardians[0];
class Morthra extends Boss {
  name = 'Morthra';
  title = 'Gardienne des Cryptes';
  feminine = true;
  protected shotColor = '#c58cff';
  protected shotShape: BulletOpts['shape'] = 'skull';
  constructor(x: number, y: number, s: number) { super(x, y, 0, Math.round(BOSS.hp[0] * s)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'reap', w: MO.w.reap, range: 'near', run: () => this.reap() },
      { id: 'blink', w: MO.w.blink, range: 'far', run: () => this.blink() },
      { id: 'souls', w: MO.w.souls, range: 'far', run: () => this.souls() },
      { id: 'graves', w: MO.w.graves, range: 'far', run: () => this.graves() },
      { id: 'summon', w: MO.w.summon, run: () => this.summonPattern() },
      { id: 'nova', w: MO.w.nova, p2: true, run: () => this.nova() },
    ];
  }

  private *reap(): Gen {
    const g = this.g;
    const R = MO.reap;
    const reps = this.ph(R.reps);
    for (let i = 0; i < reps; i++) {
      yield* this.during(R.approach * this.k, (dt) => {
        this.face = this.angP();
        if (this.distP() > R.closeIn) this.stepTo(g.player.x, g.player.y, R.stepSpeed, dt);
      });
      this.face = this.angP();
      const d = R.windup * this.k;
      this.raise = 1;
      g.zone('cone', this.x, this.y, R.coneR, { ang: this.face, w: R.coneW, delay: d, dmg: A.reap.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => { audio.play('swingHeavy'); g.shake(6, 0.15); } });
      yield d;
      this.raise = -1;
      yield R.recover * this.k;
      this.raise = 0;
    }
  }

  private *blink(): Gen {
    const g = this.g;
    const B = MO.blink;
    const n = this.ph(B.reps);
    for (let i = 0; i < n; i++) {
      audio.play('doom', 0.5);
      yield* this.during(B.vanish, (dt) => { this.hidden = Math.min(1, this.hidden + dt / B.vanish); });
      const p = g.player;
      for (let k = 0; k < 14; k++) {
        const a = p.facing + Math.PI + (k ? rand(-B.behindSpread, B.behindSpread) : 0);
        const tx = p.x + Math.cos(a) * B.behind;
        const ty = p.y + Math.sin(a) * B.behind;
        if (g.room!.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
      }
      g.fx.burst(this.x, this.y - 40, 24, '#b56cff', 260, 3, 0.5);
      this.face = this.angP();
      this.raise = 1;
      const d = B.windup * this.k;
      g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: d, dmg: A.blinkSlash.dmg, color: '190,90,255', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy') });
      yield* this.during(B.appear, (dt) => { this.hidden = Math.max(0, this.hidden - dt / B.appear); });
      this.hidden = 0;
      yield Math.max(0.05, d - B.appear);
      this.raise = -1;
      yield B.recover * this.k;
      this.raise = 0;
    }
  }

  /** A fan of homing skulls, aimed where the player is heading; phase 2 sends a second, tighter fan. */
  private *souls(): Gen {
    const g = this.g;
    const S = MO.souls;
    const n = this.ph(S.skulls);
    const volleys = this.ph(S.volleys);
    this.raise = 1;
    for (let v = 0; v < volleys; v++) {
      const base = this.lead(this.x, this.y - 60, S.speed, S.lead);
      const spread = S.spread[Math.min(v, S.spread.length - 1)];
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * spread;
        g.addBullet(this.x, this.y - 60, a, S.speed, A.souls.dmg, '#c58cff', S.r, { turn: S.turn, life: S.life, shape: 'skull' });
        audio.play('shoot');
        yield S.gap;
      }
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  private *graves(): Gen {
    const g = this.g;
    const G = MO.graves;
    const boom = (x: number, y: number) => () => {
      g.fx.burst(x, y, 12, '#efe6d0', 260, 3, 0.5, 'shard', false);
      for (let i = 0; i < 4; i++) g.fx.particle({ x: x + rand(-25, 25), y, vy: -220, color: '#e8dcc4', size: 4, life: 0.4, kind: 'shard', glow: false });
    };
    if (this.phase === 2) {
      for (let i = 0; i < G.ring; i++) {
        const a = (i / G.ring) * TAU;
        const x = this.x + Math.cos(a) * G.ringDist;
        const y = this.y + Math.sin(a) * G.ringDist;
        g.zone('circle', x, y, G.ringR, { delay: G.ringDelay, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      }
    }
    this.raise = 1;
    const count = this.ph(G.count);
    for (let i = 0; i < count; i++) {
      // alternate between the player's spot and where they are running to
      const { x, y } = this.predict(G.lead[i % 2]);
      g.zone('circle', x, y, G.r, { delay: G.delay, dmg: A.graves.dmg, color: '215,200,255', by: this.name, onBoom: boom(x, y) });
      yield G.gap * this.k;
    }
    this.raise = 0;
    yield G.end;
  }

  private *nova(): Gen {
    const g = this.g;
    const S = MO.nova;
    const ring = (b: number) => Array.from({ length: S.bullets }, (_, i) => (i / S.bullets) * TAU + b * S.twist);
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, ring(0), S.warn * this.k, '192,112,255');
    yield S.warn * this.k;
    this.raise = 0;
    for (let b = 0; b < S.rings; b++) {
      for (const a of ring(b)) g.addBullet(this.x, this.y - 40, a, S.speed, A.nova.dmg, '#c070ff', S.r);
      if (b + 1 < S.rings) this.warnBurst(this.x, this.y - 40, ring(b + 1), S.gap, '192,112,255');
      // a homing skull between rings: standing still in a gap is not enough
      g.addBullet(this.x, this.y - 60, this.lead(this.x, this.y - 60, S.skullSpeed, S.skullLead), S.skullSpeed, A.novaSkull.dmg, '#c58cff', S.skullR, { turn: S.skullTurn, life: S.skullLife, shape: 'skull' });
      g.fx.ring(this.x, this.y - 40, 20, 90, '#c070ff', 0.3, 6);
      audio.play('shoot');
      yield S.gap;
    }
    yield S.end;
  }

}

// ======================================================================
// Vulkar — Colosse de Braise : bonds, pluie de météores, vagues de lave, souffle
// ======================================================================
const VU = BOSS_AI.guardians[1];
class Vulkar extends Boss {
  name = 'Vulkar';
  title = 'Colosse de Braise';
  protected shotColor = '#ff8030';
  protected shotShape: BulletOpts['shape'] = 'fire';
  constructor(x: number, y: number, s: number) { super(x, y, 1, Math.round(BOSS.hp[1] * s)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'leap', w: VU.w.leap, range: 'far', run: () => this.leap() },
      { id: 'meteors', w: VU.w.meteors, range: 'far', run: () => this.meteors() },
      { id: 'wave', w: VU.w.wave, run: () => this.lavaWave() },
      { id: 'breath', w: VU.w.breath, range: 'near', run: () => this.breath() },
      { id: 'quake', w: VU.w.quake, run: () => this.quake() },
      { id: 'summon', w: VU.w.summon, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *leap(): Gen {
    const g = this.g;
    const L = VU.leap;
    const n = this.ph(L.reps);
    for (let i = 0; i < n; i++) {
      const T = L.time * this.k;
      // lands ahead of a running player
      const { x: tx, y: ty } = this.predict(T * L.lead);
      const sx = this.x;
      const sy = this.y;
      g.zone('circle', tx, ty, L.r, { delay: T, dmg: V.leap.dmg, color: '255,60,20', by: this.name });
      const fire = Array.from({ length: L.fire }, (_, j) => (j / L.fire) * TAU);
      this.warnBurst(tx, ty, fire, T, '255,128,48', this.r * 0.5);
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
      for (const a of fire) g.addBullet(this.x, this.y, a, L.fireSpeed, V.leapFire.dmg, '#ff8030', L.fireR, { shape: 'fire' });
      g.addPool(this.x, this.y, L.poolR, L.poolLife, V.leapPool.dmg, '#ff5a10');
      yield L.recover * this.k;
    }
  }

  private *meteors(): Gen {
    const g = this.g;
    const room = g.room!;
    const M = VU.meteors;
    audio.play('roar', 0.5);
    this.raise = 1;
    const n = this.ph(M.count);
    for (let i = 0; i < n; i++) {
      const d = pickIn(M.fall);
      // one meteor in aimedEvery falls where the player will be when it lands
      const aimed = i % M.aimedEvery === 0;
      const c = aimed ? this.predict(d * M.lead) : this.g.player;
      const off = aimed ? 0 : pickIn(M.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx + 200, ty - 760, tx, ty, d, '#ff7a2a', 0, 15);
      g.zone('circle', tx, ty, M.r, { delay: d, dmg: V.meteors.dmg, color: '255,110,30', by: this.name, onBoom: () => g.addPool(tx, ty, M.poolR, M.poolLife, V.meteorPool.dmg, '#ff6a1a') });
      yield M.gap * this.k;
    }
    this.raise = 0;
    yield M.end;
  }

  private *lavaWave(): Gen {
    const g = this.g;
    const W = VU.wave;
    const waves = this.ph(W.waves);
    // the first gap is never where the player stands, the next ones swing across the ring
    let gap = this.angP() + Math.PI * 0.5 * (Math.random() < 0.5 ? 1 : -1) + rand(-W.firstJitter, W.firstJitter);
    for (let w = 0; w < waves; w++) {
      const lanes = Array.from({ length: W.bullets }, (_, j) => (j / W.bullets) * TAU).filter((a) => Math.abs(angleDiff(a, gap)) >= W.gap);
      this.raise = 1;
      this.warnBurst(this.x, this.y, lanes, W.windup, '255,106,26');
      yield W.windup;
      this.raise = -1;
      for (const a of lanes) g.addBullet(this.x, this.y, a, W.speed, V.wave.dmg, '#ff6a1a', W.r, { shape: 'fire' });
      gap += Math.PI * pickIn(W.swing) * (Math.random() < 0.5 ? 1 : -1);
      g.fx.ring(this.x, this.y, 20, 140, '#ffb070', 0.4, 10);
      g.shake(7, 0.2);
      audio.play('slam');
      yield W.between * this.k;
    }
    this.raise = 0;
    yield W.end;
  }

  private *breath(): Gen {
    const g = this.g;
    const B = VU.breath;
    this.face = this.angP();
    g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: B.windup * this.k, dmg: 0, color: '255,150,40', follow: this });
    yield B.windup * this.k;
    let emit = 0;
    yield* this.during(B.time, (dt) => {
      this.face += clamp(angleDiff(this.face, this.angP()), -B.turnRate * dt, B.turnRate * dt);
      emit -= dt;
      if (emit <= 0) {
        emit = B.every;
        const a = this.face + rand(-B.jitter, B.jitter);
        g.addBullet(this.x + Math.cos(this.face) * 40, this.y - 20 + Math.sin(this.face) * 30, a, pickIn(B.speed), V.breath.dmg, '#ffa030', B.r, { life: B.life, shape: 'fire' });
      }
      if (Math.random() < 0.15) audio.play('burn', 0.5);
    });
    yield B.end;
  }

  private *quake(): Gen {
    const g = this.g;
    const Q = VU.quake;
    const sets = this.ph(Q.sets);
    // the first set of fissures runs right through the player
    const base = this.angP();
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      for (let i = 0; i < Q.lines; i++) {
        const a = base + (i * TAU) / Q.lines + (s * TAU) / (2 * Q.lines);
        g.zone('line', this.x, this.y, Q.length, { ang: a, w: Q.width, delay: Q.delay * this.k, dmg: V.quake.dmg, color: '255,90,30', by: this.name });
      }
      audio.play('slam', 0.6);
      g.shake(5, 0.15);
      yield Q.between * this.k;
      this.raise = 0;
    }
    yield Q.end;
  }

}

// ======================================================================
// Nérëa — Reine des Abysses : marées, tourbillon, tentacules, bulles, plongeon
// ======================================================================
const NE = BOSS_AI.guardians[2];
class Nerea extends Boss {
  name = 'Nérëa';
  title = 'Reine des Abysses';
  feminine = true;
  protected shotColor = '#5affd8';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number) { super(x, y, 2, Math.round(BOSS.hp[2] * s)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'tide', w: NE.w.tide, range: 'far', run: () => this.tide() },
      { id: 'whirl', w: NE.w.whirl, range: 'far', run: () => this.whirlpool() },
      { id: 'tentacles', w: NE.w.tentacles, range: 'far', run: () => this.tentacles() },
      { id: 'bubbles', w: NE.w.bubbles, range: 'far', run: () => this.bubbles() },
      { id: 'dive', w: NE.w.dive, run: () => this.dive() },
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

// ======================================================================
// Hrimgar — Roi de l'Hiver Éternel : pluie de stalactites, souffle, prison, pics, avalanche
// ======================================================================
const HR = BOSS_AI.guardians[3];
class Hrimgar extends Boss {
  name = 'Hrimgar';
  title = 'Roi de l’Hiver Éternel';
  protected shotColor = '#cfeeff';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number) { super(x, y, 3, Math.round(BOSS.hp[3] * s)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'icicles', w: HR.w.icicles, range: 'far', run: () => this.icicles() },
      { id: 'breath', w: HR.w.breath, range: 'near', run: () => this.breath() },
      { id: 'prison', w: HR.w.prison, range: 'far', run: () => this.prison() },
      { id: 'spikes', w: HR.w.spikes, run: () => this.spikes() },
      { id: 'avalanche', w: HR.w.avalanche, p2: true, range: 'far', run: () => this.avalanche() },
      { id: 'summon', w: HR.w.summon, p2: true, run: () => this.summonPattern() },
    ];
  }

  private *icicles(): Gen {
    const g = this.g;
    const room = g.room!;
    const I = HR.icicles;
    this.raise = 1;
    audio.play('freeze');
    const n = this.ph(I.count);
    for (let i = 0; i < n; i++) {
      const d = pickIn(I.fall);
      // one stalactite in aimedEvery drops where the player will be
      const aimed = i % I.aimedEvery === 0;
      const c = aimed ? this.predict(d * I.lead) : g.player;
      const off = aimed ? 0 : pickIn(I.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx, ty - 700, tx, ty, d, '#dff4ff', 0, 12);
      g.zone('circle', tx, ty, I.r, {
        delay: d, dmg: H.icicles.dmg, color: '170,220,255', by: 'une stalactite',
        onBoom: () => { g.fx.burst(tx, ty, 10, '#e8f6ff', 240, 3, 0.4, 'shard'); audio.play('shatter', 0.3); },
      });
      yield I.gap * this.k;
    }
    this.raise = 0;
    yield I.end;
  }

  /** A sweeping arc of frost shards (it does not track: read the sweep). */
  private *breath(): Gen {
    const g = this.g;
    const B = HR.breath;
    this.face = this.angP();
    const dir = Math.random() < 0.5 ? 1 : -1;
    const from = this.face - dir * B.sweep;
    const to = this.face + dir * B.sweep;
    g.zone('cone', this.x, this.y, B.coneR, { ang: this.face, w: B.coneW, delay: B.windup * this.k, dmg: 0, color: '170,220,255', follow: this });
    yield B.windup * this.k;
    let emit = 0;
    const T = B.time;
    audio.play('wind');
    yield* this.during(T, (dt, e) => {
      this.face = from + (to - from) * Math.min(1, e / T);
      emit -= dt;
      if (emit <= 0) {
        emit = B.every;
        const a = this.face + rand(-B.jitter, B.jitter);
        g.addBullet(this.x + Math.cos(this.face) * 44, this.y - 30 + Math.sin(this.face) * 30, a, pickIn(B.speed), H.breath.dmg, '#cfeeff', B.r, { life: B.life, shape: 'shard' });
      }
    });
    yield B.end;
  }

  /** Walls of ice close around the player, then the inside shatters. */
  private *prison(): Gen {
    const g = this.g;
    const P = HR.prison;
    const T = P.time * this.k;
    // closes around where the player is heading, not where they stood
    const { x: cx, y: cy } = this.predict(P.lead);
    const h = P.half;
    this.raise = 1;
    audio.play('freeze');
    const sides: [number, number, number][] = [[cx - h, cy - h, 0], [cx + h, cy - h, Math.PI / 2], [cx + h, cy + h, Math.PI], [cx - h, cy + h, -Math.PI / 2]];
    for (const [sx, sy, a] of sides) g.zone('line', sx, sy, h * 2, { ang: a, w: P.wallWidth, delay: T, dmg: H.prisonWalls.dmg, color: '170,220,255', by: 'un mur de glace' });
    g.zone('circle', cx, cy, h * P.centerR, {
      delay: T + P.shatter, dmg: H.prisonCenter.dmg, color: '200,235,255', by: this.name,
      onBoom: () => { audio.play('shatter'); g.fx.burst(cx, cy, 30, '#e8f6ff', 360, 4, 0.6, 'shard'); g.shake(6, 0.2); },
    });
    const ring = Array.from({ length: P.ring }, (_, i) => (i / P.ring) * TAU);
    if (this.phase === 2) this.warnBurst(cx, cy, ring, T + P.shatter, '207,238,255', 0);
    yield T + P.shatter;
    if (this.phase === 2) {
      for (const a of ring) g.addBullet(cx, cy, a, P.ringSpeed, H.prisonRing.dmg, '#cfeeff', P.ringR, { shape: 'shard' });
    }
    this.raise = 0;
    yield P.end;
  }

  /** Lines of ice spikes march outward from the king. */
  private *spikes(): Gen {
    const g = this.g;
    const S = HR.spikes;
    const dirs = this.ph(S.dirs);
    const sets = this.ph(S.sets);
    for (let s = 0; s < sets; s++) {
      this.raise = 1;
      g.shake(5, 0.2);
      audio.play('slam', 0.6);
      const base = this.angP() + s * (Math.PI / dirs);
      for (let i = 0; i < dirs; i++) {
        const a = base + (i / dirs) * TAU;
        for (let k = 1; k <= S.steps; k++) {
          const x = this.x + Math.cos(a) * k * S.spacing;
          const y = this.y + Math.sin(a) * k * S.spacing;
          if (!g.room!.isFree(x, y, 4)) break;
          g.zone('circle', x, y, S.r, {
            delay: S.delay + k * S.stepDelay, dmg: H.spikes.dmg, color: '170,220,255', by: 'un pic de glace',
            onBoom: () => { for (let j = 0; j < 3; j++) g.fx.particle({ x: x + rand(-14, 14), y, vy: -200, color: '#e8f6ff', size: 4, life: 0.35, kind: 'shard' }); },
          });
        }
      }
      yield S.delay + S.between;
      this.raise = 0;
    }
    yield S.end;
  }

  /** Huge snowballs roll down the arena and shatter against the walls. */
  private *avalanche(): Gen {
    const g = this.g;
    const room = g.room!;
    const A2 = HR.avalanche;
    this.raise = 1;
    audio.play('roar', 0.5);
    g.shake(8, 0.6);
    yield A2.windup;
    const n = A2.balls;
    const lanes = Array.from({ length: n }, (_, i) => (i + 0.5) / n).sort(() => Math.random() - 0.5);
    for (let i = 0; i < n; i++) {
      // every other snowball rolls down the player's lane
      const x = i % 2 ? clamp(this.predict(A2.lead).x, 60, room.w - 60) : 60 + lanes[i] * (room.w - 120);
      g.zone('line', x, 20, room.h - 40, { ang: Math.PI / 2, w: A2.laneWidth, delay: A2.warn, dmg: 0, color: '200,235,255' });
      yield A2.gap;
      const life = (room.h - 40) / A2.speed;
      g.addBullet(x, 10, Math.PI / 2 + rand(-A2.jitter, A2.jitter), A2.speed, H.avalanche.dmg, '#f4faff', A2.r, {
        life, shape: 'orb', hard: true, burst: { n: A2.burst, speed: A2.burstSpeed, dmg: H.avalancheBurst.dmg, color: '#cfeeff', r: A2.burstR },
      });
    }
    this.raise = 0;
    yield A2.end;
  }

}

// ======================================================================
// Aethon — le Souverain Déchu : lames spectrales, rayons, jugement, ruées
// ======================================================================
const AE = BOSS_AI.guardians[4];
class Aethon extends Boss {
  name = 'Aethon';
  title = 'le Souverain Déchu';
  protected shotColor = '#ffe9a0';
  protected shotShape: BulletOpts['shape'] = 'blade';
  constructor(x: number, y: number, s: number) { super(x, y, 4, Math.round(BOSS.hp[4] * s)); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'blades', w: AE.w.blades, range: 'far', run: () => this.blades() },
      { id: 'beams', w: AE.w.beams, run: () => this.beams() },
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

  private *beams(): Gen {
    const g = this.g;
    const B = AE.beams;
    const lines = this.ph(B.lines);
    const reps = this.ph(B.reps);
    let base = this.angP();
    this.raise = 1;
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < lines; i++) {
        g.zone('line', this.x, this.y, B.length, { ang: base + (i * TAU) / lines, w: B.width, delay: B.delay * this.k, dmg: Ae.beams.dmg, color: '255,225,120', by: this.name });
      }
      base += TAU / lines / 2;
      audio.play('charge', 0.5);
      yield B.gap * this.k;
    }
    this.raise = 0;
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

  private *dashSlash(): Gen {
    const g = this.g;
    const D = AE.dash;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      // tracks the player during most of the wind-up, then locks onto where they are heading
      const T = D.aim * this.k;
      this.face = this.angP();
      this.raise = 1;
      // the telegraph follows this.face
      g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 640, ang: this.face, w: this.r, t: 0, max: T, color: '255,220,120', follow: this });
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
        g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 40 + rand(-20, 20), color: '#fff2c0', size: 3, life: 0.35 });
        if (!hit && this.touchPlayer(g, D.hitPad)) { hit = true; g.damagePlayer(Ae.dash.dmg, this.x, this.y, this.name); }
      });
      this.raise = 0;
      yield D.recover * this.k;
    }
    yield D.end;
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

export function createBoss(biome: number, x: number, y: number, hpScale: number): Boss {
  if (biome === 0) return new Morthra(x, y, hpScale);
  if (biome === 1) return new Vulkar(x, y, hpScale);
  if (biome === 2) return new Nerea(x, y, hpScale);
  if (biome === 3) return new Hrimgar(x, y, hpScale);
  return new Aethon(x, y, hpScale);
}
