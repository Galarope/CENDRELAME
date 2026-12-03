// Weapon styles: permanent variants of each weapon, unlocked with ash at the prep screen.
// Their numbers live in balance.ts (STYLE); the descriptions are written from them.
import { AXE, BOW, SPEAR, STYLE, SWORD } from './balance';
import type { WeaponId } from './data';

export interface StyleMods {
  /** Attack damage multiplier */
  atkDmg?: number;
  /** Attack speed multiplier */
  atkSpeed?: number;
  /** Attaque puissante damage multiplier */
  spcDmg?: number;
  /** last hit of the combo (sword swing 3, spear spin): damage multiplier */
  finisher?: number;
  /** last hit of the combo: reach multiplier */
  finisherReach?: number;
  /** Frappe éclair (attack right after a dash): damage multiplier */
  dashStrike?: number;
  /** special cooldown multiplier */
  specialCd?: number;
  /** extra thrusts in the spear flurry */
  flurryExtra?: number;
  /** damage taken multiplier */
  dmgTaken?: number;
  /** move speed bonus (added) */
  speed?: number;
  /** bow: Tir parfait window multiplier */
  perfectWindow?: number;
  /** bow: Tir parfait damage multiplier (replaces the base one) */
  perfectMult?: number;
  /** bow: charge speed multiplier */
  chargeSpeed?: number;
  /** bow: extra arrows in the volley */
  volleyExtra?: number;
}

/** Third styles change how the weapon plays (see each weapon's values in balance.ts). */
export type Mechanic = 'parry' | 'charge' | 'rapid' | 'ricochet';

export interface StyleDef { id: string; weapon: WeaponId; name: string; desc: string; cost: number; mods: StyleMods; mechanic?: Mechanic }

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)} %`;
const signed = (x: number) => `${x >= 0 ? '+' : '−'}${pct(x)}`;
const num = (x: number) => String(x).replace('.', ',');
const finisherName: Record<WeaponId, string> = { sword: 'le 3e coup du combo', spear: 'le coup tournoyant', bow: 'le dernier coup', axe: 'le dernier coup' };
/** the Attaque puissante of each weapon, by its name */
const specialName: Record<WeaponId, string> = { sword: 'la Lame tournoyante', spear: 'la Rafale', bow: 'la Volée', axe: 'le Fracas' };

/** A clause: its subject, kept apart so that two clauses in a row about the same thing share it. */
interface Clause { subj: string; rest: string }

/** One clause per effect, sorted into bonuses and drawbacks. */
function clauses(w: WeaponId, m: StyleMods): { good: Clause[]; bad: Clause[] } {
  const good: Clause[] = [];
  const bad: Clause[] = [];
  const put = (isGood: boolean, subj: string, rest: string) => (isGood ? good : bad).push({ subj, rest });
  const spc = specialName[w];
  for (const [k, v] of Object.entries(m) as [keyof StyleMods, number][]) {
    switch (k) {
      case 'atkSpeed': put(v > 1, 'vos Attaques', `sont <b>${pct(v - 1)}</b> plus ${v > 1 ? 'rapides' : 'lentes'}`); break;
      case 'atkDmg': put(v > 1, 'vos Attaques', `infligent <b>${signed(v - 1)}</b> de dégâts`); break;
      case 'spcDmg': put(v > 1, spc, `inflige <b>${signed(v - 1)}</b> de dégâts`); break;
      case 'finisher': put(v > 1, finisherName[w], `inflige <b>${signed(v - 1)}</b> de dégâts`); break;
      case 'finisherReach': put(v > 1, finisherName[w], `a <b>${signed(v - 1)}</b> de portée`); break;
      case 'dashStrike': put(v > 1, 'la Frappe éclair', `inflige <b>${signed(v - 1)}</b> de dégâts`); break;
      case 'specialCd': put(v < 1, spc, `se recharge <b>${pct(1 - v)}</b> plus ${v < 1 ? 'vite' : 'lentement'}`); break;
      case 'flurryExtra': put(v > 0, spc, `enchaîne <b>${v}</b> estocs de plus`); break;
      case 'dmgTaken': put(v < 1, 'vous', `subissez <b>${signed(v - 1)}</b> de dégâts`); break;
      case 'speed': put(v > 0, 'vous', `vous déplacez <b>${pct(v)}</b> ${v > 0 ? 'plus' : 'moins'} vite`); break;
      case 'perfectWindow': put(v > 1, 'la fenêtre du Tir parfait', `est <b>${num(v)} fois</b> plus longue`); break;
      case 'perfectMult': put(v > BOW.perfectMult, 'le Tir parfait', `inflige <b>×${num(v)}</b> (au lieu de ×${num(BOW.perfectMult)})`); break;
      case 'chargeSpeed': put(v > 1, 'la charge', `est <b>${pct(v - 1)}</b> plus ${v > 1 ? 'rapide' : 'lente'}`); break;
      case 'volleyExtra': put(v > 0, spc, `décoche <b>${v}</b> flèches de plus`); break;
    }
  }
  return { good, bad };
}

/** « a, b et c »; a clause about the same subject as the one before drops it (« la Volée décoche… et se recharge… »). */
const list = (xs: Clause[]) => {
  const parts = xs.map((c, i) => (i > 0 && xs[i - 1].subj === c.subj ? c.rest : `${c.subj} ${c.rest}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}` : parts[0] ?? '';
};

const sec = (x: number) => `${num(x)} s`;
/** The new mechanic of a third style, as the opening clause of its description. */
export const MECHANIC_LEAD: Record<Mechanic, string> = {
  parry: `l’Attaque puissante devient une <b>Parade</b> : un coup reçu dans les ${sec(SWORD.parryWindow)} est annulé et déclenche une riposte de <b>${SWORD.riposteDmg}</b> dégâts`,
  charge: `l’Attaque puissante devient une <b>Charge</b> de ${SPEAR.chargeDist} px qui blesse tout sur son passage (<b>${SPEAR.chargeDmg}</b>) avant un dernier estoc (<b>${SPEAR.chargeEndDmg}</b>)`,
  rapid: `plus de charge ni de Tir parfait : maintenir l’Attaque tire <b>${num(Math.round(10 / BOW.rapidEvery) / 10)} flèches par seconde</b> de ${BOW.rapidDmg} dégâts`,
  ricochet: `la hache <b>rebondit</b> sur ${AXE.bounces} ennemis proches (${AXE.bounceRange} px) avant de revenir`,
};

/** « Bonus, bonus et bonus, mais malus. » — a third style opens with its mechanic. */
export function describeStyle(w: WeaponId, m: StyleMods, mechanic?: Mechanic): string {
  const { good, bad } = clauses(w, m);
  const head = [mechanic ? MECHANIC_LEAD[mechanic] : '', list(good)].filter(Boolean).join(', ');
  const s = head + (bad.length ? `, mais ${list(bad)}` : '') + '.';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A bought style: its price and effects come from STYLE in balance.ts. */
const bought = (id: keyof typeof STYLE, weapon: WeaponId, name: string): StyleDef => {
  const { cost, mechanic, ...mods } = STYLE[id] as StyleMods & { cost: number; mechanic?: Mechanic };
  return { id, weapon, name, cost, mods, mechanic, desc: describeStyle(weapon, mods, mechanic) };
};

export const STYLES: StyleDef[] = [
  { id: 'sword_base', weapon: 'sword', name: 'Lame de Braise', desc: 'La forme d’origine de l’épée.', cost: 0, mods: {} },
  bought('sword_dancer', 'sword', 'Danse des Cendres'),
  bought('sword_cleaver', 'sword', 'Fendeur de Montagnes'),
  bought('sword_parry', 'sword', 'Contre-Lame'),
  { id: 'spear_base', weapon: 'spear', name: 'Lance d’Astre', desc: 'La forme d’origine de la lance.', cost: 0, mods: {} },
  bought('spear_zenith', 'spear', 'Lance du Zénith'),
  bought('spear_guard', 'spear', 'Garde Immobile'),
  bought('spear_charge', 'spear', 'Lance de Charge'),
  { id: 'bow_base', weapon: 'bow', name: 'Arc du Crépuscule', desc: 'La forme d’origine de l’arc.', cost: 0, mods: {} },
  bought('bow_hawk', 'bow', 'Œil du Faucon'),
  bought('bow_rain', 'bow', 'Pluie d’Automne'),
  bought('bow_rapid', 'bow', 'Arc du Zéphyr'),
  { id: 'axe_base', weapon: 'axe', name: 'Hache du Ressac', desc: 'La forme d’origine de la hache.', cost: 0, mods: {} },
  bought('axe_breaker', 'axe', 'Brise-Récif'),
  bought('axe_tide', 'axe', 'Marée Montante'),
  bought('axe_ricochet', 'axe', 'Hache Ricochet'),
];

export const baseStyle = (w: WeaponId) => STYLES.find((s) => s.weapon === w && s.cost === 0)!;
export const styleById = (id: string | undefined, w: WeaponId) => STYLES.find((s) => s.id === id && s.weapon === w) ?? baseStyle(w);
