// Theoretical damage per second of every weapon × style × forge upgrade, read from balance.ts.
// A model, not a simulation: one target always in reach, every hit lands, every bow shot is a
// Tir parfait, the player never stops to dodge. Contre-Lame: one parried blow every
// SWORD.parryModelEvery. Hache du Ressac: each throw hits on the way out and on the way back. It answers « is this style / upgrade out of
// line with its weapon? », not « how long does a fight last ». Used by the tests (bounds on the
// styles) and by `npm run dps` (full table).
import { AXE, BOW, FORGE_VALUES, PLAYER, SPEAR, SWORD, flurryDuration, volleySpread } from './balance';
import { BOONS } from './boons';
import { FORGE, WEAPONS, type WeaponId } from './data';
import { STYLES, type StyleDef } from './styles';

export interface DpsTarget { radius: number; distance: number }
/** Damage multipliers of the Attaque and of the Attaque puissante (boons). */
export interface DpsBoost { atk: number; spc: number }

/** A guardian-sized target, at mid range (only the bow cares about range). */
export const GUARDIAN: DpsTarget = { radius: 44, distance: 150 };
export const NO_BOONS: DpsBoost = { atk: 1, spc: 1 };
const boonBase = (id: string) => BOONS.find((b) => b.id === id)!.base / 100;
/** A Commun Zéphyra boon on each: Coup de Rafale and Tempête Repoussante. */
export const TYPICAL_BOONS: DpsBoost = { atk: 1 + boonBase('wind_atk'), spc: 1 + boonBase('wind_spc') };

export interface DpsRow {
  weapon: WeaponId;
  style: StyleDef;
  /** forge upgrade id, or null */
  forge: string | null;
  /** Attaque only */
  attack: number;
  /** Attaque puissante on cooldown, nothing else */
  special: number;
  /** best of: Attaque only, Attaque puissante only, Attaque puissante + Attaques while it recharges */
  best: number;
  /** a Ruée then a Frappe éclair, again and again (0 for the bow) */
  dashLoop: number;
  /** the Attaque puissante lasts at least as long as its recharge: it can be chained forever */
  specialChains: boolean;
  /** the Attaque puissante runs on its own: its damage adds to the Attaques (sword) */
  parallel: boolean;
  /** bow: length of the Tir parfait window, s */
  perfectWindow?: number;
}

const CRIT = 1 + PLAYER.critBase * (PLAYER.critMult - 1);

/** Number of arrows of a fan (half-angles from the centre) that reach the target. */
function arrowsOnTarget(angles: number[], t: DpsTarget) {
  return angles.filter((a) => Math.cos(a) > 0 && Math.abs(t.distance * Math.sin(a)) <= t.radius + BOW.arrowRadius).length;
}

export function weaponDps(weapon: WeaponId, style: StyleDef, forge: string | null, t: DpsTarget = GUARDIAN, b: DpsBoost = NO_BOONS): DpsRow {
  const m = style.mods;
  const has = (id: string) => forge === id;
  const atkMult = (has(`${weapon}_edge`) ? FORGE_VALUES.edgeMult : 1) * (m.atkDmg ?? 1) * b.atk * CRIT;
  const spcMult = (m.spcDmg ?? 1) * b.spc * CRIT;
  const atkSpeed = (has(`${weapon}_fast`) ? FORGE_VALUES.fastMult : 1) * (m.atkSpeed ?? 1);
  const cdMult = m.specialCd ?? 1;

  let attack: number;
  /** length of one Attaque (a swing, a thrust, a bow shot): Attaques only fit whole between two specials */
  let unit: number;
  let spcDmg: number;
  let spcDur: number;
  let spcCd: number;
  let dashLoop = 0;
  let perfectWindow: number | undefined;
  const loop = (dmg: number) => (dmg * atkMult) / (PLAYER.dash.duration + Math.max(PLAYER.dash.regen, PLAYER.dash.strikeDuration));

  const mech = style.mechanic;
  if (weapon === 'axe') {
    const twin = has('axe_twin');
    const dmg = AXE.throwDmg * (twin ? FORGE_VALUES.axeTwinMult : 1);
    // out to its range and back (the throw and the flight both follow attack speed); two axes: the second flies meanwhile
    const cycle = (AXE.throwHitAt + (2 * AXE.range) / AXE.speed) / atkSpeed;
    unit = twin ? Math.max(AXE.throwDuration / atkSpeed, cycle / 2) : Math.max(AXE.throwDuration / atkSpeed, cycle);
    attack = ((1 + AXE.returnMult) * dmg * atkMult) / unit;
    const quake = has('axe_quake');
    spcDmg = (quake ? FORGE_VALUES.axeQuakeDmg : AXE.slamDmg) * spcMult;
    spcDur = AXE.slamTime + AXE.slamRecover;
    spcCd = AXE.slamCooldown * cdMult;
    dashLoop = loop(AXE.dashStrike * (m.dashStrike ?? 1));
  } else if (weapon === 'sword') {
    const combo = SWORD.combo[0] + SWORD.combo[1] + SWORD.combo[2] * (m.finisher ?? 1) + (has('sword_wave') ? FORGE_VALUES.waveDmg : 0);
    const time = SWORD.duration.reduce((s, d) => s + d, 0) / atkSpeed;
    attack = (combo * atkMult) / time;
    unit = time / 3;
    // the blade hits each enemy once per revolution and orbits on its own: you keep attacking
    if (mech === 'parry') {
      // a riposte for every parried blow, and the stance costs a little time
      spcDmg = SWORD.riposteDmg * (has('sword_nova') ? FORGE_VALUES.novaDmg / SWORD.whirlDmg : 1) * spcMult;
      spcDur = SWORD.parryWindow + SWORD.parryRecover;
      spcCd = SWORD.parryModelEvery;
    } else {
      spcDmg = (has('sword_nova') ? FORGE_VALUES.novaDmg : SWORD.whirlDmg) * SWORD.whirlDuration * SWORD.whirlTurns * spcMult;
      spcDur = SWORD.whirlDuration;
      spcCd = SWORD.whirlCooldown * cdMult;
    }
    dashLoop = loop(SWORD.dashStrike * (m.dashStrike ?? 1));
  } else if (weapon === 'spear') {
    const spin = (has('spear_spin') ? FORGE_VALUES.spearSpinDmg : SPEAR.spin) * (m.finisher ?? 1);
    const time = (2 * SPEAR.thrustDuration + SPEAR.spinDuration) / atkSpeed;
    attack = ((2 * SPEAR.thrust + spin) * atkMult) / time;
    unit = time / 3;
    if (mech === 'charge') {
      spcDmg = (SPEAR.chargeDmg + SPEAR.chargeEndDmg) * spcMult;
      spcDur = SPEAR.chargeTime + SPEAR.chargeEnd;
      spcCd = SPEAR.chargeCooldown * cdMult * (has('spear_multi') ? FORGE_VALUES.spearMultiChargeCd : 1);
    } else {
      const n = (has('spear_multi') ? FORGE_VALUES.spearMultiCount : SPEAR.flurryCount) + (m.flurryExtra ?? 0);
      spcDmg = ((n - 1) * SPEAR.flurry + SPEAR.flurryLast) * spcMult;
      spcDur = flurryDuration(n);
      spcCd = SPEAR.flurryCooldown * cdMult;
    }
    dashLoop = loop(SPEAR.dashStrike * (m.dashStrike ?? 1));
  } else {
    const chargeSpeed = (has('bow_quick') ? FORGE_VALUES.bowQuickMult : 1) * (m.chargeSpeed ?? 1);
    let shot = mech === 'rapid' ? BOW.rapidDmg : BOW.maxDmg * (m.perfectMult ?? BOW.perfectMult);
    if (has('bow_triple')) {
      const n = FORGE_VALUES.bowTripleCount;
      const sides = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * FORGE_VALUES.bowTripleSpread).filter((a) => a !== 0);
      shot *= 1 + arrowsOnTarget(sides, t) * FORGE_VALUES.bowTripleSide;
    }
    unit = mech === 'rapid' ? BOW.rapidEvery / (has('bow_quick') ? BOW.rapidQuickMult : 1) : BOW.chargeTime / chargeSpeed + BOW.shootDuration;
    attack = (shot * atkMult) / unit;
    if (mech !== 'rapid') perfectWindow = ((BOW.perfectEnd - BOW.chargeTime) * (m.perfectWindow ?? 1)) / chargeSpeed;
    const forged = has('bow_volley');
    const extra = m.volleyExtra ?? 0;
    const n = (forged ? FORGE_VALUES.bowVolleyCount : BOW.volleyCount) + extra;
    const spread = volleySpread(forged, extra);
    const angles = Array.from({ length: n }, (_, i) => (i / (n - 1) - 0.5) * 2 * spread);
    spcDmg = arrowsOnTarget(angles, t) * (forged ? FORGE_VALUES.bowVolleyDmg : BOW.volleyDmg) * spcMult;
    spcDur = BOW.volleyDuration;
    spcCd = BOW.volleyCooldown * cdMult;
  }

  const special = spcDmg / Math.max(spcDur, spcCd);
  const parallel = weapon === 'sword' && mech !== 'parry';
  let best = Math.max(attack, special);
  if (mech === 'parry') {
    // Attaques the rest of the time, a riposte on every parried blow
    best = attack * (1 - spcDur / spcCd) + special;
  } else if (parallel) {
    best = attack + special;
    dashLoop += special;
  } else {
    // one special, then k whole Attaques, then the next special as soon as it is back
    for (let k = 1; k <= 12; k++) best = Math.max(best, (spcDmg + k * attack * unit) / Math.max(spcCd, spcDur + k * unit));
  }
  return {
    weapon, style, forge, attack, special, dashLoop, perfectWindow, best, parallel,
    specialChains: spcCd <= spcDur,
  };
}

/** Every weapon × forge upgrade (none, then each one alone) × style. */
export function dpsTable(t: DpsTarget = GUARDIAN, b: DpsBoost = NO_BOONS): DpsRow[] {
  const rows: DpsRow[] = [];
  for (const w of Object.keys(WEAPONS) as WeaponId[]) {
    for (const f of [null, ...FORGE.filter((x) => x.weapon === w).map((x) => x.id)]) {
      for (const s of STYLES.filter((x) => x.weapon === w)) rows.push(weaponDps(w, s, f, t, b));
    }
  }
  return rows;
}

/** Best DPS of a row divided by the base style's, same weapon and forge. */
export function vsBase(row: DpsRow, rows: DpsRow[]): number {
  const base = rows.find((r) => r.weapon === row.weapon && r.forge === row.forge && r.style.cost === 0)!;
  return Math.max(row.best, row.dashLoop) / Math.max(base.best, base.dashLoop);
}
