// Enemies: CIMES DE GIVRE
import { audio } from '../audio';
import { MOB_AI, MOB_ATK, mobDmg } from '../balance';
import { angleTo, clamp, dist, rand } from '../math';
import type { Game } from '../game';
import type { Telegraph } from '../types';
import { Enemy, body } from './base';

export class Wolf extends Enemy {
  kind: 'wolf' | 'pup' = 'wolf';
  name = 'Loup de Givre';
  private dir = { x: 0, y: 0 };
  private struck = false;
  private small: boolean;
  /** wolf and pup share the behaviour, with their own numbers */
  private W: (typeof MOB_AI)['wolf'] | (typeof MOB_AI)['pup'];
  private cd: number;
  constructor(x: number, y: number, s: number, tier: number, small = false) {
    const k = small ? 'pup' : 'wolf';
    super(x, y, ...body(k, s, tier), tier);
    this.applyStats(k);
    this.small = small;
    this.W = MOB_AI[k];
    this.cd = rand(...this.W.firstCd);
    this.spawnColor = '#bfe8ff';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    const W = this.W;
    switch (this.state) {
      case 'chase':
        this.face = a;
        // circle the prey
        this.kite(g, dt, ...W.kite);
        this.cd -= dt;
        if (this.cd <= 0 && d < W.range && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'crouch';
          this.st = W.crouch;
          this.lungeWarn(g, W.pounceSpeed, W.pounce, W.hitPad, '170,220,255');
        }
        break;
      case 'crouch':
        this.st -= dt;
        if (this.st > W.lockAt) this.face = a;
        if (this.st <= 0) {
          this.state = 'pounce';
          this.st = W.pounce;
          this.struck = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.5);
        }
        break;
      case 'pounce':
        this.st -= dt;
        this.x += this.dir.x * W.pounceSpeed * dt;
        this.y += this.dir.y * W.pounceSpeed * dt;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x, y: this.y + 6, color: '#ffffff', size: 3, kind: 'shard', life: 0.4 });
        if (!this.struck && this.touchPlayer(g, W.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(this.small ? MOB_ATK.wolf.pupPounce : MOB_ATK.wolf.pounce, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0 || this.hitWall) { this.state = 'recover'; this.st = W.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...W.cd); }
        break;
    }
    this.hitWall = false;
  }
}

const WISP = MOB_AI.wisp;
export class Wisp extends Enemy {
  kind = 'wisp' as const;
  name = 'Feu Follet Glacé';
  private cd = rand(...WISP.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('wisp', s, tier), tier); this.applyStats('wisp'); this.spawnColor = '#9fdcff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const d = dist(this.x, this.y, p.x, p.y);
    const W = WISP;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...W.kite);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'charge'; this.st = W.charge; audio.play('freeze', 0.3); }
        break;
      case 'charge':
        this.st -= dt;
        if (this.st <= 0) {
          // a big shard that shatters into a fan just before reaching the player
          const life = clamp((d - W.burstBefore) / W.shardSpeed, ...W.shardLife);
          g.addBullet(this.x, this.y - 34, a, W.shardSpeed, mobDmg(MOB_ATK.wisp.shard, this.tier), '#bfe8ff', W.shardR, {
            life, shape: 'shard', burst: { n: W.splinters, speed: W.splinterSpeed, dmg: mobDmg(MOB_ATK.wisp.splinters, this.tier), color: '#e8f6ff', r: W.splinterR, fan: W.splinterFan },
          });
          audio.play('shoot', 0.6);
          this.state = 'chase';
          this.cd = rand(...W.cd);
        }
        break;
    }
  }
}

const SENTINEL = MOB_AI.sentinel;
export class Sentinel extends Enemy {
  kind = 'sentinel' as const;
  name = 'Sentinelle de Cristal';
  private cd = rand(...SENTINEL.firstCd);
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, ...body('sentinel', s, tier), tier);
    this.applyStats('sentinel');
    this.spawnColor = '#bfe8ff';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const S = SENTINEL;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'channel';
          this.st = S.channel;
          for (let i = 0; i < S.beams; i++) {
            const off = (i - (S.beams - 1) / 2) * S.beamSpread;
            g.zone('line', this.x, this.y, S.beamLength, {
              ang: a + off, w: S.beamWidth, delay: this.st, dmg: mobDmg(MOB_ATK.sentinel.beams, this.tier), color: '150,215,255', by: this.name,
              onBoom: () => {
                // ice spikes along the line
                for (let k = 1; k < 9; k++) g.fx.particle({ x: this.x + Math.cos(a + off) * k * 62, y: this.y + Math.sin(a + off) * k * 62, vy: -80, color: '#e8f6ff', size: 4, life: 0.4, kind: 'shard' });
              },
            });
          }
          audio.play('freeze', 0.5);
        }
        break;
      case 'channel':
        this.st -= dt;
        if (this.st <= 0) { audio.play('shatter', 0.5); this.state = 'chase'; this.cd = rand(...S.cd); }
        break;
    }
  }
}

const YETI = MOB_AI.yeti;
export class Yeti extends Enemy {
  kind = 'yeti' as const;
  name = 'Yéti';
  private cd = rand(...YETI.firstCd);
  private slam = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('yeti', s, tier), tier); this.applyStats('yeti'); this.spawnColor = '#dff2ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    const Y = YETI;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.moveToward(p.x, p.y, this.speed, dt);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.slam = d < Y.slamRange;
          this.state = 'windup';
          if (this.slam) {
            this.st = Y.slamWindup;
            g.zone('circle', this.x, this.y, Y.slamR, {
              delay: this.st, dmg: mobDmg(MOB_ATK.yeti.slam, this.tier), color: '170,220,255', by: this.name, follow: this,
              onBoom: () => { if (this.alive) { g.addPool(this.x, this.y, Y.frostR, Y.frostLife, mobDmg(MOB_ATK.yeti.frost, this.tier), '#9fdcff', 'une plaque de givre'); g.shake(6, 0.2); audio.play('slam', 0.7); } },
            });
          } else {
            this.st = Y.throwWindup;
          }
        }
        break;
      case 'windup':
        this.st -= dt;
        if (!this.slam) this.face = a;
        if (this.st <= 0) {
          if (!this.slam) {
            // hurl a snowball
            const tx = p.x + p.vx * Y.lead;
            const ty = p.y + p.vy * Y.lead;
            g.lob(this.x, this.y - 60, tx, ty, Y.flight, '#f4faff', 150, 13);
            g.zone('circle', tx, ty, Y.boulderR, { delay: Y.flight, dmg: mobDmg(MOB_ATK.yeti.boulder, this.tier), color: '190,230,255', by: this.name });
            audio.play('swingHeavy', 0.7);
          }
          this.state = 'recover';
          this.st = Y.recover;
        }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...Y.cd); }
        break;
    }
  }
}

export class Pup extends Wolf {
  kind = 'pup' as const;
  name = 'Louveteau';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, s, tier, true); }
}

const SHAMAN = MOB_AI.shaman;
/** Support: keeps away and heals the wounded around it. Hitting it during the chant breaks the spell. */
export class Shaman extends Enemy {
  kind = 'shaman' as const;
  name = 'Chaman des Braises';
  private cd = rand(...SHAMAN.firstCd);
  private boltCd = rand(...SHAMAN.firstBolt);
  private tel: Telegraph | null = null;
  /** HP + armour when the chant began: any loss breaks it */
  private guard = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('shaman', s, tier), tier); this.applyStats('shaman'); this.spawnColor = '#7dff9a'; }
  private wounded(g: Game) {
    return g.enemies.filter((e) => e !== this && e.active && !e.isBoss && e.hp < e.maxHp && dist(this.x, this.y, e.x, e.y) < SHAMAN.healR + e.r);
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...SHAMAN.kite);
        this.cd -= dt;
        this.boltCd -= dt;
        if (this.cd <= 0 && this.wounded(g).length > 0) {
          this.state = 'chant';
          this.st = SHAMAN.chant;
          this.guard = this.hp + this.armor;
          this.tel = { kind: 'circle', x: this.x, y: this.y, r: SHAMAN.healR, ang: 0, w: 0, t: 0, max: SHAMAN.chant, color: '90,255,150', follow: this };
          g.addTelegraph(this.tel);
          audio.play('charge', 0.5);
        } else if (this.boltCd <= 0 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.boltCd = rand(...SHAMAN.boltCd);
          g.addBullet(this.x, this.y - 30, a, SHAMAN.boltSpeed, mobDmg(MOB_ATK.shaman.bolt, this.tier), '#ffb04a', SHAMAN.boltR, { life: SHAMAN.boltLife, shape: 'fire' });
          audio.play('shoot', 0.6);
        }
        break;
      case 'chant': {
        this.st -= dt;
        // the circle follows the chant's own clock (Gel and the Cor slow it down / speed it up)
        if (this.tel) this.tel.t = SHAMAN.chant - this.st;
        if (Math.random() < 0.6) g.fx.particle({ x: this.x + rand(-14, 14), y: this.y - 46, vy: -70, color: '#7dff9a', size: 2.5, life: 0.5, kind: 'ember' });
        if (this.hp + this.armor < this.guard) {
          if (this.tel) this.tel.max = 0;
          this.tel = null;
          g.fx.text(this.x, this.y - this.r * 2 - 30, 'Interrompu !', '#c8ffd8', 16, 0.9);
          audio.play('deny', 0.5);
          this.state = 'chase';
          this.cd = SHAMAN.interruptedCd;
          break;
        }
        if (this.st <= 0) {
          this.tel = null;
          for (const e of this.wounded(g)) {
            const v = Math.min(e.maxHp - e.hp, Math.round(e.maxHp * SHAMAN.heal));
            e.hp += v;
            g.fx.text(e.x, e.y - e.r * 2 - 14, `+${v}`, '#7dff9a', 18, 0.9);
            g.fx.ring(e.x, e.y, 6, e.r * 2, '#7dff9a', 0.35, 4);
            g.fx.bolt(this.x, this.y - 40, e.x, e.y - e.r, '#7dff9a', 2, 0.25);
          }
          g.fx.ring(this.x, this.y, 10, SHAMAN.healR, '#7dff9a', 0.4, 5);
          audio.play('heal', 0.6);
          this.state = 'chase';
          this.cd = rand(...SHAMAN.cd);
        }
        break;
      }
    }
  }
}

const HORN = MOB_AI.horn;
/** Support: keeps away and blows a war horn that speeds up every enemy around it. */
export class Hornblower extends Enemy {
  kind = 'horn' as const;
  name = 'Sonneur de Cor';
  private cd = rand(...HORN.firstCd);
  private tel: Telegraph | null = null;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('horn', s, tier), tier); this.applyStats('horn'); this.spawnColor = '#ffc04a'; }
  private allies(g: Game) {
    return g.enemies.filter((e) => e.active && !e.isBoss && dist(this.x, this.y, e.x, e.y) < HORN.rallyR + e.r);
  }
  think(dt: number, g: Game) {
    const p = g.player;
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.kite(g, dt, ...HORN.kite);
        this.cd -= dt;
        // only worth it with someone else to rally
        if (this.cd <= 0 && this.allies(g).length > 1) {
          this.state = 'blow';
          this.st = HORN.windup;
          this.tel = { kind: 'circle', x: this.x, y: this.y, r: HORN.rallyR, ang: 0, w: 0, t: 0, max: HORN.windup, color: '255,192,74', follow: this };
          g.addTelegraph(this.tel);
          audio.play('charge', 0.5);
        }
        break;
      case 'blow':
        this.st -= dt;
        if (this.tel) this.tel.t = HORN.windup - this.st;
        if (this.st <= 0) {
          this.tel = null;
          for (const e of this.allies(g)) {
            e.rallyT = HORN.rallyTime;
            g.fx.ring(e.x, e.y, 6, e.r * 2, '#ffc04a', 0.35, 4);
          }
          g.fx.ring(this.x, this.y, 10, HORN.rallyR, '#ffc04a', 0.5, 6);
          g.fx.text(this.x, this.y - this.r * 2 - 30, 'Cri de guerre !', '#ffd27a', 16, 1);
          audio.play('roar', 0.45);
          this.state = 'chase';
          this.cd = rand(...HORN.cd);
        }
        break;
    }
  }
}
