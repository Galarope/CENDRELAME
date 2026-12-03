// Enemies: ABYSSES
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { TAU, angleTo, clamp, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const POISON = '#8aff4a';

const TOAD = MOB_AI.toad;
export class Toad extends Enemy {
  kind = 'toad' as const;
  name = 'Crapaud Vénéneux';
  private cd = rand(...TOAD.firstCd);
  private hopT = rand(...TOAD.firstHop);
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private leapDur = TOAD.leap;
  /** jump height for drawing */
  hop = 0;
  get lift() { return -this.hop; }
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('toad', s, tier), tier); this.applyStats('toad'); this.spawnColor = '#5aff8a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    const T = TOAD;
    switch (this.state) {
      case 'chase': {
        this.face = a;
        // small hops toward the player
        this.hopT -= dt;
        const hopping = this.hopT < T.hop;
        if (hopping) this.moveToward(p.x, p.y, this.speed * T.hopSpeed, dt);
        this.hop = hopping ? Math.sin((this.hopT / T.hop) * Math.PI) * -8 : 0;
        if (this.hopT <= 0) { this.hopT = rand(...T.hopEvery); this.hop = 0; }
        this.cd -= dt;
        if (this.cd <= 0 && d < T.range) {
          this.state = 'crouch';
          this.st = T.crouch;
          const room = g.room!;
          let tx = p.x + p.vx * T.lead;
          let ty = p.y + p.vy * T.lead;
          if (!room.isFree(tx, ty, 20)) { tx = p.x; ty = p.y; }
          this.from = { x: this.x, y: this.y };
          this.to = { x: tx, y: ty };
          g.zone('circle', tx, ty, T.leapR, {
            delay: this.st + this.leapDur, dmg: mobDmg(MOB_ATK.toad.leap, this.tier), color: '140,255,80', by: this.name,
            onBoom: () => { if (this.alive) g.addPool(tx, ty, T.poolR, T.poolLife, mobDmg(MOB_ATK.toad.pool, this.tier), POISON, 'une flaque de poison'); },
          });
        }
        break;
      }
      case 'crouch':
        this.st -= dt;
        this.hop = 0;
        if (this.st <= 0) { this.state = 'leap'; this.st = this.leapDur; audio.play('dash', 0.4); }
        break;
      case 'leap': {
        this.st -= dt;
        const t = clamp(1 - this.st / this.leapDur, 0, 1);
        this.x = this.from.x + (this.to.x - this.from.x) * t;
        this.y = this.from.y + (this.to.y - this.from.y) * t;
        this.hop = -Math.sin(t * Math.PI) * 90;
        if (this.st <= 0) {
          this.hop = 0;
          audio.play('splash', 0.7);
          g.shake(3, 0.1);
          this.state = 'recover';
          this.st = T.recover;
        }
        break;
      }
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...T.cd); }
        break;
    }
  }
}

const JELLY = MOB_AI.jelly;
export class Jelly extends Enemy {
  kind = 'jelly' as const;
  name = 'Méduse Abyssale';
  private cd = rand(...JELLY.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('jelly', s, tier), tier); this.applyStats('jelly'); this.spawnColor = '#7affe0'; }
  think(dt: number, g: Game) {
    const J = JELLY;
    switch (this.state) {
      case 'chase':
        this.kite(g, dt, ...J.kite);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'pulse';
          this.st = J.pulse;
          g.zone('circle', this.x, this.y, J.pulseR, { delay: this.st, dmg: mobDmg(MOB_ATK.jelly.pulse, this.tier), color: '90,255,215', by: this.name, follow: this });
          audio.play('charge', 0.35);
        }
        break;
      case 'pulse':
        this.st -= dt;
        if (this.st <= 0) {
          const off = rand(0, TAU);
          for (let i = 0; i < J.bubbles; i++) g.addBullet(this.x, this.y - 30, off + (i / J.bubbles) * TAU, J.bubbleSpeed, mobDmg(MOB_ATK.jelly.bubbles, this.tier), '#7affe0', J.bubbleR, { life: J.bubbleLife, shape: 'bubble' });
          audio.play('pop', 0.6);
          this.state = 'chase';
          this.cd = rand(...J.cd);
        }
        break;
    }
  }
}

const CRAB = MOB_AI.crab;
export class Crab extends Enemy {
  kind = 'crab' as const;
  name = 'Crabe Cuirassé';
  private cd = rand(...CRAB.firstCd);
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, ...body('crab', s, tier), tier);
    this.applyStats('crab');
    this.spawnColor = '#ff8a5a';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase': {
        this.face = a;
        // sideways scuttle: mostly perpendicular, closing in
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(...CRAB.strafeSwitch); }
        const side = a + (Math.PI / 2) * this.strafeDir;
        const mx = Math.cos(side) * 0.8 + Math.cos(a) * (d > CRAB.closeIn ? 0.7 : -0.2);
        const my = Math.sin(side) * 0.8 + Math.sin(a) * (d > CRAB.closeIn ? 0.7 : -0.2);
        const l = Math.hypot(mx, my) || 1;
        this.x += (mx / l) * this.speed * dt;
        this.y += (my / l) * this.speed * dt;
        this.cd -= dt;
        if (this.cd <= 0 && d < CRAB.reach) {
          this.state = 'pinch';
          this.st = CRAB.pinch;
          g.zone('cone', this.x, this.y, CRAB.coneR, { ang: a, w: CRAB.coneW, delay: this.st, dmg: mobDmg(MOB_ATK.crab.pinch, this.tier), color: '255,120,80', by: this.name, follow: this });
        }
        break;
      }
      case 'pinch':
        this.st -= dt;
        if (this.st <= 0) { audio.play('swingHeavy', 0.7); this.state = 'recover'; this.st = CRAB.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...CRAB.cd); }
        break;
    }
  }
}

const SIREN = MOB_AI.siren;
export class Siren extends Enemy {
  kind = 'siren' as const;
  name = 'Sirène';
  private cd = rand(...SIREN.firstCd);
  private volleys = 0;
  private shot = 0;
  private sub = 0;
  /** 0 = submerged, 1 = surfaced */
  private rise = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('siren', s, tier), tier); this.applyStats('siren'); this.spawnColor = '#5affd8'; }
  get untargetable() { return this.rise < 0.4; }
  get visAlpha() { return this.rise; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const S = SIREN;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'sing'; this.st = S.sing; this.shot = 0; this.sub = 0; audio.play('charge', 0.35); }
        break;
      case 'sing':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          this.sub -= dt;
          if (this.sub <= 0 && this.shot < S.shots) {
            this.sub = S.shotGap;
            const wave = Math.sin(this.shot * 0.9) * S.sway;
            g.addBullet(this.x, this.y - 26, a + wave, S.shotSpeed, mobDmg(MOB_ATK.siren.song, this.tier), '#7affe0', S.shotR, { life: S.shotLife, shape: 'bubble' });
            this.shot++;
            audio.play('shoot', 0.4);
          }
          if (this.shot >= S.shots) {
            this.volleys++;
            if (this.volleys % S.volleysPerDive === 0) { this.state = 'dive'; this.st = S.dive; audio.play('splash', 0.6); }
            else { this.state = 'chase'; this.cd = rand(...S.cd); }
          }
        }
        break;
      case 'dive':
        this.st -= dt;
        this.rise = Math.max(0, this.st / S.dive);
        if (this.st <= 0) { this.state = 'swim'; this.st = S.swim; }
        break;
      case 'swim': {
        // underwater: a ripple glides to a new spot
        this.st -= dt;
        const room = g.room!;
        const tx = p.x + Math.cos(a + Math.PI * 0.6 * this.strafeDir) * S.swimDist;
        const ty = p.y + Math.sin(a + Math.PI * 0.6 * this.strafeDir) * S.swimDist;
        if (room.isFree(tx, ty, 20)) this.moveToward(tx, ty, S.swimSpeed, dt);
        if (Math.random() < 0.3) g.fx.particle({ x: this.x + rand(-12, 12), y: this.y, vy: -30, color: '#bfffee', size: 2, life: 0.4, kind: 'ember' });
        if (this.st <= 0) { this.state = 'surface'; this.st = S.surface; audio.play('splash', 0.5); g.fx.ring(this.x, this.y, 6, 50, '#7affe0', 0.4, 3); }
        break;
      }
      case 'surface':
        this.st -= dt;
        this.rise = 1 - Math.max(0, this.st / S.surface);
        if (this.st <= 0) { this.rise = 1; this.state = 'chase'; this.cd = rand(...S.afterSurface); }
        break;
    }
  }
}

const POLYP = MOB_AI.polyp;
export class Polyp extends Enemy {
  kind = 'polyp' as const;
  name = 'Larve des Abysses';
  private bite = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('polyp', s, tier), tier); this.applyStats('polyp'); this.spawnColor = '#5affd8'; }
  think(dt: number, g: Game) {
    const p = g.player;
    this.face = angleTo(this.x, this.y, p.x, p.y);
    this.bite -= dt;
    this.moveToward(p.x, p.y, this.speed * (0.75 + Math.sin(this.anim * 6) * 0.35), dt);
    if (this.bite <= 0 && this.touchPlayer(g, POLYP.hitPad)) { this.bite = POLYP.biteEvery; g.damagePlayer(mobDmg(MOB_ATK.polyp.bite, this.tier), this.x, this.y, this.name); }
  }
}
