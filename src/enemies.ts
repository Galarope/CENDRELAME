import { ellipsePath, mix, shade, softShadow } from './art';
import { sprites } from './sprites';
import { audio } from './audio';
import { AFFIX, BURN, CHAMPION, ELITE, ICE, MOB_ATK, MOBS, mobDmg } from './balance';
import { DOOM_TIME, type Element } from './boons';
import { options } from './options';
export { DOOM_TIME };

/** Elite variants. */
export type Affix = 'ardent' | 'swift' | 'volatile' | 'warded';
export const AFFIXES: { id: Affix; name: string; color: string; symbol: string; desc: string }[] = [
  { id: 'ardent', name: 'Ardent', color: '#ff8a3a', symbol: '♨', desc: `Laisse une traînée de flammes (${AFFIX.ardentDmg} dégâts, ${String(AFFIX.ardentLife).replace('.', ',')} s) en se déplaçant.` },
  { id: 'swift', name: 'Véloce', color: '#8dffb0', symbol: '»', desc: `Agit ${Math.round((AFFIX.swiftMult - 1) * 100)} % plus vite.` },
  { id: 'volatile', name: 'Volatile', color: '#ff5aa0', symbol: '✸', desc: `À sa mort, libère ${AFFIX.volatileCount} projectiles en cercle.` },
  { id: 'warded', name: 'Régénérant', color: '#c8d8ff', symbol: '◈', desc: `Après ${String(AFFIX.wardDelay).replace('.', ',')} s sans être touché, régénère son armure (${Math.round(AFFIX.wardRegen * 100)} %/s).` },
];
export const affixDef = (a: Affix) => AFFIXES.find((x) => x.id === a)!;
import type { EnemyKind } from './data';
import { TAU, angleDiff, angleTo, clamp, dist, rand } from './math';
import type { Game } from './game';




export abstract class Enemy {
  abstract kind: EnemyKind | 'boss';
  abstract name: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  armor = 0;
  maxArmor = 0;
  speed: number;
  kvx = 0;
  kvy = 0;
  stun = 0;
  flash = 0;
  alive = true;
  elite = false;
  minion = false;
  heavy = 0;
  state = 'chase';
  st = 0;
  spawnT = 0.75;
  spawnDur = 0.75;
  spawnColor = '#c83cff';
  face = 0;
  anim = Math.random() * 10;
  walk = 0;
  hitWall = false;
  // statuses
  burnDps = 0;
  burnT = 0;
  burnTick = 0.5;
  chill = 0;
  chillT = 0;
  doomT = 0;
  doomDmg = 0;
  /** ceiling the mark can grow to while hits pile onto it */
  doomCap = 0;
  /** Rafale: window during which hitting a wall or another enemy deals windSlamDmg */
  windSlam = 0;
  windSlamDmg = 0;
  /** Rafale on a heavy target: takes extra damage while > 0 */
  offBalance = 0;
  /** elite variants (one for an elite, two for a champion) */
  affixes: Affix[] = [];
  /** mid-biome mini-boss */
  champion = false;
  /** action speed multiplier (Frénésie curse, Véloce) */
  haste = 1;
  /** time since the last hit taken (Régénérant) */
  sinceHit = 0;
  private affixT = 0;
  isBoss = false;
  ash = 1;
  gold = 0;
  tier: number;
  protected strafeDir = Math.random() < 0.5 ? 1 : -1;
  protected strafeT = rand(1, 2);
  private px = 0;
  private py = 0;

  constructor(x: number, y: number, hp: number, r: number, speed: number, tier: number) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.hp = hp;
    this.maxHp = hp;
    this.r = r;
    this.speed = speed;
    this.tier = tier;
  }

  makeElite(affixes: Affix[] = []) {
    this.elite = true;
    this.maxHp = Math.round(this.maxHp * ELITE.hp);
    this.hp = this.maxHp;
    this.maxArmor = Math.round(this.maxHp * ELITE.armor);
    this.armor = this.maxArmor;
    this.r *= 1.18;
    this.ash = ELITE.ash;
    this.speed *= ELITE.speed;
    this.affixes = affixes;
    if (affixes.includes('swift')) this.haste *= AFFIX.swiftMult;
  }

  /** Mid-biome mini-boss: an elite with much more HP and two variants. */
  makeChampion(affixes: Affix[]) {
    this.makeElite(affixes);
    this.champion = true;
    this.maxHp = Math.round(this.maxHp * CHAMPION.hp);
    this.hp = this.maxHp;
    this.maxArmor = Math.round(this.maxHp * ELITE.armor * 0.5);
    this.armor = this.maxArmor;
    this.r *= CHAMPION.scale / 1.18;
    this.heavy = Math.max(this.heavy, CHAMPION.heavy);
    this.ash = CHAMPION.ash;
  }

  /** Display name: champions and elites show their variants. */
  get fullName() {
    if (!this.affixes.length) return this.name;
    return `${this.name} (${this.affixes.map((a) => affixDef(a).name).join(', ')})`;
  }

  /** Gel: removes ICE.slow of the speed of everything the enemy does. */
  get slow() { return this.chillT > 0 ? 1 - ICE.slow : 1; }
  get active() { return this.spawnT <= 0 && this.alive; }
  get untargetable() { return false; }

  /** Share of elemental damage (boon procs and bonuses) ignored, 0..1. */
  resistTo(_el: Element): number { return 0; }

  /** Damage multiplier depending on where the hit comes from (shields). */
  blockFactor(_fx: number, _fy: number): number { return 1; }
  onDeath(_g: Game): void { /* hook */ }

  update(dt: number, g: Game) {
    if (this.spawnT > 0) { this.spawnT -= dt; return; }
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.windSlam = Math.max(0, this.windSlam - dt);
    if (this.offBalance > 0) {
      this.offBalance -= dt;
      if (Math.random() < dt * 8) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y - rand(0, this.r * 1.6), vx: rand(-60, 60), vy: -40, color: '#8dffb0', size: 2, life: 0.4, kind: 'ember' });
    }
    this.sinceHit += dt;
    if (this.affixes.length) this.updateAffixes(dt, g);
    if (this.burnT > 0) {
      this.burnT -= dt;
      this.burnTick -= dt;
      if (Math.random() < dt * 14) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y - rand(0, this.r * 1.5), vy: -60, color: '#ff8a2a', size: 3, life: 0.5, kind: 'ember' });
      if (this.burnTick <= 0) {
        this.burnTick = BURN.tick;
        g.damageEnemy(this, this.burnDps * BURN.tick * g.player.stats.burnMult, { slot: null, raw: true, elem: 'fire', color: '#ff9a4a', small: true, noFlash: true, src: 'Brûlure' });
      }
      if (this.burnT <= 0) this.burnDps = 0;
    }
    if (this.chillT > 0) {
      this.chillT -= dt;
      if (this.chillT <= 0) this.chill = 0;
      if (Math.random() < dt * 6) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y - rand(0, this.r), vy: 20, color: '#bff2ff', size: 2, life: 0.6, kind: 'shard' });
    }
    if (this.doomT > 0) {
      this.doomT -= dt;
      if (this.doomT <= 0 && this.alive) g.detonateDoom(this);
    }
    if (!this.alive) return;
    if (Math.abs(this.kvx) + Math.abs(this.kvy) > 1) {
      this.x += this.kvx * dt;
      this.y += this.kvy * dt;
      const d = Math.exp(-9 * dt);
      this.kvx *= d;
      this.kvy *= d;
    }
    if (this.stun > 0) { this.stun -= dt; }
    else this.think(dt * this.slow * this.haste, g);
    this.walk += Math.hypot(this.x - this.px, this.y - this.py) * 0.09;
    this.px = this.x;
    this.py = this.y;
  }

  private updateAffixes(dt: number, g: Game) {
    if (this.affixes.includes('ardent')) {
      this.affixT -= dt;
      const moving = Math.hypot(this.x - this.px, this.y - this.py) > 0.5;
      if (this.affixT <= 0 && moving) {
        this.affixT = AFFIX.ardentInterval;
        g.addPool(this.x, this.y + 4, AFFIX.ardentRadius, AFFIX.ardentLife, AFFIX.ardentDmg * (1 + this.tier * AFFIX.ardentPerBiome), '#ff7a2a', `les flammes de ${this.name}`);
      }
    }
    if (this.affixes.includes('warded') && this.maxArmor > 0 && this.armor < this.maxArmor && this.sinceHit > AFFIX.wardDelay) {
      this.armor = Math.min(this.maxArmor, this.armor + this.maxArmor * AFFIX.wardRegen * dt);
    }
  }

  protected moveToward(tx: number, ty: number, speed: number, dt: number) {
    const a = angleTo(this.x, this.y, tx, ty);
    this.x += Math.cos(a) * speed * dt;
    this.y += Math.sin(a) * speed * dt;
  }

  /** Keep a distance band from the player while strafing. */
  protected kite(g: Game, dt: number, near: number, far: number, speed = this.speed) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const d = dist(this.x, this.y, p.x, p.y);
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(1.2, 2.4); }
    let mx = Math.cos(a + (Math.PI / 2) * this.strafeDir) * 0.7;
    let my = Math.sin(a + (Math.PI / 2) * this.strafeDir) * 0.7;
    if (d < near) { mx -= Math.cos(a); my -= Math.sin(a); }
    else if (d > far) { mx += Math.cos(a); my += Math.sin(a); }
    const l = Math.hypot(mx, my) || 1;
    this.x += (mx / l) * speed * dt;
    this.y += (my / l) * speed * dt;
  }

  protected touchPlayer(g: Game, pad = 0) {
    const p = g.player;
    return dist(this.x, this.y, p.x, p.y) < this.r + p.r + pad;
  }

  abstract think(dt: number, g: Game): void;
  /** Opacity of the body (fading, diving…). */
  get visAlpha(): number { return 1; }
  /** Height above the ground (jumps, flight), in pixels. */
  get lift(): number { return 0; }

  /** Colour with hit-flash and frost tint applied. Input must be #rrggbb. */
  col(c: string) {
    if (this.flash > 0) return '#ffffff';
    if (this.chillT > 0) return mix(c, '#a8ecff', 0.45);
    return c;
  }

  draw(ctx: CanvasRenderingContext2D, g: Game) {
    if (this.spawnT > 0) {
      const t = clamp(1 - this.spawnT / this.spawnDur, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const c = this.spawnColor;
      ctx.fillStyle = shade(c, -0.2);
      ctx.globalAlpha = 0.5 * (1 - t) + 0.25;
      ellipsePath(ctx, this.x, this.y + 6, this.r * 1.8 * t + 6, this.r * 0.8 * t + 3);
      ctx.fill();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = shade(c, 0.5);
      ctx.lineWidth = 2;
      ellipsePath(ctx, this.x, this.y + 6, this.r * 2.2 * (1 - t) + 4, this.r * (1 - t) + 2);
      ctx.stroke();
      ctx.restore();
      if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y, vy: -120, color: c, size: 2, life: 0.4, kind: 'ember' });
      return;
    }
    softShadow(ctx, this.x, this.y + this.r * 0.55, this.r * 1.25, this.r * 0.5, 0.5);
    ctx.strokeStyle = this.isBoss ? 'rgba(255,70,60,0.55)' : 'rgba(255,90,80,0.38)';
    ctx.lineWidth = 2;
    ellipsePath(ctx, this.x, this.y + this.r * 0.55, this.r * 1.15, this.r * 0.46);
    ctx.stroke();
    if (this.elite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,210,80,${0.5 + Math.sin(this.anim * 6) * 0.2})`;
      ctx.lineWidth = 3;
      ellipsePath(ctx, this.x, this.y + this.r * 0.55, this.r * 1.35, this.r * 0.56);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    if (this.flash > 0) {
      // squash & stretch on hit
      ctx.translate(this.x, this.y);
      ctx.scale(1.1, 0.92);
      ctx.translate(-this.x, -this.y);
    }
    sprites.drawEnemyBody(ctx, this, g);
    ctx.restore();
    if (this.doomT > 0) {
      const p = 1 - this.doomT / DOOM_TIME;
      // the mark swells as hits pile onto it
      const grow = this.doomCap > 0 ? clamp(this.doomDmg / this.doomCap, 0, 1) : 0;
      const rad = 9 + grow * 6;
      ctx.save();
      ctx.strokeStyle = '#c07bff';
      ctx.lineWidth = 3 + grow * 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y - this.r * 2.4, rad, -Math.PI / 2, -Math.PI / 2 + TAU * p);
      ctx.stroke();
      ctx.fillStyle = '#c07bff';
      ctx.font = `bold ${Math.round(12 + grow * 6)}px Georgia`;
      ctx.textAlign = 'center';
      ctx.fillText('☾', this.x, this.y - this.r * 2.4 + 4);
      ctx.restore();
    }
    if (!this.isBoss && (this.hp < this.maxHp || this.armor < this.maxArmor)) {
      const w = Math.max(34, this.r * 2.2);
      const bx = this.x - w / 2;
      const by = this.y - this.r * 2.2 - 14;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(bx - 1, by - 1, w + 2, 6);
      ctx.fillStyle = this.burnT > 0 ? '#ff8a2a' : this.doomT > 0 ? '#b56cff' : '#e03a3a';
      ctx.fillRect(bx, by, w * clamp(this.hp / this.maxHp, 0, 1), 4);
      if (this.maxArmor > 0 && this.armor > 0) {
        ctx.fillStyle = '#d9d9e6';
        ctx.fillRect(bx, by - 4, w * (this.armor / this.maxArmor), 3);
      }
      if (this.chill > 0) {
        ctx.fillStyle = '#9fe9ff';
        for (let i = 0; i < this.chill; i++) ctx.fillRect(bx + i * 6, by + 6, 4, 3); // 6 pips fit the 34 px bar
      }
    }
    if (this.affixes.length && !this.isBoss) {
      // variants of elites and champions, always readable
      ctx.save();
      ctx.font = `bold ${this.champion ? 13 : 11}px Georgia, serif`;
      ctx.textAlign = 'center';
      const ty = this.y - this.r * 2.2 - 22;
      const txt = this.affixes.map((a) => (options.colorblind ? `${affixDef(a).symbol} ` : '') + affixDef(a).name).join(' · ');
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(txt, this.x + 1, ty + 1);
      ctx.fillStyle = affixDef(this.affixes[0]).color;
      ctx.fillText(txt, this.x, ty);
      ctx.restore();
    }
    if (options.colorblind && !this.isBoss) this.drawStatusSymbols(ctx);
  }

  /** Colour-blind mode: one symbol per status, above the health bar. */
  private drawStatusSymbols(ctx: CanvasRenderingContext2D) {
    const s: [string, string][] = [];
    if (this.burnT > 0) s.push(['♨', '#ff8a2a']);
    if (this.chillT > 0) s.push([`❄${this.chill}`, '#9fe9ff']);
    if (this.doomT > 0) s.push(['☾', '#c07bff']);
    if (this.offBalance > 0) s.push(['≋', '#8dffb0']);
    if (!s.length) return;
    ctx.save();
    ctx.font = 'bold 12px "Segoe UI Symbol", Georgia, serif';
    ctx.textAlign = 'left';
    const y = this.y - this.r * 2.2 - (this.affixes.length ? 36 : 22);
    let x = this.x - s.length * 9;
    for (const [t, c] of s) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(t, x + 1, y + 1);
      ctx.fillStyle = c;
      ctx.fillText(t, x, y);
      x += ctx.measureText(t).width + 5;
    }
    ctx.restore();
  }
}

// ======================================================================
// CATACOMBES
// ======================================================================
export class Shade extends Enemy {
  kind = 'shade' as const;
  name = 'Spectre';
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 55 * s, 16, 150 + tier * 12, tier); }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 105) {
          this.state = 'windup';
          this.st = 0.5 - this.tier * 0.04;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 130, ang: this.face, w: 16, t: 0, max: this.st, color: '255,60,60', follow: this });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = 0.2; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * 560 * dt;
        this.y += this.dir.y * 560 * dt;
        if (!this.struck && this.touchPlayer(g, 6)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.shade.lunge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = 0.65; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

export class Archer extends Enemy {
  kind = 'archer' as const;
  name = 'Archer d’Os';
  private cd = rand(1, 2.2);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 42 * s, 15, 115, tier); this.gold = 1; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.kite(g, dt, 280, 470);
        if (this.cd <= 0 && d < 760 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = 0.8;
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 700, ang: a, w: 2, t: 0, max: 0.8, color: '255,80,80', follow: this });
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > 0.25) this.face = a;
        if (this.st <= 0) {
          g.addBullet(this.x, this.y - 12, this.face, 520, mobDmg(MOB_ATK.archer.arrow, this.tier), '#ff6060', 7, { shape: 'blade' });
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(1.8, 2.8);
        }
        break;
    }
  }
}


export class Skeleton extends Enemy {
  kind = 'skeleton' as const;
  name = 'Squelette';
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, 24 * s, 13, 165 + tier * 10, tier);
    this.spawnColor = '#5aff8c';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 62) {
          this.state = 'windup';
          this.st = 0.4;
          g.zone('cone', this.x, this.y, 74, { ang: this.face, w: 0.95, delay: 0.4, dmg: mobDmg(MOB_ATK.skeleton.slash, this.tier), follow: this, by: this.name });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = 0.55; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

export class Necro extends Enemy {
  kind = 'necro' as const;
  name = 'Nécromancien';
  private cd = rand(1.2, 2.2);
  private boltCd = rand(1.5, 2.5);
  private minions: Enemy[] = [];
  private spots: { x: number; y: number }[] = [];
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 75 * s, 16, 95, tier); this.ash = 2; this.gold = 2; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    this.minions = this.minions.filter((m) => m.alive);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 300, 440);
        this.cd -= dt;
        this.boltCd -= dt;
        if (this.cd <= 0 && this.minions.length < 4) {
          this.state = 'cast';
          this.st = 1.0;
          this.spots = [];
          for (let i = 0; i < 2; i++) {
            const ang = rand(0, TAU);
            const sx = this.x + Math.cos(ang) * rand(60, 130);
            const sy = this.y + Math.sin(ang) * rand(60, 130);
            if (g.room!.isFree(sx, sy, 16)) {
              this.spots.push({ x: sx, y: sy });
              g.addTelegraph({ kind: 'circle', x: sx, y: sy, r: 34, ang: 0, w: 0, t: 0, max: 1.0, color: '90,255,150' });
            }
          }
          audio.play('spawn', 0.6);
        } else if (this.boltCd <= 0 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.boltCd = rand(2.4, 3.4);
          g.addBullet(this.x, this.y - 34, a, 190, mobDmg(MOB_ATK.necro.skull, this.tier), '#7dff9a', 9, { turn: 0.9, life: 4, shape: 'skull' });
          audio.play('shoot');
        }
        break;
      case 'cast':
        this.st -= dt;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y - 50, vy: -60, color: '#7dff9a', size: 2.5, life: 0.5, kind: 'ember' });
        if (this.st <= 0) {
          for (const s of this.spots) {
            const m = g.spawnEnemy('skeleton', s.x, s.y, true);
            m.spawnT = m.spawnDur = 0.3;
            this.minions.push(m);
          }
          this.state = 'chase';
          this.cd = rand(4.5, 6);
        }
        break;
    }
  }
}

export class Brute extends Enemy {
  kind = 'brute' as const;
  name = 'Colosse d’Os';
  private tx = 0;
  private ty = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 175 * s, 28, 80 + tier * 8, tier); this.heavy = 0.7; this.ash = 2; this.gold = 3; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 140) {
          this.state = 'windup';
          this.st = 0.85;
          this.tx = this.x + Math.cos(this.face) * 55;
          this.ty = this.y + Math.sin(this.face) * 55;
          g.zone('circle', this.tx, this.ty, 120, { delay: 0.85, dmg: mobDmg(MOB_ATK.brute.slam, this.tier), by: this.name, onBoom: () => { g.shake(6, 0.2); audio.play('slam'); } });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = 1.0; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

// ======================================================================
// FOURNAISE
// ======================================================================
export class Charger extends Enemy {
  kind = 'charger' as const;
  name = 'Bélier Infernal';
  private cd = rand(0.8, 1.8);
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 90 * s, 22, 95, tier); this.heavy = 0.4; this.ash = 2; this.gold = 2; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        this.moveToward(p.x, p.y, this.speed, dt);
        if (this.cd <= 0 && d < 560 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = 0.8;
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 620, ang: a, w: this.r, t: 0, max: this.st, color: '255,80,40', follow: this });
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > 0.2) this.face = a;
        if (Math.random() < 0.4) g.fx.particle({ x: this.x + rand(-10, 10), y: this.y + 6, vx: -Math.cos(this.face) * 80, vy: -Math.sin(this.face) * 80, color: 'rgba(160,120,90,0.6)', size: 5, kind: 'smoke', glow: false, life: 0.5 });
        if (this.st <= 0) {
          this.state = 'charge';
          this.st = 0.8;
          this.struck = false;
          this.hitWall = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.7);
        }
        break;
      case 'charge':
        this.st -= dt;
        this.x += this.dir.x * (760 + this.tier * 40) * dt;
        this.y += this.dir.y * (760 + this.tier * 40) * dt;
        if (Math.random() < 0.6) g.fx.particle({ x: this.x, y: this.y + 8, color: 'rgba(160,120,90,0.6)', size: 6, kind: 'smoke', glow: false, life: 0.4 });
        if (!this.struck && this.touchPlayer(g, 4)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.charger.charge, this.tier), this.x, this.y, this.name); }
        if (this.hitWall) {
          this.stun = 1.1;
          g.shake(5, 0.15);
          audio.play('slam', 0.6);
          g.fx.burst(this.x + this.dir.x * this.r, this.y + this.dir.y * this.r, 14, '#ffd27a', 300, 3, 0.4);
          this.state = 'recover';
          this.st = 0.3;
        } else if (this.st <= 0) { this.state = 'recover'; this.st = 0.6; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(1.3, 2.4); }
        break;
    }
    this.hitWall = false;
  }
}

export class Bomber extends Enemy {
  kind = 'bomber' as const;
  name = 'Braise Vive';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 28 * s, 13, 215 + tier * 15, tier); this.spawnColor = '#ff8a2a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.moveToward(p.x + Math.sin(this.anim * 3) * 30, p.y + Math.cos(this.anim * 3) * 30, this.speed, dt);
        if (d < 75) {
          this.state = 'fuse';
          this.st = 0.65;
          g.addTelegraph({ kind: 'circle', x: this.x, y: this.y, r: 100, ang: 0, w: 0, t: 0, max: this.st, color: '255,120,40', follow: this });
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

export class Salamander extends Enemy {
  kind = 'salamander' as const;
  name = 'Salamandre';
  private cd = rand(1.2, 2.2);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 62 * s, 17, 125, tier); this.gold = 1; this.spawnColor = '#ff8a2a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 240, 400);
        this.cd -= dt;
        if (this.cd <= 0 && d < 640) { this.state = 'aim'; this.st = 0.55; }
        break;
      case 'aim':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          const n = 3;
          for (let i = 0; i < n; i++) {
            const tx = p.x + (i === 0 ? 0 : rand(-95, 95)) + p.vx * 0.3;
            const ty = p.y + (i === 0 ? 0 : rand(-95, 95)) + p.vy * 0.3;
            const dur = 0.85 + i * 0.14;
            g.lob(this.x, this.y - 16, tx, ty, dur, '#ff7a2a', 120, 9);
            g.zone('circle', tx, ty, 62, {
              delay: dur, dmg: mobDmg(MOB_ATK.salamander.spit, this.tier), color: '255,120,40', by: this.name,
              onBoom: () => g.addPool(tx, ty, 52, 2.2, mobDmg(MOB_ATK.salamander.pool, this.tier), '#ff6a1a'),
            });
          }
          audio.play('shoot');
          this.state = 'chase';
          this.cd = rand(2.4, 3.3);
        }
        break;
    }
  }
}

export class Golem extends Enemy {
  kind = 'golem' as const;
  name = 'Golem de Magma';
  private tx = 0;
  private ty = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 210 * s, 30, 70, tier); this.heavy = 0.75; this.ash = 3; this.gold = 3; this.spawnColor = '#ff6a1a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 140) {
          this.state = 'windup';
          this.st = 0.9;
          const tx = this.x + Math.cos(this.face) * 50;
          const ty = this.y + Math.sin(this.face) * 50;
          this.tx = tx;
          this.ty = ty;
          g.zone('circle', tx, ty, 115, {
            delay: 0.9, dmg: mobDmg(MOB_ATK.golem.slam, this.tier), color: '255,90,30', by: this.name,
            onBoom: () => { g.addPool(tx, ty, 70, 3, mobDmg(MOB_ATK.golem.pool, this.tier), '#ff5a10'); g.shake(7, 0.2); audio.play('slam'); },
          });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'recover'; this.st = 1.1; }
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
      m.spawnT = m.spawnDur = 0.25;
    }
    g.addPool(this.x, this.y, 60, 2.5, mobDmg(MOB_ATK.golem.pool, this.tier), '#ff5a10');
  }
}

export class Magmalet extends Enemy {
  kind = 'magmalet' as const;
  name = 'Magmalet';
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 30 * s, 12, 195 + tier * 10, tier); this.spawnColor = '#ff6a1a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 80) {
          this.state = 'windup';
          this.st = 0.34;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 100, ang: this.face, w: 12, t: 0, max: this.st, color: '255,100,40', follow: this });
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = 0.16; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * 540 * dt;
        this.y += this.dir.y * 540 * dt;
        if (!this.struck && this.touchPlayer(g, 4)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.magmalet.lunge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = 0.5; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

// ======================================================================
// CITADELLE
// ======================================================================
export class Knight extends Enemy {
  kind = 'knight' as const;
  name = 'Chevalier Céleste';
  private combo = 0;
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 150 * s, 20, 100, tier); this.heavy = 0.55; this.ash = 3; this.gold = 2; this.spawnColor = '#ffd36b'; }
  blockFactor(fx: number, fy: number) {
    if (this.state === 'tired' || this.stun > 0) return 1;
    return Math.abs(angleDiff(this.face, angleTo(this.x, this.y, fx, fy))) < 1.15 ? MOBS.knightBlock : 1;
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
        this.turn(dt, a, 2.4);
        this.moveToward(p.x, p.y, this.speed, dt);
        if (d < 135) { this.combo = 0; this.startWindup(g, 0.55); }
        break;
      case 'windup':
        this.turn(dt, a, 1.0);
        this.st -= dt;
        if (this.st <= 0) {
          this.state = 'lunge';
          this.st = 0.17;
          this.struck = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('swing');
        }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * 560 * dt;
        this.y += this.dir.y * 560 * dt;
        if (!this.struck && this.touchPlayer(g, 12)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.knight.charge, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) {
          this.combo++;
          if (this.combo < 2) this.startWindup(g, 0.35);
          else { this.state = 'tired'; this.st = 1.3; }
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
    g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 150, ang: this.face, w: 22, t: 0, max: t, color: '255,200,80', follow: this });
  }
}

export class Seraph extends Enemy {
  kind = 'seraph' as const;
  name = 'Séraphin';
  private cd = rand(1.4, 2.4);
  private shots = 0;
  private fade = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 60 * s, 15, 115, tier); this.gold = 1; this.spawnColor = '#ffe08a'; }
  get untargetable() { return this.fade < 0.5; }
  get visAlpha() { return this.fade; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 260, 430);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'channel'; this.st = 0.7; audio.play('charge', 0.4); }
        break;
      case 'channel':
        this.st -= dt;
        if (this.st <= 0) {
          for (const off of [-0.55, 0, 0.55]) g.addBullet(this.x, this.y - 46, a + off, 215, mobDmg(MOB_ATK.seraph.orbs, this.tier), '#ffd86a', 9, { turn: 1.25, life: 4.5, shape: 'orb' });
          audio.play('shoot');
          this.shots++;
          if (this.shots % 2 === 0) { this.state = 'fadeOut'; this.st = 0.3; }
          else { this.state = 'chase'; this.cd = rand(2, 2.8); }
        }
        break;
      case 'fadeOut':
        this.st -= dt;
        this.fade = Math.max(0, this.st / 0.3);
        if (this.st <= 0) {
          const room = g.room!;
          for (let i = 0; i < 20; i++) {
            const ang = rand(0, TAU);
            const tx = p.x + Math.cos(ang) * rand(260, 400);
            const ty = p.y + Math.sin(ang) * rand(260, 400);
            if (room.isFree(tx, ty, 20)) { this.x = tx; this.y = ty; break; }
          }
          g.fx.burst(this.x, this.y - 40, 14, '#ffe9a0', 200, 2.5, 0.5);
          this.state = 'fadeIn';
          this.st = 0.3;
        }
        break;
      case 'fadeIn':
        this.st -= dt;
        this.fade = 1 - Math.max(0, this.st / 0.3);
        if (this.st <= 0) { this.fade = 1; this.state = 'chase'; this.cd = rand(1, 1.6); }
        break;
    }
  }
}

export class Diver extends Enemy {
  kind = 'diver' as const;
  name = 'Éclat Plongeur';
  private cd = rand(0.6, 1.6);
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 36 * s, 13, 150, tier); this.spawnColor = '#8af0ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.cd -= dt;
        if (d > 300) this.moveToward(p.x, p.y, this.speed, dt);
        else this.kite(g, dt, 180, 320, this.speed * 0.8);
        if (this.cd <= 0 && d < 420 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'aim';
          this.st = 0.55;
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: 520, ang: a, w: 12, t: 0, max: 0.55, color: '120,220,255', follow: this });
        }
        break;
      case 'aim':
        this.st -= dt;
        if (this.st > 0.15) this.face = a;
        if (this.st <= 0) {
          this.state = 'dive';
          this.st = 0.4;
          this.struck = false;
          this.hitWall = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.5);
        }
        break;
      case 'dive':
        this.st -= dt;
        this.x += this.dir.x * 950 * dt;
        this.y += this.dir.y * 950 * dt;
        if (Math.random() < 0.8) g.fx.particle({ x: this.x, y: this.y - 24, color: '#bff6ff', size: 2.5, life: 0.3 });
        if (!this.struck && this.touchPlayer(g, 2)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK.diver.dive, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0 || this.hitWall) { this.state = 'recover'; this.st = 0.6; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(1.2, 2); }
        break;
    }
    this.hitWall = false;
  }
}

export class Prism extends Enemy {
  kind = 'prism' as const;
  name = 'Prisme Sacré';
  private cd = rand(1.2, 2.2);
  private mode = 0;
  private rot = 0;
  private timer = 0;
  private spinDir = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 110 * s, 22, 0, tier); this.heavy = 1; this.ash = 2; this.gold = 2; this.spawnColor = '#ff9ad8'; }
  think(dt: number, g: Game) {
    switch (this.state) {
      case 'chase':
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'charge'; this.st = 0.7; audio.play('charge', 0.4); }
        break;
      case 'charge':
        this.st -= dt;
        if (this.st <= 0) {
          this.mode = (this.mode + 1) % 2;
          if (this.mode === 1) {
            this.state = 'stream';
            this.st = 2.0;
            this.rot = angleTo(this.x, this.y, g.player.x, g.player.y) + Math.PI / 4;
            this.spinDir = Math.random() < 0.5 ? 1 : -1;
          } else {
            const n = 14;
            for (let i = 0; i < n; i++) g.addBullet(this.x, this.y - 40, (i / n) * TAU + this.anim, 200, mobDmg(MOB_ATK.prism.ring, this.tier), '#ff9ad8', 8);
            g.fx.ring(this.x, this.y - 40, 10, 60, '#ffc0e8', 0.3, 4);
            audio.play('shoot');
            this.state = 'chase';
            this.cd = rand(2.0, 2.6);
          }
        }
        break;
      case 'stream':
        this.st -= dt;
        this.rot += this.spinDir * 1.1 * dt;
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = 0.12;
          for (let i = 0; i < 4; i++) g.addBullet(this.x, this.y - 40, this.rot + (i * Math.PI) / 2, 250, mobDmg(MOB_ATK.prism.spin, this.tier), '#ffb0e0', 7);
          audio.play('shoot', 0.35);
        }
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(2.2, 2.8); }
        break;
    }
  }
}

// ======================================================================
// ABYSSES
// ======================================================================
const POISON = '#8aff4a';

export class Toad extends Enemy {
  kind = 'toad' as const;
  name = 'Crapaud Vénéneux';
  private cd = rand(1.2, 2.2);
  private hopT = rand(0.3, 0.8);
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private leapDur = 0.7;
  /** jump height for drawing */
  hop = 0;
  get lift() { return -this.hop; }
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 82 * s, 18, 90, tier); this.ash = 2; this.gold = 1; this.spawnColor = '#5aff8a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase': {
        this.face = a;
        // small hops toward the player
        this.hopT -= dt;
        const hopping = this.hopT < 0.28;
        if (hopping) this.moveToward(p.x, p.y, this.speed * 2.4, dt);
        this.hop = hopping ? Math.sin((this.hopT / 0.28) * Math.PI) * -8 : 0;
        if (this.hopT <= 0) { this.hopT = rand(0.6, 1); this.hop = 0; }
        this.cd -= dt;
        if (this.cd <= 0 && d < 520) {
          this.state = 'crouch';
          this.st = 0.5;
          const room = g.room!;
          let tx = p.x + p.vx * 0.35;
          let ty = p.y + p.vy * 0.35;
          if (!room.isFree(tx, ty, 20)) { tx = p.x; ty = p.y; }
          this.from = { x: this.x, y: this.y };
          this.to = { x: tx, y: ty };
          g.zone('circle', tx, ty, 72, {
            delay: this.st + this.leapDur, dmg: mobDmg(MOB_ATK.toad.leap, this.tier), color: '140,255,80', by: this.name,
            onBoom: () => { if (this.alive) g.addPool(tx, ty, 62, 2.6, mobDmg(MOB_ATK.toad.pool, this.tier), POISON, 'une flaque de poison'); },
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
          this.st = 0.8;
        }
        break;
      }
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(2.2, 3.2); }
        break;
    }
  }
}

export class Jelly extends Enemy {
  kind = 'jelly' as const;
  name = 'Méduse Abyssale';
  private cd = rand(1.5, 2.5);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 58 * s, 16, 70, tier); this.gold = 1; this.spawnColor = '#7affe0'; }
  think(dt: number, g: Game) {
    switch (this.state) {
      case 'chase':
        this.kite(g, dt, 150, 300);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'pulse';
          this.st = 0.85;
          g.zone('circle', this.x, this.y, 95, { delay: this.st, dmg: mobDmg(MOB_ATK.jelly.pulse, this.tier), color: '90,255,215', by: this.name, follow: this });
          audio.play('charge', 0.35);
        }
        break;
      case 'pulse':
        this.st -= dt;
        if (this.st <= 0) {
          const n = 8;
          const off = rand(0, TAU);
          for (let i = 0; i < n; i++) g.addBullet(this.x, this.y - 30, off + (i / n) * TAU, 150, mobDmg(MOB_ATK.jelly.bubbles, this.tier), '#7affe0', 8, { life: 4, shape: 'bubble' });
          audio.play('pop', 0.6);
          this.state = 'chase';
          this.cd = rand(2.4, 3.2);
        }
        break;
    }
  }
}

export class Crab extends Enemy {
  kind = 'crab' as const;
  name = 'Crabe Cuirassé';
  private cd = rand(0.6, 1.2);
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, 120 * s, 21, 115, tier);
    this.heavy = 0.5; this.ash = 3; this.gold = 2; this.spawnColor = '#ff8a5a';
    this.maxArmor = Math.round(this.maxHp * 0.45);
    this.armor = this.maxArmor;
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
        if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(0.6, 1.2); }
        const side = a + (Math.PI / 2) * this.strafeDir;
        const mx = Math.cos(side) * 0.8 + Math.cos(a) * (d > 110 ? 0.7 : -0.2);
        const my = Math.sin(side) * 0.8 + Math.sin(a) * (d > 110 ? 0.7 : -0.2);
        const l = Math.hypot(mx, my) || 1;
        this.x += (mx / l) * this.speed * dt;
        this.y += (my / l) * this.speed * dt;
        this.cd -= dt;
        if (this.cd <= 0 && d < 150) {
          this.state = 'pinch';
          this.st = 0.55;
          g.zone('cone', this.x, this.y, 125, { ang: a, w: 0.75, delay: this.st, dmg: mobDmg(MOB_ATK.crab.pinch, this.tier), color: '255,120,80', by: this.name, follow: this });
        }
        break;
      }
      case 'pinch':
        this.st -= dt;
        if (this.st <= 0) { audio.play('swingHeavy', 0.7); this.state = 'recover'; this.st = 0.7; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(0.9, 1.6); }
        break;
    }
  }
}

export class Siren extends Enemy {
  kind = 'siren' as const;
  name = 'Sirène';
  private cd = rand(1.2, 2);
  private volleys = 0;
  private shot = 0;
  private sub = 0;
  /** 0 = submerged, 1 = surfaced */
  private rise = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 66 * s, 15, 120, tier); this.gold = 1; this.ash = 2; this.spawnColor = '#5affd8'; }
  get untargetable() { return this.rise < 0.4; }
  get visAlpha() { return this.rise; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 280, 440);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'sing'; this.st = 0.55; this.shot = 0; this.sub = 0; audio.play('charge', 0.35); }
        break;
      case 'sing':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          this.sub -= dt;
          if (this.sub <= 0 && this.shot < 7) {
            this.sub = 0.075;
            const wave = Math.sin(this.shot * 0.9) * 0.28;
            g.addBullet(this.x, this.y - 26, a + wave, 270, mobDmg(MOB_ATK.siren.song, this.tier), '#7affe0', 7, { life: 3.5, shape: 'bubble' });
            this.shot++;
            audio.play('shoot', 0.4);
          }
          if (this.shot >= 7) {
            this.volleys++;
            if (this.volleys % 2 === 0) { this.state = 'dive'; this.st = 0.4; audio.play('splash', 0.6); }
            else { this.state = 'chase'; this.cd = rand(1.8, 2.6); }
          }
        }
        break;
      case 'dive':
        this.st -= dt;
        this.rise = Math.max(0, this.st / 0.4);
        if (this.st <= 0) { this.state = 'swim'; this.st = 1.1; }
        break;
      case 'swim': {
        // underwater: a ripple glides to a new spot
        this.st -= dt;
        const room = g.room!;
        const tx = p.x + Math.cos(a + Math.PI * 0.6 * this.strafeDir) * 340;
        const ty = p.y + Math.sin(a + Math.PI * 0.6 * this.strafeDir) * 340;
        if (room.isFree(tx, ty, 20)) this.moveToward(tx, ty, 260, dt);
        if (Math.random() < 0.3) g.fx.particle({ x: this.x + rand(-12, 12), y: this.y, vy: -30, color: '#bfffee', size: 2, life: 0.4, kind: 'ember' });
        if (this.st <= 0) { this.state = 'surface'; this.st = 0.35; audio.play('splash', 0.5); g.fx.ring(this.x, this.y, 6, 50, '#7affe0', 0.4, 3); }
        break;
      }
      case 'surface':
        this.st -= dt;
        this.rise = 1 - Math.max(0, this.st / 0.35);
        if (this.st <= 0) { this.rise = 1; this.state = 'chase'; this.cd = rand(0.8, 1.4); }
        break;
    }
  }
}

export class Polyp extends Enemy {
  kind = 'polyp' as const;
  name = 'Larve des Abysses';
  private bite = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 24 * s, 11, 150 + tier * 6, tier); this.spawnColor = '#5affd8'; }
  think(dt: number, g: Game) {
    const p = g.player;
    this.face = angleTo(this.x, this.y, p.x, p.y);
    this.bite -= dt;
    this.moveToward(p.x, p.y, this.speed * (0.75 + Math.sin(this.anim * 6) * 0.35), dt);
    if (this.bite <= 0 && this.touchPlayer(g, 2)) { this.bite = 0.9; g.damagePlayer(mobDmg(MOB_ATK.polyp.bite, this.tier), this.x, this.y, this.name); }
  }
}

// ======================================================================
// CIMES DE GIVRE
// ======================================================================
export class Wolf extends Enemy {
  kind: 'wolf' | 'pup' = 'wolf';
  name = 'Loup de Givre';
  private cd = rand(1, 2);
  private dir = { x: 0, y: 0 };
  private struck = false;
  private small: boolean;
  constructor(x: number, y: number, s: number, tier: number, small = false) {
    super(x, y, (small ? 28 : 74) * s, small ? 12 : 17, small ? 200 : 180, tier);
    this.small = small;
    this.gold = small ? 0 : 1;
    this.spawnColor = '#bfe8ff';
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        // circle the prey
        this.kite(g, dt, this.small ? 60 : 150, this.small ? 120 : 230);
        this.cd -= dt;
        if (this.cd <= 0 && d < 330 && g.lineOfSight(this.x, this.y, p.x, p.y)) {
          this.state = 'crouch';
          this.st = this.small ? 0.4 : 0.5;
          g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: this.small ? 220 : 330, ang: a, w: this.r, t: 0, max: this.st, color: '170,220,255', follow: this });
        }
        break;
      case 'crouch':
        this.st -= dt;
        if (this.st > 0.12) this.face = a;
        if (this.st <= 0) {
          this.state = 'pounce';
          this.st = this.small ? 0.24 : 0.32;
          this.struck = false;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          audio.play('dash', 0.5);
        }
        break;
      case 'pounce':
        this.st -= dt;
        this.x += this.dir.x * 920 * dt;
        this.y += this.dir.y * 920 * dt;
        if (Math.random() < 0.5) g.fx.particle({ x: this.x, y: this.y + 6, color: '#ffffff', size: 3, kind: 'shard', life: 0.4 });
        if (!this.struck && this.touchPlayer(g, 6)) { this.struck = true; g.damagePlayer(mobDmg(this.small ? MOB_ATK.wolf.pupPounce : MOB_ATK.wolf.pounce, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0 || this.hitWall) { this.state = 'recover'; this.st = 0.55; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(1.4, 2.4); }
        break;
    }
    this.hitWall = false;
  }
}

export class Wisp extends Enemy {
  kind = 'wisp' as const;
  name = 'Feu Follet Glacé';
  private cd = rand(1.2, 2.2);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 52 * s, 13, 115, tier); this.gold = 1; this.spawnColor = '#9fdcff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const d = dist(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 270, 420);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'charge'; this.st = 0.6; audio.play('freeze', 0.3); }
        break;
      case 'charge':
        this.st -= dt;
        if (this.st <= 0) {
          // a big shard that shatters into a fan just before reaching the player
          const life = clamp((d - 110) / 250, 0.35, 1.6);
          g.addBullet(this.x, this.y - 34, a, 250, mobDmg(MOB_ATK.wisp.shard, this.tier), '#bfe8ff', 10, {
            life, shape: 'shard', burst: { n: 5, speed: 300, dmg: mobDmg(MOB_ATK.wisp.splinters, this.tier), color: '#e8f6ff', r: 6, fan: 1.1 },
          });
          audio.play('shoot', 0.6);
          this.state = 'chase';
          this.cd = rand(2.2, 3);
        }
        break;
    }
  }
}

export class Sentinel extends Enemy {
  kind = 'sentinel' as const;
  name = 'Sentinelle de Cristal';
  private cd = rand(1.4, 2.4);
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, 105 * s, 19, 45, tier);
    this.heavy = 0.7; this.ash = 2; this.gold = 2; this.spawnColor = '#bfe8ff';
    this.maxArmor = Math.round(this.maxHp * 0.3);
    this.armor = this.maxArmor;
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, 300, 480);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'channel';
          this.st = 0.95;
          for (const off of [-0.32, 0, 0.32]) {
            g.zone('line', this.x, this.y, 560, {
              ang: a + off, w: 17, delay: this.st, dmg: mobDmg(MOB_ATK.sentinel.beams, this.tier), color: '150,215,255', by: this.name,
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
        if (this.st <= 0) { audio.play('shatter', 0.5); this.state = 'chase'; this.cd = rand(2.6, 3.4); }
        break;
    }
  }
}

export class Yeti extends Enemy {
  kind = 'yeti' as const;
  name = 'Yéti';
  private cd = rand(1, 1.8);
  private slam = false;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, 210 * s, 26, 85, tier); this.heavy = 0.65; this.ash = 4; this.gold = 3; this.spawnColor = '#dff2ff'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.moveToward(p.x, p.y, this.speed, dt);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.slam = d < 180;
          this.state = 'windup';
          if (this.slam) {
            this.st = 0.8;
            g.zone('circle', this.x, this.y, 140, {
              delay: this.st, dmg: mobDmg(MOB_ATK.yeti.slam, this.tier), color: '170,220,255', by: this.name, follow: this,
              onBoom: () => { if (this.alive) { g.addPool(this.x, this.y, 95, 2.8, mobDmg(MOB_ATK.yeti.frost, this.tier), '#9fdcff', 'une plaque de givre'); g.shake(6, 0.2); audio.play('slam', 0.7); } },
            });
          } else {
            this.st = 0.55;
          }
        }
        break;
      case 'windup':
        this.st -= dt;
        if (!this.slam) this.face = a;
        if (this.st <= 0) {
          if (!this.slam) {
            // hurl a snowball
            const tx = p.x + p.vx * 0.4;
            const ty = p.y + p.vy * 0.4;
            const dur = 0.9;
            g.lob(this.x, this.y - 60, tx, ty, dur, '#f4faff', 150, 13);
            g.zone('circle', tx, ty, 72, { delay: dur, dmg: mobDmg(MOB_ATK.yeti.boulder, this.tier), color: '190,230,255', by: this.name });
            audio.play('swingHeavy', 0.7);
          }
          this.state = 'recover';
          this.st = 0.7;
        }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(1.6, 2.4); }
        break;
    }
  }
}

export class Pup extends Wolf {
  kind = 'pup' as const;
  name = 'Louveteau';
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, s, tier, true); }
}

export function createEnemy(kind: EnemyKind, x: number, y: number, hpScale: number, tier: number): Enemy {
  switch (kind) {
    case 'shade': return new Shade(x, y, hpScale, tier);
    case 'archer': return new Archer(x, y, hpScale, tier);
    case 'brute': return new Brute(x, y, hpScale, tier);
    case 'necro': return new Necro(x, y, hpScale, tier);
    case 'skeleton': return new Skeleton(x, y, hpScale, tier);
    case 'charger': return new Charger(x, y, hpScale, tier);
    case 'bomber': return new Bomber(x, y, hpScale, tier);
    case 'salamander': return new Salamander(x, y, hpScale, tier);
    case 'golem': return new Golem(x, y, hpScale, tier);
    case 'magmalet': return new Magmalet(x, y, hpScale, tier);
    case 'knight': return new Knight(x, y, hpScale, tier);
    case 'seraph': return new Seraph(x, y, hpScale, tier);
    case 'diver': return new Diver(x, y, hpScale, tier);
    case 'prism': return new Prism(x, y, hpScale, tier);
    case 'toad': return new Toad(x, y, hpScale, tier);
    case 'jelly': return new Jelly(x, y, hpScale, tier);
    case 'crab': return new Crab(x, y, hpScale, tier);
    case 'siren': return new Siren(x, y, hpScale, tier);
    case 'polyp': return new Polyp(x, y, hpScale, tier);
    case 'wolf': return new Wolf(x, y, hpScale, tier);
    case 'wisp': return new Wisp(x, y, hpScale, tier);
    case 'sentinel': return new Sentinel(x, y, hpScale, tier);
    case 'yeti': return new Yeti(x, y, hpScale, tier);
    case 'pup': return new Pup(x, y, hpScale, tier);
  }
}
