// The Enemy class every monster extends, elite / champion affixes, and the shared body() helper.
import { ellipsePath, shade } from '../art';
import { drawIcon, iconText } from '../icons';
import { airLayer } from '../layers';
import { PX } from '../object-art';
import { sprites } from '../sprites';
import { AFFIX, BURN, CHAMPION, ELITE, ICE, MOB_AI, MOB_STATS, MOBS } from '../balance';
import { DOOM_TIME, type Element } from '../boons';
import { options } from '../options';
import type { EnemyKind } from '../data';
import { TAU, angleTo, clamp, dist, rand } from '../math';
import type { Game } from '../game';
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
  /** after an Éclat: time left during which Gel does not take */
  chillImmune = 0;
  doomT = 0;
  doomDmg = 0;
  /** ceiling the mark can grow to while hits pile onto it */
  doomCap = 0;
  /** Jugement: times this mark was reinforced (up to JUDGE_MAX) */
  doomJudged = 0;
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
        g.damageEnemy(this, this.burnDps * BURN.tick * g.player.stats.burnMult, { slot: null, raw: true, elem: 'fire', thermal: true, color: '#ff9a4a', small: true, noFlash: true, src: 'Brûlure' });
      }
      if (this.burnT <= 0) this.burnDps = 0;
    }
    this.chillImmune = Math.max(0, this.chillImmune - dt);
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

  /** What lies on the ground (low-resolution layer): the spawn portal, or the shadow and its ring. */
  drawGround(ctx: CanvasRenderingContext2D, g: Game) {
    const y = this.y + this.r * 0.55;
    if (this.spawnT > 0) {
      const t = clamp(1 - this.spawnT / this.spawnDur, 0, 1);
      const c = this.spawnColor;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = shade(c, -0.55);
      ellipsePath(ctx, this.x, y, this.r * 1.7 * t + 6, this.r * 0.75 * t + 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = shade(c, 0.35);
      ctx.lineWidth = PX;
      ctx.stroke();
      // the ring closes on the spot where the enemy rises
      ctx.globalAlpha = 0.4 + t * 0.6;
      ctx.strokeStyle = c;
      ellipsePath(ctx, this.x, y, this.r * 2.4 * (1 - t) + 4, this.r * 1.1 * (1 - t) + 2);
      ctx.stroke();
      ctx.restore();
      if (Math.random() < 0.5) g.fx.particle({ x: this.x + rand(-this.r, this.r), y: this.y, vy: -120, color: c, size: 2, life: 0.4, kind: 'ember' });
      return;
    }
    const a = this.visAlpha;
    ctx.fillStyle = `rgba(0,0,0,${0.42 * a})`;
    ellipsePath(ctx, this.x, y, this.r * 1.15, this.r * 0.48);
    ctx.fill();
    ctx.strokeStyle = this.elite ? `rgba(255,210,80,${0.7 + Math.sin(this.anim * 6) * 0.25})` : this.isBoss ? 'rgba(255,70,60,0.7)' : 'rgba(255,90,80,0.5)';
    ctx.lineWidth = PX;
    ellipsePath(ctx, this.x, y, this.r * (this.elite ? 1.35 : 1.15), this.r * (this.elite ? 0.56 : 0.46));
    ctx.stroke();
  }

  draw(ctx: CanvasRenderingContext2D, g: Game) {
    if (this.spawnT > 0) return;
    ctx.save();
    if (this.flash > 0) {
      // squash & stretch on hit
      ctx.translate(this.x, this.y);
      ctx.scale(1.1, 0.92);
      ctx.translate(-this.x, -this.y);
    }
    sprites.drawEnemyBody(ctx, this, g);
    ctx.restore();
  }

  /** What must always read, whatever the light: marks, health and variants. */
  drawInfo(ctx: CanvasRenderingContext2D) {
    if (this.spawnT > 0) return;
    if (this.doomT > 0) {
      const p = 1 - this.doomT / DOOM_TIME;
      // the mark swells as hits pile onto it
      const grow = this.doomCap > 0 ? clamp(this.doomDmg / this.doomCap, 0, 1) : 0;
      const y = this.y - this.r * 2.4;
      const x = airLayer.ctx;
      x.strokeStyle = '#c07bff';
      x.lineWidth = PX * (1 + grow);
      x.beginPath();
      x.arc(this.x, y, 12 + grow * 6, -Math.PI / 2, -Math.PI / 2 + TAU * p);
      x.stroke();
      ctx.fillStyle = '#d8a8ff';
      drawIcon(ctx, '☾', this.x, y, 13 + grow * 6);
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
        for (let i = 0; i < this.chill; i++) ctx.fillRect(bx + i * 6, by + 6, 4 * Math.min(1, this.chill - i), 3); // 6 pips fit the 34 px bar; the last one fills up
      }
    }
    if (this.affixes.length && !this.isBoss) {
      // variants of elites and champions, always readable
      ctx.save();
      ctx.font = `bold ${this.champion ? 13 : 11}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ty = this.y - this.r * 2.2 - 22;
      const txt = this.affixes.map((a) => (options.colorblind ? `${affixDef(a).symbol} ` : '') + affixDef(a).name).join(' · ');
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      iconText(ctx, txt, this.x + 1, ty + 1);
      ctx.fillStyle = affixDef(this.affixes[0]).color;
      iconText(ctx, txt, this.x, ty);
      ctx.restore();
    }
    if (options.colorblind && !this.isBoss) this.drawStatusSymbols(ctx);
  }

  /** Colour-blind mode: one symbol per status, above the health bar. */
  private drawStatusSymbols(ctx: CanvasRenderingContext2D) {
    const s: [string, string][] = [];
    if (this.burnT > 0) s.push(['♨', '#ff8a2a']);
    if (this.chillT > 0) s.push([`❄${Math.floor(this.chill)}`, '#9fe9ff']);
    if (this.doomT > 0) s.push(['☾', '#c07bff']);
    if (this.offBalance > 0) s.push(['≋', '#8dffb0']);
    if (!s.length) return;
    ctx.save();
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const y = this.y - this.r * 2.2 - (this.affixes.length ? 36 : 22);
    let x = this.x - s.length * 9;
    const w = 12;
    for (const [t, c] of s) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      iconText(ctx, t, x + 1, y + 1);
      ctx.fillStyle = c;
      iconText(ctx, t, x, y);
      x += w + ctx.measureText(t.slice(1)).width + 5;
    }
    ctx.restore();
  }
}

// ======================================================================
// Every number below that changes the fight comes from MOB_STATS / MOB_AI (balance.ts);
// only drawing, particles and sounds keep their own.
// ======================================================================

/** HP, radius and speed of an enemy kind, for its constructor. */
export function body(k: EnemyKind, s: number, tier: number): [number, number, number] {
  const b = MOB_STATS[k];
  return [b.hp * s, b.r, b.speed + (b.speedPerBiome ?? 0) * tier];
}
