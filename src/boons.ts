import { BOSS, BURN, CHAIN, COMBUSTION_RADIUS, CYCLONE_WINDOW, FIRESTORM_RADIUS, ICE, RARITY_CHANCE, REAPER_THRESHOLD, STORM } from './balance';
import { random, shuffle } from './math';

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

// ---- Festin des Ombres (Umbra)
/** Mode survie (kills come by the dozen): it heals only once every this many kills. */
export const FEAST_SURVIVOR_EVERY = 7;

// ---- Fatalité (Umbra)
/** Delay before a mark explodes. */
export const DOOM_TIME = 1.0;
/** Each hit on a marked enemy adds this share of the boon's value to the explosion… */
export const DOOM_STACK = 0.15;
/** …up to this multiple of the value. */
export const DOOM_CAP = 1.5;
/** The explosion splashes this share of its damage around the target. */
export const DOOM_SPLASH = 0.35;
export const DOOM_SPLASH_R = 110;
/** Jugement: a mark can be reinforced this many times at most. */
export const JUDGE_MAX = 3;

// ---- Rafale (Zéphyra)
/** Wall / enemy impact damage = base + mult × boon value. */
export const WIND_IMPACT_BASE = 30;
export const WIND_IMPACT_MULT = 1.5;
export const windImpact = (v: number) => Math.round(WIND_IMPACT_BASE + WIND_IMPACT_MULT * v);
/** Knockback of a Rafale hit, and the time a flung enemy deals its impact if it hits something. */
export const WIND_KNOCK = 456;
export const WIND_WINDOW = 0.5;
/** A flung enemy hitting another passes on this share of its momentum and keeps the rest × WIND_KEEP;
 *  the struck one can hit a third within WIND_CHAIN_WINDOW, for WIND_CHAIN_DMG of the impact. */
export const WIND_CARRY = 0.6;
export const WIND_KEEP = 0.4;
export const WIND_CHAIN_WINDOW = 0.35;
export const WIND_CHAIN_DMG = 0.6;
/** Enemies at least this heavy are knocked off balance by Rafale… */
export const OFF_BALANCE_HEAVY = 0.5;
/** …and take this much extra damage (from everything) for that long. */
export const OFF_BALANCE_DMG = 0.15;
export const OFF_BALANCE_TIME = 2;

const pctFr = (x: number) => `${Math.round(x * 100)} %`;
const num = (x: number) => String(x).replace('.', ',');

export const ELEMENT_INFO: Record<Element, string> = {
  fire: `Brûlure : dégâts continus pendant ${BURN.duration} s, cumulable ${BURN.maxStacks} fois.`,
  ice: `Gel : ralentit de ${pctFr(ICE.slow)} (gardiens : ${pctFr(BOSS.chillSlow)}). À ${ICE.stacks} cumuls, l’ennemi Éclate : ${ICE.shatterDmg} dégâts autour de lui, puis il est insensible au Gel pendant ${num(ICE.immunity)} s.`,
  lightning: `Éclair en chaîne : frappe ${CHAIN.bounces} ennemis, en rebondissant jusqu’à ${CHAIN.range} px.`,
  wind: `Rafale : projette les ennemis ; un impact contre un mur ou un autre ennemi blesse les deux. Les ennemis lourds et les gardiens sont Déséquilibrés : +${pctFr(OFF_BALANCE_DMG)} de dégâts subis pendant ${OFF_BALANCE_TIME} s.`,
  shadow: `Fatalité : une marque qui explose après ${num(DOOM_TIME)} s. Chaque coup sur la cible marquée la renforce (jusqu’à ×${String(DOOM_CAP).replace('.', ',')}). L’explosion inflige ${pctFr(DOOM_SPLASH)} de ses dégâts autour d’elle, et se déclenche aussitôt si la cible meurt.`,
};

export interface BoonDef {
  id: string;
  god: Element;
  slot: Slot;
  name: string;
  base: number;
  perLevel: number;
  unique?: boolean;
  /** Alliance: the second god of a duo boon (offered by either god) */
  duo?: Element;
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
const hasBoth = (a: Element, b: Element) => (owned: OwnedBoon[]) => hasElem(a)(owned) && hasElem(b)(owned);

export const BOONS: BoonDef[] = [
  // ---------------- Ignis (feu) ----------------
  { id: 'fire_atk', god: 'fire', slot: 'attack', name: 'Lame Ardente', base: 6, perLevel: 2, desc: (v) => `Vos Attaques infligent Brûlure : <b>${v}</b> dégâts/s pendant ${BURN.duration} s (cumul ×${BURN.maxStacks}).` },
  { id: 'fire_spc', god: 'fire', slot: 'special', name: 'Éruption', base: 12, perLevel: 4, desc: (v) => `Votre Attaque puissante inflige Brûlure : <b>${v}</b> dégâts/s pendant ${BURN.duration} s (cumul ×${BURN.maxStacks}).` },
  { id: 'fire_cast', god: 'fire', slot: 'cast', name: 'Orbe Incendiaire', base: 14, perLevel: 4, desc: (v) => `Votre Sort explose en flammes et inflige Brûlure : <b>${v}</b> dégâts/s.` },
  { id: 'fire_dash', god: 'fire', slot: 'dash', name: 'Ruée Incandescente', base: 14, perLevel: 5, desc: (v) => `Votre Ruée libère une gerbe de flammes : <b>${v}</b> dégâts et Brûlure autour de vous.` },
  { id: 'fire_p1', god: 'fire', slot: 'passive', name: 'Ferveur', base: 20, perLevel: 8, desc: (v) => `Vous infligez <b>+${v}%</b> de dégâts aux ennemis qui brûlent.`, requires: hasElem('fire') },
  { id: 'fire_p2', god: 'fire', slot: 'passive', name: 'Brasier', base: 40, perLevel: 15, desc: (v) => `Vos Brûlures infligent <b>+${v}%</b> de dégâts.`, requires: hasElem('fire') },
  { id: 'fire_p3', god: 'fire', slot: 'passive', name: 'Combustion', base: 20, perLevel: 8, desc: (v) => `Un ennemi qui meurt en brûlant explose : <b>${v}</b> dégâts dans un rayon de ${COMBUSTION_RADIUS} px.`, requires: hasElem('fire') },

  // ---------------- Glacies (glace) ----------------
  { id: 'ice_atk', god: 'ice', slot: 'attack', name: 'Morsure du Givre', base: 20, perLevel: 8, desc: (v) => `Vos Attaques infligent <b>+${v}%</b> de dégâts et appliquent Gel.` },
  { id: 'ice_spc', god: 'ice', slot: 'special', name: 'Souffle Polaire', base: 40, perLevel: 15, desc: (v) => `Votre Attaque puissante inflige <b>+${v}%</b> de dégâts et applique Gel.` },
  { id: 'ice_cast', god: 'ice', slot: 'cast', name: 'Nova Glaciale', base: 50, perLevel: 20, desc: (v) => `Votre Sort explose en nova de givre : <b>+${v}%</b> de dégâts et Gel.` },
  { id: 'ice_dash', god: 'ice', slot: 'dash', name: 'Pas de Givre', base: 12, perLevel: 4, desc: (v) => `Votre Ruée libère une onde de froid : <b>${v}</b> dégâts et Gel.` },
  { id: 'ice_p1', god: 'ice', slot: 'passive', name: 'Peau de Givre', base: 10, perLevel: 4, desc: (v) => `Vous subissez <b>-${v}%</b> de dégâts.` },
  { id: 'ice_p2', god: 'ice', slot: 'passive', name: 'Cœur d’Hiver', base: 40, perLevel: 15, desc: (v) => `Les Éclats de Gel infligent <b>+${v}</b> dégâts supplémentaires.`, requires: hasElem('ice') },
  { id: 'ice_p3', god: 'ice', slot: 'passive', name: 'Éclats Acérés', base: 30, perLevel: 10, desc: (v) => `L’Éclat de Gel porte <b>+${v}</b> px plus loin (base ${ICE.shatterRadius} px).`, requires: hasElem('ice') },

  // ---------------- Fulgur (foudre) ----------------
  { id: 'light_atk', god: 'lightning', slot: 'attack', name: 'Frappe Foudroyante', base: 10, perLevel: 4, desc: (v) => `Vos Attaques déclenchent un éclair qui rebondit sur ${CHAIN.bounces} ennemis : <b>${v}</b> dégâts.` },
  { id: 'light_spc', god: 'lightning', slot: 'special', name: 'Tonnerre Grondant', base: 22, perLevel: 7, desc: (v) => `Votre Attaque puissante déclenche un éclair qui rebondit sur ${CHAIN.bounces} ennemis : <b>${v}</b> dégâts.` },
  { id: 'light_cast', god: 'lightning', slot: 'cast', name: 'Orbe d’Orage', base: 28, perLevel: 9, desc: (v) => `Votre Sort explose en arcs électriques : <b>${v}</b> dégâts en chaîne.` },
  { id: 'light_dash', god: 'lightning', slot: 'dash', name: 'Ruée Électrique', base: 18, perLevel: 6, desc: (v) => `Votre Ruée foudroie les ennemis proches : <b>${v}</b> dégâts.` },
  { id: 'light_p1', god: 'lightning', slot: 'passive', name: 'Surtension', base: 8, perLevel: 3, desc: (v) => `<b>+${v}%</b> de chances de Coup critique (×2,5 dégâts).` },
  { id: 'light_p2', god: 'lightning', slot: 'passive', name: 'Orage Errant', base: 25, perLevel: 9, desc: (v) => `Toutes les ${num(STORM.interval)} s, la foudre frappe un ennemi proche : <b>${v}</b> dégâts.` },
  { id: 'light_p3', god: 'lightning', slot: 'passive', name: 'Arc Prolongé', base: 1, perLevel: 1, desc: (v) => `Vos éclairs en chaîne rebondissent sur <b>${v}</b> ennemi${v > 1 ? 's' : ''} de plus.`, requires: hasElem('lightning') },

  // ---------------- Zéphyra (vent) ----------------
  { id: 'wind_atk', god: 'wind', slot: 'attack', name: 'Coup de Rafale', base: 25, perLevel: 10, desc: (v) => `Vos Attaques infligent <b>+${v}%</b> de dégâts et projettent les ennemis (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_spc', god: 'wind', slot: 'special', name: 'Tempête Repoussante', base: 45, perLevel: 15, desc: (v) => `Votre Attaque puissante inflige <b>+${v}%</b> de dégâts et projette les ennemis (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_cast', god: 'wind', slot: 'cast', name: 'Cyclone', base: 50, perLevel: 20, desc: (v) => `Votre Sort explose en bourrasque : <b>+${v}%</b> de dégâts et projection (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_dash', god: 'wind', slot: 'dash', name: 'Ruée Tourbillon', base: 14, perLevel: 5, desc: (v) => `Votre Ruée souffle les ennemis proches : <b>${v}</b> dégâts et projection (impact : <b>${windImpact(v)}</b>).` },
  { id: 'wind_p1', god: 'wind', slot: 'passive', name: 'Pas Léger', base: 12, perLevel: 5, desc: (v) => `<b>+${v}%</b> de vitesse de déplacement.` },
  { id: 'wind_p2', god: 'wind', slot: 'passive', name: 'Second Souffle', base: 1, perLevel: 0, unique: true, desc: () => `<b>+1</b> charge de Ruée.` },
  { id: 'wind_p3', god: 'wind', slot: 'passive', name: 'Œil du Cyclone', base: 30, perLevel: 10, desc: (v) => `Pendant ${num(CYCLONE_WINDOW)} s après une Ruée, vos coups infligent <b>+${v}%</b> de dégâts.` },

  // ---------------- Umbra (ombre) ----------------
  { id: 'shadow_atk', god: 'shadow', slot: 'attack', name: 'Frappe du Néant', base: 38, perLevel: 12, desc: (v) => `Vos Attaques infligent Fatalité : <b>${v}</b> dégâts après ${num(DOOM_TIME)} s, jusqu’à <b>${Math.round(v * DOOM_CAP)}</b> si vous continuez de frapper.` },
  { id: 'shadow_spc', god: 'shadow', slot: 'special', name: 'Ombre Fatale', base: 55, perLevel: 18, desc: (v) => `Votre Attaque puissante inflige Fatalité : <b>${v}</b> dégâts après ${num(DOOM_TIME)} s, jusqu’à <b>${Math.round(v * DOOM_CAP)}</b> si vous continuez de frapper.` },
  { id: 'shadow_cast', god: 'shadow', slot: 'cast', name: 'Puits d’Ombre', base: 80, perLevel: 25, desc: (v) => `Votre Sort explose en ténèbres et inflige Fatalité : <b>${v}</b> dégâts.` },
  { id: 'shadow_dash', god: 'shadow', slot: 'dash', name: 'Ruée Spectrale', base: 40, perLevel: 12, desc: (v) => `Votre Ruée marque les ennemis proches de Fatalité : <b>${v}</b> dégâts.` },
  { id: 'shadow_p1', god: 'shadow', slot: 'passive', name: 'Festin des Ombres', base: 1, perLevel: 1, desc: (v) => `Chaque ennemi vaincu vous rend <b>${v}</b> PV (en mode Survie : tous les ${FEAST_SURVIVOR_EVERY} ennemis vaincus).` },
  { id: 'shadow_p2', god: 'shadow', slot: 'passive', name: 'Sceau du Destin', base: 35, perLevel: 12, desc: (v) => `La Fatalité inflige <b>+${v}%</b> de dégâts.`, requires: hasElem('shadow') },
  { id: 'shadow_p3', god: 'shadow', slot: 'passive', name: 'Faucheuse', base: 25, perLevel: 8, desc: (v) => `<b>+${v}%</b> de dégâts contre les ennemis sous ${Math.round(REAPER_THRESHOLD * 100)} % de leurs PV.` },

  // ---------------- Alliances: offered by either god once you carry an active boon of both ----------------
  { id: 'duo_fire_ice', god: 'fire', duo: 'ice', slot: 'passive', name: 'Choc Thermique', base: 25, perLevel: 8, desc: (v) => `Les ennemis qui brûlent <b>et</b> sont gelés subissent <b>+${v}%</b> de dégâts de Brûlure et d’Éclat de Gel.`, requires: hasBoth('fire', 'ice') },
  { id: 'duo_fire_light', god: 'fire', duo: 'lightning', slot: 'passive', name: 'Plasma', base: 8, perLevel: 3, desc: (v) => `Vos éclairs en chaîne infligent Brûlure : <b>${v}</b> dégâts/s.`, requires: hasBoth('fire', 'lightning') },
  { id: 'duo_fire_wind', god: 'fire', duo: 'wind', slot: 'passive', name: 'Tempête de Feu', base: 20, perLevel: 6, desc: (v) => `Les impacts de Rafale explosent en flammes : <b>${v}</b> dégâts et Brûlure dans un rayon de ${FIRESTORM_RADIUS} px.`, requires: hasBoth('fire', 'wind') },
  { id: 'duo_fire_shadow', god: 'fire', duo: 'shadow', slot: 'passive', name: 'Bûcher Noir', base: 10, perLevel: 4, desc: (v) => `L’explosion de Fatalité inflige Brûlure (<b>${v}</b> dégâts/s) à tous les ennemis touchés.`, requires: hasBoth('fire', 'shadow') },
  { id: 'duo_ice_light', god: 'ice', duo: 'lightning', slot: 'passive', name: 'Supraconduction', base: 40, perLevel: 15, desc: (v) => `Vos éclairs en chaîne infligent <b>+${v}%</b> de dégâts aux ennemis gelés.`, requires: hasBoth('ice', 'lightning') },
  { id: 'duo_ice_wind', god: 'ice', duo: 'wind', slot: 'passive', name: 'Blizzard', base: 15, perLevel: 5, desc: (v) => `Les impacts de Rafale infligent <b>+${v}</b> dégâts et ajoutent ${ICE.blizzardStacks} charges de Gel.`, requires: hasBoth('ice', 'wind') },
  { id: 'duo_ice_shadow', god: 'ice', duo: 'shadow', slot: 'passive', name: 'Givre Funeste', base: 30, perLevel: 10, desc: (v) => `L’Éclat de Gel marque de Fatalité (<b>${v}</b> dégâts) tous les ennemis touchés.`, requires: hasBoth('ice', 'shadow') },
  { id: 'duo_light_wind', god: 'lightning', duo: 'wind', slot: 'passive', name: 'Œil de l’Orage', base: 20, perLevel: 7, desc: (v) => `Les impacts de Rafale déclenchent un éclair en chaîne : <b>${v}</b> dégâts.`, requires: hasBoth('lightning', 'wind') },
  { id: 'duo_light_shadow', god: 'lightning', duo: 'shadow', slot: 'passive', name: 'Jugement', base: 25, perLevel: 8, desc: (v) => `Vos éclairs en chaîne renforcent la Fatalité des cibles marquées de <b>+${v}</b> dégâts (${JUDGE_MAX} renforts au plus par marque).`, requires: hasBoth('lightning', 'shadow') },
  { id: 'duo_wind_shadow', god: 'wind', duo: 'shadow', slot: 'passive', name: 'Néant Hurlant', base: 35, perLevel: 10, desc: (v) => `Un ennemi projeté qui heurte un mur ou un ennemi est marqué de Fatalité : <b>${v}</b> dégâts.`, requires: hasBoth('wind', 'shadow') },
];

/** True for a boon offered by this god (its own boons and its Alliances). */
export const offeredBy = (b: BoonDef, god: Element) => b.god === god || b.duo === god;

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

/** Chance of each rarity [Commun, Rare, Épique, Héroïque] with this much Faveur Divine. */
export function rarityChances(luck: number): [number, number, number, number] {
  const C = RARITY_CHANCE;
  const heroic = C.heroic.base + luck * C.heroic.perFavor;
  const epic = C.epic.base + luck * C.epic.perFavor;
  const rare = C.rare.base + luck * C.rare.perFavor;
  return [1 - heroic - epic - rare, rare, epic, heroic];
}

export function rollRarity(luck: number): Rarity {
  const r = random();
  const [, rare, epic, heroic] = rarityChances(luck);
  if (r < heroic) return 3;
  if (r < heroic + epic) return 2;
  if (r < heroic + epic + rare) return 1;
  return 0;
}

export function makeOffer(god: Element, owned: OwnedBoon[], luck: number, minRarity: Rarity = 0): Offer[] {
  const ownedIds = new Set(owned.map((o) => o.def.id));
  const inSlot = (b: BoonDef) => owned.filter((o) => o.def.slot === b.slot);
  // A slot that already holds two boons gets no new boon: only upgrades, or boons for other slots.
  const cands = shuffle(BOONS.filter((b) => offeredBy(b, god) && !ownedIds.has(b.id) && (!b.requires || b.requires(owned))
    && (b.slot === 'passive' || inSlot(b).length < SLOT_MAX)));
  const offers: Offer[] = cands.slice(0, 3).map((def) => ({
    def,
    rarity: def.unique ? 0 : Math.max(minRarity, rollRarity(luck)) as Rarity,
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
