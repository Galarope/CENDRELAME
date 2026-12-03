// Weapon styles: permanent variants of each weapon, unlocked with ash at the prep screen.
import type { WeaponId } from './data';

export interface StyleMods {
  /** Attack damage multiplier */
  atkDmg?: number;
  /** Attack speed multiplier */
  atkSpeed?: number;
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

export interface StyleDef { id: string; weapon: WeaponId; name: string; desc: string; cost: number; mods: StyleMods }

export const STYLES: StyleDef[] = [
  { id: 'sword_base', weapon: 'sword', name: 'Lame de Braise', desc: 'La forme d’origine de l’épée.', cost: 0, mods: {} },
  { id: 'sword_dancer', weapon: 'sword', name: 'Danse des Cendres', desc: 'Attaques <b>25 %</b> plus rapides et Frappe éclair <b>+100 %</b> de dégâts, mais Attaques <b>−15 %</b> de dégâts.', cost: 120, mods: { atkSpeed: 1.25, dashStrike: 2, atkDmg: 0.85 } },
  { id: 'sword_cleaver', weapon: 'sword', name: 'Fendeur de Montagnes', desc: 'Le 3e coup du combo inflige <b>+70 %</b> de dégâts avec <b>+20 %</b> de portée, mais vos Attaques sont <b>15 %</b> plus lentes.', cost: 180, mods: { finisher: 1.7, finisherReach: 1.2, atkSpeed: 0.85 } },
  { id: 'spear_base', weapon: 'spear', name: 'Lance d’Astre', desc: 'La forme d’origine de la lance.', cost: 0, mods: {} },
  { id: 'spear_zenith', weapon: 'spear', name: 'Lance du Zénith', desc: 'L’Attaque puissante se recharge <b>40 %</b> plus vite et enchaîne <b>2</b> estocs de plus, mais vos Attaques infligent <b>−10 %</b> de dégâts.', cost: 120, mods: { specialCd: 0.6, flurryExtra: 2, atkDmg: 0.9 } },
  { id: 'spear_guard', weapon: 'spear', name: 'Garde Immobile', desc: 'Vous subissez <b>−20 %</b> de dégâts et le coup tournoyant inflige <b>+50 %</b>, mais vous vous déplacez <b>10 %</b> moins vite.', cost: 180, mods: { dmgTaken: 0.8, finisher: 1.5, speed: -0.1 } },
  { id: 'bow_base', weapon: 'bow', name: 'Arc du Crépuscule', desc: 'La forme d’origine de l’arc.', cost: 0, mods: {} },
  { id: 'bow_hawk', weapon: 'bow', name: 'Œil du Faucon', desc: 'La fenêtre du Tir parfait est <b>deux fois</b> plus longue et il inflige <b>×2,2</b> (au lieu de ×1,6), mais la charge est <b>20 %</b> plus lente.', cost: 120, mods: { perfectWindow: 2, perfectMult: 2.2, chargeSpeed: 0.8 } },
  { id: 'bow_rain', weapon: 'bow', name: 'Pluie d’Automne', desc: 'La Volée décoche <b>4</b> flèches de plus et se recharge <b>35 %</b> plus vite, mais le tir chargé inflige <b>−20 %</b> de dégâts.', cost: 180, mods: { volleyExtra: 4, specialCd: 0.65, atkDmg: 0.8 } },
];

export const baseStyle = (w: WeaponId) => STYLES.find((s) => s.weapon === w && s.cost === 0)!;
export const styleById = (id: string | undefined, w: WeaponId) => STYLES.find((s) => s.id === id && s.weapon === w) ?? baseStyle(w);
