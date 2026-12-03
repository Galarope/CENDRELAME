import { ellipsePath, mix, shade, softShadow } from './art';
import { sprites } from './sprites';
import { audio } from './audio';
import { AFFIX, BULLETS, BURN, CHAMPION, ELITE, ICE, MOB_AI, MOB_ATK, MOB_STATS, MOBS, mobDmg } from './balance';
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
import type { Telegraph } from './types';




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
  spawnT: number = MOBS.spawnTime;
  spawnDur: number = MOBS.spawnTime;
  spawnColor = '#c83cff';
  face = 0;
  anim = Math.random() * 10;
  walk = 0;
  hitWall = false;
  /** inward normal of the last wall touched (with hitWall) */
  wallN = { x: 0, y: 0 };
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
  /** Sonneur de Cor: acts MOB_AI.horn.rallyHaste times faster while > 0 */
  rallyT = 0;
  private affixT = 0;
  isBoss = false;
  ash = 1;
  gold = 0;
  tier: number;
  protected strafeDir = Math.random() < 0.5 ? 1 : -1;
  protected strafeT = rand(...MOBS.strafeFirst);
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

  /** Weight, loot and armour of an enemy kind (MOB_STATS). */
  protected applyStats(k: EnemyKind) {
    const b = MOB_STATS[k];
    this.heavy = b.heavy ?? 0;
    this.ash = b.ash ?? 1;
    this.gold = b.gold ?? 0;
    if (b.armor) { this.maxArmor = Math.round(this.maxHp * b.armor); this.armor = this.maxArmor; }
  }

  makeElite(affixes: Affix[] = []) {
    this.elite = true;
    this.maxHp = Math.round(this.maxHp * ELITE.hp);
    this.hp = this.maxHp;
    this.maxArmor = Math.round(this.maxHp * ELITE.armor);
    this.armor = this.maxArmor;
    this.r *= ELITE.scale;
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
    this.maxArmor = Math.round(this.maxHp * ELITE.armor * CHAMPION.armor);
    this.armor = this.maxArmor;
    this.r *= CHAMPION.scale / ELITE.scale;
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
    if (this.rallyT > 0) {
      this.rallyT -= dt;
      if (Math.random() < dt * 10) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y - rand(0, this.r * 1.6), vy: -70, color: '#ffc04a', size: 2.5, life: 0.45, kind: 'ember' });
    }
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
      const d = Math.exp(-MOBS.knockFriction * dt);
      this.kvx *= d;
      this.kvy *= d;
    }
    if (this.stun > 0) { this.stun -= dt; }
    else this.think(dt * this.slow * this.haste * (this.rallyT > 0 ? MOB_AI.horn.rallyHaste : 1), g);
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
    if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(...MOBS.strafeSwitch); }
    let mx = Math.cos(a + (Math.PI / 2) * this.strafeDir) * MOBS.kiteStrafe;
    let my = Math.sin(a + (Math.PI / 2) * this.strafeDir) * MOBS.kiteStrafe;
    if (d < near) { mx -= Math.cos(a); my -= Math.sin(a); }
    else if (d > far) { mx += Math.cos(a); my += Math.sin(a); }
    const l = Math.hypot(mx, my) || 1;
    this.x += (mx / l) * speed * dt;
    this.y += (my / l) * speed * dt;
  }

  /**
   * Warning of a lunge, charge or pounce in the enemy's facing: exactly as long as it will reach
   * (travel + its body + the contact pad) and as wide as its body. Lasts `time` (default: this.st).
   */
  protected lungeWarn(g: Game, speed: number, travel: number, pad: number, color: string, time = this.st) {
    g.addTelegraph({ kind: 'line', x: this.x, y: this.y, r: speed * travel + this.r + pad, ang: this.face, w: this.r, t: 0, max: time, color, follow: this });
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
// Every number below that changes the fight comes from MOB_STATS / MOB_AI (balance.ts);
// only drawing, particles and sounds keep their own.
// ======================================================================

/** HP, radius and speed of an enemy kind, for its constructor. */
function body(k: EnemyKind, s: number, tier: number): [number, number, number] {
  const b = MOB_STATS[k];
  return [b.hp * s, b.r, b.speed + (b.speedPerBiome ?? 0) * tier];
}

// ======================================================================
// CATACOMBES
// ======================================================================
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

// ======================================================================
// FOURNAISE
// ======================================================================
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

// ======================================================================
// CITADELLE
// ======================================================================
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

// ======================================================================
// ABYSSES
// ======================================================================
const POISON = '#8aff4a';

const TOAD = MOB_AI.toad;
export class Toad extends Enemy {
  kind = 'toad' as const;
  name = 'Crapaud Vénéneux';
  private cd = rand(...TOAD.firstCd);
  private hopT = rand(...TOAD.firstHop);
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private leapDur = TOAD.leap;
  /** jump height for drawing */
  hop = 0;
  get lift() { return -this.hop; }
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('toad', s, tier), tier); this.applyStats('toad'); this.spawnColor = '#5aff8a'; }
  think(dt: number, g: Game) {
    const p = g.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const a = angleTo(this.x, this.y, p.x, p.y);
    const T = TOAD;
    switch (this.state) {
      case 'chase': {
        this.face = a;
        // small hops toward the player
        this.hopT -= dt;
        const hopping = this.hopT < T.hop;
        if (hopping) this.moveToward(p.x, p.y, this.speed * T.hopSpeed, dt);
        this.hop = hopping ? Math.sin((this.hopT / T.hop) * Math.PI) * -8 : 0;
        if (this.hopT <= 0) { this.hopT = rand(...T.hopEvery); this.hop = 0; }
        this.cd -= dt;
        if (this.cd <= 0 && d < T.range) {
          this.state = 'crouch';
          this.st = T.crouch;
          const room = g.room!;
          let tx = p.x + p.vx * T.lead;
          let ty = p.y + p.vy * T.lead;
          if (!room.isFree(tx, ty, 20)) { tx = p.x; ty = p.y; }
          this.from = { x: this.x, y: this.y };
          this.to = { x: tx, y: ty };
          g.zone('circle', tx, ty, T.leapR, {
            delay: this.st + this.leapDur, dmg: mobDmg(MOB_ATK.toad.leap, this.tier), color: '140,255,80', by: this.name,
            onBoom: () => { if (this.alive) g.addPool(tx, ty, T.poolR, T.poolLife, mobDmg(MOB_ATK.toad.pool, this.tier), POISON, 'une flaque de poison'); },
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
          this.st = T.recover;
        }
        break;
      }
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...T.cd); }
        break;
    }
  }
}

const JELLY = MOB_AI.jelly;
export class Jelly extends Enemy {
  kind = 'jelly' as const;
  name = 'Méduse Abyssale';
  private cd = rand(...JELLY.firstCd);
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('jelly', s, tier), tier); this.applyStats('jelly'); this.spawnColor = '#7affe0'; }
  think(dt: number, g: Game) {
    const J = JELLY;
    switch (this.state) {
      case 'chase':
        this.kite(g, dt, ...J.kite);
        this.cd -= dt;
        if (this.cd <= 0) {
          this.state = 'pulse';
          this.st = J.pulse;
          g.zone('circle', this.x, this.y, J.pulseR, { delay: this.st, dmg: mobDmg(MOB_ATK.jelly.pulse, this.tier), color: '90,255,215', by: this.name, follow: this });
          audio.play('charge', 0.35);
        }
        break;
      case 'pulse':
        this.st -= dt;
        if (this.st <= 0) {
          const off = rand(0, TAU);
          for (let i = 0; i < J.bubbles; i++) g.addBullet(this.x, this.y - 30, off + (i / J.bubbles) * TAU, J.bubbleSpeed, mobDmg(MOB_ATK.jelly.bubbles, this.tier), '#7affe0', J.bubbleR, { life: J.bubbleLife, shape: 'bubble' });
          audio.play('pop', 0.6);
          this.state = 'chase';
          this.cd = rand(...J.cd);
        }
        break;
    }
  }
}

const CRAB = MOB_AI.crab;
export class Crab extends Enemy {
  kind = 'crab' as const;
  name = 'Crabe Cuirassé';
  private cd = rand(...CRAB.firstCd);
  constructor(x: number, y: number, s: number, tier: number) {
    super(x, y, ...body('crab', s, tier), tier);
    this.applyStats('crab');
    this.spawnColor = '#ff8a5a';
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
        if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(...CRAB.strafeSwitch); }
        const side = a + (Math.PI / 2) * this.strafeDir;
        const mx = Math.cos(side) * 0.8 + Math.cos(a) * (d > CRAB.closeIn ? 0.7 : -0.2);
        const my = Math.sin(side) * 0.8 + Math.sin(a) * (d > CRAB.closeIn ? 0.7 : -0.2);
        const l = Math.hypot(mx, my) || 1;
        this.x += (mx / l) * this.speed * dt;
        this.y += (my / l) * this.speed * dt;
        this.cd -= dt;
        if (this.cd <= 0 && d < CRAB.reach) {
          this.state = 'pinch';
          this.st = CRAB.pinch;
          g.zone('cone', this.x, this.y, CRAB.coneR, { ang: a, w: CRAB.coneW, delay: this.st, dmg: mobDmg(MOB_ATK.crab.pinch, this.tier), color: '255,120,80', by: this.name, follow: this });
        }
        break;
      }
      case 'pinch':
        this.st -= dt;
        if (this.st <= 0) { audio.play('swingHeavy', 0.7); this.state = 'recover'; this.st = CRAB.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'chase'; this.cd = rand(...CRAB.cd); }
        break;
    }
  }
}

const SIREN = MOB_AI.siren;
export class Siren extends Enemy {
  kind = 'siren' as const;
  name = 'Sirène';
  private cd = rand(...SIREN.firstCd);
  private volleys = 0;
  private shot = 0;
  private sub = 0;
  /** 0 = submerged, 1 = surfaced */
  private rise = 1;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('siren', s, tier), tier); this.applyStats('siren'); this.spawnColor = '#5affd8'; }
  get untargetable() { return this.rise < 0.4; }
  get visAlpha() { return this.rise; }
  think(dt: number, g: Game) {
    const p = g.player;
    const a = angleTo(this.x, this.y, p.x, p.y);
    const S = SIREN;
    switch (this.state) {
      case 'chase':
        this.face = a;
        this.kite(g, dt, ...S.kite);
        this.cd -= dt;
        if (this.cd <= 0) { this.state = 'sing'; this.st = S.sing; this.shot = 0; this.sub = 0; audio.play('charge', 0.35); }
        break;
      case 'sing':
        this.st -= dt;
        this.face = a;
        if (this.st <= 0) {
          this.sub -= dt;
          if (this.sub <= 0 && this.shot < S.shots) {
            this.sub = S.shotGap;
            const wave = Math.sin(this.shot * 0.9) * S.sway;
            g.addBullet(this.x, this.y - 26, a + wave, S.shotSpeed, mobDmg(MOB_ATK.siren.song, this.tier), '#7affe0', S.shotR, { life: S.shotLife, shape: 'bubble' });
            this.shot++;
            audio.play('shoot', 0.4);
          }
          if (this.shot >= S.shots) {
            this.volleys++;
            if (this.volleys % S.volleysPerDive === 0) { this.state = 'dive'; this.st = S.dive; audio.play('splash', 0.6); }
            else { this.state = 'chase'; this.cd = rand(...S.cd); }
          }
        }
        break;
      case 'dive':
        this.st -= dt;
        this.rise = Math.max(0, this.st / S.dive);
        if (this.st <= 0) { this.state = 'swim'; this.st = S.swim; }
        break;
      case 'swim': {
        // underwater: a ripple glides to a new spot
        this.st -= dt;
        const room = g.room!;
        const tx = p.x + Math.cos(a + Math.PI * 0.6 * this.strafeDir) * S.swimDist;
        const ty = p.y + Math.sin(a + Math.PI * 0.6 * this.strafeDir) * S.swimDist;
        if (room.isFree(tx, ty, 20)) this.moveToward(tx, ty, S.swimSpeed, dt);
        if (Math.random() < 0.3) g.fx.particle({ x: this.x + rand(-12, 12), y: this.y, vy: -30, color: '#bfffee', size: 2, life: 0.4, kind: 'ember' });
        if (this.st <= 0) { this.state = 'surface'; this.st = S.surface; audio.play('splash', 0.5); g.fx.ring(this.x, this.y, 6, 50, '#7affe0', 0.4, 3); }
        break;
      }
      case 'surface':
        this.st -= dt;
        this.rise = 1 - Math.max(0, this.st / S.surface);
        if (this.st <= 0) { this.rise = 1; this.state = 'chase'; this.cd = rand(...S.afterSurface); }
        break;
    }
  }
}

const POLYP = MOB_AI.polyp;
export class Polyp extends Enemy {
  kind = 'polyp' as const;
  name = 'Larve des Abysses';
  private bite = 0;
  constructor(x: number, y: number, s: number, tier: number) { super(x, y, ...body('polyp', s, tier), tier); this.applyStats('polyp'); this.spawnColor = '#5affd8'; }
  think(dt: number, g: Game) {
    const p = g.player;
    this.face = angleTo(this.x, this.y, p.x, p.y);
    this.bite -= dt;
    this.moveToward(p.x, p.y, this.speed * (0.75 + Math.sin(this.anim * 6) * 0.35), dt);
    if (this.bite <= 0 && this.touchPlayer(g, POLYP.hitPad)) { this.bite = POLYP.biteEvery; g.damagePlayer(mobDmg(MOB_ATK.polyp.bite, this.tier), this.x, this.y, this.name); }
  }
}

// ======================================================================
// CIMES DE GIVRE
// ======================================================================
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

// ======================================================================
// PETITES CRÉATURES (Ronceau, Sangsue, Phalène, Rejeton informe): a short lunge
// ======================================================================
type SwarmKind = 'thornling' | 'leech' | 'moth' | 'splitling';
const SWARM: Record<SwarmKind, { name: string; color: string }> = {
  thornling: { name: 'Ronceau', color: '#7ad040' },
  leech: { name: 'Sangsue', color: '#ff5a6a' },
  moth: { name: 'Phalène', color: '#c8b8ff' },
  splitling: { name: 'Rejeton informe', color: '#b47aff' },
};
export class Swarmling extends Enemy {
  kind: SwarmKind;
  name: string;
  private dir = { x: 0, y: 0 };
  private struck = false;
  constructor(kind: SwarmKind, x: number, y: number, s: number, tier: number) {
    super(x, y, ...body(kind, s, tier), tier);
    this.kind = kind;
    this.name = SWARM[kind].name;
    this.applyStats(kind);
    this.spawnColor = SWARM[kind].color;
  }
  think(dt: number, g: Game) {
    const p = g.player;
    const A = MOB_AI[this.kind];
    switch (this.state) {
      case 'chase':
        this.face = angleTo(this.x, this.y, p.x, p.y);
        // a fluttering, uneven approach
        this.moveToward(p.x, p.y, this.speed * (0.8 + Math.sin(this.anim * 7) * 0.25), dt);
        if (dist(this.x, this.y, p.x, p.y) < A.reach) {
          this.state = 'windup';
          this.st = A.windup;
          this.dir = { x: Math.cos(this.face), y: Math.sin(this.face) };
          this.lungeWarn(g, A.lungeSpeed, A.lunge, A.hitPad, '255,70,70');
        }
        break;
      case 'windup':
        this.st -= dt;
        if (this.st <= 0) { this.state = 'lunge'; this.st = A.lunge; this.struck = false; }
        break;
      case 'lunge':
        this.st -= dt;
        this.x += this.dir.x * A.lungeSpeed * dt;
        this.y += this.dir.y * A.lungeSpeed * dt;
        if (!this.struck && this.touchPlayer(g, A.hitPad)) { this.struck = true; g.damagePlayer(mobDmg(MOB_ATK[this.kind].bite, this.tier), this.x, this.y, this.name); }
        if (this.st <= 0) { this.state = 'recover'; this.st = A.recover; }
        break;
      case 'recover':
        this.st -= dt;
        if (this.st <= 0) this.state = 'chase';
        break;
    }
  }
}

// ======================================================================
// JARDINS PUTRIDES
// ======================================================================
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

// ======================================================================
// MINES HURLANTES
// ======================================================================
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

// ======================================================================
// BOURBIER PESTILENTIEL
// ======================================================================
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

// ======================================================================
// BOIS D'OMBRELUNE
// ======================================================================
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

// ======================================================================
// NÉANT MURMURANT
// ======================================================================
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

export function createEnemy(kind: EnemyKind, x: number, y: number, hpScale: number, tier: number): Enemy {
  switch (kind) {
    case 'thornling': case 'leech': case 'moth': case 'splitling': return new Swarmling(kind, x, y, hpScale, tier);
    case 'pumpkin': return new Pumpkin(x, y, hpScale, tier);
    case 'sporecap': return new Sporecap(x, y, hpScale, tier);
    case 'gardener': return new Gardener(x, y, hpScale, tier);
    case 'sapper': return new Sapper(x, y, hpScale, tier);
    case 'burrower': return new Burrower(x, y, hpScale, tier);
    case 'foreman': return new Foreman(x, y, hpScale, tier);
    case 'crossbow': return new Crossbow(x, y, hpScale, tier);
    case 'plaguedoc': return new Plaguedoc(x, y, hpScale, tier);
    case 'bloater': return new Bloater(x, y, hpScale, tier);
    case 'witch': return new Witch(x, y, hpScale, tier);
    case 'ranger': return new Ranger(x, y, hpScale, tier);
    case 'dryad': return new Dryad(x, y, hpScale, tier);
    case 'treant': return new Treant(x, y, hpScale, tier);
    case 'voidimp': return new VoidImp(x, y, hpScale, tier);
    case 'blob': return new Blob(x, y, hpScale, tier);
    case 'astromancer': return new Astromancer(x, y, hpScale, tier);
    case 'shaman': return new Shaman(x, y, hpScale, tier);
    case 'horn': return new Hornblower(x, y, hpScale, tier);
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
