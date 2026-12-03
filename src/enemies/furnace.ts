// Enemies: FOURNAISE
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, MOBS, mobDmg } from '../balance';
import { angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const CHARGER = MOB_AI.charger;
export class Charger extends Enemy {
  kind = 'charger' as const;
  name = 'Bélier Infernal';
  private cd = rand(...CHARGER.firstCd);
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('charger', s, tier), tier); this.applyStats('charger'); }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.moveToward(p.x, p.y, this.speed, dt);
        if (this.cd <= 0 && d < CHARGER.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = CHARGER.aim;
          this.face = a;
          this.lungeWarn(g, CHARGER.chargeSpeed + this.tier * CHARGER.chargeSpeedPerBiome, CHARGER.charge, CHARGER.hitPad, '255,80,40');
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > CHARGER.lockAt) this.face = a;
        if (Math.random() < 0.4) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y + 6, vx: -Math.cos(this.face) * 80, vy: -Math.sin(this.face) * 80, color: 'rgba(160,120,90,0.6)', size: 5, kind: 'smoke', glow: false, life: 0.5 });
        if (this.st <= 0) {
          this.state = 'charge';
          this.st = CHARGER.charge;
          this.struck = false;
          this.hitWall = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.7);
        }
        break;
      case 'charge': {
        this.st -= dt;
        const sp = CHARGER.chargeSpeed + this.tier * CHARGER.chargeSpeedPerBiome;
        this.x += this.dir.x * sp * dt;
        this.y += this.dir.y * sp * dt;
        if (Math.random() < 0.6) g.fx.particle({ x: this.x, y: this.y + 8, color: 'rgba(160,120,90,0.6)', size: 6, kind: 'smoke', glow: false, life: 0.4 });
        if (!this.struck && this.touchPlayer(g, CHARGER.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.charger.charge, this.tier), this.x, this.y, this.name); }
        if (this.hitWall) {
          this.stun = CHARGER.wallStun;
          g.shake(5, 0.15);
          audio.play('slam', 0.6);
          g.fx.burst(this.x + this.dir.x * this.r, this.y + this.dir.y * this.r, 14, '#ffd27a', 300, 3, 0.4);
          this.state = 'recover';
          this.st = CHARGER.wallRecover;
        } else if (this.st <= 0) { this.state = 'recover'; this.st = CHARGER.recover; }
        break;
      }
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...CHARGER.cd); }
        break;
    }
    this.hitWall = false;
  }
}

const BOMBER = MOB_AI.bomber;
export class Bomber extends Enemy {
  kind = 'bomber' as const;
  name = 'Braise Vive';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('bomber', s, tier), tier); this.applyStats('bomber'); this.spawnColor = '#ff8a2a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.moveToward(p.x + Math.sin(this.anim * 3) * BOMBER.weave, p.y + Math.cos(this.anim * 3) * BOMBER.weave, this.speed, dt);
        if (d < BOMBER.reach) {
          this.state = 'fuse';
          this.st = BOMBER.fuse;
          g.addTelegraph({ kind: 'circle', x: this.x, y: this.y, r: MOBS.bomberRadius, ang: 0, w: 0, t: 0, max: this.st, color: '255,120,40', follow: this });
          audio.play('charge', 0.5);
        }
        break;
      case 'fuse':
        this.st -= dt;
        if (this.st <= 0) g.explodeBomber(this);
        break;
    }
  }
}

const SALAMANDER = MOB_AI.salamander;
export class Salamander extends Enemy {
  kind = 'salamander' as const;
  name = 'Salamandre';
  private cd = rand(...SALAMANDER.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('salamander', s, tier), tier); this.applyStats('salamander'); this.spawnColor = '#ff8a2a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    const S = SALAMANDER;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0 && d < S.range) { this.state = 'aim'; this.st = S.aim; }
        break;
      case 'aim':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          for (let i = 0; i < S.spits; i++) {
            const tx = p.x + (i === 0 ? 0 : rand(-S.scatter, S.scatter)) + p.vx * S.lead;
            const ty = p.y + (i === 0 ? 0 : rand(-S.scatter, S.scatter)) + p.vy * S.lead;
            const dur = S.flight + i * S.flightStep;
            g.lob(this.x, this.y - 16, tx, ty, dur, '#ff7a2a', 120, 9);
            g.zone('circle', tx, ty, S.spitR, {
              delay: dur, dmg: mobDmg(MOB_ATK.salamander.spit, this.tier), color: '255,120,40', by: this.name,
              onBoom: () => g.addPool(tx, ty, S.poolR, S.poolLife, mobDmg(MOB_ATK.salamander.pool, this.tier), '#ff6a1a'),
            });
          }
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...S.cd);
        }
        break;
    }
  }
}

const GOLEM = MOB_AI.golem;
export class Golem extends Enemy {
  kind = 'golem' as const;
  name = 'Golem de Magma';
  private tx = 0;
  private ty = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('golem', s, tier), tier); this.applyStats('golem'); this.spawnColor = '#ff6a1a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < GOLEM.reach) {
          this.state = 'windup';
          this.st = GOLEM.windup;
          const tx = this.x + Math.cos(this.face) * GOLEM.slamAhead;
          const ty = this.y + Math.sin(this.face) * GOLEM.slamAhead;
          this.tx = tx;
          this.ty = ty;
          g.zone('circle', tx, ty, GOLEM.slamR, {
            delay: GOLEM.windup, dmg: mobDmg(MOB_ATK.golem.slam, this.tier), color: '255,90,30', by: this.name,
            onBoom: () => { g.addPool(tx, ty, GOLEM.poolR, GOLEM.poolLife, mobDmg(MOB_ATK.golem.pool, this.tier), '#ff5a10'); g.shake(7, 0.2); audio.play('slam'); },
          });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = GOLEM.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
  onDeath(g: Game) {
    for (const s of [-1, 1]) {
      const m = g.spawnEnemy('magmalet', this.x + s * 22, this.y + 6, true);
      m.spawnT = m.spawnDur = GOLEM.minionSpawn;
    }
    g.addPool(this.x, this.y, GOLEM.deathPoolR, GOLEM.deathPoolLife, mobDmg(MOB_ATK.golem.pool, this.tier), '#ff5a10');
  }
}

const MAGMALET = MOB_AI.magmalet;
export class Magmalet extends Enemy {
  kind = 'magmalet' as const;
  name = 'Magmalet';
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('magmalet', s, tier), tier); this.applyStats('magmalet'); this.spawnColor = '#ff6a1a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < MAGMALET.reach) {
          this.state = 'windup';
          this.st = MAGMALET.windup;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          this.lungeWarn(g, MAGMALET.lungeSpeed, MAGMALET.lunge, MAGMALET.hitPad, '255,100,40');
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = MAGMALET.lunge; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * MAGMALET.lungeSpeed * dt;
        this.y += this.dir.y * MAGMALET.lungeSpeed * dt;
        if (!this.struck && this.touchPlayer(g, MAGMALET.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.magmalet.lunge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = MAGMALET.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}
