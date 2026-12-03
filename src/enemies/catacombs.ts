// Enemies: CATACOMBES
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { TAU, angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const SHADE = MOB_AI.shade;
export class Shade extends Enemy {
  kind = 'shade' as const;
  name = 'Spectre';
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('shade', s, tier), tier); this.applyStats('shade'); }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < SHADE.reach) {
          this.state = 'windup';
          this.st = SHADE.windup - this.tier * SHADE.windupPerBiome;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          this.lungeWarn(g, SHADE.lungeSpeed, SHADE.lunge, SHADE.hitPad, '255,60,60');
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = SHADE.lunge; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * SHADE.lungeSpeed * dt;
        this.y += this.dir.y * SHADE.lungeSpeed * dt;
        if (!this.struck && this.touchPlayer(g, SHADE.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.shade.lunge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = SHADE.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

const ARCHER = MOB_AI.archer;
export class Archer extends Enemy {
  kind = 'archer' as const;
  name = 'Archer d’Os';
  private cd = rand(...ARCHER.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('archer', s, tier), tier); this.applyStats('archer'); }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.kite(g, dt, ...ARCHER.kite);
        if (this.cd <= 0 && d < ARCHER.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = ARCHER.aim;
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: ARCHER.range, ang: a, w: 2, t: 0, max: ARCHER.aim, color: '255,80,80', follow: this });
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > ARCHER.lockAt) this.face = a;
        if (this.st <= 0) {
          g.addBullet(this.x, this.y - 12, this.face, ARCHER.arrowSpeed, mobDmg(MOB_ATK.archer.arrow, this.tier), '#ff6060', ARCHER.arrowR, { shape: 'blade' });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...ARCHER.cd);
        }
        break;
    }
  }
}


const SKELETON = MOB_AI.skeleton;
export class Skeleton extends Enemy {
  kind = 'skeleton' as const;
  name = 'Squelette';
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, ...body('skeleton', s, tier), tier);
    this.applyStats('skeleton');
    this.spawnColor = '#5aff8c';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < SKELETON.reach) {
          this.state = 'windup';
          this.st = SKELETON.windup;
          g.zone('cone', this.x, this.y, SKELETON.coneR, { ang: this.face, w: SKELETON.coneW, delay: SKELETON.windup, dmg: mobDmg(MOB_ATK.skeleton.slash, this.tier), follow: this, by: this.name });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = SKELETON.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

const NECRO = MOB_AI.necro;
export class Necro extends Enemy {
  kind = 'necro' as const;
  name = 'Nécromancien';
  private cd = rand(...NECRO.firstCd);
  private boltCd = rand(...NECRO.firstBolt);
  private minions: Enemy[] = [];
  private spots: { x: number; y: number }[] = [];
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('necro', s, tier), tier); this.applyStats('necro'); }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    this.minions = this.minions.filter((m) => m.alive);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...NECRO.kite);
        this.cd -= dt;
        this.boltCd -= dt;
        if (this.cd <= 0 && this.minions.length < NECRO.maxMinions) {
          this.state = 'cast';
          this.st = NECRO.cast;
          this.spots = [];
          for (let i = 0; i < NECRO.summons; i++) {
            const ang = rand(0, TAU);
            const sx = this.x + Math.cos(ang) * rand(...NECRO.summonDist);
            const sy = this.y + Math.sin(ang) * rand(...NECRO.summonDist);
            if (g.room!.isFree(sx, sy, 16)) {
              this.spots.push({ x: sx, y: sy });
              g.addTelegraph({ kind: 'circle', x: sx, y: sy, r: NECRO.summonMark, ang: 0, w: 0, t: 0, max: NECRO.cast, color: '90,255,150' });
            }
          }
          audio.play('spawn', 0.6);
        } else if (this.boltCd <= 0 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.boltCd = rand(...NECRO.boltCd);
          g.addBullet(this.x, this.y - 34, a, NECRO.boltSpeed, mobDmg(MOB_ATK.necro.skull, this.tier), '#7dff9a', NECRO.boltR, { turn: NECRO.boltTurn, life: NECRO.boltLife, shape: 'skull' });
          audio.play('shoot');
        }
        break;
      case 'cast':
        this.st -= dt;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 50, vy: -60, color: '#7dff9a', size: 2.5, life: 0.5, kind: 'ember' });
        if (this.st <= 0) {
          for (const s of this.spots) {
            const m = g.spawnEnemy('skeleton', s.x, s.y, true);
            m.spawnT = m.spawnDur = NECRO.minionSpawn;
            this.minions.push(m);
          }
          this.state = 'chase';
          this.cd = rand(...NECRO.cd);
        }
        break;
    }
  }
}

const BRUTE = MOB_AI.brute;
export class Brute extends Enemy {
  kind = 'brute' as const;
  name = 'Colosse d’Os';
  private tx = 0;
  private ty = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('brute', s, tier), tier); this.applyStats('brute'); }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < BRUTE.reach) {
          this.state = 'windup';
          this.st = BRUTE.windup;
          this.tx = this.x + Math.cos(this.face) * BRUTE.slamAhead;
          this.ty = this.y + Math.sin(this.face) * BRUTE.slamAhead;
          g.zone('circle', this.tx, this.ty, BRUTE.slamR, { delay: BRUTE.windup, dmg: mobDmg(MOB_ATK.brute.slam, this.tier), by: this.name, onBoom: () => { g.shake(6, 0.2); audio.play('slam'); } });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = BRUTE.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}
