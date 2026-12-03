// Enemies: BOIS D'OMBRELUNE
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { angleDiff, angleTo, clamp, dist, rand } from '../math';
import type { Game } from '../game';
import { Enemy, body } from './base';

const RANGER = MOB_AI.ranger;
export class Ranger extends Enemy {
  kind = 'ranger' as const;
  name = 'Rôdeur Elfe';
  private cd = rand(...RANGER.firstCd);
  private evadeCd = 0;
  private dir = { x: 0, y: 0 };
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('ranger', s, tier), tier); this.applyStats('ranger'); this.spawnColor = '#9ab8ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const R = RANGER;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const d = dist(this.x, this.y, p.x, p.y);
    this.evadeCd -= dt;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.kite(g, dt, ...R.kite);
        if (d < R.evadeRange && this.evadeCd <= 0) {
          // too close: a leap back
          this.state = 'evade';
          this.st = R.evade;
          this.evadeCd = R.evadeCd;
          this.dir = { x: -Math.cos(a), y: -Math.sin(a) };
          audio.play('dash', 0.5);
        } else if (this.cd <= 0 && d < R.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = R.aim;
          for (let i = 0; i < R.arrows; i++) g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: R.range, ang: a + (i - (R.arrows - 1) / 2) * R.spread, w: 2, t: 0, max: R.aim, color: '150,190,255', follow: this });
        }
        break;
      case 'evade':
        this.st -= dt;
        this.x += this.dir.x * (R.evadeDist / R.evade) * dt;
        this.y += this.dir.y * (R.evadeDist / R.evade) * dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = Math.min(this.cd, R.aim); }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > R.lockAt) this.face = a;
        if (this.st <= 0) {
          for (let i = 0; i < R.arrows; i++) g.addBullet(this.x, this.y - 12, this.face + (i - (R.arrows - 1) / 2) * R.spread, R.arrowSpeed, mobDmg(MOB_ATK.ranger.arrow, this.tier), '#bcd0ff', R.arrowR, { shape: 'blade' });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(...R.cd);
        }
        break;
    }
  }
}

const DRYAD = MOB_AI.dryad;
export class Dryad extends Enemy {
  kind = 'dryad' as const;
  name = 'Dryade';
  private cd = rand(...DRYAD.firstCd);
  private roots: { x: number; y: number; ang: number }[] = [];
  private steps = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('dryad', s, tier), tier); this.applyStats('dryad'); this.spawnColor = '#7ad070'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const D = DRYAD;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...D.kite);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'channel'; this.st = D.channel; audio.play('charge', 0.3); }
        break;
      case 'channel':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          this.state = 'roots';
          this.st = 0;
          this.steps = 0;
          this.roots = Array.from({ length: D.lines }, (_, i) => ({ x: this.x, y: this.y, ang: a + (i - (D.lines - 1) / 2) * D.spread }));
        }
        break;
      case 'roots':
        // each line steps toward where you stand, turning a little at a time
        this.st -= dt;
        if (this.st <= 0) {
          this.st = D.stepDelay;
          for (const r of this.roots) {
            const want = angleTo(r.x, r.y, p.x, p.y);
            r.ang += clamp(angleDiff(r.ang, want), -D.turn, D.turn);
            r.x += Math.cos(r.ang) * D.spacing;
            r.y += Math.sin(r.ang) * D.spacing;
            g.zone('circle', r.x, r.y, D.r, { delay: D.delay, dmg: mobDmg(MOB_ATK.dryad.roots, this.tier), color: '120,200,90', by: this.name });
          }
          if (++this.steps >= D.steps) { this.state = 'chase'; this.cd = rand(...D.cd); }
        }
        break;
    }
  }
}

const TREANT = MOB_AI.treant;
export class Treant extends Enemy {
  kind = 'treant' as const;
  name = 'Sylvain';
  private cd = rand(...TREANT.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('treant', s, tier), tier); this.applyStats('treant'); this.spawnColor = '#7ad070'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const T = TREANT;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.moveToward(p.x, p.y, this.speed, dt);
        this.cd -= dt;
        if (this.cd > 0) break;
        if (d < T.reach) {
          this.state = 'windup';
          this.st = T.slamWindup;
          g.zone('circle', this.x, this.y, T.slamR, { delay: T.slamWindup, dmg: mobDmg(MOB_ATK.treant.slam, this.tier), color: '150,200,90', follow: this, by: this.name, onBoom: () => { g.shake(6, 0.2); audio.play('slam'); } });
        } else if (d < T.range) {
          // three shockwaves through the ground, in a fan toward you
          this.state = 'windup';
          this.st = T.waveWindup;
          for (let i = 0; i < T.waves; i++) {
            g.zone('line', this.x, this.y, T.waveLength, { ang: a + (i - (T.waves - 1) / 2) * T.waveSpread, w: T.waveWidth, delay: T.waveWindup, dmg: mobDmg(MOB_ATK.treant.wave, this.tier), color: '130,190,80', by: this.name });
          }
          audio.play('charge', 0.4);
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = T.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...T.cd); }
        break;
    }
  }
}
