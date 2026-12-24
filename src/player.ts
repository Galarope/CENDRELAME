import { audio } from './audio';
import { AXE, BOW, CAST, CYCLONE_WINDOW, FORGE_VALUES, META, PLAYER, PROC, SPEAR, STORM, SURVIVOR, SWORD, flurryDuration, volleySpread } from './balance';
import type { PerkRanks } from './perks';
import { SECOND_EFF, effectiveValue, isSecondary, type Element, type OwnedBoon, type Slot } from './boons';
import { curseValue, type CurseRanks } from './curses';
import { metaLvl, type MetaSave, type WeaponId } from './data';
import { styleById, type StyleDef } from './styles';
import { angleTo, clamp, lerp, TAU } from './math';
import type { Enemy } from './enemies';
import type { Game } from './game';
import type { Hitbox } from './types';

interface Attack {
  kind: 'swing' | 'thrust' | 'spin' | 'dashStrike' | 'flurry' | 'volley' | 'shoot' | 'cast' | 'throw' | 'slam' | 'parry' | 'charge';
  t: number;
  dur: number;
  hitAt: number;
  fired: boolean;
  combo: number;
  ang: number;
  /** flurry: thrusts already fired */
  n?: number;
  /** flurry: enemies the boon element already procced on; charge: enemies already run through */
  procHit?: Set<Enemy>;
}

/** Sword special: how long the blade orbits, and its angular speed (rad/s). */
const WHIRL_DUR = SWORD.whirlDuration;
const WHIRL_SPIN = TAU * SWORD.whirlTurns;
/** Spear special: delay between two thrusts of the flurry. */
export const FLURRY_GAP = SPEAR.flurryGap;

/** How many boons can stack in the Attack/Special/Cast/Dash slots. */
export { SLOT_MAX as SLOT_CAP } from './boons';

export interface Stats {
  dmg: number;
  atkMult: number;
  spcMult: number;
  castMult: number;
  crit: number;
  speed: number;
  dmgTaken: number;
  dashMax: number;
  castMax: number;
  healOnKill: number;
  burnMult: number;
  shatterBonus: number;
  doomMult: number;
  ferveur: number;
  storm: number;
  atkSpeed: number;
  /** Combustion: blast when a burning enemy dies */
  combustion: number;
  /** Éclats Acérés: extra Éclat radius */
  shatterRadius: number;
  /** Arc Prolongé: extra chain bounces */
  chainExtra: number;
  /** Œil du Cyclone: % bonus after a dash */
  cyclone: number;
  /** Faucheuse: % bonus on low-HP enemies */
  reaper: number;
  /** soins reçus (Sang Maudit) */
  healMult: number;
}

export class Player {
  x = 0;
  y = 0;
  r = PLAYER.radius;
  vx = 0;
  vy = 0;
  hp: number = PLAYER.baseHp;
  maxHp: number = PLAYER.baseHp;
  baseMaxHp: number = PLAYER.baseHp;
  gold = 0;
  aim = 0;
  facing = 0;
  invuln = 0;
  hurtFlash = 0;
  dashCharges = 1;
  dashRegen = 0;
  dashing = 0;
  dashDir = { x: 1, y: 0 };
  dashEnd = 0;
  dashHit = new Set<unknown>();
  lunge = 0;
  lungeDir = { x: 0, y: 0 };
  atk: Attack | null = null;
  queued: 'attack' | 'special' | null = null;
  combo = 0;
  comboWindow = 0;
  specialCd = 0;
  /** last cooldown applied, for the HUD gauge */
  specialMax = 0;
  castAmmo = 1;
  charging = false;
  chargeT = 0;
  /** Sword special: time left, blade angle, sweep since last revolution, enemies hit this revolution. */
  whirlT = 0;
  whirlAng = 0;
  whirlSweep = 0;
  whirlRev = 0;
  whirlHit: Hitbox['hit'] = new Set();
  /** Contre-Lame: time left in which a blow is parried */
  parryT = 0;
  /** Arc du Zéphyr: time to the next arrow */
  rapidT = 0;
  deathDefiance = 0;
  trail: { x: number; y: number; a: number; life: number }[] = [];
  walkT = 0;
  stormT: number = STORM.interval;
  /** Œil du Cyclone: time left on the after-dash bonus */
  cycloneT = 0;
  style: StyleDef;
  boons: OwnedBoon[] = [];
  forge = new Set<string>();
  /** mode survie: aptitudes taken during this run */
  perks: PerkRanks = {};
  stats: Stats = this.emptyStats();
  alive = true;

  constructor(public weapon: WeaponId, private meta: MetaSave, styleId?: string, public curses: CurseRanks = {}) {
    this.style = styleById(styleId, weapon);
    this.recompute();
    this.hp = this.maxHp;
    this.dashCharges = this.stats.dashMax;
    this.castAmmo = this.stats.castMax;
    this.deathDefiance = curseValue(curses, 'nodefy') > 0 ? 0 : metaLvl(meta, 'defy');
    this.gold = metaLvl(meta, 'greed') * META.greedStart;
  }

  private emptyStats(): Stats {
    return {
      dmg: 1, atkMult: 1, spcMult: 1, castMult: 1, crit: PLAYER.critBase, speed: 1, dmgTaken: 1, dashMax: 1, castMax: 1, healOnKill: 0, burnMult: 1, shatterBonus: 0,
      doomMult: 1, ferveur: 0, storm: 0, atkSpeed: 1, combustion: 0, shatterRadius: 0, chainExtra: 0, cyclone: 0, reaper: 0, healMult: 1,
    };
  }

  recompute() {
    const s = this.emptyStats();
    const m = this.meta;
    s.dmg = 1 + metaLvl(m, 'might') * META.mightDmg;
    s.dashMax = 1 + metaLvl(m, 'swift');
    s.castMax = 1 + metaLvl(m, 'crystal');
    s.speed += metaLvl(m, 'stride') * META.strideSpeed;
    s.crit += metaLvl(m, 'keen') * META.keenCrit;
    // mode survie aptitudes
    const pk = this.perks;
    s.dashMax += pk.dash ?? 0;
    s.castMax += pk.cast ?? 0;
    s.speed += (pk.speed ?? 0) * SURVIVOR.perks.speed.value;
    const f = this.forge;
    if (f.has('sword_edge') || f.has('spear_edge') || f.has('axe_edge')) s.atkMult *= FORGE_VALUES.edgeMult;
    if (f.has('sword_fast') || f.has('spear_fast') || f.has('axe_fast')) s.atkSpeed = FORGE_VALUES.fastMult;
    // weapon style
    const sm = this.style.mods;
    s.atkMult *= sm.atkDmg ?? 1;
    s.atkSpeed *= sm.atkSpeed ?? 1;
    s.spcMult *= sm.spcDmg ?? 1;
    s.dmgTaken *= sm.dmgTaken ?? 1;
    s.speed += sm.speed ?? 0;
    // curses
    s.dmgTaken *= 1 + curseValue(this.curses, 'dmg');
    s.healMult = Math.max(0, 1 - curseValue(this.curses, 'heal'));
    for (const b of this.boons) {
      const v = effectiveValue(b, this.boons);
      switch (b.def.id) {
        case 'ice_atk': case 'wind_atk': s.atkMult *= 1 + v / 100; break;
        case 'ice_spc': case 'wind_spc': s.spcMult *= 1 + v / 100; break;
        case 'ice_cast': case 'wind_cast': s.castMult *= 1 + v / 100; break;
        case 'fire_p1': s.ferveur += v / 100; break;
        case 'fire_p2': s.burnMult += v / 100; break;
        case 'ice_p1': s.dmgTaken *= 1 - v / 100; break;
        case 'ice_p2': s.shatterBonus += v; break;
        case 'light_p1': s.crit += v / 100; break;
        case 'light_p2': s.storm = v; break;
        case 'wind_p1': s.speed += v / 100; break;
        case 'wind_p2': s.dashMax += 1; break;
        case 'shadow_p1': s.healOnKill += v; break;
        case 'shadow_p2': s.doomMult += v / 100; break;
        case 'fire_p3': s.combustion += v; break;
        case 'ice_p3': s.shatterRadius += v; break;
        case 'light_p3': s.chainExtra += v; break;
        case 'wind_p3': s.cyclone += v / 100; break;
        case 'shadow_p3': s.reaper += v / 100; break;
      }
    }
    s.dmgTaken = Math.max(PLAYER.dmgTakenFloor, s.dmgTaken);
    this.stats = s;
    const newMax = this.baseMaxHp + metaLvl(m, 'vigor') * META.vigorHp;
    if (newMax > this.maxHp) this.hp += newMax - this.maxHp;
    this.maxHp = newMax;
    this.hp = Math.min(this.hp, this.maxHp);
    this.dashCharges = Math.min(this.dashCharges, this.stats.dashMax);
  }

  /** Adds (or levels up) a boon. `replaceId` removes that boon first when its slot is full. */
  addBoon(b: OwnedBoon, replaceId?: string) {
    if (replaceId) this.boons = this.boons.filter((o) => o.def.id !== replaceId);
    const existing = this.boons.find((o) => o.def.id === b.def.id);
    if (existing) { existing.level = b.level; existing.rarity = b.rarity; }
    else this.boons.push(b);
    const hadDash = this.stats.dashMax;
    this.recompute();
    if (this.stats.dashMax > hadDash) this.dashCharges = this.stats.dashMax;
  }

  inSlot(slot: Slot): OwnedBoon[] {
    return this.boons.filter((b) => b.def.slot === slot);
  }

  /** Value of a passive / Alliance boon by id (0 if not owned). */
  passive(id: string): number {
    const b = this.boons.find((o) => o.def.id === id);
    return b ? effectiveValue(b, this.boons) : 0;
  }

  /** All elements granted to a slot (up to SLOT_MAX boons), with the value and the share (1, then SECOND_EFF) each works at. */
  slotElements(slot: Slot): { el: Element; value: number; eff: number }[] {
    return this.inSlot(slot).map((b) => ({ el: b.def.god, value: effectiveValue(b, this.boons), eff: isSecondary(b, this.boons) ? SECOND_EFF : 1 }));
  }

  heal(n: number, g: Game) {
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + n * this.stats.healMult);
    const d = Math.round(this.hp - before);
    if (d > 0) { g.fx.text(this.x, this.y - 40, `+${d}`, '#7dff8a', 20); g.log.heal(d); }
  }

  get busy() {
    return this.atk !== null && this.atk.kind !== 'cast';
  }

  // ------------------------------------------------------------------
  update(dt: number, g: Game) {
    const inp = g.input;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.specialCd = Math.max(0, this.specialCd - dt);
    this.dashEnd = Math.max(0, this.dashEnd - dt);
    this.cycloneT = Math.max(0, this.cycloneT - dt);
    this.parryT = Math.max(0, this.parryT - dt);
    for (const t of this.trail) t.life -= dt;
    this.trail = this.trail.filter((t) => t.life > 0);

    if (this.dashCharges < this.stats.dashMax && this.dashing <= 0) {
      this.dashRegen -= dt;
      if (this.dashRegen <= 0) { this.dashCharges++; this.dashRegen = PLAYER.dash.regen; }
    }

    // storm passive
    if (this.stats.storm > 0) {
      this.stormT -= dt;
      if (this.stormT <= 0) {
        this.stormT = STORM.interval;
        const t = g.nearestEnemy(this.x, this.y, STORM.range);
        if (t) {
          g.fx.bolt(t.x, t.y - 400, t.x, t.y, '#ffe14a', 4, 0.25);
          g.fx.flash(t.x, t.y, 70, 'rgba(255,240,120,0.8)');
          audio.play('zap');
          g.damageEnemy(t, this.stats.storm, { slot: null, raw: true, elem: 'lightning', color: '#ffe14a', src: 'Orage Errant' });
        }
      }
    }

    const mv = inp.moveVector();
    this.aim = g.aimAngle;

    // the sword keeps orbiting through dashes
    if (this.whirlT > 0) this.updateWhirl(dt, g);

    // ---------------- dash ----------------
    if (this.dashing > 0) {
      this.dashing -= dt;
      const sp = PLAYER.dash.speed;
      this.vx = this.dashDir.x * sp;
      this.vy = this.dashDir.y * sp;
      if (Math.random() < 0.9) this.trail.push({ x: this.x, y: this.y, a: this.facing, life: 0.22 });
      if (this.dashing <= 0) {
        this.dashEnd = PLAYER.dash.strikeWindow;
        this.vx *= PLAYER.dash.exitSpeed;
        this.vy *= PLAYER.dash.exitSpeed;
      }
      g.movePlayer(this.vx * dt, this.vy * dt);
      return;
    }

    if (inp.pressed('dash') && this.dashCharges > 0) {
      this.startDash(mv, g);
      g.movePlayer(this.vx * dt, this.vy * dt);
      return;
    }

    // ---------------- attacks ----------------
    this.handleCombat(dt, g);

    // ---------------- movement ----------------
    let spd = PLAYER.speed * this.stats.speed;
    const mw = PLAYER.moveWhile;
    if (this.atk) spd *= this.atk.kind === 'cast' ? mw.cast : this.atk.kind === 'spin' ? mw.spin : this.atk.kind === 'flurry' ? mw.flurry : mw.attack;
    else if (this.whirlT > 0) spd *= mw.whirl;
    if (this.charging) spd *= mw.charging;
    const tx = mv.x * spd;
    const ty = mv.y * spd;
    const acc = 1 - Math.exp(-PLAYER.accel * dt);
    this.vx = lerp(this.vx, tx, acc);
    this.vy = lerp(this.vy, ty, acc);
    let mx = this.vx;
    let my = this.vy;
    if (this.lunge > 0) {
      this.lunge -= dt;
      mx += this.lungeDir.x * PLAYER.lungeSpeed;
      my += this.lungeDir.y * PLAYER.lungeSpeed;
    }
    g.movePlayer(mx * dt, my * dt);
    if (Math.hypot(mv.x, mv.y) > 0.1) this.walkT += dt * 10;
    const wantFace = this.atk || this.charging || !g.input.usingPad || Math.hypot(mv.x, mv.y) < 0.1 ? this.aim : Math.atan2(mv.y, mv.x);
    this.facing = wantFace;
  }

  private startDash(mv: { x: number; y: number }, g: Game) {
    let dx = mv.x;
    let dy = mv.y;
    if (Math.hypot(dx, dy) < 0.1) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
    const l = Math.hypot(dx, dy);
    this.dashDir = { x: dx / l, y: dy / l };
    this.dashing = PLAYER.dash.duration;
    this.dashCharges--;
    this.dashRegen = PLAYER.dash.regen;
    this.invuln = Math.max(this.invuln, PLAYER.dash.invuln);
    if (this.stats.cyclone > 0) this.cycloneT = CYCLONE_WINDOW;
    this.atk = null;
    this.queued = null;
    this.charging = false;
    this.lunge = 0;
    this.vx = this.dashDir.x * PLAYER.dash.speed;
    this.vy = this.dashDir.y * PLAYER.dash.speed;
    audio.play('dash');
    g.fx.burst(this.x, this.y + 10, 8, 'rgba(200,200,255,0.6)', 120, 6, 0.4, 'smoke', false);
    // dash boon
    for (const de of this.slotElements('dash')) g.dashBlast(this.x, this.y, de.el, de.value, de.eff);
  }

  private handleCombat(dt: number, g: Game) {
    const inp = g.input;
    const wantAtk = inp.pressed('attack');
    const holdAtk = inp.isDown('attack');
    const wantSpc = inp.pressed('special') || inp.isDown('special');
    const atkSpeed = this.stats.atkSpeed;

    // cast (can be thrown during most things)
    if (inp.pressed('cast')) {
      if (this.castAmmo > 0 && (!this.atk || this.atk.t > this.atk.hitAt)) {
        this.castAmmo--;
        g.throwCast(this.x, this.y, this.aim);
        this.atk = { kind: 'cast', t: 0, dur: CAST.duration, hitAt: 0, fired: true, combo: 0, ang: this.aim };
        this.charging = false;
      } else if (this.castAmmo <= 0) {
        audio.play('deny');
      }
    }

    // sword: the orbiting blade does not need your hands, it starts even in the middle of a swing
    if (this.weapon === 'sword' && this.style.mechanic !== 'parry' && wantSpc && this.specialCd <= 0 && this.whirlT <= 0) this.startSpecial(g);

    // advance current attack
    if (this.atk) {
      const a = this.atk;
      a.t += dt * (a.kind === 'swing' || a.kind === 'thrust' || a.kind === 'spin' || a.kind === 'throw' ? atkSpeed : 1);
      // Lance de Charge: everything on the way is run through, once
      if (a.kind === 'charge' && a.t < SPEAR.chargeTime) {
        const ca = Math.cos(a.ang);
        const sa = Math.sin(a.ang);
        g.addHitbox({
          shape: 'rect', x: this.x - ca * this.r, y: this.y - sa * this.r, ang: a.ang, half: SPEAR.chargeWidth, r: this.r * 3,
          dmg: SPEAR.chargeDmg, knock: SPEAR.chargeKnock, slot: 'special', life: 0.001, hit: (a.procHit ??= new Set()),
        });
        if (Math.random() < 0.8) this.trail.push({ x: this.x, y: this.y, a: this.facing, life: 0.2 });
      }
      if (a.kind === 'flurry') {
        const total = this.flurryCount;
        while ((a.n ?? 0) < total && a.t >= a.hitAt + (a.n ?? 0) * FLURRY_GAP) this.flurryThrust(a, g, total);
      } else if (!a.fired && a.t >= a.hitAt) {
        a.fired = true;
        this.fireAttack(a, g);
      }
      if (a.t >= a.dur) {
        const wasCombo = a.kind === 'swing' || a.kind === 'thrust' || a.kind === 'spin';
        this.atk = null;
        if (wasCombo) this.comboWindow = PLAYER.comboWindow;
        if (this.queued === 'attack') { this.queued = null; this.startAttack(g); }
        else if (this.queued === 'special') { this.queued = null; this.startSpecial(g); }
      } else {
        // allow queueing after the hit frame
        if (a.t > a.hitAt * PLAYER.queueAfter) {
          if (wantAtk || (holdAtk && this.weapon !== 'bow')) this.queued = this.queued ?? 'attack';
          if (inp.pressed('special')) this.queued = 'special';
        }
      }
      return;
    }

    // Arc du Zéphyr: no charge, a stream of arrows while the button is held
    if (this.weapon === 'bow' && this.style.mechanic === 'rapid') {
      if (wantAtk || holdAtk) {
        this.charging = true;
        this.rapidT -= dt;
        if (this.rapidT <= 0) { this.rapidT += BOW.rapidEvery / (this.forge.has('bow_quick') ? BOW.rapidQuickMult : 1); this.fireRapid(g); }
      } else {
        this.charging = false;
        this.rapidT = 0;
      }
      if (wantSpc && this.specialCd <= 0) { this.charging = false; this.startSpecial(g); }
      return;
    }

    // bow charging
    if (this.weapon === 'bow') {
      if (this.charging) {
        const speed = this.chargeSpeed;
        this.chargeT += dt * speed;
        if (this.chargeT >= BOW.chargeTime && this.chargeT - dt * speed < BOW.chargeTime) {
          audio.play('perfect', 0.5);
          g.fx.ring(this.x, this.y, 30, 10, '#e4c3ff', 0.2, 3);
        }
        if (!holdAtk) this.releaseBow(g);
        return;
      }
      if (wantAtk || holdAtk) {
        this.charging = true;
        this.chargeT = 0;
        audio.play('charge', 0.6);
        return;
      }
    } else if (wantAtk || holdAtk) {
      this.startAttack(g);
      return;
    }
    if (wantSpc && this.specialCd <= 0) this.startSpecial(g);
  }

  private startAttack(g: Game) {
    const dashStrike = this.dashEnd > 0 && this.weapon !== 'bow';
    if (this.weapon === 'bow') { this.charging = true; this.chargeT = 0; return; }
    if (dashStrike) {
      this.atk = { kind: 'dashStrike', t: 0, dur: PLAYER.dash.strikeDuration, hitAt: PLAYER.dash.strikeHitAt, fired: false, combo: 0, ang: this.aim };
      this.dashEnd = 0;
      return;
    }
    const combo = this.comboWindow > 0 ? (this.combo + 1) % 3 : 0;
    this.combo = combo;
    this.comboWindow = 0;
    if (this.weapon === 'axe') {
      // nothing to throw while every axe is in flight (holding the button throws it again once caught)
      if (g.axesOut() >= this.axeMax) return;
      this.atk = { kind: 'throw', t: 0, dur: AXE.throwDuration, hitAt: AXE.throwHitAt, fired: false, combo: 0, ang: this.aim };
      return;
    }
    if (this.weapon === 'sword') {
      const dur = SWORD.duration[combo];
      const hit = SWORD.hitAt[combo];
      this.atk = { kind: 'swing', t: 0, dur, hitAt: hit, fired: false, combo, ang: this.aim };
    } else {
      if (combo < 2) this.atk = { kind: 'thrust', t: 0, dur: SPEAR.thrustDuration, hitAt: SPEAR.thrustHitAt, fired: false, combo, ang: this.aim };
      else this.atk = { kind: 'spin', t: 0, dur: SPEAR.spinDuration, hitAt: SPEAR.spinHitAt, fired: false, combo, ang: this.aim };
    }
  }

  private startSpecial(g: Game) {
    if (this.specialCd > 0) return;
    const ca = Math.cos(this.aim);
    const sa = Math.sin(this.aim);
    if (this.style.mechanic === 'parry') {
      this.atk = { kind: 'parry', t: 0, dur: SWORD.parryWindow + SWORD.parryRecover, hitAt: 0, fired: true, combo: 0, ang: this.aim };
      this.parryT = SWORD.parryWindow;
      this.specialCd = SWORD.parryCooldown * this.cdMult;
      this.specialMax = this.specialCd;
      g.fx.ring(this.x, this.y - 10, 10, 46, '#ffe9b0', 0.25, 3);
      audio.play('swing', 0.6);
    } else if (this.style.mechanic === 'charge') {
      this.atk = { kind: 'charge', t: 0, dur: SPEAR.chargeTime + SPEAR.chargeEnd, hitAt: SPEAR.chargeTime, fired: false, combo: 0, ang: this.aim, procHit: new Set() };
      this.rush(SPEAR.chargeDist, SPEAR.chargeTime, ca, sa);
      this.specialCd = SPEAR.chargeCooldown * this.cdMult * (this.forge.has('spear_multi') ? FORGE_VALUES.spearMultiChargeCd : 1);
      this.specialMax = this.specialCd;
      audio.play('dash');
    } else if (this.weapon === 'axe') {
      this.specialCd = AXE.slamCooldown * this.cdMult;
      this.specialMax = this.specialCd;
      // Rappel: an axe in flight comes straight back
      if (g.axesOut() > 0) { g.recallAxes(); return; }
      this.atk = { kind: 'slam', t: 0, dur: AXE.slamTime + AXE.slamRecover, hitAt: AXE.slamTime, fired: false, combo: 0, ang: this.aim };
      this.rush(AXE.slamLeap, AXE.slamTime, ca, sa);
      audio.play('swingHeavy');
    } else if (this.weapon === 'sword') {
      if (this.whirlT > 0) return;
      this.whirlT = WHIRL_DUR;
      this.whirlAng = this.aim - Math.PI / 2;
      this.whirlSweep = 0;
      this.whirlRev = 0;
      this.whirlHit = new Set();
      this.specialCd = SWORD.whirlCooldown * this.cdMult;
      this.specialMax = this.specialCd;
      audio.play('swingHeavy');
      g.fx.ring(this.x, this.y, 20, this.whirlReach, '#ffcc88', 0.3, 4);
    } else if (this.weapon === 'spear') {
      const total = this.flurryCount;
      this.atk = { kind: 'flurry', t: 0, dur: flurryDuration(total), hitAt: SPEAR.flurryLead, fired: true, combo: 0, ang: this.aim, n: 0 };
      this.specialCd = SPEAR.flurryCooldown * this.cdMult;
      this.specialMax = this.specialCd;
    } else {
      this.atk = { kind: 'volley', t: 0, dur: BOW.volleyDuration, hitAt: BOW.volleyHitAt, fired: false, combo: 0, ang: this.aim };
      this.specialCd = BOW.volleyCooldown * this.cdMult;
      this.charging = false;
    }
    void g;
  }

  private releaseBow(g: Game) {
    this.charging = false;
    const ct = this.chargeT;
    const frac = clamp(ct / BOW.chargeTime, 0, 1);
    const sm = this.style.mods;
    const perfect = ct >= BOW.chargeTime && ct <= BOW.chargeTime + (BOW.perfectEnd - BOW.chargeTime) * (sm.perfectWindow ?? 1);
    let dmg = BOW.minDmg + (BOW.maxDmg - BOW.minDmg) * frac;
    if (perfect) dmg *= sm.perfectMult ?? BOW.perfectMult;
    const n = this.forge.has('bow_triple') && frac >= 1 ? FORGE_VALUES.bowTripleCount : 1;
    for (let i = 0; i < n; i++) {
      const a = this.aim + (i - (n - 1) / 2) * FORGE_VALUES.bowTripleSpread;
      // Triple Tir: the side arrows hit and trigger for less
      const side = n > 1 && i !== (n - 1) / 2;
      g.shootArrow(this.x, this.y, a, side ? dmg * FORGE_VALUES.bowTripleSide : dmg, 'attack', frac >= 1 ? 1 : 0, perfect, BOW.arrowSpeed[0] + (BOW.arrowSpeed[1] - BOW.arrowSpeed[0]) * frac, { proc: side ? PROC.tripleSide : 1 });
    }
    if (perfect) {
      g.fx.text(this.x, this.y - 44, 'Tir parfait !', '#e4c3ff', 16, 0.6);
      audio.play('perfect');
    }
    audio.play('arrow');
    this.atk = { kind: 'shoot', t: 0, dur: BOW.shootDuration, hitAt: 0, fired: true, combo: 0, ang: this.aim };
    this.lungeDir = { x: -Math.cos(this.aim), y: -Math.sin(this.aim) };
    this.lunge = BOW.recoil;
  }

  /** Moves the player `dist` px along (ca, sa) over `time` (through the lunge). */
  private rush(dist: number, time: number, ca: number, sa: number) {
    const k = dist / time / PLAYER.lungeSpeed;
    this.lungeDir = { x: ca * k, y: sa * k };
    this.lunge = time;
  }

  /** Bow: charge speed (Corde Tendue, styles); Arc du Zéphyr: fire rate. */
  private get chargeSpeed() {
    return (this.forge.has('bow_quick') ? FORGE_VALUES.bowQuickMult : 1) * (this.style.mods.chargeSpeed ?? 1);
  }

  /** Hache du Ressac: axes carried (Haches Jumelles: two). */
  get axeMax() {
    return this.forge.has('axe_twin') ? 2 : 1;
  }

  /** Arc du Zéphyr: one arrow of the stream (three with Triple Tir). */
  private fireRapid(g: Game) {
    const n = this.forge.has('bow_triple') ? FORGE_VALUES.bowTripleCount : 1;
    const jit = (Math.random() * 2 - 1) * BOW.rapidJitter;
    for (let i = 0; i < n; i++) {
      const side = n > 1 && i !== (n - 1) / 2;
      g.shootArrow(this.x, this.y, this.aim + jit + (i - (n - 1) / 2) * FORGE_VALUES.bowTripleSpread, BOW.rapidDmg * (side ? FORGE_VALUES.bowTripleSide : 1), 'attack', 0, false, BOW.arrowSpeed[0], { proc: PROC.rapid * (side ? PROC.tripleSide : 1) });
    }
    audio.play('arrow', 0.45);
  }

  /** Contre-Lame: called by every blow that would hurt the player; true if it was parried. */
  tryParry(g: Game, sx: number, sy: number): boolean {
    if (this.parryT <= 0) return false;
    this.parryT = 0;
    this.atk = null;
    this.invuln = SWORD.parryInvuln;
    this.specialCd = Math.min(this.specialCd, SWORD.parrySuccessCd);
    const ang = angleTo(this.x, this.y, sx, sy);
    // Lame Orbitale strengthens the riposte as it would the orbiting blade
    const nova = this.forge.has('sword_nova');
    const reach = SWORD.riposteReach * (nova ? FORGE_VALUES.novaReach / SWORD.whirlReach : 1);
    g.addHitbox({
      shape: 'arc', x: this.x, y: this.y, ang, half: SWORD.riposteArc, r: reach,
      dmg: SWORD.riposteDmg * (nova ? FORGE_VALUES.novaDmg / SWORD.whirlDmg : 1), knock: SWORD.riposteKnock, slot: 'special', life: PLAYER.hitboxLife, hit: new Set(), heavy: true,
    });
    g.fx.slash(this.x, this.y, ang, reach, SWORD.riposteArc, 'rgba(255,240,190,0.6)', 0.22);
    g.fx.flash(this.x, this.y - 10, 60, 'rgba(255,245,210,0.9)', 0.15);
    g.fx.text(this.x, this.y - 54, 'Parade !', '#ffe9b0', 18, 0.8);
    g.shake(6, 0.15);
    audio.play('armor');
    audio.play('swingHeavy');
    return true;
  }

  private fireAttack(a: Attack, g: Game) {
    const ca = Math.cos(a.ang);
    const sa = Math.sin(a.ang);
    const mk = (h: Partial<Hitbox> & Pick<Hitbox, 'shape' | 'r' | 'dmg' | 'knock'>): Hitbox => ({
      x: this.x, y: this.y, ang: a.ang, half: 0, slot: 'attack', life: PLAYER.hitboxLife, hit: new Set(), ...h,
    });
    const lunge = (d: number) => { this.lungeDir = { x: ca, y: sa }; this.lunge = d; };
    switch (a.kind) {
      case 'swing': {
        const c = a.combo;
        const fin = c === 2;
        const r = SWORD.reach[c] * (fin ? this.style.mods.finisherReach ?? 1 : 1);
        const half = SWORD.arc[c];
        g.addHitbox(mk({ shape: 'arc', r, half, dmg: SWORD.combo[c] * (fin ? this.style.mods.finisher ?? 1 : 1), knock: SWORD.knock[c], heavy: fin }));
        const col = c === 2 ? 'rgba(255,190,110,0.55)' : 'rgba(255,170,90,0.4)';
        g.fx.slash(this.x, this.y, a.ang + (c === 1 ? 0.15 : -0.15), r, half, col, c === 2 ? 0.22 : 0.15);
        audio.play(c === 2 ? 'swingHeavy' : 'swing');
        lunge(SWORD.lunge[c]);
        if (c === 2 && this.forge.has('sword_wave')) g.shootWave(this.x, this.y, a.ang);
        break;
      }
      case 'thrust': {
        g.addHitbox(mk({ shape: 'rect', r: SPEAR.thrustReach, half: SPEAR.thrustWidth, dmg: SPEAR.thrust, knock: SPEAR.thrustKnock }));
        g.fx.cone(this.x + ca * 60, this.y + sa * 60, a.ang, 0.12, 6, '#bfe3ff', 600, 2, 0.2);
        audio.play('swing', 0.8);
        lunge(SPEAR.thrustLunge);
        break;
      }
      case 'spin': {
        const big = this.forge.has('spear_spin');
        const r = (big ? FORGE_VALUES.spearSpinReach : SPEAR.spinReach) * (this.style.mods.finisherReach ?? 1);
        g.addHitbox(mk({ shape: 'circle', r, dmg: (big ? FORGE_VALUES.spearSpinDmg : SPEAR.spin) * (this.style.mods.finisher ?? 1), knock: SPEAR.spinKnock, heavy: true }));
        g.fx.slash(this.x, this.y, a.ang, r, Math.PI, 'rgba(150,210,255,0.35)', 0.3, 0.6);
        g.fx.ring(this.x, this.y, 30, r, '#bfe3ff', 0.3, 5);
        audio.play('swingHeavy');
        break;
      }
      case 'throw': {
        // Haches Jumelles: each axe hits and triggers for less
        const k = this.forge.has('axe_twin') ? FORGE_VALUES.axeTwinMult : 1;
        g.throwAxe(this.x, this.y, a.ang, AXE.throwDmg * k, this.stats.atkSpeed, this.style.mechanic === 'ricochet' ? AXE.bounces : 0, k);
        audio.play('swing');
        break;
      }
      case 'slam': {
        const quake = this.forge.has('axe_quake');
        const r = quake ? FORGE_VALUES.axeQuakeR : AXE.slamR;
        g.addHitbox(mk({ shape: 'circle', r, dmg: quake ? FORGE_VALUES.axeQuakeDmg : AXE.slamDmg, knock: AXE.slamKnock, heavy: true, slot: 'special' }));
        g.fx.ring(this.x, this.y, 20, r, '#9fffe8', 0.35, 8);
        g.fx.burst(this.x, this.y, 30, '#b09070', 380, 6, 0.6, 'smoke', false);
        g.shake(10, 0.25);
        audio.play('slam');
        break;
      }
      case 'charge': {
        g.addHitbox(mk({ shape: 'rect', r: SPEAR.chargeEndReach, half: SPEAR.chargeWidth, dmg: SPEAR.chargeEndDmg, knock: SPEAR.chargeKnock, heavy: true, slot: 'special' }));
        g.fx.cone(this.x + ca * 70, this.y + sa * 70, a.ang, 0.12, 10, '#ffffff', 800, 2, 0.2);
        audio.play('swingHeavy');
        break;
      }
      case 'dashStrike': {
        const strike = { sword: SWORD.dashStrike, spear: SPEAR.dashStrike, axe: AXE.dashStrike, bow: 0 }[this.weapon];
        g.addHitbox(mk({ shape: 'rect', r: PLAYER.dash.strikeReach, half: PLAYER.dash.strikeWidth, dmg: strike * (this.style.mods.dashStrike ?? 1), knock: PLAYER.dash.strikeKnock, heavy: true }));
        g.fx.cone(this.x + ca * 40, this.y + sa * 40, a.ang, 0.15, 10, '#ffe0b0', 800, 2.5, 0.25);
        audio.play('swingHeavy');
        lunge(PLAYER.dash.strikeLunge);
        break;
      }
      case 'volley': {
        const big = this.forge.has('bow_volley');
        const n = (big ? FORGE_VALUES.bowVolleyCount : BOW.volleyCount) + (this.style.mods.volleyExtra ?? 0);
        const spread = volleySpread(big, this.style.mods.volleyExtra ?? 0);
        // like the Rafale of the spear: the element procs once per enemy, whatever the number of arrows
        const procOnce = new Set<Enemy>();
        for (let i = 0; i < n; i++) {
          const ang = a.ang + (i / (n - 1) - 0.5) * 2 * spread;
          g.shootArrow(this.x, this.y, ang, big ? FORGE_VALUES.bowVolleyDmg : BOW.volleyDmg, 'special', 0, false, BOW.volleyArrowSpeed, { procOnce });
        }
        audio.play('arrow');
        audio.play('shoot');
        break;
      }
      default:
        break;
    }
  }

  /** Reach of the orbiting sword (distance from the player to the blade tip). */
  get whirlReach() {
    return this.forge.has('sword_nova') ? FORGE_VALUES.novaReach : SWORD.whirlReach;
  }

  get flurryCount() {
    return (this.forge.has('spear_multi') ? FORGE_VALUES.spearMultiCount : SPEAR.flurryCount) + (this.style.mods.flurryExtra ?? 0);
  }

  /** special cooldown multiplier of the weapon style */
  private get cdMult() {
    return this.style.mods.specialCd ?? 1;
  }

  /** Sword special: the blade orbits the player, hitting each enemy once per revolution. */
  private updateWhirl(dt: number, g: Game) {
    const big = this.forge.has('sword_nova');
    const r = this.whirlReach;
    const step = Math.min(WHIRL_SPIN * dt, 1.2);
    const from = this.whirlAng;
    this.whirlAng += step;
    this.whirlSweep += step;
    this.whirlT -= dt;
    if (this.whirlSweep >= TAU) {
      this.whirlSweep -= TAU;
      this.whirlRev++;
      this.whirlHit = new Set();
      audio.play('swing', 0.6);
    }
    // the boon element only procs on the first revolution, like a single strike
    g.addHitbox({
      shape: 'arc', x: this.x, y: this.y, ang: from + step / 2, half: step / 2 + SWORD.whirlWidth, r,
      dmg: big ? FORGE_VALUES.novaDmg : SWORD.whirlDmg, knock: SWORD.whirlKnock, slot: 'special', life: 0.001, hit: this.whirlHit, noProc: this.whirlRev > 0,
    });
    const tip = this.whirlAng;
    if (Math.random() < 0.7) {
      g.fx.particle({ x: this.x + Math.cos(tip) * r * 0.9, y: this.y - 10 + Math.sin(tip) * r * 0.9, vx: -Math.sin(tip) * 120, vy: Math.cos(tip) * 120, color: '#ffb066', size: 2.5, life: 0.3, kind: 'ember' });
    }
    if (this.whirlT <= 0) { this.whirlT = 0; g.fx.burst(this.x + Math.cos(tip) * r * 0.6, this.y - 10 + Math.sin(tip) * r * 0.6, 10, '#ffb066', 220, 2.5, 0.3); }
  }

  /** Spear special: one thrust of the flurry, following the current aim. The last one is heavy. */
  private flurryThrust(a: Attack, g: Game, total: number) {
    const i = a.n ?? 0;
    a.n = i + 1;
    a.ang = this.aim;
    const last = i === total - 1;
    const k = last ? 1 : 0;
    const ca = Math.cos(a.ang);
    const sa = Math.sin(a.ang);
    g.addHitbox({
      shape: 'rect', x: this.x, y: this.y, ang: a.ang, half: SPEAR.flurryWidth[k], r: SPEAR.flurryReach[k],
      // the element procs once per enemy, on the first thrust that lands (the next ones feed a Fatalité mark)
      dmg: last ? SPEAR.flurryLast : SPEAR.flurry, knock: SPEAR.flurryKnock[k], heavy: last, slot: 'special', life: SPEAR.flurryHitLife, hit: new Set(), procOnce: (a.procHit ??= new Set()),
    });
    const jit = (Math.random() - 0.5) * 0.12;
    g.fx.cone(this.x + ca * 70, this.y + sa * 70, a.ang + jit, 0.1, last ? 10 : 5, last ? '#ffffff' : '#bfe3ff', last ? 800 : 650, 2, 0.18);
    audio.play(last ? 'swingHeavy' : 'swing', last ? 1 : 0.7);
    this.lungeDir = { x: ca, y: sa };
    this.lunge = SPEAR.flurryLunge[k];
  }


}
