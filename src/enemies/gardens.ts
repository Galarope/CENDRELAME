// Enemies: JARDINS PUTRIDES
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const PUMPKIN = MOB_AI.pumpkin;
export class Pumpkin extends Enemy {
  kind = 'pumpkin' as const;
  name = 'Citrouille Roulante';
  private cd = rand(...PUMPKIN.firstCd);
  private dir = { x: 0, y: 0 };
  private struck = false;
  private bounces = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('pumpkin', s, tier), tier); this.applyStats('pumpkin'); this.spawnColor = '#9ad04a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const P = PUMPKIN;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.moveToward(p.x, p.y, this.speed, dt);
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < P.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'windup';
          this.st = P.windup;
          this.lungeWarn(g, P.rollSpeed, P.roll, P.hitPad, '170,230,80');
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) {
          this.state = 'roll';
          this.st = P.roll;
          this.struck = false;
          this.bounces = P.bounces;
          this.hitWall = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.6);
        }
        break;
      case 'roll':
        this.st -= dt;
        this.x += this.dir.x * P.rollSpeed * dt;
        this.y += this.dir.y * P.rollSpeed * dt;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x, y: this.y + 8, color: 'rgba(140,170,70,0.6)', size: 5, kind: 'smoke', glow: false, life: 0.35 });
        if (!this.struck && this.touchPlayer(g, P.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.pumpkin.roll, this.tier), this.x, this.y, this.name); }
        if (this.hitWall) {
          g.fx.burst(this.x, this.y, 10, '#c8ff6a', 220, 3, 0.3);
          audio.play('slam', 0.4);
          if (this.bounces > 0) {
            // bounces off the wall and keeps rolling
            this.bounces--;
            const n = this.wallN;
            const dot = this.dir.x * n.x + this.dir.y * n.y;
            if (dot < 0) { this.dir.x -= 2 * dot * n.x; this.dir.y -= 2 * dot * n.y; }
            this.face = Math.atan2(this.dir.y, this.dir.x);
          } else { this.state = 'recover'; this.st = P.recover; }
        } else if (this.st <= 0) { this.state = 'recover'; this.st = P.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...P.cd); }
        break;
    }
    this.hitWall = false;
  }
}

const SPORECAP = MOB_AI.sporecap;
export class Sporecap extends Enemy {
  kind = 'sporecap' as const;
  name = 'Vesse-de-Loup';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('sporecap', s, tier), tier); this.applyStats('sporecap'); this.spawnColor = '#c8ff6a'; }
  private cloud(g: Game, r: number) {
    g.addPool(this.x, this.y, r, SPORECAP.cloudLife, mobDmg(MOB_ATK.sporecap.cloud, this.tier), '#9ac040', `les spores de ${this.name}`);
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const S = SPORECAP;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (dist(this.x, this.y, p.x, p.y) < S.reach) {
          this.state = 'inflate';
          this.st = S.inflate;
          audio.play('charge', 0.3);
          g.zone('circle', this.x, this.y, S.puffR, {
            delay: S.inflate, dmg: mobDmg(MOB_ATK.sporecap.puff, this.tier), color: '190,230,110', follow: this, by: this.name,
            onBoom: () => { if (this.alive) this.cloud(g, S.cloudR); audio.play('pop', 0.6); },
          });
        }
        break;
      case 'inflate':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = S.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
  onDeath(g: Game) { this.cloud(g, SPORECAP.deathCloudR); }
}

const GARDENER = MOB_AI.gardener;
export class Gardener extends Enemy {
  kind = 'gardener' as const;
  name = 'Jardinier Pourri';
  private cd = rand(...GARDENER.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('gardener', s, tier), tier); this.applyStats('gardener'); this.spawnColor = '#9ad04a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const G = GARDENER;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...G.kite);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < G.range) { this.state = 'aim'; this.st = G.aim; }
        break;
      case 'aim':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          // a row of seeds along the line to you: one short of you, one on you, one past you
          for (let i = 0; i < G.seeds; i++) {
            const off = (i - (G.seeds - 1) / 2) * G.seedGap;
            const tx = p.x + Math.cos(a) * off;
            const ty = p.y + Math.sin(a) * off;
            const dur = G.flight + i * G.flightStep;
            g.lob(this.x, this.y - 16, tx, ty, dur, '#9ad04a', 110, 7);
            g.zone('circle', tx, ty, G.seedR, { delay: dur, dmg: mobDmg(MOB_ATK.gardener.seed, this.tier), color: '150,210,70', by: this.name });
          }
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...G.cd);
        }
        break;
    }
  }
}
