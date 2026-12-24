// Damage dealt to enemies and the elements of the boons (Brûlure, Gel, Éclair, Rafale, Fatalité).
// Works on a small CombatHost rather than the whole Game, so the tests can run it without a canvas.
import { audio } from './audio';
import { BURN, CHAIN, COMBUSTION_RADIUS, DASH_BLAST, FIRESTORM_BURN, FIRESTORM_RADIUS, ICE, MOBS, PLAYER, REAPER_THRESHOLD } from './balance';
import {
  DOOM_CAP, DOOM_SPLASH, DOOM_SPLASH_R, DOOM_STACK, GODS, JUDGE_MAX, OFF_BALANCE_DMG, OFF_BALANCE_HEAVY, OFF_BALANCE_TIME,
  WIND_CARRY, WIND_CHAIN_DMG, WIND_CHAIN_WINDOW, WIND_KEEP, WIND_KNOCK, WIND_WINDOW, windImpact, type Element, type Slot,
} from './boons';
import { DOOM_TIME, type Enemy } from './enemies';
import type { Fx } from './fx';
import { angleTo, dist } from './math';
import type { Player } from './player';
import type { RunLog } from './runlog';

/** What the combat code needs from the game. */
export interface CombatHost {
  player: Player;
  enemies: Enemy[];
  fx: Fx;
  log: RunLog;
  run: { time: number };
  /** freeze frames left (heavy hits) */
  hitstopT: number;
  shake(amt: number, t: number): void;
  /** an enemy's HP reached 0 (drops, rewards…); starts with killEffects */
  killEnemy(e: Enemy): void;
}

/** How a hit is dealt. */
export interface HitOpts {
  /** the player's slot the hit comes from: its boons multiply and proc; null for effects */
  slot: Slot | null;
  /** effect damage: no multipliers, no crit, no block */
  raw?: boolean;
  /** elemental damage: reduced by the target's resistance */
  elem?: Element;
  /** multi-hit attacks proc their element once per enemy */
  procOnce?: Set<Enemy>;
  knock?: number;
  kx?: number;
  ky?: number;
  color?: string;
  small?: boolean;
  noFlash?: boolean;
  heavy?: boolean;
  noProc?: boolean;
  /** trigger coefficient of the attack (PROC in balance.ts), 1 by default */
  proc?: number;
  /** Brûlure and Éclat: raised by Choc Thermique */
  thermal?: boolean;
  /** where the hit comes from (frontal shields); the player by default */
  fromX?: number;
  fromY?: number;
  /** damage log label; from the slot or the element by default */
  src?: string;
}

const SLOT_LABEL: Record<Exclude<Slot, 'passive'>, string> = { attack: 'Attaque', special: 'Attaque puissante', cast: 'Sort', dash: 'Ruée' };
const ELEM_LABEL: Record<Element, string> = { fire: 'Brûlure', ice: 'Éclat de Gel', lightning: 'Éclair', wind: 'Rafale (impacts)', shadow: 'Fatalité' };

/** Damage log label of a hit. */
export function sourceName(slot: Slot | null, elem?: Element): string {
  if (slot && slot !== 'passive') return SLOT_LABEL[slot];
  if (elem) return ELEM_LABEL[elem];
  return 'Autre';
}

export function targetable(e: Enemy): boolean {
  return e.active && !e.untargetable;
}

export function nearestEnemy(enemies: readonly Enemy[], x: number, y: number, maxD: number, exclude?: Set<Enemy>): Enemy | null {
  let best: Enemy | null = null;
  let bd = maxD;
  for (const e of enemies) {
    if (!targetable(e) || exclude?.has(e)) continue;
    const d = dist(x, y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/** Final damage of a hit before armor, and whether it crit / was blocked. */
export function hitDamage(h: CombatHost, e: Enemy, base: number, o: HitOpts): { dmg: number; crit: boolean; blocked: boolean } {
  const p = h.player;
  const s = p.stats;
  let dmg = base;
  let crit = false;
  let blocked = false;
  // elemental damage (boon procs) is reduced by the target's resistance
  if (o.elem) dmg *= 1 - e.resistTo(o.elem);
  if (e.offBalance > 0) dmg *= 1 + OFF_BALANCE_DMG;
  // Faucheuse: on every damage you deal; Choc Thermique: on Brûlure and Éclat only
  if (s.reaper > 0 && e.hp < e.maxHp * REAPER_THRESHOLD) dmg *= 1 + s.reaper;
  if (o.thermal && e.burnT > 0 && e.chillT > 0) dmg *= 1 + p.passive('duo_fire_ice') / 100;
  if (!o.raw) {
    const bf = e.blockFactor(o.fromX ?? p.x, o.fromY ?? p.y);
    if (bf < 1) { dmg *= bf; blocked = true; }
    dmg *= s.dmg;
    if (o.slot === 'attack') dmg *= s.atkMult;
    else if (o.slot === 'special') dmg *= s.spcMult;
    else if (o.slot === 'cast') dmg *= s.castMult;
    if (e.burnT > 0 && s.ferveur > 0) dmg *= 1 + s.ferveur * (1 - e.resistTo('fire'));
    // the % bonus of Glacies / Zéphyra slot boons is elemental too: shrink it by the resistance
    if (o.slot && o.slot !== 'dash' && o.slot !== 'passive') {
      for (const se of p.slotElements(o.slot)) {
        if (se.el !== 'ice' && se.el !== 'wind') continue;
        const res = e.resistTo(se.el);
        if (res > 0) dmg *= (1 + (se.value / 100) * (1 - res)) / (1 + se.value / 100);
      }
    }
    // Œil du Cyclone: right after a dash
    if (p.cycloneT > 0) dmg *= 1 + s.cyclone;
    if (Math.random() < s.crit) { dmg *= PLAYER.critMult; crit = true; }
  }
  return { dmg: Math.max(1, Math.round(dmg)), crit, blocked };
}

export function damageEnemy(h: CombatHost, e: Enemy, base: number, o: HitOpts) {
  if (!targetable(e)) return;
  const p = h.player;
  const { dmg, crit, blocked } = hitDamage(h, e, base, o);
  e.sinceHit = 0;
  h.log.deal(o.src ?? sourceName(o.slot, o.elem), Math.min(dmg, Math.max(0, e.hp) + e.armor), h.run.time);
  let toHp = dmg;
  if (e.armor > 0) {
    const absorb = Math.min(e.armor, dmg);
    e.armor -= absorb;
    toHp -= absorb;
    if (e.armor <= 0) {
      h.fx.text(e.x, e.y - e.r * 2 - 20, 'Armure brisée !', '#e0e0f0', 16, 1);
      h.fx.burst(e.x, e.y - e.r, 20, '#d0d0e0', 300, 3, 0.5, 'shard');
      audio.play('armor');
    }
  }
  e.hp -= toHp;
  if (!o.noFlash) e.flash = 0.1;
  if (blocked) {
    h.fx.text(e.x, e.y - e.r * 2 - 22, 'Bloqué', '#c8d0e0', 15, 0.6);
    h.fx.burst(e.x + (o.kx ?? 0) * -e.r, e.y - e.r * 0.6 + (o.ky ?? 0) * -e.r, 10, '#e8f0ff', 280, 2, 0.25);
    audio.play('armor', 0.7);
  }
  const col = crit ? '#ffe14a' : o.color ?? (e.armor > 0 ? '#d0d0e0' : '#ffffff');
  h.fx.text(e.x, e.y - e.r * 2 - 4, crit ? `${dmg}!` : `${dmg}`, col, o.small ? 14 : crit ? 26 : 18, o.small ? 0.6 : 0.8);
  if (o.knock && (o.kx || o.ky)) {
    const k = o.knock * (1 - e.heavy) * (blocked ? MOBS.knightBlockKnock : 1);
    e.kvx += (o.kx ?? 0) * k;
    e.kvy += (o.ky ?? 0) * k;
  }
  if (!o.small) {
    h.fx.burst(e.x, e.y - e.r * 0.6, crit ? 14 : 7, crit ? '#ffe14a' : '#ffd0b0', 260, 2.5, 0.3);
    if (!blocked) audio.play(crit ? 'crit' : e.armor > 0 ? 'armor' : 'hit', 0.8);
    if (o.heavy) { h.hitstopT = Math.max(h.hitstopT, 0.055); h.shake(4, 0.1); }
  }
  // element from the slot boon
  if (o.slot && o.slot !== 'dash' && o.slot !== 'passive' && e.alive && !blocked) {
    const coef = o.proc ?? 1;
    if (!o.noProc && !o.procOnce?.has(e)) {
      o.procOnce?.add(e);
      for (const se of p.slotElements(o.slot)) applyElement(h, e, se.el, se.value, o.kx ?? 0, o.ky ?? 0, se.eff, coef);
    } else if (e.doomT > 0) {
      // multi-hit attacks proc once, but every hit still feeds a Fatalité mark
      for (const se of p.slotElements(o.slot)) if (se.el === 'shadow') applyElement(h, e, 'shadow', se.value, 0, 0, 1, coef);
    }
  }
  if (e.hp <= 0 && e.alive) h.killEnemy(e);
}

/** Applies an element to an enemy. `stacks`: Gel stacks; `coef`: trigger coefficient of the attack (see PROC). */
export function applyElement(h: CombatHost, e: Enemy, el: Element, power: number, kx: number, ky: number, stacks = 1, coef = 1) {
  if (!e.alive) return;
  switch (el) {
    case 'fire':
      e.burnDps = Math.min(e.burnDps + power * coef, Math.max(power * BURN.maxStacks, e.burnDps));
      e.burnT = BURN.duration;
      break;
    case 'ice':
      if (e.chillImmune > 0) break;
      e.chill = Math.min(ICE.stacks, e.chill + stacks * coef);
      e.chillT = ICE.duration;
      // stacks can be fractions: leave room for rounding
      if (e.chill >= ICE.stacks - 1e-6) shatter(h, e);
      break;
    case 'lightning':
      chainLightning(h, e, power * coef, undefined, coef);
      break;
    case 'wind':
      if (kx || ky) { e.kvx += kx * WIND_KNOCK * (1 - e.heavy); e.kvy += ky * WIND_KNOCK * (1 - e.heavy); }
      windHit(h, e, power);
      break;
    case 'shadow':
      if (e.doomT <= 0) {
        e.doomT = DOOM_TIME;
        e.doomDmg = power;
        e.doomCap = power * DOOM_CAP;
        e.doomJudged = 0;
      } else {
        // hits on a marked enemy feed the explosion (the timer is not reset)
        e.doomCap = Math.max(e.doomCap, power * DOOM_CAP);
        e.doomDmg = Math.min(e.doomCap, e.doomDmg + power * DOOM_STACK * coef);
      }
      break;
  }
}

/** Rafale: opens the impact window; heavy enemies are knocked off balance instead. */
export function windHit(h: CombatHost, e: Enemy, power: number) {
  const prev = e.windSlam > 0 ? e.windSlamDmg : 0;
  e.windSlam = WIND_WINDOW;
  e.windSlamDmg = Math.max(prev, windImpact(power));
  if (e.heavy >= OFF_BALANCE_HEAVY) {
    if (e.offBalance <= 0) {
      h.fx.text(e.x, e.y - e.r * 2 - 26, 'Déséquilibre !', '#8dffb0', 16, 0.9);
      h.fx.ring(e.x, e.y, 6, e.r * 2, '#8dffb0', 0.3, 4);
    }
    e.offBalance = OFF_BALANCE_TIME;
  }
}

/** A flung enemy (Rafale) slams into a wall or another enemy. */
export function windSlamHit(h: CombatHost, e: Enemy, x: number, y: number, other?: Enemy) {
  const p = h.player;
  const dmg = e.windSlamDmg + p.passive('duo_ice_wind');
  e.windSlam = 0;
  h.fx.burst(x, y, 16, '#8dffb0', 300, 3, 0.4);
  h.fx.text(e.x, e.y - e.r * 2 - 20, 'Impact !', '#8dffb0', 16, 0.8);
  audio.play('slam', 0.5);
  damageEnemy(h, e, dmg, { slot: null, raw: true, elem: 'wind', color: '#8dffb0' });
  if (other) {
    damageEnemy(h, other, dmg, { slot: null, raw: true, elem: 'wind', color: '#8dffb0' });
    // pass part of the momentum on: bowling
    const sp = Math.hypot(e.kvx, e.kvy);
    if (sp > 1) {
      const k = WIND_CARRY * (1 - other.heavy);
      other.kvx += e.kvx * k;
      other.kvy += e.kvy * k;
      e.kvx *= WIND_KEEP;
      e.kvy *= WIND_KEEP;
      // the struck enemy can carry on into a third one, for less
      if (other.alive && other.windSlam <= 0) { other.windSlam = WIND_CHAIN_WINDOW; other.windSlamDmg = dmg * WIND_CHAIN_DMG; }
    }
  }
  // ---- Alliances triggered by an impact
  const struck = other ? [e, other] : [e];
  if (p.passive('duo_ice_wind') > 0) for (const t of struck) applyElement(h, t, 'ice', 0, 0, 0, ICE.blizzardStacks);
  const doom = p.passive('duo_wind_shadow');
  if (doom > 0) for (const t of struck) applyElement(h, t, 'shadow', doom, 0, 0);
  const storm = p.passive('duo_light_wind');
  if (storm > 0 && e.alive) chainLightning(h, e, storm, 'Alliances');
  const fire = p.passive('duo_fire_wind');
  if (fire > 0) {
    h.fx.flash(x, y, FIRESTORM_RADIUS, 'rgba(255,140,60,0.8)', 0.25);
    h.fx.ring(x, y, 8, FIRESTORM_RADIUS, '#ff8a3a', 0.3, 5);
    for (const o of h.enemies) {
      if (!targetable(o) || dist(x, y, o.x, o.y) > FIRESTORM_RADIUS + o.r) continue;
      damageEnemy(h, o, fire, { slot: null, raw: true, elem: 'fire', color: '#ff9a4a', src: 'Alliances' });
      applyElement(h, o, 'fire', fire * FIRESTORM_BURN, 0, 0);
    }
  }
}

/** Gel: enough stacks shatter the enemy, hurting everything around it; it then takes no Gel for a while. */
export function shatter(h: CombatHost, e: Enemy) {
  e.chill = 0;
  e.chillImmune = ICE.immunity;
  const p = h.player;
  const R = ICE.shatterRadius + p.stats.shatterRadius;
  const dmg = ICE.shatterDmg + p.stats.shatterBonus;
  const doom = p.passive('duo_ice_shadow');
  h.fx.burst(e.x, e.y - e.r, 30, '#bff2ff', 380, 4, 0.6, 'shard');
  h.fx.ring(e.x, e.y, 10, R, '#9fe9ff', 0.35, 6);
  h.fx.text(e.x, e.y - e.r * 2 - 24, 'Éclat !', '#9fe9ff', 18, 0.9);
  audio.play('shatter');
  for (const o of h.enemies) {
    if (!targetable(o) || dist(e.x, e.y, o.x, o.y) >= R + o.r) continue;
    damageEnemy(h, o, dmg, { slot: null, raw: true, elem: 'ice', thermal: true, color: '#9fe9ff' });
    if (doom > 0) applyElement(h, o, 'shadow', doom, 0, 0);
  }
  // only now: it still counts as frozen for its own Éclat (Choc Thermique)
  e.chillT = 0;
}

/** `coef`: trigger coefficient of the attack behind it, for what the Alliances add (`dmg` already includes it). */
export function chainLightning(h: CombatHost, first: Enemy, dmg: number, src = 'Éclair', coef = 1) {
  const p = h.player;
  const hit = new Set<Enemy>();
  let cur: Enemy | null = first;
  let px = first.x;
  let py = first.y - 300;
  const plasma = p.passive('duo_fire_light');
  const supra = p.passive('duo_ice_light');
  const judge = p.passive('duo_light_shadow');
  audio.play('zap', 0.7);
  for (let i = 0; i < CHAIN.bounces + p.stats.chainExtra && cur; i++) {
    hit.add(cur);
    h.fx.bolt(px, py, cur.x, cur.y - cur.r * 0.6, '#ffe14a', i === 0 ? 3 : 2.5, 0.2);
    h.fx.flash(cur.x, cur.y - cur.r * 0.6, 50, 'rgba(255,240,120,0.7)');
    const target: Enemy = cur;
    px = target.x;
    py = target.y - target.r * 0.6;
    const frozen = target.chillT > 0;
    damageEnemy(h, target, dmg * (supra > 0 && frozen ? 1 + supra / 100 : 1), { slot: null, raw: true, elem: 'lightning', color: '#ffe14a', small: false, noFlash: false, src });
    if (target.alive) {
      if (plasma > 0) applyElement(h, target, 'fire', plasma, 0, 0, 1, coef);
      if (judge > 0 && target.doomT > 0) {
        // over the usual cap of the mark, but only JUDGE_MAX times
        const k = Math.min(coef, JUDGE_MAX - target.doomJudged);
        target.doomJudged += k;
        target.doomCap += judge * k;
        target.doomDmg += judge * k;
      }
    }
    cur = nearestEnemy(h.enemies, px, py, CHAIN.range, hit);
  }
}

/** Fatalité explodes: full damage on the marked enemy (if still alive), a splash around it. */
export function detonateDoom(h: CombatHost, e: Enemy) {
  const p = h.player;
  const dmg = e.doomDmg * p.stats.doomMult;
  const pyre = p.passive('duo_fire_shadow');
  e.doomDmg = 0;
  e.doomT = 0;
  e.doomCap = 0;
  h.fx.flash(e.x, e.y - e.r, 90, 'rgba(180,100,255,0.9)', 0.3);
  h.fx.ring(e.x, e.y - e.r, 5, DOOM_SPLASH_R, '#c07bff', 0.35, 6);
  h.fx.burst(e.x, e.y - e.r, 20, '#b56cff', 300, 3, 0.5);
  audio.play('doom', 0.8);
  if (e.alive) {
    damageEnemy(h, e, dmg, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff' });
    if (pyre > 0) applyElement(h, e, 'fire', pyre, 0, 0);
  }
  for (const o of h.enemies) {
    if (o === e || !o.alive || !targetable(o) || dist(e.x, e.y, o.x, o.y) > DOOM_SPLASH_R + o.r) continue;
    damageEnemy(h, o, dmg * DOOM_SPLASH, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff', small: true });
    if (pyre > 0) applyElement(h, o, 'fire', pyre, 0, 0);
  }
}

/** What a death sets off around the corpse: a Fatalité mark goes off, Combustion explodes a burning enemy. */
export function killEffects(h: CombatHost, e: Enemy) {
  e.alive = false;
  // a mark is never wasted: it goes off on the corpse
  if (e.doomDmg > 0) detonateDoom(h, e);
  const p = h.player;
  if (p.stats.combustion > 0 && e.burnT > 0) {
    h.fx.flash(e.x, e.y, COMBUSTION_RADIUS, 'rgba(255,120,40,0.8)', 0.25);
    h.fx.ring(e.x, e.y, 8, COMBUSTION_RADIUS, '#ff7a2e', 0.3, 5);
    for (const o of h.enemies) {
      if (o === e || !targetable(o) || dist(e.x, e.y, o.x, o.y) > COMBUSTION_RADIUS + o.r) continue;
      damageEnemy(h, o, p.stats.combustion, { slot: null, raw: true, elem: 'fire', color: '#ff9a4a', src: 'Combustion' });
    }
  }
}

/** Ruée boons: a blast of the slot's element around the end of the dash (`eff`: share of a Gel stack, for a second boon). */
export function dashBlast(h: CombatHost, x: number, y: number, el: Element, value: number, eff = 1) {
  const col = GODS[el].color;
  const R = DASH_BLAST.radius;
  h.fx.ring(x, y, 10, R, col, 0.35, 6);
  h.fx.flash(x, y, R, col + '88', 0.2);
  h.fx.burst(x, y, 18, col, 350, 3, 0.45);
  audio.play(el === 'fire' ? 'burn' : el === 'ice' ? 'freeze' : el === 'lightning' ? 'zap' : el === 'wind' ? 'wind' : 'doom', 0.7);
  for (const e of h.enemies) {
    if (!targetable(e) || dist(x, y, e.x, e.y) > R + e.r) continue;
    const a = angleTo(x, y, e.x, e.y);
    if (el === 'lightning') h.fx.bolt(x, y - 10, e.x, e.y - 10, col, 3, 0.2);
    if (el !== 'shadow') damageEnemy(h, e, value, { slot: null, elem: el, knock: el === 'wind' ? DASH_BLAST.windKnock : DASH_BLAST.knock, kx: Math.cos(a), ky: Math.sin(a), src: 'Ruée' });
    if (!e.alive) continue;
    if (el === 'fire') applyElement(h, e, 'fire', value * DASH_BLAST.fireBurn, Math.cos(a), Math.sin(a));
    else if (el === 'ice') applyElement(h, e, 'ice', 0, 0, 0, eff);
    else if (el === 'wind') windHit(h, e, value);
    else if (el === 'shadow') applyElement(h, e, 'shadow', value, 0, 0);
  }
}
