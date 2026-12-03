// Every tunable number of the game lives here. The game code AND the in-game wiki (wiki.ts)
// read them from this file: change a value here and the wiki shows the new one.
// When you add a mechanic, put its numbers here and describe it in wiki.ts.

// ---------------------------------------------------------------- player
export const PLAYER = {
  baseHp: 60,
  radius: 17,
  /** walking speed, px/s */
  speed: 300,
  critBase: 0.03,
  critMult: 2.5,
  /** invulnerability after taking a hit, s */
  hurtInvuln: 0.75,
  /** damage taken can never drop below this share (Peau de Givre, styles…) */
  dmgTakenFloor: 0.4,
  dash: {
    speed: 1150,
    duration: 0.16,
    /** time to get one charge back */
    regen: 0.42,
    invuln: 0.2,
    /** an attack within this delay after a dash becomes a Frappe éclair */
    strikeWindow: 0.16,
  },
  /** Sursis: share of max HP you come back with, and the invulnerability that follows */
  reviveHp: 0.5,
  reviveInvuln: 2.2,
} as const;

/** The Sort (magic orb): thrown, then picked back up. */
export const CAST = {
  dmg: 40,
  speed: 950,
  /** explosion radius when a Sort boon is held */
  radius: 120,
} as const;

// ---------------------------------------------------------------- weapons
export const SWORD = {
  /** combo of 3 swings */
  combo: [24, 27, 46],
  reach: [120, 120, 140],
  duration: [0.27, 0.27, 0.42],
  /** special: the blade orbits the player */
  whirlDuration: 1.25,
  /** revolutions per second */
  whirlTurns: 2.4,
  whirlDmg: 16,
  whirlReach: 125,
  whirlCooldown: 2,
  dashStrike: 40,
} as const;

export const SPEAR = {
  thrust: 23,
  thrustReach: 200,
  /** third hit of the combo */
  spin: 42,
  spinReach: 150,
  /** special: a flurry of thrusts, the last one is heavy */
  flurry: 12,
  flurryLast: 26,
  flurryCount: 5,
  flurryGap: 0.075,
  flurryCooldown: 0.85,
  dashStrike: 40,
} as const;

export const BOW = {
  /** damage of a charged shot: min → max over chargeTime */
  minDmg: 10,
  maxDmg: 40,
  chargeTime: 0.5,
  /** a Tir parfait: released between chargeTime and perfectEnd */
  perfectEnd: 0.66,
  perfectMult: 1.6,
  /** special: a fan of arrows */
  volleyDmg: 10,
  volleyCount: 5,
  volleyCooldown: 0.55,
} as const;

/** Numbers of the forge upgrades (Marteau de la Forge). */
export const FORGE_VALUES = {
  edgeMult: 1.35,
  fastMult: 1.3,
  novaReach: 175,
  novaDmg: 24,
  waveDmg: 30,
  spearMultiCount: 8,
  spearSpinDmg: 84,
  spearSpinReach: 210,
  bowQuickMult: 1.8,
  bowVolleyCount: 9,
  bowVolleyDmg: 13,
  bowTripleCount: 3,
  /** Triple Tir: the side arrows hit for this share */
  bowTripleSide: 0.5,
} as const;

// ---------------------------------------------------------------- elements (boon effects)
export const BURN = { duration: 3, tick: 0.5, maxStacks: 3 } as const;
export const ICE = {
  /** Gel stacks needed for an Éclat */
  stacks: 6,
  duration: 3,
  /** share of speed removed from everything a chilled enemy does */
  slow: 0.3,
  shatterDmg: 30,
  shatterRadius: 120,
  /** Gel stacks added by Blizzard (Rafale impacts) and Supraconduction (chain lightning) */
  blizzardStacks: 2,
  supraStacks: 1,
} as const;
export const CHAIN = { bounces: 3, range: 280 } as const;
/** Radius of the Ruée boon blasts; Rafale dash knockback. */
export const DASH_BLAST = { radius: 135, windKnock: 650 } as const;
/** Orage Errant (Fulgur passive). */
export const STORM = { interval: 2.5, range: 520 } as const;
/** Œil du Cyclone (Zéphyra passive): window after a dash. */
export const CYCLONE_WINDOW = 1;
/** Faucheuse (Umbra passive): HP threshold. */
export const REAPER_THRESHOLD = 0.3;
/** Combustion (Ignis passive): blast radius. */
export const COMBUSTION_RADIUS = 100;
/** Alliances: radius of Tempête de Feu. */
export const FIRESTORM_RADIUS = 90;

// ---------------------------------------------------------------- enemies
export const MOBS = {
  /** every enemy: base HP multiplier */
  baseHp: 1.1,
  /** ordinary rooms (not boss summons): extra HP and damage */
  roomHp: 1.21,
  roomDmg: 1.18,
  /** HP growth per room crossed */
  hpPerRoom: 0.04,
  /** contact damage of a bomber explosion: base + per biome */
  bomberDmg: 16,
  bomberDmgPerBiome: 4,
  bomberRadius: 100,
  bomberDmgToEnemies: 30,
  /** Chevalier: share of the damage that gets through his shield from the front */
  knightBlock: 0.15,
} as const;

export const ELITE = {
  hp: 1.8,
  /** armour = this share of their HP */
  armor: 0.6,
  speed: 1.1,
  /** no elite (nor Salle d'élite, nor Légion d'Élite) before this biome (0 = Catacombes) */
  fromBiome: 1,
  /** chance of an elite from then on: base + perBiome × biome */
  chanceBase: 0.07,
  chancePerBiome: 0.035,
  /** ash dropped (half of it, like every enemy) */
  ash: 5,
} as const;

/** Elite variants: each elite gets one. */
export const AFFIX = {
  ardentInterval: 0.7,
  ardentRadius: 26,
  ardentLife: 2.5,
  ardentDmg: 6,
  /** ardent pools: +this share of damage per biome */
  ardentPerBiome: 0.25,
  swiftMult: 1.35,
  volatileCount: 10,
  volatileDmg: 8,
  volatileDmgPerBiome: 2,
  /** Régénérant: armour comes back after this long without being hit, at this share per second */
  wardDelay: 3,
  wardRegen: 0.2,
} as const;

/** Champion: a mid-biome mini-boss. */
export const CHAMPION = {
  /** combat room of each biome holding the champion */
  room: 3,
  /** HP on top of the elite bonus */
  hp: 4,
  scale: 1.35,
  heavy: 0.9,
  gold: 25,
  goldPerBiome: 10,
  ash: 8,
} as const;

export const BOSS = {
  /** HP of the five guardians, in order */
  hp: [5175, 8280, 11500, 14000, 17500],
  /** damage multiplier of the guardians' own attacks */
  dmg: 1.75,
  /** resistance to boon elements (procs and % bonuses) */
  elemResist: 0.1,
  /** phase 2 starts under this share of HP */
  phase2: 0.5,
  /** timings in phase 2 */
  phase2Speed: 0.78,
  /** heal when a guardian falls (share of max HP) */
  victoryHeal: 0.3,
  /** ash dropped by a guardian: base + per biome */
  ash: 20,
  ashPerBiome: 15,
} as const;

// ---------------------------------------------------------------- run, rewards and resources
export const RUN = {
  /** every gold / ash gain is scaled by this */
  resourceMult: 0.8,
  /** health potions dropped by kills and urns, relative to the base rates */
  healDropMult: 0.8,
  healDropKill: 0.045,
  healDropMinion: 0.015,
  healDropUrn: 0.06,
  potionHeal: 10,
  /** antechamber fountain: share of max HP */
  fountainHeal: 0.35,
  maxHpGain: 25,
  goldRewardMin: 45,
  goldRewardMax: 75,
  goldRewardPerRoom: 2,
  ashRewardBase: 6,
  ashRewardPerRoom: 1,
  /** a god with nothing left to offer gives gold instead */
  noBoonGold: 60,
  trapDmg: 8,
  trapDmgPerBiome: 2.5,
  trapDmgToEnemies: 45,
} as const;

export const SHOP = {
  potion: 30,
  potionHeal: 0.35,
  boon: 110,
  heart: 75,
  fruit: 95,
} as const;

/** Special rooms reached through doors. */
export const TRIAL = {
  /** survive this long */
  duration: 30,
  /** a new wave every… while fewer than maxAlive enemies stand */
  waveEvery: 6,
  maxAlive: 8,
  /** budget of the extra waves: base + per room of the biome + per biome */
  waveBase: 3,
  wavePerRoom: 0.6,
  wavePerBiome: 1.2,
  /** reward: a boon of at least this rarity (0 Commun … 3 Héroïque), plus gold */
  minRarity: 1,
  gold: 40,
} as const;
export const ELITE_ROOM = { eliteChance: 0.6, minRarity: 2 } as const;

/** Autel du Pacte (event room): the trades on offer. */
export const PACT = {
  bloodMaxHp: 20,
  bloodMinRarity: 2,
  goldForLevel: 80,
  fleshHpShare: 0.3,
  fleshGold: 90,
  ashMaxHp: 15,
  ashGain: 25,
  healCost: 60,
  healShare: 0.6,
} as const;

/** Défi du jour: score. */
export const DAILY = {
  perRoom: 100,
  perKill: 2,
  perGuardian: 500,
  win: 2000,
  /** win bonus: + (timeRef − time in s), never below 0 */
  timeRef: 1800,
  /** total Fardeau of the day's curses */
  heat: 4,
} as const;

// ---------------------------------------------------------------- altar (permanent upgrades)
export const META = {
  /** Vigueur: max HP per level */
  vigorHp: 10,
  /** Puissance: damage per level, and the extra HP guardians get per level (to compensate) */
  mightDmg: 0.06,
  mightBossHp: 0.03,
  /** Avarice: gold gained per level, and starting gold per level */
  greedGold: 0.25,
  greedStart: 40,
  /** Sursis: lives (see PLAYER.reviveHp) */
} as const;

// ---------------------------------------------------------------- boon rarity
/** Chance of each rarity on an offer: base + per level of Faveur Divine (the rest is Commun). */
export const RARITY_CHANCE = {
  heroic: { base: 0.02, perFavor: 0.015 },
  epic: { base: 0.09, perFavor: 0.03 },
  rare: { base: 0.28, perFavor: 0.05 },
} as const;

// ---------------------------------------------------------------- room flow
export const ROOMS = {
  /** combat rooms per biome before the Antichambre and the guardian */
  combatPerBiome: 6,
  /** number of doors after a room: [count, weight] */
  doorCount: [[1, 12], [2, 55], [3, 33]] as [number, number][],
  /** weight of each door reward (when allowed, see wiki) */
  doorWeight: { boon: 50, maxhp: 9, gold: 11, ash: 10, forge: 9, fruit: 8, shop: 10, trial: 7, elite: 6, event: 7 },
  /** enemy budget of a wave: base + per room + per biome, ±spread, + per extra wave */
  waveBase: 3,
  wavePerRoom: 0.9,
  wavePerBiome: 1.7,
  waveSpread: 0.15,
  wavePerIndex: 0.6,
  waveMaxEnemies: 12,
  /** an elite costs this many times its budget */
  eliteCost: 2,
} as const;

// ---------------------------------------------------------------- enemy attacks
/** One enemy attack: its name in the wiki, base damage and damage added per biome (0 = Catacombes). */
export interface MobAttack { name: string; dmg: number; perBiome: number }
const atk = (name: string, dmg: number, perBiome = 0): MobAttack => ({ name, dmg, perBiome });
/** Damage of an attack for an enemy of this biome (before MOBS.roomDmg and the curses). */
export const mobDmg = (a: MobAttack, tier: number) => a.dmg + a.perBiome * tier;

/** Every enemy attack. Ground pools hurt on contact (then the usual invulnerability). */
export const MOB_ATK = {
  shade: { lunge: atk('Bond', 8, 2) },
  archer: { arrow: atk('Flèche', 8) },
  skeleton: { slash: atk('Taillade', 6, 2) },
  necro: { skull: atk('Crâne guidé', 8, 2) },
  brute: { slam: atk('Frappe au sol', 16) },
  charger: { charge: atk('Charge', 14, 3) },
  salamander: { spit: atk('Crachat de feu', 10, 2), pool: atk('Flaque de feu', 5) },
  golem: { slam: atk('Coup de poing', 16, 3), pool: atk('Lave (coup et mort)', 6) },
  magmalet: { lunge: atk('Bond', 6, 2) },
  knight: { charge: atk('Charge au bouclier', 12, 2) },
  seraph: { orbs: atk('Orbes guidés (×3)', 9, 2) },
  diver: { dive: atk('Plongeon', 8, 2) },
  prism: { ring: atk('Anneau (×14)', 8, 2), spin: atk('Spirale', 8, 2) },
  toad: { leap: atk('Saut', 13, 3), pool: atk('Flaque de poison', 6) },
  jelly: { pulse: atk('Pulsation', 10, 2), bubbles: atk('Bulles (×8)', 9, 2) },
  crab: { pinch: atk('Pince', 15, 3) },
  siren: { song: atk('Chant (×7 bulles)', 8, 2) },
  polyp: { bite: atk('Morsure', 5, 2) },
  wolf: { pounce: atk('Bond', 12, 3), pupPounce: atk('Bond (louveteau)', 6, 3) },
  wisp: { shard: atk('Éclat', 10, 2), splinters: atk('Éclats secondaires (×5)', 7, 2) },
  sentinel: { beams: atk('Rayons (×3)', 13, 2) },
  yeti: { slam: atk('Frappe de givre', 18, 3), boulder: atk('Bloc de glace', 14, 3), frost: atk('Plaque de givre', 5) },
} as const;

/** Every guardian attack (before BOSS.dmg and the curses). Index = biome. */
export const BOSS_ATK = [
  // Morthra
  {
    reap: atk('Fauchage', 14), blinkSlash: atk('Fauchage après le Pas de l’ombre', 12), souls: atk('Âmes guidées', 11),
    graves: atk('Tombes', 12), nova: atk('Nova d’âmes (anneaux)', 10), novaSkull: atk('Nova d’âmes (crâne)', 11),
  },
  // Vulkar
  {
    leap: atk('Bond (impact)', 22), leapFire: atk('Bond (gerbe de feu)', 10), leapPool: atk('Bond (lave)', 6),
    meteors: atk('Météores', 14), meteorPool: atk('Météores (lave)', 5), wave: atk('Vague de lave', 12),
    breath: atk('Souffle ardent', 9), quake: atk('Séisme (fissures)', 14),
  },
  // Nérëa
  {
    tide: atk('Marée', 12), whirlPool: atk('Tourbillon (zone)', 8), whirlArms: atk('Tourbillon (bras)', 10),
    tentacles: atk('Tentacules', 14), bubble: atk('Grande bulle', 14), bubbleBurst: atk('Grande bulle (éclats)', 9),
    dive: atk('Plongée (impact)', 18), diveRing: atk('Plongée (anneaux)', 10),
  },
  // Hrimgar
  {
    icicles: atk('Stalactites', 13), breath: atk('Souffle glacial', 10), prisonWalls: atk('Prison (murs)', 14),
    prisonCenter: atk('Prison (centre)', 17), prisonRing: atk('Prison (éclats)', 9), spikes: atk('Pics de glace', 13),
    avalanche: atk('Avalanche (bloc)', 18), avalancheBurst: atk('Avalanche (éclats)', 9),
  },
  // Aethon
  {
    blades: atk('Lames suspendues', 12), beams: atk('Rayons', 15), judgment: atk('Jugement (damier)', 16),
    dash: atk('Charge éclair', 16), halo: atk('Halo (spirale)', 12),
  },
] as const;
