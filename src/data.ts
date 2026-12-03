// Static game data: weapons, forge upgrades, biomes, permanent upgrades.
import { AXE, BOW, FORGE_VALUES, META, META_COST, PLAYER, ROOMS, SPEAR, SWORD } from './balance';
import { cleanCurses, type CurseRanks } from './curses';

export type WeaponId = 'sword' | 'spear' | 'bow' | 'axe';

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
    special: 'Lame tournoyante : un double de braise de votre épée tourne autour de vous, lacère tout ce qu’il touche et coupe les projectiles, pendant que vous continuez de frapper.',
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
  axe: {
    id: 'axe',
    name: 'Hache du Ressac',
    desc: 'Une hache de marin lestée de plomb noir. Lancée, elle revient toujours à la main qui l’a jetée.',
    attack: 'Lancer : la hache file, traverse les ennemis, puis revient vers vous en frappant de nouveau.',
    special: 'Fracas : un bond qui écrase le sol. Si la hache est en vol, l’Attaque puissante la rappelle aussitôt, plus vite et plus fort.',
    color: '#6fd6c0',
  },
};

export interface ForgeDef { id: string; weapon: WeaponId; name: string; desc: string }

const F = FORGE_VALUES;
const pc = (mult: number) => `${Math.round((mult - 1) * 100)}%`;
export const FORGE: ForgeDef[] = [
  { id: 'sword_edge', weapon: 'sword', name: 'Tranchant Affûté', desc: `Vos Attaques infligent <b>+${pc(F.edgeMult)}</b> de dégâts.` },
  { id: 'sword_nova', weapon: 'sword', name: 'Lame Orbitale', desc: `Votre Attaque puissante a <b>+${pc(F.novaReach / SWORD.whirlReach)}</b> de portée et inflige <b>+${pc(F.novaDmg / SWORD.whirlDmg)}</b> de dégâts (la riposte de Contre-Lame aussi).` },
  { id: 'sword_wave', weapon: 'sword', name: 'Lame Volante', desc: `Le 3e coup du combo projette une <b>onde tranchante</b> (<b>${F.waveDmg}</b> dégâts) qui traverse les ennemis.` },
  { id: 'sword_fast', weapon: 'sword', name: 'Frénésie', desc: `Vos Attaques sont <b>${pc(F.fastMult)}</b> plus rapides.` },
  { id: 'spear_edge', weapon: 'spear', name: 'Pointe Aiguisée', desc: `Vos Attaques infligent <b>+${pc(F.edgeMult)}</b> de dégâts.` },
  { id: 'spear_multi', weapon: 'spear', name: 'Rafale Furieuse', desc: `Votre Attaque puissante enchaîne <b>${F.spearMultiCount} estocs</b> au lieu de ${SPEAR.flurryCount} (Lance de Charge : la Charge se recharge <b>${Math.round((1 - F.spearMultiChargeCd) * 100)}%</b> plus vite).` },
  { id: 'spear_spin', weapon: 'spear', name: 'Tourbillon', desc: `Le coup tournoyant inflige <b>+${pc(F.spearSpinDmg / SPEAR.spin)}</b> de dégâts et a <b>+${pc(F.spearSpinReach / SPEAR.spinReach)}</b> de portée.` },
  { id: 'spear_fast', weapon: 'spear', name: 'Lance Vive', desc: `Vos Attaques sont <b>${pc(F.fastMult)}</b> plus rapides.` },
  { id: 'bow_pierce', weapon: 'bow', name: 'Flèches Perforantes', desc: 'Vos flèches <b>traversent</b> tous les ennemis.' },
  { id: 'bow_triple', weapon: 'bow', name: 'Triple Tir', desc: `Votre tir chargé décoche <b>${F.bowTripleCount} flèches</b> (celles des côtés infligent <b>${Math.round(F.bowTripleSide * 100)}%</b> des dégâts).` },
  { id: 'bow_volley', weapon: 'bow', name: 'Salve Étendue', desc: `Votre Volée décoche <b>${F.bowVolleyCount} flèches</b> et inflige <b>+${pc(F.bowVolleyDmg / BOW.volleyDmg)}</b> de dégâts.` },
  { id: 'axe_edge', weapon: 'axe', name: 'Fil du Ressac', desc: `Vos Attaques infligent <b>+${pc(F.edgeMult)}</b> de dégâts.` },
  { id: 'axe_twin', weapon: 'axe', name: 'Haches Jumelles', desc: `Vous portez <b>2 haches</b> : lancez la seconde pendant que la première vole. Chacune inflige <b>${Math.round(F.axeTwinMult * 100)}%</b> des dégâts.` },
  { id: 'axe_quake', weapon: 'axe', name: 'Fracas Sismique', desc: `Votre Fracas a <b>+${pc(F.axeQuakeR / AXE.slamR)}</b> de portée et inflige <b>+${pc(F.axeQuakeDmg / AXE.slamDmg)}</b> de dégâts.` },
  { id: 'axe_fast', weapon: 'axe', name: 'Bras Vif', desc: `Vos Attaques sont <b>${pc(F.fastMult)}</b> plus rapides (lancer et vol de la hache).` },
  { id: 'bow_quick', weapon: 'bow', name: 'Corde Tendue', desc: `Votre Attaque se charge <b>${Math.round((1 - 1 / F.bowQuickMult) * 100)}%</b> plus vite (Arc du Zéphyr : <b>${pc(BOW.rapidQuickMult)}</b> de flèches en plus).` },
];

export type EnemyKind =
  | 'shade' | 'archer' | 'brute' | 'necro' | 'skeleton' // Catacombes
  | 'charger' | 'bomber' | 'salamander' | 'golem' | 'magmalet' // Fournaise
  | 'toad' | 'jelly' | 'crab' | 'siren' | 'polyp' // Abysses
  | 'wolf' | 'wisp' | 'sentinel' | 'yeti' | 'pup' // Cimes de Givre
  | 'knight' | 'seraph' | 'diver' | 'prism' // Citadelle
  | 'pumpkin' | 'sporecap' | 'gardener' | 'thornling' // Jardins Putrides
  | 'sapper' | 'burrower' | 'foreman' | 'crossbow' // Mines Hurlantes
  | 'plaguedoc' | 'bloater' | 'witch' | 'leech' // Bourbier Pestilentiel
  | 'ranger' | 'dryad' | 'treant' | 'moth' // Bois d'Ombrelune
  | 'voidimp' | 'blob' | 'splitling' | 'astromancer' // Néant
  | 'shaman' | 'horn'; // supports (several biomes)

/** Enemies that help the others rather than attack: never more than ROOMS.maxSupports in a wave. */
export const SUPPORT_KINDS: EnemyKind[] = ['shaman', 'horn'];

export type Theme = 'crypt' | 'forge' | 'abyss' | 'frost' | 'citadel' | 'garden' | 'mine' | 'swamp' | 'grove' | 'void';

export interface BiomeDef {
  theme: Theme;
  /** circle (0 = first) where this biome can be met: each circle has two biomes, one is chosen */
  circle: number;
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
  mote: 'dust' | 'ember' | 'light' | 'bubble' | 'snow' | 'spore' | 'firefly' | 'void';
  /** torch flame colour */
  flame: string;
  /** colouring of the shared dungeon tiles (multiply), and an optional light wash (screen) */
  tint: string;
  wash?: string;
  /** shards of a broken urn */
  rubble: string;
  banner: 'wall_banner_blue' | 'wall_banner_red' | 'wall_banner_green' | 'wall_banner_yellow';
  fountain: 'red' | 'blue';
  /** scattered floor prop */
  prop?: 'skull' | 'hole';
  /** the mid-biome Champion */
  champion: EnemyKind;
  pool: { kind: EnemyKind; w: number; cost: number; minDepth: number }[];
  summons: EnemyKind[];
  bossName: string;
  bossTitle: string;
}

export const BIOMES: BiomeDef[] = [
  {
    theme: 'crypt',
    circle: 0,
    name: 'Les Catacombes Oubliées',
    subtitle: 'Premier cercle',
    floorA: '#33323f', floorB: '#3a3848', grout: '#1c1b24',
    wallTop: '#4a4658', wallFace: '#2a2733', wallDark: '#121118',
    accent: '#6f8cff', light: 'rgba(255,170,90,', ambient: 'rgba(8,6,18,',
    mote: 'dust', flame: '#ff9a3a',
    tint: '#b9b6d8', rubble: '#8a7060', banner: 'wall_banner_blue', fountain: 'blue', prop: 'skull', champion: 'brute',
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
    circle: 1,
    name: 'La Fournaise Ardente',
    subtitle: 'Deuxième cercle',
    floorA: '#3a221b', floorB: '#432820', grout: '#170908',
    wallTop: '#5e3428', wallFace: '#3a1d16', wallDark: '#150806',
    accent: '#ff6a2a', light: 'rgba(255,110,40,', ambient: 'rgba(20,4,2,',
    mote: 'ember', flame: '#ff9a3a',
    tint: '#e8987a', rubble: '#8a7060', banner: 'wall_banner_red', fountain: 'red', prop: 'hole', champion: 'golem',
    pool: [
      { kind: 'charger', w: 3, cost: 2, minDepth: 0 },
      { kind: 'bomber', w: 3, cost: 1, minDepth: 0 },
      { kind: 'salamander', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'golem', w: 1.6, cost: 3, minDepth: 2 },
      { kind: 'shaman', w: 1.2, cost: 2, minDepth: 2 },
    ],
    summons: ['magmalet', 'magmalet', 'bomber'],
    bossName: 'Vulkar', bossTitle: 'Colosse de Braise',
  },
  {
    theme: 'abyss',
    circle: 2,
    name: 'Les Abysses Englouties',
    subtitle: 'Troisième cercle',
    floorA: '#1d3a40', floorB: '#22444a', grout: '#0b191c',
    wallTop: '#2f5c60', wallFace: '#1a3538', wallDark: '#071214',
    accent: '#3affd0', light: 'rgba(80,255,210,', ambient: 'rgba(2,14,20,',
    mote: 'bubble', flame: '#5affd8',
    tint: '#7fc8c0', rubble: '#4a8078', banner: 'wall_banner_green', fountain: 'blue', champion: 'crab',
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
    circle: 3,
    name: 'Les Cimes de Givre',
    subtitle: 'Quatrième cercle',
    floorA: '#9fb6c8', floorB: '#93abbf', grout: '#62788c',
    wallTop: '#d2e2ee', wallFace: '#7891a8', wallDark: '#263445',
    accent: '#bfe8ff', light: 'rgba(190,230,255,', ambient: 'rgba(8,16,34,',
    mote: 'snow', flame: '#9fdcff',
    tint: '#d8ecff', wash: 'rgba(215,236,255,0.42)', rubble: '#b8d0e0', banner: 'wall_banner_blue', fountain: 'blue', champion: 'yeti',
    pool: [
      { kind: 'wolf', w: 4, cost: 1, minDepth: 0 },
      { kind: 'wisp', w: 2.5, cost: 1.5, minDepth: 0 },
      { kind: 'sentinel', w: 2, cost: 2, minDepth: 1 },
      { kind: 'yeti', w: 1.5, cost: 3, minDepth: 2 },
      { kind: 'horn', w: 1.4, cost: 2, minDepth: 1 },
    ],
    summons: ['pup', 'pup', 'wolf'],
    bossName: 'Hrimgar', bossTitle: 'Roi de l’Hiver Éternel',
  },
  {
    theme: 'citadel',
    circle: 4,
    name: 'La Citadelle Céleste',
    subtitle: 'Dernier cercle',
    floorA: '#d6cdb7', floorB: '#c6bca3', grout: '#8c8170',
    wallTop: '#ece4d0', wallFace: '#a39880', wallDark: '#4a4336',
    accent: '#ffd36b', light: 'rgba(255,230,160,', ambient: 'rgba(30,24,50,',
    mote: 'light', flame: '#ffe9a0',
    tint: '#fff2d8', wash: 'rgba(255,236,190,0.32)', rubble: '#c8a070', banner: 'wall_banner_yellow', fountain: 'blue', champion: 'knight',
    pool: [
      { kind: 'knight', w: 3, cost: 2.5, minDepth: 0 },
      { kind: 'seraph', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'diver', w: 3, cost: 1, minDepth: 0 },
      { kind: 'prism', w: 2, cost: 2.5, minDepth: 1 },
      { kind: 'shaman', w: 1.2, cost: 2, minDepth: 2 },
    ],
    summons: ['diver', 'diver', 'seraph'],
    bossName: 'Aethon', bossTitle: 'le Souverain Déchu',
  },
  // ---- the other side of each circle (BIOMES index 5 to 9)
  {
    theme: 'garden',
    circle: 0,
    name: 'Les Jardins Putrides',
    subtitle: 'Premier cercle',
    floorA: '#2e3a24', floorB: '#344229', grout: '#141a0f',
    wallTop: '#4a5a36', wallFace: '#28321c', wallDark: '#0e130a',
    accent: '#9ad04a', light: 'rgba(190,230,120,', ambient: 'rgba(6,14,4,',
    mote: 'spore', flame: '#c8ff6a',
    tint: '#b8d89a', rubble: '#6a7a40', banner: 'wall_banner_green', fountain: 'blue', champion: 'sporecap',
    pool: [
      { kind: 'pumpkin', w: 4, cost: 1.2, minDepth: 0 },
      { kind: 'gardener', w: 3, cost: 1.5, minDepth: 1 },
      { kind: 'thornling', w: 2, cost: 0.6, minDepth: 0 },
      { kind: 'sporecap', w: 1.8, cost: 2.5, minDepth: 2 },
    ],
    summons: ['thornling', 'thornling', 'pumpkin'],
    bossName: 'Gorgoth', bossTitle: 'Ogre des Ronces',
  },
  {
    theme: 'mine',
    circle: 1,
    name: 'Les Mines Hurlantes',
    subtitle: 'Deuxième cercle',
    floorA: '#3a3128', floorB: '#42382c', grout: '#18130e',
    wallTop: '#5a4a38', wallFace: '#33291e', wallDark: '#120d08',
    accent: '#ffb84a', light: 'rgba(255,190,100,', ambient: 'rgba(16,10,4,',
    mote: 'dust', flame: '#ffb050',
    tint: '#d8b890', rubble: '#8a7050', banner: 'wall_banner_yellow', fountain: 'red', prop: 'hole', champion: 'foreman',
    pool: [
      { kind: 'sapper', w: 3, cost: 1.2, minDepth: 0 },
      { kind: 'crossbow', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'burrower', w: 2.5, cost: 1.5, minDepth: 1 },
      { kind: 'foreman', w: 1.6, cost: 3, minDepth: 2 },
      { kind: 'horn', w: 1.2, cost: 2, minDepth: 2 },
    ],
    summons: ['burrower', 'sapper', 'burrower'],
    bossName: 'Gromm', bossTitle: 'le Foreur des Profondeurs',
  },
  {
    theme: 'swamp',
    circle: 2,
    name: 'Le Bourbier Pestilentiel',
    subtitle: 'Troisième cercle',
    floorA: '#2a3226', floorB: '#2f3a2a', grout: '#10140c',
    wallTop: '#46503a', wallFace: '#262e1e', wallDark: '#0b0f08',
    accent: '#c27aff', light: 'rgba(180,255,120,', ambient: 'rgba(10,6,16,',
    mote: 'spore', flame: '#b0ff6a',
    tint: '#a8c890', rubble: '#5a6a40', banner: 'wall_banner_green', fountain: 'blue', champion: 'bloater',
    pool: [
      { kind: 'plaguedoc', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'witch', w: 2.5, cost: 2, minDepth: 0 },
      { kind: 'leech', w: 2, cost: 0.8, minDepth: 0 },
      { kind: 'bloater', w: 2, cost: 2.5, minDepth: 1 },
      { kind: 'shaman', w: 1.2, cost: 2, minDepth: 2 },
    ],
    summons: ['leech', 'leech', 'plaguedoc'],
    bossName: 'Malvoisin', bossTitle: 'Médecin de la Peste',
  },
  {
    theme: 'grove',
    circle: 3,
    name: 'Les Bois d’Ombrelune',
    subtitle: 'Quatrième cercle',
    floorA: '#1f2a2c', floorB: '#243134', grout: '#0b1214',
    wallTop: '#34484a', wallFace: '#1c2a2c', wallDark: '#070d0f',
    accent: '#9ab8ff', light: 'rgba(170,200,255,', ambient: 'rgba(4,8,20,',
    mote: 'firefly', flame: '#c8e0ff',
    tint: '#a0b8c8', rubble: '#4a6050', banner: 'wall_banner_blue', fountain: 'blue', champion: 'treant',
    pool: [
      { kind: 'ranger', w: 3, cost: 1.5, minDepth: 0 },
      { kind: 'dryad', w: 2.5, cost: 2, minDepth: 0 },
      { kind: 'moth', w: 3, cost: 1, minDepth: 0 },
      { kind: 'treant', w: 1.6, cost: 3, minDepth: 2 },
      { kind: 'horn', w: 1.2, cost: 2, minDepth: 1 },
    ],
    summons: ['moth', 'moth', 'ranger'],
    bossName: 'Lunelle', bossTitle: 'Reine des Bois',
  },
  {
    theme: 'void',
    circle: 4,
    name: 'Le Néant Murmurant',
    subtitle: 'Dernier cercle',
    floorA: '#221a30', floorB: '#281f38', grout: '#0c0814',
    wallTop: '#3c2e54', wallFace: '#22183a', wallDark: '#08050f',
    accent: '#b47aff', light: 'rgba(200,150,255,', ambient: 'rgba(10,4,24,',
    mote: 'void', flame: '#c890ff',
    tint: '#b8a0e0', rubble: '#5a4080', banner: 'wall_banner_blue', fountain: 'blue', champion: 'blob',
    pool: [
      { kind: 'voidimp', w: 3, cost: 1.2, minDepth: 0 },
      { kind: 'astromancer', w: 3, cost: 1.8, minDepth: 0 },
      { kind: 'blob', w: 2.2, cost: 2.5, minDepth: 1 },
      { kind: 'shaman', w: 1.2, cost: 2, minDepth: 2 },
    ],
    summons: ['splitling', 'splitling', 'voidimp'],
    bossName: 'Nyxar', bossTitle: 'l’Œil du Néant',
  },
];

/** Number of circles of an adventure (each has two biomes). */
export const CIRCLES = Math.max(...BIOMES.map((b) => b.circle)) + 1;
/** The biomes of a circle (in the mode sans fin, circles past the last wrap around). */
export const biomesOfCircle = (c: number) => BIOMES.map((b, i) => ({ b, i })).filter(({ b }) => b.circle === c % CIRCLES).map(({ i }) => i);

export const COMBAT_ROOMS_PER_BIOME = ROOMS.combatPerBiome;

// ---------- Permanent progression (Autel des Cendres) ----------

export interface MetaUpgrade { id: string; name: string; desc: (lvl: number) => string; max: number; cost: (lvl: number) => number; icon: string }

/** Levels and prices of an altar upgrade, from META_COST. */
const prices = (id: keyof typeof META_COST) => ({ max: META_COST[id].length, cost: (l: number) => META_COST[id][Math.min(l, META_COST[id].length - 1)] });

export const META_UPGRADES: MetaUpgrade[] = [
  { id: 'vigor', name: 'Vigueur', icon: '♥', ...prices('vigor'), desc: (l) => `+${META.vigorHp} PV max par niveau (actuel : +${l * META.vigorHp})` },
  { id: 'might', name: 'Puissance', icon: '⚔', ...prices('might'), desc: (l) => `+${Math.round(META.mightDmg * 100)}% de dégâts par niveau (actuel : +${Math.round(l * META.mightDmg * 100)}%)` },
  { id: 'swift', name: 'Célérité', icon: '»', ...prices('swift'), desc: (l) => `+1 charge de Ruée par niveau (actuel : +${l})` },
  { id: 'defy', name: 'Sursis', icon: '✚', ...prices('defy'), desc: (l) => `Revenez d’entre les morts avec ${Math.round(PLAYER.reviveHp * 100)}% PV (actuel : ${l}×)` },
  { id: 'crystal', name: 'Second Orbe', icon: '●', ...prices('crystal'), desc: (l) => `+1 munition de Sort par niveau (actuel : +${l})` },
  { id: 'greed', name: 'Avarice', icon: '¤', ...prices('greed'), desc: (l) => `+${Math.round(META.greedGold * 100)}% d’or gagné et +${META.greedStart} or de départ par niveau (actuel : +${Math.round(l * META.greedGold * 100)}%)` },
  { id: 'stride', name: 'Foulée', icon: '➶', ...prices('stride'), desc: (l) => `+${Math.round(META.strideSpeed * 100)}% de vitesse de déplacement par niveau (actuel : +${Math.round(l * META.strideSpeed * 100)}%)` },
  { id: 'keen', name: 'Œil Aiguisé', icon: '◎', ...prices('keen'), desc: (l) => `+${Math.round(META.keenCrit * 100)}% de chances de coup critique par niveau (actuel : +${Math.round(l * META.keenCrit * 100)}%)` },
  { id: 'favor', name: 'Faveur Divine', icon: '✦', ...prices('favor'), desc: (l) => `Bienfaits rares plus fréquents (niveau ${l})` },
  { id: 'reroll', name: 'Fil du Destin', icon: '↻', ...prices('reroll'), desc: (l) => `+${META.rerollsPerLevel} relance par aventure et par niveau : remplace une offre de bienfaits (ou de Fruit d’Éther) par une nouvelle (actuel : ${l * META.rerollsPerLevel})` },
];

/** One finished Défi du jour. */
export interface DailyResult { score: number; depth: number; time: number; win: boolean; kills: number }

/** One finished adventure, for the history screen (newest first, HISTORY_MAX kept). */
export interface RunRecord {
  /** ISO date-time of the end */
  date: string;
  win: boolean;
  weapon: WeaponId;
  style: string;
  heat: number;
  /** Défi du jour date, or null */
  daily: string | null;
  depth: number;
  /** last biome (BIOMES index) */
  biome: number;
  /** circle reached (0-based), and whether the mode sans fin was on */
  circle?: number;
  endless?: boolean;
  kills: number;
  time: number;
  ash: number;
  cause?: string;
  boons: { id: string; level: number; rarity: number }[];
  forge: string[];
  bosses: { name: string; time: number }[];
  /** top damage sources */
  dealt: [string, number][];
  totalDealt: number;
  totalTaken: number;
}
export const HISTORY_MAX = 20;

/** What the characters remember: encounter counters and the lines already said. */
export interface TalkMemory {
  /** `met:<key>`, `kill:<boss>`, `death:<boss>` */
  counts: Record<string, number>;
  seen: string[];
}

export interface MetaSave {
  ash: number; up: Record<string, number>; runs: number; wins: number; best: number; totalKills: number;
  /** unlocked achievements (never reset) */
  ach: string[];
  /** boons and forge upgrades picked at least once during an adventure (never reset) */
  codex: string[];
  /** weapon styles bought with ash */
  styles: string[];
  /** last style picked per weapon, and the last curses chosen (prep screen) */
  lastStyle: Record<string, string>;
  curses: CurseRanks;
  /** highest Fardeau of a successful escape */
  bestHeat: number;
  /** Défi du jour: best results per date (YYYY-MM-DD), newest kept */
  daily: Record<string, DailyResult[]>;
  /** last adventures, newest first */
  history: RunRecord[];
  talk: TalkMemory;
  /** mode survie: best time (s) and best level */
  survivorBest: number;
  survivorLevel: number;
}

const KEY = 'cendrelame.save.v1';

/**
 * Format of the save. Raise it when a stored field changes meaning (an id renamed, a value
 * rescaled…) and add the step that converts the old saves to MIGRATIONS. A field that is only
 * added needs nothing: parseMeta fills in what is missing.
 */
export const SAVE_VERSION = 1;
type RawSave = Record<string, unknown>;
/** MIGRATIONS[i] turns a save of version i into version i + 1. */
const MIGRATIONS: ((s: RawSave) => RawSave)[] = [
  // 0 → 1: saves written before the version number existed; same fields
  (s) => s,
];

/** Brings an old save up to SAVE_VERSION. A save from a newer version of the game is read as is. */
export function migrateSave(s: RawSave): RawSave {
  let v = typeof s.v === 'number' && Number.isInteger(s.v) && s.v >= 0 ? s.v : 0;
  while (v < SAVE_VERSION) s = { ...MIGRATIONS[v++](s), v };
  return s;
}

export function newMeta(): MetaSave {
  return { ash: 0, up: {}, runs: 0, wins: 0, best: 0, totalKills: 0, ach: [], codex: [], styles: [], lastStyle: {}, curses: {}, bestHeat: 0, daily: {}, history: [], talk: { counts: {}, seen: [] }, survivorBest: 0, survivorLevel: 0 };
}

/** A save as stored (JSON text), migrated and checked field by field; a fresh one if unreadable. */
export function parseMeta(raw: string | null): MetaSave {
  if (!raw) return newMeta();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return newMeta();
    const s = migrateSave(parsed as RawSave) as Partial<MetaSave>;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, never> : {});
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return capLevels({
      ash: num(s.ash), up: obj(s.up), runs: num(s.runs), wins: num(s.wins), best: num(s.best), totalKills: num(s.totalKills), ach: list(s.ach), codex: list(s.codex),
      styles: list(s.styles), lastStyle: obj(s.lastStyle), curses: cleanCurses(s.curses), bestHeat: num(s.bestHeat), daily: obj(s.daily),
      history: Array.isArray(s.history) ? s.history.filter((r) => r && typeof r === 'object' && typeof r.date === 'string').slice(0, HISTORY_MAX) : [],
      talk: { counts: obj(s.talk?.counts), seen: list(s.talk?.seen) },
      survivorBest: num(s.survivorBest), survivorLevel: num(s.survivorLevel),
    });
  } catch {
    return newMeta(); // corrupt save
  }
}

/** Levels above an upgrade's max (after its number of levels was lowered) are refunded at its last price. */
function capLevels(m: MetaSave): MetaSave {
  for (const u of META_UPGRADES) {
    const l = m.up[u.id] ?? 0;
    if (l > u.max) {
      m.ash += (l - u.max) * u.cost(u.max - 1);
      m.up[u.id] = u.max;
    }
  }
  return m;
}

export function loadMeta(): MetaSave {
  try {
    return parseMeta(localStorage.getItem(KEY));
  } catch {
    return newMeta(); // storage unavailable
  }
}

export function saveMeta(m: MetaSave) {
  try { localStorage.setItem(KEY, JSON.stringify({ v: SAVE_VERSION, ...m })); } catch { /* storage unavailable */ }
}

export const metaLvl = (m: MetaSave, id: string) => m.up[id] ?? 0;
