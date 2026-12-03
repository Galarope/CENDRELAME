// Enemies: NÉANT MURMURANT
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { TAU, angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const VOIDIMP = MOB_AI.voidimp;
export class VoidImp extends Enemy {
  kind = 'voidimp' as const;
  name = 'Diablotin du Néant';
  private cd = rand(...VOIDIMP.firstCd);
  private hide = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('voidimp', s, tier), tier); this.applyStats('voidimp'); this.spawnColor = '#b47aff'; }
  get untargetable() { return this.hide > 0.5; }
  get visAlpha() { return 1 - this.hide; }
  think(dt: number, g: Game) {
    const p = g.player;
    const V = VOIDIMP;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < V.range) { this.state = 'vanish'; this.st = V.vanish; audio.play('doom', 0.35); }
        break;
      case 'vanish':
        this.st -= dt;
        this.hide = Math.min(1, 1 - this.st / V.vanish);
        if (this.st <= 0) {
          // reappears behind you
          const room = g.room!;
          for (let k = 0; k < 12; k++) {
            const ang = p.facing + Math.PI + (k ? rand(-1.4, 1.4) : 0);
            const tx = p.x + Math.cos(ang) * V.behind;
            const ty = p.y + Math.sin(ang) * V.behind;
            if (room.isFree(tx, ty, this.r)) { this.x = tx; this.y = ty; break; }
          }
          g.fx.burst(this.x, this.y - 20, 14, '#b47aff', 220, 3, 0.4);
          this.face = angleTo(this.x, this.y, p.x, p.y);
          this.state = 'windup';
          this.st = V.windup;
          g.zone('cone', this.x, this.y, V.coneR, { ang: this.face, w: V.coneW, delay: V.windup, dmg: mobDmg(MOB_ATK.voidimp.slash, this.tier), color: '180,110,255', follow: this, by: this.name, onBoom: () => audio.play('swing', 0.6) });
        }
        break;
      case 'windup':
        this.st -= dt;
        this.hide = Math.max(0, this.hide - dt / V.appear);
        if (this.st <= 0) { this.hide = 0; this.state = 'recover'; this.st = V.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...V.cd); }
        break;
    }
  }
}

const BLOB = MOB_AI.blob;
export class Blob extends Enemy {
  kind = 'blob' as const;
  name = 'Masse Informe';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('blob', s, tier), tier); this.applyStats('blob'); this.spawnColor = '#b47aff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const B = BLOB;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (dist(this.x, this.y, p.x, p.y) < B.reach) {
          this.state = 'windup';
          this.st = B.windup;
          g.zone('circle', this.x, this.y, B.slamR, { delay: B.windup, dmg: mobDmg(MOB_ATK.blob.slam, this.tier), color: '180,110,255', follow: this, by: this.name, onBoom: () => audio.play('slam', 0.5) });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = B.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
  onDeath(g: Game) {
    for (let i = 0; i < BLOB.splits; i++) {
      const ang = (i / BLOB.splits) * TAU;
      const m = g.spawnEnemy('splitling', this.x + Math.cos(ang) * 24, this.y + Math.sin(ang) * 24, true);
      m.spawnT = m.spawnDur = BLOB.splitSpawn;
    }
  }
}

const ASTRO = MOB_AI.astromancer;
export class Astromancer extends Enemy {
  kind = 'astromancer' as const;
  name = 'Astromancien';
  private cd = rand(...ASTRO.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('astromancer', s, tier), tier); this.applyStats('astromancer'); this.spawnColor = '#c890ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const A = ASTRO;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...A.kite);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < A.range) { this.state = 'channel'; this.st = A.channel; audio.play('charge', 0.35); }
        break;
      case 'channel':
        this.st -= dt;
        this.face = a;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-8, 8), y: this.y - 34, vy: -30, color: '#e0c0ff', size: 2.5, life: 0.4, kind: 'ember' });
        if (this.st <= 0) {
          // a slow star that bursts into a ring of shards
          g.addBullet(this.x, this.y - 24, a, A.orbSpeed, mobDmg(MOB_ATK.astromancer.orb, this.tier), '#c890ff', A.orbR, {
            life: A.burstAfter, shape: 'orb', hard: true,
            burst: { n: A.burstN, speed: A.burstSpeed, dmg: mobDmg(MOB_ATK.astromancer.shards, this.tier), color: '#e0c0ff', r: A.burstR },
          });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...A.cd);
        }
        break;
    }
  }
}
