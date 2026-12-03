// Enemies: CITADELLE
import { audio } from '../audio';
import { BULLETS, MOB_AI, MOB_ATK, MOBS, mobDmg } from '../balance';
import { TAU, angleDiff, angleTo, clamp, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const KNIGHT = MOB_AI.knight;
export class Knight extends Enemy {
  kind = 'knight' as const;
  name = 'Chevalier Céleste';
  private combo = 0;
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('knight', s, tier), tier); this.applyStats('knight'); this.spawnColor = '#ffd36b'; }
  blockFactor(fx: number, fy: number) {
    if (this.state === 'tired' || this.stun > 0) return 1;
    return Math.abs(angleDiff(this.face, angleTo(this.x, this.y, fx, fy))) < KNIGHT.shieldArc ? MOBS.knightBlock : 1;
  }
  private turn(dt: number, a: number, rate: number) {
    const d = angleDiff(this.face, a);
    this.face += clamp(d, -rate * dt, rate * dt);
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.turn(dt, a, KNIGHT.turnRate);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < KNIGHT.reach) { this.combo = 0; this.startWindup(g, KNIGHT.windup); }
        break;
      case 'windup':
        this.turn(dt, a, KNIGHT.windupTurnRate);
        this.st -= dt;
        if (this.st <= 0) {
          this.state = 'lunge';
          this.st = KNIGHT.lunge;
          this.struck = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('swing');
        }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * KNIGHT.lungeSpeed * dt;
        this.y += this.dir.y * KNIGHT.lungeSpeed * dt;
        if (!this.struck && this.touchPlayer(g, KNIGHT.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.knight.charge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) {
          this.combo++;
          if (this.combo < KNIGHT.combo) this.startWindup(g, KNIGHT.comboWindup);
          else { this.state = 'tired'; this.st = KNIGHT.tired; }
        }
        break;
      case 'tired':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
  private startWindup(g: Game, t: number) {
    this.state = 'windup';
    this.st = t;
    this.lungeWarn(g, KNIGHT.lungeSpeed, KNIGHT.lunge, KNIGHT.hitPad, '255,200,80', t);
  }
}

const SERAPH = MOB_AI.seraph;
export class Seraph extends Enemy {
  kind = 'seraph' as const;
  name = 'Séraphin';
  private cd = rand(...SERAPH.firstCd);
  private shots = 0;
  private fade = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('seraph', s, tier), tier); this.applyStats('seraph'); this.spawnColor = '#ffe08a'; }
  get untargetable() { return this.fade < 0.5; }
  get visAlpha() { return this.fade; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const S = SERAPH;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'channel'; this.st = S.channel; audio.play('charge', 0.4); }
        break;
      case 'channel':
        this.st -= dt;
        if (this.st <= 0) {
          for (let i = 0; i < S.orbs; i++) {
            const off = (i - (S.orbs - 1) / 2) * S.orbSpread;
            g.addBullet(this.x, this.y - 46, a + off, S.orbSpeed, mobDmg(MOB_ATK.seraph.orbs, this.tier), '#ffd86a', S.orbR, { turn: S.orbTurn, life: S.orbLife, shape: 'orb' });
          }
          audio.play('shoot');
          this.shots++;
          if (this.shots % S.volleysPerBlink === 0) { this.state = 'fadeOut'; this.st = S.fade; }
          else { this.state = 'chase'; this.cd = rand(...S.cd); }
        }
        break;
      case 'fadeOut':
        this.st -= dt;
        this.fade = Math.max(0, this.st / S.fade);
        if (this.st <= 0) {
          const room = g.room!;
          for (let i = 0; i < 20; i++) {
            const ang = rand(0, TAU);
            const tx = p.x + Math.cos(ang) * rand(...S.blinkDist);
            const ty = p.y + Math.sin(ang) * rand(...S.blinkDist);
            if (room.isFree(tx, ty, 20)) { this.x = tx; this.y = ty; break; }
          }
          g.fx.burst(this.x, this.y - 40, 14, '#ffe9a0', 200, 2.5, 0.5);
          this.state = 'fadeIn';
          this.st = S.fade;
        }
        break;
      case 'fadeIn':
        this.st -= dt;
        this.fade = 1 - Math.max(0, this.st / S.fade);
        if (this.st <= 0) { this.fade = 1; this.state = 'chase'; this.cd = rand(...S.afterBlink); }
        break;
    }
  }
}

const DIVER = MOB_AI.diver;
export class Diver extends Enemy {
  kind = 'diver' as const;
  name = 'Éclat Plongeur';
  private cd = rand(...DIVER.firstCd);
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('diver', s, tier), tier); this.applyStats('diver'); this.spawnColor = '#8af0ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        if (d > DIVER.closeIn) this.moveToward(p.x, p.y, this.speed, dt);
        else this.kite(g, dt, ...DIVER.kite, this.speed * DIVER.kiteSpeed);
        if (this.cd <= 0 && d < DIVER.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = DIVER.aim;
          this.lungeWarn(g, DIVER.diveSpeed, DIVER.dive, DIVER.hitPad, '120,220,255');
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > DIVER.lockAt) this.face = a;
        if (this.st <= 0) {
          this.state = 'dive';
          this.st = DIVER.dive;
          this.struck = false;
          this.hitWall = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.5);
        }
        break;
      case 'dive':
        this.st -= dt;
        this.x += this.dir.x * DIVER.diveSpeed * dt;
        this.y += this.dir.y * DIVER.diveSpeed * dt;
        if (Math.random() < 0.8) g.fx.particle({ x: this.x, y: this.y - 24, color: '#bff6ff', size: 2.5, life: 0.3 });
        if (!this.struck && this.touchPlayer(g, DIVER.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.diver.dive, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0 || this.hitWall) { this.state = 'recover'; this.st = DIVER.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...DIVER.cd); }
        break;
    }
    this.hitWall = false;
  }
}

const PRISM = MOB_AI.prism;
export class Prism extends Enemy {
  kind = 'prism' as const;
  name = 'Prisme Sacré';
  private cd = rand(...PRISM.firstCd);
  private mode = 0;
  private rot = 0;
  private timer = 0;
  private spinDir = 1;
  private ringAt = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('prism', s, tier), tier); this.applyStats('prism'); this.spawnColor = '#ff9ad8'; }
  think(dt: number, g: Game) {
    const P = PRISM;
    switch (this.state) {
      case 'chase':
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'charge';
          this.st = P.charge;
          audio.play('charge', 0.4);
          this.mode = (this.mode + 1) % 2;
          // the lanes of the coming ring, or where the stream's arms start
          let lanes: number[];
          if (this.mode === 1) {
            this.rot = angleTo(this.x, this.y, g.player.x, g.player.y) + Math.PI / 4;
            this.spinDir = Math.random() < 0.5 ? 1 : -1;
            lanes = Array.from({ length: P.streamArms }, (_, i) => this.rot + (i * TAU) / P.streamArms);
          } else {
            this.ringAt = rand(0, TAU);
            lanes = Array.from({ length: P.ring }, (_, i) => (i / P.ring) * TAU + this.ringAt);
          }
          g.rays(this.x, this.y - 40, lanes, { inner: this.r, len: BULLETS.rays.length, w: BULLETS.rays.width, delay: P.charge, color: '255,154,216' });
        }
        break;
      case 'charge':
        this.st -= dt;
        if (this.st <= 0) {
          if (this.mode === 1) {
            this.state = 'stream';
            this.st = P.stream;
          } else {
            for (let i = 0; i < P.ring; i++) g.addBullet(this.x, this.y - 40, (i / P.ring) * TAU + this.ringAt, P.ringSpeed, mobDmg(MOB_ATK.prism.ring, this.tier), '#ff9ad8', P.ringR);
            g.fx.ring(this.x, this.y - 40, 10, 60, '#ffc0e8', 0.3, 4);
            audio.play('shoot');
            this.state = 'chase';
            this.cd = rand(...P.ringCd);
          }
        }
        break;
      case 'stream':
        this.st -= dt;
        this.rot += this.spinDir * P.streamTurn * dt;
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = P.streamEvery;
          for (let i = 0; i < P.streamArms; i++) g.addBullet(this.x, this.y - 40, this.rot + (i * TAU) / P.streamArms, P.streamSpeed, mobDmg(MOB_ATK.prism.spin, this.tier), '#ffb0e0', P.streamR);
          audio.play('shoot', 0.35);
        }
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...P.streamCd); }
        break;
    }
  }
}
