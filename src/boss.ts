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
const [A, V, N, H, Ae, Go, Gr, Ma, Lu, Ny] = BOSS_ATK;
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
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 0, s, tier); }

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
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 1, s, tier); }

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
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 2, s, tier); }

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
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 3, s, tier); }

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
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 4, s, tier); }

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

// ======================================================================
// Gorgoth — Ogre des Ronces : ronces, piétinement, graines, charge, spores
// ======================================================================
const GO = BOSS_AI.guardians[5];
class Gorgoth extends Boss {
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

// ======================================================================
// Gromm — le Foreur des Profondeurs : forage, dynamite, éboulement, wagonnets, moulinet
// ======================================================================
const GR = BOSS_AI.guardians[6];
class Gromm extends Boss {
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
      { id: 'carts', w: GR.w.carts, run: () => this.carts() },
      { id: 'sweep', w: GR.w.sweep, range: 'near', run: () => this.sweep() },
      { id: 'summon', w: GR.w.summon, run: () => this.summonPattern() },
    ];
  }

  /** Digs in; his mound follows the player for a moment, then he bursts out. */
  private *drill(): Gen {
    const g = this.g;
    const D = GR.drill;
    const n = this.ph(D.reps);
    for (let i = 0; i < n; i++) {
      audio.play('slam', 0.5);
      g.fx.burst(this.x, this.y, 20, '#a08060', 260, 5, 0.5, 'smoke', false);
      yield* this.during(D.sink, (dt) => { this.hidden = Math.min(1, this.hidden + dt / D.sink); });
      const p = g.player;
      const T = D.time * this.k;
      const z = g.zone('circle', p.x, p.y, D.r, { delay: T, dmg: Gr.drill.dmg, color: '220,170,90', by: this.name });
      const ring = Array.from({ length: D.ring }, (_, j) => (j / D.ring) * TAU + i * D.ringTwist);
      const lanes = this.warnBurst(z.x, z.y, ring, T, '255,192,112', this.r * 0.5);
      yield* this.during(T, (_dt, e) => {
        if (e < T * D.follow) { z.x += (p.x - z.x) * 0.11; z.y += (p.y - z.y) * 0.11; }
        this.x = z.x;
        this.y = z.y;
        lanes.x = z.x;
        lanes.y = z.y;
        if (Math.random() < 0.5) g.fx.particle({ x: z.x + rand(-40, 40), y: z.y + rand(-20, 20), vy: -60, color: 'rgba(170,130,90,0.7)', size: 4, life: 0.5, kind: 'smoke', glow: false });
      });
      if (!g.room!.isFree(this.x, this.y, this.r)) { this.x = g.room!.w / 2; this.y = g.room!.h / 2; }
      this.hidden = 0;
      g.shake(12, 0.35);
      audio.play('slam', 1);
      g.fx.burst(this.x, this.y, 40, '#b09070', 420, 6, 0.7, 'smoke', false);
      for (const a of ring) g.addBullet(this.x, this.y, a, D.ringSpeed, Gr.drillRing.dmg, '#ffc070', D.ringR, { shape: 'shard' });
      yield D.recover * this.k;
    }
  }

  private *dynamite(): Gen {
    const g = this.g;
    const room = g.room!;
    const D = GR.dynamite;
    const n = this.ph(D.count);
    const shards = this.ph(D.shards);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const d = pickIn(D.flight);
      const aimed = i < 2;
      const c = aimed ? this.predict(D.lead[i]) : g.player;
      const off = aimed ? 0 : pickIn(D.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(this.x, this.y - 60, tx, ty, d, '#ff5a3a', 150, 7);
      g.zone('circle', tx, ty, D.r, {
        delay: d + D.fuse, dmg: Gr.dynamite.dmg, color: '255,140,50', by: this.name,
        onBoom: () => {
          g.shake(5, 0.15);
          g.fx.burst(tx, ty, 20, '#b09070', 300, 5, 0.5, 'smoke', false);
          for (let j = 0; j < shards; j++) g.addBullet(tx, ty, (j / shards) * TAU + rand(0, 0.5), D.shardSpeed, Gr.dynamiteShard.dmg, '#ffc070', D.shardR, { shape: 'shard' });
        },
      });
      audio.play('shoot', 0.6);
      yield D.gap * this.k;
    }
    this.raise = 0;
    yield D.end;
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

  /** Rails across the arena light up, then the carts pass: up and down, then side to side. */
  private *carts(): Gen {
    const g = this.g;
    const room = g.room!;
    const C = GR.carts;
    for (let r = 0; r < C.reps; r++) {
      const n = this.ph(C.lines);
      const q = this.predict(C.lead);
      const vertical = r % 2 === 0;
      this.raise = 1;
      for (let j = 0; j < n; j++) {
        const off = (j - (n - 1) / 2) * C.spacing;
        if (vertical) {
          const x = q.x + off;
          if (x > 20 && x < room.w - 20) g.zone('line', x, 0, room.h, { ang: Math.PI / 2, w: C.width, delay: C.delay * this.k, dmg: Gr.carts.dmg, color: '255,180,80', by: this.name });
        } else {
          const y = q.y + off;
          if (y > 20 && y < room.h - 20) g.zone('line', 0, y, room.w, { ang: 0, w: C.width, delay: C.delay * this.k, dmg: Gr.carts.dmg, color: '255,180,80', by: this.name });
        }
      }
      audio.play('charge', 0.5);
      yield C.delay * this.k;
      audio.play('dash');
      g.shake(5, 0.2);
      yield C.gap * this.k;
    }
    this.raise = 0;
    yield C.end;
  }

  private *sweep(): Gen {
    const g = this.g;
    const S = GR.sweep;
    const n = this.ph(S.spins);
    for (let i = 0; i < n; i++) {
      this.raise = 1;
      g.zone('circle', this.x, this.y, S.r, { delay: S.windup * this.k, dmg: Gr.sweep.dmg, color: '255,160,60', follow: this, by: this.name });
      yield S.windup * this.k;
      this.raise = -1;
      audio.play('swingHeavy');
      g.shake(6, 0.2);
      yield S.gap * this.k;
    }
    this.raise = 0;
    yield S.recover * this.k;
  }
}

// ======================================================================
// Malvoisin — Médecin de la Peste : fioles, nuée, seringues, repli, peste
// ======================================================================
const MA = BOSS_AI.guardians[7];
class Malvoisin extends Boss {
  name = 'Malvoisin';
  title = 'Médecin de la Peste';
  protected shotColor = '#b0ff6a';
  protected shotShape: BulletOpts['shape'] = 'bubble';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 7, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'flasks', w: MA.w.flasks, range: 'far', run: () => this.flasks() },
      { id: 'swarm', w: MA.w.swarm, range: 'far', run: () => this.swarm() },
      { id: 'syringes', w: MA.w.syringes, run: () => this.syringes() },
      { id: 'retreat', w: MA.w.retreat, range: 'near', run: () => this.retreat() },
      { id: 'plague', w: MA.w.plague, p2: true, run: () => this.plague() },
      { id: 'summon', w: MA.w.summon, run: () => this.summonPattern() },
    ];
  }

  private *flasks(): Gen {
    const g = this.g;
    const room = g.room!;
    const F = MA.flasks;
    const n = this.ph(F.count);
    this.raise = 1;
    for (let i = 0; i < n; i++) {
      const d = pickIn(F.flight);
      const aimed = i < 2;
      const c = aimed ? this.predict(F.lead[i]) : g.player;
      const off = aimed ? 0 : pickIn(F.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(this.x, this.y - 70, tx, ty, d, '#b0ff6a', 160, 9);
      g.zone('circle', tx, ty, F.r, { delay: d, dmg: Ma.flasks.dmg, color: '170,230,90', by: this.name, onBoom: () => { g.addPool(tx, ty, F.poolR, F.poolLife, Ma.flaskPool.dmg, '#7ab030', 'les fioles de Malvoisin'); audio.play('pop', 0.5); } });
      yield F.gap * this.k;
    }
    this.raise = 0;
    yield F.end;
  }

  /** Slow homing bubbles. */
  private *swarm(): Gen {
    const g = this.g;
    const S = MA.swarm;
    const v = this.ph(S.volleys);
    this.raise = 1;
    for (let i = 0; i < v; i++) {
      const base = this.angP();
      for (let j = 0; j < S.n; j++) g.addBullet(this.x, this.y - 50, base + (j - (S.n - 1) / 2) * S.spread, S.speed, Ma.swarm.dmg, '#b0ff6a', S.r, { turn: S.turn, life: S.life, shape: 'bubble' });
      audio.play('pop', 0.6);
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  private *syringes(): Gen {
    const g = this.g;
    const S = MA.syringes;
    const v = this.ph(S.volleys);
    for (let i = 0; i < v; i++) {
      const base = this.lead(this.x, this.y - 40, S.speed, S.lead) + (i % 2) * S.spread * 0.5;
      this.face = base;
      this.raise = 1;
      for (let j = 0; j < S.n; j++) g.addBullet(this.x, this.y - 40, base + (j - (S.n - 1) / 2) * S.spread, S.speed, Ma.syringes.dmg, '#e0ffd0', S.r, { shape: 'blade' });
      audio.play('shoot');
      yield S.between * this.k;
    }
    this.raise = 0;
    yield S.end;
  }

  /** Leaps away from the player; where he stood, a pool and a ring of bubbles. */
  private *retreat(): Gen {
    const g = this.g;
    const room = g.room!;
    const R = MA.retreat;
    this.raise = 1;
    yield R.windup * this.k;
    const sx = this.x;
    const sy = this.y;
    let tx = sx;
    let ty = sy;
    for (let k = 0; k < 10; k++) {
      const a = this.angP() + Math.PI + rand(-R.spread, R.spread);
      const x = clamp(sx + Math.cos(a) * R.dist, 120, room.w - 120);
      const y = clamp(sy + Math.sin(a) * R.dist, 140, room.h - 140);
      if (room.isFree(x, y, this.r)) { tx = x; ty = y; break; }
    }
    const ring = Array.from({ length: R.ring }, (_, j) => (j / R.ring) * TAU + rand(0, 0.3));
    this.warnBurst(sx, sy, ring, R.time, '176,255,106', 20);
    g.addPool(sx, sy, R.poolR, R.poolLife, Ma.retreatPool.dmg, '#7ab030', 'la flaque de Malvoisin');
    audio.play('dash');
    yield* this.during(R.time, (_dt, e) => {
      const t = Math.min(1, e / R.time);
      this.x = sx + (tx - sx) * t;
      this.y = sy + (ty - sy) * t;
      this.airborne = 1;
      this.airH = Math.sin(t * Math.PI) * 120;
    });
    this.airborne = 0;
    this.airH = 0;
    for (const a of ring) g.addBullet(sx, sy, a, R.ringSpeed, Ma.retreatRing.dmg, '#b0ff6a', R.ringR, { shape: 'bubble' });
    audio.play('pop');
    this.raise = 0;
    yield R.end;
  }

  private *plague(): Gen {
    const g = this.g;
    const S = MA.plague;
    const rings = this.ph(S.rings);
    const ring = (b: number) => Array.from({ length: S.bullets }, (_, i) => (i / S.bullets) * TAU + b * S.twist);
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, ring(0), S.warn * this.k, '176,255,106');
    yield S.warn * this.k;
    for (let b = 0; b < rings; b++) {
      for (const a of ring(b)) g.addBullet(this.x, this.y - 40, a, S.speed, Ma.plague.dmg, '#b0ff6a', S.r, { shape: 'bubble' });
      if (b + 1 < rings) this.warnBurst(this.x, this.y - 40, ring(b + 1), S.gap, '176,255,106');
      audio.play('pop', 0.6);
      yield S.gap;
    }
    this.raise = 0;
    yield S.end;
  }
}

// ======================================================================
// Lunelle — Reine des Bois : pluie de lune, croissants, racines, envol, ronde d'étoiles
// ======================================================================
const LU = BOSS_AI.guardians[8];
class Lunelle extends Boss {
  name = 'Lunelle';
  title = 'Reine des Bois';
  feminine = true;
  protected shotColor = '#c8d8ff';
  protected shotShape: BulletOpts['shape'] = 'shard';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 8, s, tier); }

  protected patterns(): PatternDef[] {
    return [
      { id: 'moonfall', w: LU.w.moonfall, range: 'far', run: () => this.moonfall() },
      { id: 'crescents', w: LU.w.crescents, range: 'far', run: () => this.crescents() },
      { id: 'roots', w: LU.w.roots, run: () => this.roots() },
      { id: 'flit', w: LU.w.flit, range: 'near', run: () => this.flit() },
      { id: 'stars', w: LU.w.stars, p2: true, run: () => this.stars() },
      { id: 'summon', w: LU.w.summon, run: () => this.summonPattern() },
    ];
  }

  private *moonfall(): Gen {
    const g = this.g;
    const room = g.room!;
    const M = LU.moonfall;
    const n = this.ph(M.count);
    this.raise = 1;
    audio.play('charge', 0.5);
    for (let i = 0; i < n; i++) {
      const d = pickIn(M.fall);
      const aimed = i % M.aimedEvery === 0;
      const c = aimed ? this.predict(d * M.lead) : g.player;
      const off = aimed ? 0 : pickIn(M.scatter);
      const a = rand(0, TAU);
      const tx = clamp(c.x + Math.cos(a) * off, 40, room.w - 40);
      const ty = clamp(c.y + Math.sin(a) * off, 40, room.h - 40);
      g.lob(tx, ty - 700, tx, ty, d, '#dfe8ff', 0, 8);
      g.zone('circle', tx, ty, M.r, { delay: d, dmg: Lu.moonfall.dmg, color: '200,220,255', by: this.name });
      yield M.gap * this.k;
    }
    this.raise = 0;
    yield M.end;
  }

  /** Arcs of bullets aimed at the player; their lanes show during the wind-up. */
  private *crescents(): Gen {
    const g = this.g;
    const C = LU.crescents;
    const waves = this.ph(C.waves);
    for (let w = 0; w < waves; w++) {
      const base = this.lead(this.x, this.y - 40, C.speed, C.lead);
      const angs = Array.from({ length: C.n }, (_, j) => base + (j / (C.n - 1) - 0.5) * C.arc);
      this.face = base;
      this.raise = 1;
      this.warnBurst(this.x, this.y - 40, angs, C.windup * this.k, '200,216,255');
      yield C.windup * this.k;
      this.raise = -1;
      for (const a of angs) g.addBullet(this.x, this.y - 40, a, C.speed, Lu.crescents.dmg, '#dfe8ff', C.r, { shape: 'shard' });
      audio.play('shoot');
      yield C.between * this.k;
    }
    this.raise = 0;
    yield C.end;
  }

  /** Lines of roots march toward the player, turning a little at each step. */
  private *roots(): Gen {
    const g = this.g;
    const R = LU.roots;
    const n = this.ph(R.lines);
    const a0 = this.angP();
    const lines = Array.from({ length: n }, (_, i) => ({ x: this.x, y: this.y, ang: a0 + (i - (n - 1) / 2) * R.spread }));
    this.raise = 1;
    audio.play('charge', 0.4);
    for (let s = 0; s < R.steps; s++) {
      const p = g.player;
      for (const l of lines) {
        l.ang += clamp(angleDiff(l.ang, angleTo(l.x, l.y, p.x, p.y)), -R.turn, R.turn);
        l.x += Math.cos(l.ang) * R.spacing;
        l.y += Math.sin(l.ang) * R.spacing;
        g.zone('circle', l.x, l.y, R.r, { delay: R.delay, dmg: Lu.roots.dmg, color: '120,200,140', by: this.name });
      }
      yield R.stepDelay;
    }
    this.raise = 0;
    yield R.delay + R.end;
  }

  /** Vanishes and reappears away from the player; where she stood, a burst of stars. */
  private *flit(): Gen {
    const g = this.g;
    const room = g.room!;
    const F = LU.flit;
    const n = this.ph(F.reps);
    for (let i = 0; i < n; i++) {
      audio.play('doom', 0.4);
      yield* this.during(F.vanish, (dt) => { this.hidden = Math.min(1, this.hidden + dt / F.vanish); });
      const sx = this.x;
      const sy = this.y;
      const p = g.player;
      for (let k = 0; k < 14; k++) {
        const a = rand(0, TAU);
        const d = pickIn(F.dist);
        const tx = clamp(p.x + Math.cos(a) * d, 120, room.w - 120);
        const ty = clamp(p.y + Math.sin(a) * d, 140, room.h - 140);
        if (room.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
      }
      const ring = Array.from({ length: F.burst }, (_, j) => (j / F.burst) * TAU + rand(0, 0.3));
      this.warnBurst(sx, sy - 30, ring, F.warn, '200,216,255', 16);
      yield* this.during(F.appear, (dt) => { this.hidden = Math.max(0, this.hidden - dt / F.appear); });
      this.hidden = 0;
      yield Math.max(0.05, F.warn - F.appear);
      for (const a of ring) g.addBullet(sx, sy - 30, a, F.burstSpeed, Lu.flit.dmg, '#dfe8ff', F.burstR, { shape: 'shard' });
      g.fx.burst(sx, sy - 30, 20, '#dfe8ff', 260, 3, 0.4);
      audio.play('shatter', 0.5);
      yield F.recover * this.k;
    }
  }

  private *stars(): Gen {
    const g = this.g;
    const S = LU.stars;
    let spin = rand(0, TAU);
    let emit = 0;
    this.raise = 1;
    audio.play('charge');
    this.warnBurst(this.x, this.y - 40, Array.from({ length: S.arms }, (_, k) => spin + (k / S.arms) * TAU), S.warn * this.k, '200,216,255');
    yield S.warn * this.k;
    yield* this.during(S.time, (dt) => {
      spin += dt * S.spin;
      emit -= dt;
      if (emit <= 0) {
        emit = S.every;
        for (let k = 0; k < S.arms; k++) g.addBullet(this.x, this.y - 40, spin + (k / S.arms) * TAU, S.speed, Lu.stars.dmg, '#dfe8ff', S.r, { shape: 'shard' });
      }
    });
    this.raise = 0;
    yield S.end;
  }
}

// ======================================================================
// Nyxar — l'Œil du Néant : puits, lances, échos, déchirure, ondes
// ======================================================================
const NY = BOSS_AI.guardians[9];
class Nyxar extends Boss {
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
export function createBoss(biome: number, x: number, y: number, hpScale: number, tier: number): Boss {
  switch (biome) {
    case 0: return new Morthra(x, y, hpScale, tier);
    case 1: return new Vulkar(x, y, hpScale, tier);
    case 2: return new Nerea(x, y, hpScale, tier);
    case 3: return new Hrimgar(x, y, hpScale, tier);
    case 4: return new Aethon(x, y, hpScale, tier);
    case 5: return new Gorgoth(x, y, hpScale, tier);
    case 6: return new Gromm(x, y, hpScale, tier);
    case 7: return new Malvoisin(x, y, hpScale, tier);
    case 8: return new Lunelle(x, y, hpScale, tier);
    default: return new Nyxar(x, y, hpScale, tier);
  }
}
