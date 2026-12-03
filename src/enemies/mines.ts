// Enemies: MINES HURLANTES
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const SAPPER = MOB_AI.sapper;
export class Sapper extends Enemy {
  kind = 'sapper' as const;
  name = 'Sapeur Wogol';
  private cd = rand(...SAPPER.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('sapper', s, tier), tier); this.applyStats('sapper'); this.spawnColor = '#ffb84a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const S = SAPPER;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < S.range) { this.state = 'aim'; this.st = S.aim; }
        break;
      case 'aim':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          // the bomb lands where you are heading, then lies there for the fuse
          const tx = p.x + p.vx * S.lead;
          const ty = p.y + p.vy * S.lead;
          g.lob(this.x, this.y - 14, tx, ty, S.flight, '#ffcf6a', 90, 8);
          g.zone('circle', tx, ty, S.blastR, {
            delay: S.flight + S.fuse, dmg: mobDmg(MOB_ATK.sapper.blast, this.tier), color: '255,170,60', by: this.name,
            onBoom: () => { g.shake(6, 0.2); audio.play('slam', 0.7); g.fx.burst(tx, ty, 24, '#b09070', 320, 6, 0.6, 'smoke', false); },
          });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...S.cd);
        }
        break;
    }
  }
}

const BURROWER = MOB_AI.burrower;
export class Burrower extends Enemy {
  kind = 'burrower' as const;
  name = 'Fouisseur';
  private cd = rand(...BURROWER.firstCd);
  /** 0 = underground, 1 = out */
  private rise = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('burrower', s, tier), tier); this.applyStats('burrower'); this.spawnColor = '#c8a070'; }
  get untargetable() { return this.rise < 0.4; }
  get visAlpha() { return this.rise; }
  think(dt: number, g: Game) {
    const p = g.player;
    const B = BURROWER;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < B.range) { this.state = 'dig'; this.st = B.digIn; audio.play('slam', 0.3); }
        break;
      case 'dig':
        this.st -= dt;
        this.rise = Math.max(0, this.st / B.digIn);
        if (this.st <= 0) { this.state = 'tunnel'; this.st = B.tunnel; }
        break;
      case 'tunnel':
        // a mound of earth glides toward you
        this.st -= dt;
        this.face = angleTo(this.x, this.y, p.x, p.y);
        if (dist(this.x, this.y, p.x, p.y) > 12) this.moveToward(p.x, p.y, B.tunnelSpeed, dt);
        if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y + 4, vy: -50, color: 'rgba(170,130,90,0.7)', size: 4, kind: 'smoke', glow: false, life: 0.4 });
        if (this.st <= 0) {
          this.state = 'warn';
          this.st = B.warn;
          g.zone('circle', this.x, this.y, B.eruptR, { delay: B.warn, dmg: mobDmg(MOB_ATK.burrower.erupt, this.tier), color: '220,170,90', by: this.name, onBoom: () => { g.shake(4, 0.15); audio.play('slam', 0.5); } });
        }
        break;
      case 'warn':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'rise'; this.st = B.rise; }
        break;
      case 'rise':
        this.st -= dt;
        this.rise = 1 - Math.max(0, this.st / B.rise);
        if (this.st <= 0) { this.rise = 1; this.state = 'recover'; this.st = B.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...B.cd); }
        break;
    }
  }
}

const FOREMAN = MOB_AI.foreman;
export class Foreman extends Enemy {
  kind = 'foreman' as const;
  name = 'Contremaître Orc';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('foreman', s, tier), tier); this.applyStats('foreman'); this.spawnColor = '#ffb84a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const F = FOREMAN;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (dist(this.x, this.y, p.x, p.y) < F.reach) {
          this.state = 'swing';
          this.st = F.windup;
          g.zone('cone', this.x, this.y, F.coneR, { ang: this.face, w: F.coneW, delay: F.windup, dmg: mobDmg(MOB_ATK.foreman.swing, this.tier), color: '255,150,60', follow: this, by: this.name, onBoom: () => audio.play('swingHeavy', 0.6) });
        }
        break;
      case 'swing':
        this.st -= dt;
        if (this.st <= 0) {
          // turns back toward you for a wider backswing
          this.face = angleTo(this.x, this.y, p.x, p.y);
          this.state = 'swing2';
          this.st = F.windup2;
          g.zone('cone', this.x, this.y, F.cone2R, { ang: this.face, w: F.cone2W, delay: F.windup2, dmg: mobDmg(MOB_ATK.foreman.swing2, this.tier), color: '255,120,40', follow: this, by: this.name, onBoom: () => { audio.play('swingHeavy'); g.shake(4, 0.12); } });
        }
        break;
      case 'swing2':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = F.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

const CROSSBOW = MOB_AI.crossbow;
export class Crossbow extends Enemy {
  kind = 'crossbow' as const;
  name = 'Arbalétrière';
  private cd = rand(...CROSSBOW.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('crossbow', s, tier), tier); this.applyStats('crossbow'); this.spawnColor = '#ffb84a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const C = CROSSBOW;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.kite(g, dt, ...C.kite);
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < C.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = C.aim;
          for (let i = 0; i < C.bolts; i++) {
            g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: C.range, ang: a + (i - (C.bolts - 1) / 2) * C.spread, w: 2, t: 0, max: C.aim, color: '255,170,80', follow: this });
          }
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > C.lockAt) this.face = a;
        if (this.st <= 0) {
          for (let i = 0; i < C.bolts; i++) g.addBullet(this.x, this.y - 12, this.face + (i - (C.bolts - 1) / 2) * C.spread, C.boltSpeed, mobDmg(MOB_ATK.crossbow.bolt, this.tier), '#ffc070', C.boltR, { shape: 'blade' });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...C.cd);
        }
        break;
    }
  }
}
