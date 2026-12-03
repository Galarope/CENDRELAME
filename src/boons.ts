import { shuffle } from './math';

export type Element = 'fire' | 'ice' | 'lightning' | 'wind' | 'shadow';
export type Slot = 'attack' | 'special' | 'cast' | 'dash' | 'passive';
export type Rarity = 0 | 1 | 2 | 3;

/** French elision: « d’Ignis » but « de Glacies ». */
export const deName = (n: string) => (/^[AEIOUÉÈ]/i.test(n) ? `d’${n}` : `de ${n}`);

export const ELEMENTS: Element[] = ['fire', 'ice', 'lightning', 'wind', 'shadow'];

export const RARITY = [
  { name: 'Commun', color: '#d9d4c7', mult: 1 },
  { name: 'Rare', color: '#4ea8ff', mult: 1.3 },
  { name: 'Épique', color: '#c46bff', mult: 1.6 },
  { name: 'Héroïque', color: '#ff5a4e', mult: 2 },
] as const;

export const SLOT_NAMES: Record<Slot, string> = {
  attack: 'Attaque',
  special: 'Attaque puissante',
  cast: 'Sort',
  dash: 'Ruée',
  passive: 'Passif',
};

export interface God { id: Element; name: string; title: string; color: string; dark: string; symbol: string }

export const GODS: Record<Element, God> = {
  fire: { id: 'fire', name: 'Ignis', title: 'Esprit de la Flamme', color: '#ff7a2e', dark: '#5a1d05', symbol: '🔥' },
  ice: { id: 'ice', name: 'Glacies', title: "Dame de l'Hiver Éternel", color: '#7fe3ff', dark: '#0b3a4d', symbol: '❄' },
  lightning: { id: 'lightning', name: 'Fulgur', title: 'Seigneur des Orages', color: '#ffe14a', dark: '#4d3f05', symbol: 'ϟ' },
  wind: { id: 'wind', name: 'Zéphyra', title: 'Souffle des Cimes', color: '#8dffb0', dark: '#0f4021', symbol: '๑' },
  shadow: { id: 'shadow', name: 'Umbra', title: 'Voix du Crépuscule', color: '#b56cff', dark: '#2b0d4d', symbol: '☾' },
};

// ---- Fatalité (Umbra)
/** Each hit on a marked enemy adds this share of the boon's value to the explosion… */
export const DOOM_STACK = 0.25;
/** …up to this multiple of the value. */
export const DOOM_CAP = 2;
/** The explosion splashes this share of its damage around the target. */
export const DOOM_SPLASH = 0.35;
export const DOOM_SPLASH_R = 110;

// ---- Rafale (Zéphyra)
/** Wall / enemy impact damage = base + mult × boon value. */
export const WIND_IMPACT_BASE = 30;
export const WIND_IMPACT_MULT = 1.5;
export const windImpact = (v: number) => Math.round(WIND_IMPACT_BASE + WIND_IMPACT_MULT * v);
/** Enemies at least this heavy are knocked off balance by Rafale… */
export const OFF_BALANCE_HEAVY = 0.5;
/** …and take this much extra damage (from everything) for that long. */
export const OFF_BALANCE_DMG = 0.15;
export const OFF_BALANCE_TIME = 2;

const pctFr = (x: number) => `${Math.round(x * 100)} %`;

export const ELEMENT_INFO: Record<Element, string> = {
  fire: 'Brûlure : dégâts continus, cumulable 3 fois.',
  ice: 'Gel : ralentit de 30 %. À 6 cumuls, l’ennemi Éclate et blesse ses voisins.',
  lightning: 'Éclair en chaîne : rebondit sur les ennemis proches.',
  wind: `Rafale : projette les ennemis ; un impact contre un mur ou un autre ennemi blesse les deux. Les ennemis lourds et les gardiens sont Déséquilibrés : +${pctFr(OFF_BALANCE_DMG)} de dégâts subis pendant ${OFF_BALANCE_TIME} s.`,
  shadow: `Fatalité : une marque qui explose après 1 s. Chaque coup sur la cible marquée la renforce (jusqu’à ×${String(DOOM_CAP).replace('.', ',')}). L’explosion inflige ${pctFr(DOOM_SPLASH)} de ses dégâts autour d’elle, et se déclenche aussitôt si la cible meurt.`,
};

export interface BoonDef {
  id: string;
  god: Element;
  slot: Slot;
  name: string;
  base: number;
  perLevel: number;
  unique?: boolean;
  desc: (v: number) => string;
  requires?: (owned: OwnedBoon[]) => boolean;
}

export interface OwnedBoon { def: BoonDef; level: number; rarity: Rarity }

export interface Offer {
  def: BoonDef;
  rarity: Rarity;
  level: number;
  /** boons already in that slot (stacking info) */
  stacks?: OwnedBoon[];
  /** slot already holds the maximum number of boons */
  full?: boolean;
  upgrade?: boolean;
}

/** Max boons per active slot (Attaque / Attaque puissante / Sort / Ruée). */
export const SLOT_MAX = 2;
/** The second boon of a slot works at this fraction of its value (the first one stays at 100%). */
export const SECOND_EFF = 0.5;

const hasElem = (el: Element) => (owned: OwnedBoon[]) => owned.some((o) => o.def.god === el && o.def.slot !== 'passive');

export const BOONS: BoonDef[] = [
  // ---------------- Ignis (feu) ----------------
  { id: 'fire_atk', god: 'fire', slot: 'attack', name: 'Lame Ardente', base: 6, perLevel: 2, desc: (v) => `Vos Attaques infligent Brûlure : <b>${v}</b> dégâts/s pendant 3 s (cumul ×3).` },
  { id: 'fire_spc', god: 'fire', slot: 'special', name: 'Éruption', base: 12, perLevel: 4, desc: (v) => `Votre Attaque puissante inflige Brûlure : <b>${v}</b> dégâts/s pendant 3 s (cumul ×3).` },
  { id: 'fire_cast', god: 'fire', slot: 'cast', name: 'Orbe Incendiaire', base: 14, perLevel: 4, desc: (v) => `Votre Sort explose en flammes et inflige Brûlure : <b>${v}</b> dégâts/s.` },
  { id: 'fire_dash', god: 'fire', slot: 'dash', name: 'Ruée Incandescente', base: 14, perLevel: 5, desc: (v) => `Votre Ruée libère une gerbe de flammes : <b>${v}</b> dégâts et Brûlure autour de vous.` },
  { id: 'fire_p1', god: 'fire', slot: 'passive', name: 'Ferveur', base: 20, perLevel: 8, desc: (v) => `Vous infligez <b>+${v}%</b> de dégâts aux ennemis qui brûlent.`, requires: hasElem('fire') },
  { id: 'fire_p2', god: 'fire', slot: 'passive', name: 'Brasier', base: 40, perLevel: 15, desc: (v) => `Vos Brûlures infligent <b>+${v}%</b> de dégâts.`, requires: hasElem('fire') },

  // ---------------- Glacies (glace) ----------------
  { id: 'ice_atk', god: 'ice', slot: 'attack', name: 'Morsure du Givre', base: 20, perLevel: 8, desc: (v) => `Vos Attaques infligent <b>+${v}%</b> de dégâts et appliquent Gel.` },
  { id: 'ice_spc', god: 'ice', slot: 'special', name: 'Souffle Polaire', base: 40, perLevel: 15, desc: (v) => `Votre Attaque puissante inflige <b>+${v}%</b> de dégâts et applique Gel.` },
  { id: 'ice_cast', god: 'ice', slot: 'cast', name: 'Nova Glaciale', base: 50, perLevel: 20, desc: (v) => `Votre Sort explose en nova de givre : <b>+${v}%</b> de dégâts et Gel.` },
  { id: 'ice_dash', god: 'ice', slot: 'dash', name: 'Pas de Givre', base: 12, perLevel: 4, desc: (v) => `Votre Ruée libère une onde de froid : <b>${v}</b> dégâts et Gel.` },
  { id: 'ice_p1', god: 'ice', slot: 'passive', name: 'Peau de Givre', base: 10, perLevel: 4, desc: (v) => `Vous subissez <b>-${v}%</b> de dégâts.` },
  { id: 'ice_p2', god: 'ice', slot: 'passive', name: 'Cœur d’Hiver', base: 40, perLevel: 15, desc: (v) => `Les Éclats de Gel infligent <b>+${v}</b> dégâts supplémentaires.`, requires: hasElem('ice') },

  // ---------------- Fulgur (foudre) ----------------
  { id: 'light_atk', god: 'lightning', slot: 'attack', name: 'Frappe Foudroyante', base: 10, perLevel: 4, desc: (v) => `Vos Attaques déclenchent un éclair qui rebondit sur 3 ennemis : <b>${v}</b> dégâts.` },
  { id: 'light_spc', god: 'lightning', slot: 'special', name: 'Tonnerre Grondant', base: 22, perLevel: 7, desc: (v) => `Votre Attaque puissante déclenche un éclair qui rebondit sur 3 ennemis : <b>${v}</b> dégâts.` },
  { id: 'light_cast', god: 'lightning', slot: 'cast', name: 'Orbe d’Orage', base: 28, perLevel: 9, desc: (v) => `Votre Sort explose en arcs électriques : <b>${v}</b> dégâts en chaîne.` },
  { id: 'light_dash', god: 'lightning', slot: 'dash', name: 'Ruée Électrique', base: 18, perLevel: 6, desc: (v) => `Votre Ruée foudroie les ennemis proches : <b>${v}</b> dégâts.` },
  { id: 'light_p1', god: 'lightning', slot: 'passive', name: 'Surtension', base: 8, perLevel: 3, desc: (v) => `<b>+${v}%</b> de chances de Coup critique (×2,5 dégâts).` },
  { id: 'light_p2', god: 'lightning', slot: 'passive', name: 'Orage Errant', base: 25, perLevel: 9, desc: (v) => `Toutes les 2,5 s, la foudre frappe un ennemi proche : <b>${v}</b> dégâts.` },

  // ---------------- Zéphyra (vent) ----------------
  { id: 'wind_atk', god: 'wind', slot: 'attack', name: 'Coup de Rafale', base: 25, perLevel: 10, desc: (v) => `Vos Attaques infligent <b>+${v}%</b> de dégâts et projettent les ennemis (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_spc', god: 'wind', slot: 'special', name: 'Tempête Repoussante', base: 45, perLevel: 15, desc: (v) => `Votre Attaque puissante inflige <b>+${v}%</b> de dégâts et projette les ennemis (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_cast', god: 'wind', slot: 'cast', name: 'Cyclone', base: 50, perLevel: 20, desc: (v) => `Votre Sort explose en bourrasque : <b>+${v}%</b> de dégâts et projection (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_dash', god: 'wind', slot: 'dash', name: 'Ruée Tourbillon', base: 14, perLevel: 5, desc: (v) => `Votre Ruée souffle les ennemis proches : <b>${v}</b> dégâts et projection (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_p1', god: 'wind', slot: 'passive', name: 'Pas Léger', base: 12, perLevel: 5, desc: (v) => `<b>+${v}%</b> de vitesse de déplacement.` },
  { id: 'wind_p2', god: 'wind', slot: 'passive', name: 'Second Souffle', base: 1, perLevel: 0, unique: true, desc: () => `<b>+1</b> charge de Ruée.` },

  // ---------------- Umbra (ombre) ----------------
  { id: 'shadow_atk', god: 'shadow', slot: 'attack', name: 'Frappe du Néant', base: 45, perLevel: 15, desc: (v) => `Vos Attaques infligent Fatalité : <b>${v}</b> dégâts après 1 s, jusqu’à <b>${Math.round(v * DOOM_CAP)}</b> si vous continuez de frapper.` },
  { id: 'shadow_spc', god: 'shadow', slot: 'special', name: 'Ombre Fatale', base: 70, perLevel: 22, desc: (v) => `Votre Attaque puissante inflige Fatalité : <b>${v}</b> dégâts après 1 s, jusqu’à <b>${Math.round(v * DOOM_CAP)}</b> si vous continuez de frapper.` },
  { id: 'shadow_cast', god: 'shadow', slot: 'cast', name: 'Puits d’Ombre', base: 80, perLevel: 25, desc: (v) => `Votre Sort explose en ténèbres et inflige Fatalité : <b>${v}</b> dégâts.` },
  { id: 'shadow_dash', god: 'shadow', slot: 'dash', name: 'Ruée Spectrale', base: 40, perLevel: 12, desc: (v) => `Votre Ruée marque les ennemis proches de Fatalité : <b>${v}</b> dégâts.` },
  { id: 'shadow_p1', god: 'shadow', slot: 'passive', name: 'Festin des Ombres', base: 1, perLevel: 1, desc: (v) => `Chaque ennemi vaincu vous rend <b>${v}</b> PV.` },
  { id: 'shadow_p2', god: 'shadow', slot: 'passive', name: 'Sceau du Destin', base: 35, perLevel: 12, desc: (v) => `La Fatalité inflige <b>+${v}%</b> de dégâts.`, requires: hasElem('shadow') },
];

export function boonValue(def: BoonDef, level: number, rarity: Rarity): number {
  return Math.round((def.base + def.perLevel * (level - 1)) * RARITY[rarity].mult);
}

/** True if this owned boon is the second one of its (active) slot, in acquisition order. */
export function isSecondary(b: OwnedBoon, owned: OwnedBoon[]): boolean {
  if (b.def.slot === 'passive') return false;
  return owned.filter((o) => o.def.slot === b.def.slot).indexOf(b) > 0;
}

/** Value actually applied: the second boon of a slot works at SECOND_EFF. */
export function effectiveValue(b: OwnedBoon, owned: OwnedBoon[]): number {
  const v = boonValue(b.def, b.level, b.rarity);
  return isSecondary(b, owned) ? Math.round(v * SECOND_EFF) : v;
}

export function rollRarity(luck: number): Rarity {
  const r = Math.random();
  const heroic = 0.02 + luck * 0.015;
  const epic = 0.09 + luck * 0.03;
  const rare = 0.28 + luck * 0.05;
  if (r < heroic) return 3;
  if (r < heroic + epic) return 2;
  if (r < heroic + epic + rare) return 1;
  return 0;
}

export function makeOffer(god: Element, owned: OwnedBoon[], luck: number): Offer[] {
  const ownedIds = new Set(owned.map((o) => o.def.id));
  const inSlot = (b: BoonDef) => owned.filter((o) => o.def.slot === b.slot);
  // A slot that already holds two boons gets no new boon: only upgrades, or boons for other slots.
  const cands = shuffle(BOONS.filter((b) => b.god === god && !ownedIds.has(b.id) && (!b.requires || b.requires(owned))
    && (b.slot === 'passive' || inSlot(b).length < SLOT_MAX)));
  const offers: Offer[] = cands.slice(0, 3).map((def) => ({
    def,
    rarity: def.unique ? 0 : rollRarity(luck),
    level: 1,
    stacks: def.slot !== 'passive' ? inSlot(def) : undefined,
  }));
  if (offers.length < 3) {
    // fill with upgrades: this god's boons first, then the others
    const ups = owned.filter((o) => !o.def.unique);
    const order = [...shuffle(ups.filter((o) => o.def.god === god)), ...shuffle(ups.filter((o) => o.def.god !== god))];
    for (const o of order.slice(0, 3 - offers.length)) offers.push({ def: o.def, rarity: o.rarity, level: o.level + 1, upgrade: true });
  }
  return offers;
}

export function makeUpgradeOffer(owned: OwnedBoon[]): Offer[] {
  const ups = shuffle(owned.filter((o) => !o.def.unique)).slice(0, 3);
  return ups.map((o) => ({ def: o.def, rarity: o.rarity, level: o.level + 1, upgrade: true }));
}
