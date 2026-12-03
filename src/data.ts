// Static game data: weapons, forge upgrades, biomes, permanent upgrades.

export type WeaponId = 'sword' | 'spear' | 'bow';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  desc: string;
  attack: string;
  special: string;
  color: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  sword: {
    id: 'sword',
    name: 'Lame de Braise',
    desc: 'Une épée forgée dans le cœur d’un volcan éteint. Équilibrée et redoutable au corps à corps.',
    attack: 'Combo de 3 coups — le dernier est dévastateur.',
    special: 'Lame tournoyante : votre épée tourne autour de vous et lacère tout ce qu’elle touche.',
    color: '#ff9a4a',
  },
  spear: {
    id: 'spear',
    name: 'Lance d’Astre',
    desc: 'Une lance céleste à la portée inégalée. Frappe vite, frappe loin.',
    attack: 'Estocs rapides, le 3e coup tourbillonne.',
    special: 'Rafale : une salve de 5 estocs fulgurants vers l’avant.',
    color: '#7ec8ff',
  },
  bow: {
    id: 'bow',
    name: 'Arc du Crépuscule',
    desc: 'Un arc taillé dans un if millénaire. Gardez vos distances.',
    attack: 'Maintenir pour charger, relâcher au bon moment pour un Tir parfait.',
    special: 'Volée : une gerbe de flèches en éventail.',
    color: '#c58bff',
  },
};

export interface ForgeDef { id: string; weapon: WeaponId; name: string; desc: string }

export const FORGE: ForgeDef[] = [
  { id: 'sword_edge', weapon: 'sword', name: 'Tranchant Affûté', desc: 'Vos Attaques infligent <b>+35%</b> de dégâts.' },
  { id: 'sword_nova', weapon: 'sword', name: 'Lame Orbitale', desc: 'Votre Attaque puissante a <b>+40%</b> de portée et inflige <b>+50%</b> de dégâts.' },
  { id: 'sword_wave', weapon: 'sword', name: 'Lame Volante', desc: 'Le 3e coup du combo projette une <b>onde tranchante</b> qui traverse les ennemis.' },
  { id: 'sword_fast', weapon: 'sword', name: 'Frénésie', desc: 'Vos Attaques sont <b>30%</b> plus rapides.' },
  { id: 'spear_edge', weapon: 'spear', name: 'Pointe Aiguisée', desc: 'Vos Attaques infligent <b>+35%</b> de dégâts.' },
  { id: 'spear_multi', weapon: 'spear', name: 'Rafale Furieuse', desc: 'Votre Attaque puissante enchaîne <b>8 estocs</b> au lieu de 5.' },
  { id: 'spear_spin', weapon: 'spear', name: 'Tourbillon', desc: 'Le coup tournoyant inflige <b>+100%</b> de dégâts et a <b>+40%</b> de portée.' },
  { id: 'spear_fast', weapon: 'spear', name: 'Lance Vive', desc: 'Vos Attaques sont <b>30%</b> plus rapides.' },
  { id: 'bow_pierce', weapon: 'bow', name: 'Flèches Perforantes', desc: 'Vos flèches <b>traversent</b> tous les ennemis.' },
  { id: 'bow_triple', weapon: 'bow', name: 'Triple Tir', desc: 'Votre tir chargé décoche <b>3 flèches</b> (celles des côtés infligent <b>50%</b> des dégâts).' },
  { id: 'bow_volley', weapon: 'bow', name: 'Salve Étendue', desc: 'Votre Volée décoche <b>9 flèches</b> et inflige <b>+30%</b> de dégâts.' },
  { id: 'bow_quick', weapon: 'bow', name: 'Corde Tendue', desc: 'Votre Attaque se charge <b>45%</b> plus vite.' },
];

export type EnemyKind =
  | 'shade' | 'archer' | 'brute' | 'necro' | 'skeleton' // Catacombes
  | 'charger' | 'bomber' | 'salamander' | 'golem' | 'magmalet' // Fournaise
  | 'toad' | 'jelly' | 'crab' | 'siren' | 'polyp' // Abysses
  | 'wolf' | 'wisp' | 'sentinel' | 'yeti' | 'pup' // Cimes de Givre
  | 'knight' | 'seraph' | 'diver' | 'prism'; // Citadelle

export type Theme = 'crypt' | 'forge' | 'abyss' | 'frost' | 'citadel';

export interface BiomeDef {
  theme: Theme;
  name: string;
  subtitle: string;
  floorA: string;
  floorB: string;
  grout: string;
  wallTop: string;
  wallFace: string;
  wallDark: string;
  accent: string;
  light: string;
  ambient: string;
  mote: 'dust' | 'ember' | 'light' | 'bubble' | 'snow';
  /** torch flame colour */
  flame: string;
  pool: { kind: EnemyKind; w: number; cost: number; minDepth: number }[];
  summons: EnemyKind[];
  bossName: string;
  bossTitle: string;
}

export const BIOMES: BiomeDef[] = [
  {
    theme: 'crypt',
    name: 'Les Catacombes Oubliées',
    subtitle: 'Premier cercle',
    floorA: '#33323f', floorB: '#3a3848', grout: '#1c1b24',
    wallTop: '#4a4658', wallFace: '#2a2733', wallDark: '#121118',
    accent: '#6f8cff', light: 'rgba(255,170,90,', ambient: 'rgba(8,6,18,',
    mote: 'dust', flame: '#ff9a3a',
    pool: [
      { kind: 'shade', w: 5, cost: 1, minDepth: 0 },
      { kind: 'archer', w: 3, cost: 1.5, minDepth: 1 },
      { kind: 'necro', w: 1.6, cost: 2.5, minDepth: 2 },
      { kind: 'brute', w: 1.5, cost: 3, minDepth: 3 },
    ],
    summons: ['skeleton', 'skeleton', 'shade'],
    bossName: 'Morthra', bossTitle: 'Gardienne des Cryptes',
  },
  {
    theme: 'forge',
    name: 'La Fournaise Ardente',
    subtitle: 'Deuxième cercle',
    floorA: '#3a221b', floorB: '#432820', grout: '#170908',
    wallTop: '#5e3428', wallFace: '#3a1d16', wallDark: '#150806',
    accent: '#ff6a2a', light: 'rgba(255,110,40,', ambient: 'rgba(20,4,2,',
    mote: 'ember', flame: '#ff9a3a',
    pool: [
      { kind: 'charger', w: 3, cost: 2, minDepth: 0 },
      { kind: 'bomber', w: 3, cost: 1, minDepth: 0 },
      { kind: 'salamander', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'golem', w: 1.6, cost: 3, minDepth: 2 },
    ],
    summons: ['magmalet', 'magmalet', 'bomber'],
    bossName: 'Vulkar', bossTitle: 'Colosse de Braise',
  },
  {
    theme: 'abyss',
    name: 'Les Abysses Englouties',
    subtitle: 'Troisième cercle',
    floorA: '#1d3a40', floorB: '#22444a', grout: '#0b191c',
    wallTop: '#2f5c60', wallFace: '#1a3538', wallDark: '#071214',
    accent: '#3affd0', light: 'rgba(80,255,210,', ambient: 'rgba(2,14,20,',
    mote: 'bubble', flame: '#5affd8',
    pool: [
      { kind: 'toad', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'jelly', w: 3, cost: 1, minDepth: 0 },
      { kind: 'siren', w: 2.5, cost: 2, minDepth: 0 },
      { kind: 'crab', w: 2, cost: 2.5, minDepth: 1 },
    ],
    summons: ['polyp', 'polyp', 'jelly'],
    bossName: 'Nérëa', bossTitle: 'Reine des Abysses',
  },
  {
    theme: 'frost',
    name: 'Les Cimes de Givre',
    subtitle: 'Quatrième cercle',
    floorA: '#9fb6c8', floorB: '#93abbf', grout: '#62788c',
    wallTop: '#d2e2ee', wallFace: '#7891a8', wallDark: '#263445',
    accent: '#bfe8ff', light: 'rgba(190,230,255,', ambient: 'rgba(8,16,34,',
    mote: 'snow', flame: '#9fdcff',
    pool: [
      { kind: 'wolf', w: 4, cost: 1, minDepth: 0 },
      { kind: 'wisp', w: 2.5, cost: 1.5, minDepth: 0 },
      { kind: 'sentinel', w: 2, cost: 2, minDepth: 1 },
      { kind: 'yeti', w: 1.5, cost: 3, minDepth: 2 },
    ],
    summons: ['pup', 'pup', 'wolf'],
    bossName: 'Hrimgar', bossTitle: 'Roi de l’Hiver Éternel',
  },
  {
    theme: 'citadel',
    name: 'La Citadelle Céleste',
    subtitle: 'Dernier cercle',
    floorA: '#d6cdb7', floorB: '#c6bca3', grout: '#8c8170',
    wallTop: '#ece4d0', wallFace: '#a39880', wallDark: '#4a4336',
    accent: '#ffd36b', light: 'rgba(255,230,160,', ambient: 'rgba(30,24,50,',
    mote: 'light', flame: '#ffe9a0',
    pool: [
      { kind: 'knight', w: 3, cost: 2.5, minDepth: 0 },
      { kind: 'seraph', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'diver', w: 3, cost: 1, minDepth: 0 },
      { kind: 'prism', w: 2, cost: 2.5, minDepth: 1 },
    ],
    summons: ['diver', 'diver', 'seraph'],
    bossName: 'Aethon', bossTitle: 'le Souverain Déchu',
  },
];

export const COMBAT_ROOMS_PER_BIOME = 6;

// ---------- Permanent progression (Autel des Cendres) ----------

export interface MetaUpgrade { id: string; name: string; desc: (lvl: number) => string; max: number; cost: (lvl: number) => number; icon: string }

export const META_UPGRADES: MetaUpgrade[] = [
  { id: 'vigor', name: 'Vigueur', icon: '♥', max: 5, cost: (l) => 40 + l * 40, desc: (l) => `+10 PV max par niveau (actuel : +${l * 10})` },
  { id: 'might', name: 'Puissance', icon: '⚔', max: 5, cost: (l) => 50 + l * 50, desc: (l) => `+6% de dégâts par niveau (actuel : +${l * 6}%)` },
  { id: 'swift', name: 'Célérité', icon: '»', max: 2, cost: (l) => 150 + l * 150, desc: (l) => `+1 charge de Ruée par niveau (actuel : +${l})` },
  { id: 'defy', name: 'Sursis', icon: '✚', max: 3, cost: (l) => 150 + l * 120, desc: (l) => `Revenez d’entre les morts avec 50% PV (actuel : ${l}×)` },
  { id: 'crystal', name: 'Second Orbe', icon: '●', max: 2, cost: (l) => 100 + l * 120, desc: (l) => `+1 munition de Sort par niveau (actuel : +${l})` },
  { id: 'greed', name: 'Avarice', icon: '¤', max: 3, cost: (l) => 50 + l * 60, desc: (l) => `+25% d’or gagné et +40 or de départ par niveau (actuel : +${l * 25}%)` },
  { id: 'favor', name: 'Faveur Divine', icon: '✦', max: 3, cost: (l) => 80 + l * 90, desc: (l) => `Bienfaits rares plus fréquents (niveau ${l})` },
];

export interface MetaSave {
  ash: number; up: Record<string, number>; runs: number; wins: number; best: number; totalKills: number;
  /** unlocked achievements (never reset) */
  ach: string[];
  /** boons and forge upgrades picked at least once during an adventure (never reset) */
  codex: string[];
}

const KEY = 'cendrelame.save.v1';

export function loadMeta(): MetaSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<MetaSave>;
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
      return { ash: s.ash ?? 0, up: s.up ?? {}, runs: s.runs ?? 0, wins: s.wins ?? 0, best: s.best ?? 0, totalKills: s.totalKills ?? 0, ach: list(s.ach), codex: list(s.codex) };
    }
  } catch { /* ignore corrupt save */ }
  return { ash: 0, up: {}, runs: 0, wins: 0, best: 0, totalKills: 0, ach: [], codex: [] };
}

export function saveMeta(m: MetaSave) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage unavailable */ }
}

export const metaLvl = (m: MetaSave, id: string) => m.up[id] ?? 0;
