// Enemies: BOURBIER PESTILENTIEL
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { TAU, angleTo, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const PLAGUEDOC = MOB_AI.plaguedoc;
export class Plaguedoc extends Enemy {
  kind = 'plaguedoc' as const;
  name = 'Apprenti de Peste';
  private cd = rand(...PLAGUEDOC.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('plaguedoc', s, tier), tier); this.applyStats('plaguedoc'); this.spawnColor = '#b0ff6a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const D = PLAGUEDOC;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...D.kite);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < D.range) { this.state = 'aim'; this.st = D.aim; }
        break;
      case 'aim':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          const tx = p.x + p.vx * D.lead;
          const ty = p.y + p.vy * D.lead;
          const tier = this.tier;
          g.lob(this.x, this.y - 16, tx, ty, D.flight, '#b0ff6a', 120, 8);
          g.zone('circle', tx, ty, D.flaskR, {
            delay: D.flight, dmg: mobDmg(MOB_ATK.plaguedoc.flask, tier), color: '170,230,90', by: this.name,
            onBoom: () => {
              g.addPool(tx, ty, D.poolR, D.poolLife, mobDmg(MOB_ATK.plaguedoc.pool, tier), '#7ab030');
              for (let i = 0; i < D.bubbles; i++) g.addBullet(tx, ty, (i / D.bubbles) * TAU, D.bubbleSpeed, mobDmg(MOB_ATK.plaguedoc.bubbles, tier), '#b0ff6a', D.bubbleR, { life: D.bubbleLife, shape: 'bubble' });
              audio.play('pop', 0.6);
            },
          });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...D.cd);
        }
        break;
    }
  }
}

const BLOATER = MOB_AI.bloater;
export class Bloater extends Enemy {
  kind = 'bloater' as const;
  name = 'Goule Boursouflée';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('bloater', s, tier), tier); this.applyStats('bloater'); this.spawnColor = '#b0ff6a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const B = BLOATER;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (dist(this.x, this.y, p.x, p.y) < B.reach) {
          this.state = 'windup';
          this.st = B.windup;
          const tx = this.x + Math.cos(this.face) * B.slamAhead;
          const ty = this.y + Math.sin(this.face) * B.slamAhead;
          g.zone('circle', tx, ty, B.slamR, { delay: B.windup, dmg: mobDmg(MOB_ATK.bloater.slam, this.tier), color: '170,220,90', by: this.name, onBoom: () => { g.shake(5, 0.15); audio.play('slam', 0.6); } });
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
  /** swells, then bursts into a pool: get away from the body */
  onDeath(g: Game) {
    const { x, y, tier } = this;
    const B = BLOATER;
    g.zone('circle', x, y, B.blastR, {
      delay: B.fuse, dmg: mobDmg(MOB_ATK.bloater.blast, tier), color: '170,230,90', by: this.name,
      onBoom: () => { g.addPool(x, y, B.poolR, B.poolLife, mobDmg(MOB_ATK.bloater.pool, tier), '#7ab030', `la ${this.name}`); audio.play('pop'); g.shake(5, 0.15); },
    });
  }
}

const WITCH = MOB_AI.witch;
export class Witch extends Enemy {
  kind = 'witch' as const;
  name = 'Sorcière des Marais';
  private cd = rand(...WITCH.firstCd);
  private left = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('witch', s, tier), tier); this.applyStats('witch'); this.spawnColor = '#c27aff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const W = WITCH;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...W.kite);
        this.cd -= dt;
        if (this.cd <= 0 && dist(this.x, this.y, p.x, p.y) < W.range) { this.state = 'chant'; this.st = W.chant; audio.play('charge', 0.35); }
        break;
      case 'chant':
        // each hex lands where you stand at that moment
        this.st -= dt;
        this.face = a;
        if (Math.random() < 0.4) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 30, vy: -40, color: '#d090ff', size: 2, life: 0.4, kind: 'ember' });
        if (this.st <= 0) { this.state = 'hex'; this.st = 0; this.left = W.hexes; }
        break;
      case 'hex':
        this.st -= dt;
        if (this.st <= 0) {
          g.zone('circle', p.x, p.y, W.hexR, { delay: W.hexDelay, dmg: mobDmg(MOB_ATK.witch.hex, this.tier), color: '200,110,255', by: this.name });
          this.left--;
          this.st = W.hexGap;
          if (this.left <= 0) { this.state = 'chase'; this.cd = rand(...W.cd); }
        }
        break;
    }
  }
}
