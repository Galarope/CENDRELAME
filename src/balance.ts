// Every tunable number of the game lives here. The game code AND the in-game wiki (wiki.ts)
// read them from this file: change a value here and the wiki shows the new one.
// When you add a mechanic, put its numbers here and describe it in wiki.ts.
import type { EnemyKind } from './data';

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
  /** how fast you reach your walking speed (higher = snappier) */
  accel: 18,
  /** share of the walking speed kept while… */
  moveWhile: { attack: 0.3, spin: 0.15, flurry: 0.2, cast: 0.8, whirl: 0.8, charging: 0.55 },
  /** after a combo hit, the next Attaque continues the combo within this delay */
  comboWindow: 0.32,
  /** an input during an attack is kept for afterwards once this share of the way to the hit */
  queueAfter: 0.5,
  /** attacks step you forward at this speed (px/s) for a short time (see each weapon) */
  lungeSpeed: 420,
  /** how long a melee hitbox stays active */
  hitboxLife: 0.07,
  dash: {
    speed: 1150,
    duration: 0.16,
    /** time to get one charge back */
    regen: 0.42,
    invuln: 0.2,
    /** an attack within this delay after a dash becomes a Frappe éclair */
    strikeWindow: 0.16,
    /** length of the Frappe éclair (not sped up by attack speed), its hit, reach, width, push and lunge */
    strikeDuration: 0.3,
    strikeHitAt: 0.04,
    strikeReach: 160,
    strikeWidth: 30,
    strikeKnock: 260,
    strikeLunge: 0.1,
    /** speed kept when a dash ends */
    exitSpeed: 0.15,
  },
  /** Sursis: share of max HP you come back with, and the invulnerability that follows */
  reviveHp: 0.5,
  reviveInvuln: 2.2,
  /** a revive blows away the enemies within reviveRadius (knockback) and clears the bullets */
  reviveRadius: 300,
  reviveKnock: 600,
  /** gamepad: the aim snaps to the nearest enemy within this range when this close in angle (rad) */
  aimAssistRange: 420,
  aimAssistAngle: 0.35,
} as const;

/** The Sort (magic orb): thrown, then picked back up. */
export const CAST = {
  dmg: 40,
  speed: 950,
  /** explosion radius when a Sort boon is held */
  radius: 120,
  /** throwing pose */
  duration: 0.18,
  /** projectile size and flight time (range = speed × life), knockback */
  r: 10,
  life: 0.5,
  knock: 220,
} as const;

// ---------------------------------------------------------------- weapons
export const SWORD = {
  /** combo of 3 swings */
  combo: [24, 27, 46],
  reach: [120, 120, 140],
  duration: [0.27, 0.27, 0.42],
  /** moment of the hit in each swing, half-angle of its arc (rad), push and forward lunge */
  hitAt: [0.07, 0.07, 0.15],
  arc: [1.2, 1.2, 1.7],
  knock: [160, 160, 480],
  lunge: [0.06, 0.06, 0.09],
  /** special: an ember double of the blade orbits the player on its own (you keep attacking) */
  whirlDuration: 1.25,
  /** revolutions per second */
  whirlTurns: 2.4,
  whirlDmg: 20,
  whirlReach: 125,
  /** extra angle covered by the orbiting blade each frame (rad), and its push */
  whirlWidth: 0.12,
  whirlKnock: 150,
  /** the blade also cuts bullets: the recharge bounds how much of the time it shields you */
  whirlCooldown: 2.5,
  dashStrike: 40,
  /**
   * Contre-Lame (style): the Attaque puissante becomes a parry. A blow that lands within parryWindow
   * deals nothing and triggers a riposte (an arc towards the attacker); the stance ends parryRecover later.
   * Recharge parryCooldown, or parrySuccessCd after a success, which also gives parryInvuln.
   * Pools and traps cannot be parried.
   */
  parryWindow: 0.3,
  parryRecover: 0.15,
  parryCooldown: 1.1,
  parrySuccessCd: 0.25,
  parryInvuln: 0.45,
  riposteDmg: 110,
  riposteReach: 160,
  riposteArc: 1.5,
  riposteKnock: 420,
  /** the DPS model (npm run dps) assumes one parried blow every this many seconds */
  parryModelEvery: 2.5,
} as const;

export const SPEAR = {
  thrust: 23,
  thrustReach: 200,
  thrustDuration: 0.21,
  thrustHitAt: 0.06,
  thrustWidth: 24,
  thrustKnock: 120,
  thrustLunge: 0.04,
  /** third hit of the combo */
  spin: 42,
  spinReach: 150,
  spinDuration: 0.46,
  spinHitAt: 0.2,
  spinKnock: 380,
  /** special: a flurry of thrusts, the last one is heavy */
  flurry: 12,
  flurryLast: 26,
  flurryCount: 5,
  flurryGap: 0.075,
  /** flurry length = flurryLead + (thrusts − 1) × flurryGap + flurryTail */
  flurryLead: 0.05,
  flurryTail: 0.14,
  /** each thrust of the flurry: [ordinary, last] reach, half-width, push and lunge */
  flurryReach: [195, 215],
  flurryWidth: [26, 32],
  flurryKnock: [40, 300],
  flurryLunge: [0.02, 0.06],
  /** how long each thrust of the flurry can hit */
  flurryHitLife: 0.06,
  flurryCooldown: 0.85,
  dashStrike: 40,
  /**
   * Lance de Charge (style): the Attaque puissante becomes a charge: you rush chargeDist in chargeTime,
   * hitting everything on your way (chargeDmg, half-width chargeWidth), then a final thrust
   * (chargeEndDmg, reach chargeEndReach) chargeEnd later.
   */
  chargeDist: 300,
  chargeTime: 0.26,
  chargeWidth: 34,
  chargeDmg: 45,
  chargeKnock: 260,
  chargeEnd: 0.16,
  chargeEndDmg: 40,
  chargeEndReach: 170,
  chargeCooldown: 1.4,
} as const;

export const BOW = {
  /** damage of a charged shot: min → max over chargeTime */
  minDmg: 10,
  maxDmg: 40,
  chargeTime: 0.5,
  /** a Tir parfait: released between chargeTime and perfectEnd */
  perfectEnd: 0.66,
  perfectMult: 1.6,
  /** recovery after a release, and the step back it gives */
  shootDuration: 0.16,
  recoil: 0.03,
  /** arrow speed: from a quick release to a full charge */
  arrowSpeed: [1300, 1800],
  /** collision radius of an arrow */
  arrowRadius: 9,
  /** special: a fan of arrows */
  volleyDmg: 10,
  volleyCount: 5,
  volleyCooldown: 0.55,
  volleyDuration: 0.36,
  volleyHitAt: 0.1,
  volleyArrowSpeed: 1250,
  /** half-angle of the fan (rad); each extra arrow of a style widens it by this share */
  volleySpread: 0.38,
  volleySpreadPerExtra: 0.06,
  /** an arrow flies this long, and pushes this hard */
  arrowLife: 1.1,
  arrowKnock: 90,
  /** Arc du Zéphyr (style): no charge, no Tir parfait; holding Attaque shoots rapidDmg every rapidEvery (± rapidJitter rad) */
  rapidEvery: 0.14,
  rapidDmg: 15,
  rapidJitter: 0.06,
  /** Corde Tendue on the Arc du Zéphyr: arrows come this many times faster (instead of the charge speed-up) */
  rapidQuickMult: 1.35,
} as const;

/** Hache du Ressac: thrown, it comes back. Speeds in px/s. */
export const AXE = {
  /** Attaque: the axe flies out to range, then back to you, hitting each enemy once on each way:
   *  throwDmg on the way out, × returnMult on the way back */
  throwDmg: 27,
  returnMult: 0.5,
  range: 300,
  speed: 1300,
  r: 16,
  knock: 140,
  /** throwing pose, and the moment the axe leaves the hand */
  throwDuration: 0.18,
  throwHitAt: 0.06,
  /** the axe is caught back within this distance */
  catchR: 34,
  /** Attaque puissante with the axe in hand: Fracas, a leap of slamLeap px that lands after slamTime */
  slamDmg: 90,
  slamR: 135,
  slamLeap: 160,
  slamTime: 0.32,
  slamRecover: 0.18,
  slamKnock: 420,
  slamCooldown: 2.2,
  /** with the axe in flight, the Attaque puissante recalls it instead: it comes back at recallSpeed, its way back hits for throwDmg × recallMult (same recharge) */
  recallSpeed: 2200,
  recallMult: 1.5,
  dashStrike: 40,
  /** Hache Ricochet (style): on its way out, it bounces to the nearest enemy within bounceRange, up to bounces times */
  bounces: 3,
  bounceRange: 260,
} as const;

/** Numbers of the forge upgrades (Marteau de la Forge). */
export const FORGE_VALUES = {
  edgeMult: 1.35,
  fastMult: 1.3,
  novaReach: 175,
  novaDmg: 30,
  waveDmg: 30,
  spearMultiCount: 8,
  spearSpinDmg: 84,
  spearSpinReach: 210,
  bowQuickMult: 1.8,
  bowVolleyCount: 9,
  bowVolleyDmg: 13,
  /** Salve Étendue: half-angle of the fan (rad) */
  bowVolleySpread: 0.55,
  bowTripleCount: 3,
  /** Triple Tir: angle between two arrows (rad) */
  bowTripleSpread: 0.13,
  /** Triple Tir: the side arrows hit for this share */
  bowTripleSide: 0.5,
  /** Lame Volante: the wave's speed, radius, flight time and push */
  waveSpeed: 900,
  waveR: 34,
  waveLife: 0.45,
  waveKnock: 160,
  /** Fracas Sismique: radius and damage of the Fracas */
  axeQuakeR: 190,
  axeQuakeDmg: 120,
  /** Haches Jumelles: two axes, each dealing this share */
  axeTwinMult: 0.6,
  /** Rafale Furieuse on the Lance de Charge: the Charge's recharge × this */
  spearMultiChargeCd: 0.65,
} as const;

/** Length of the spear flurry for this many thrusts. */
export const flurryDuration = (thrusts: number) => SPEAR.flurryLead + (thrusts - 1) * SPEAR.flurryGap + SPEAR.flurryTail;
/** Half-angle of the bow volley fan. */
export const volleySpread = (forged: boolean, extraArrows: number) =>
  (forged ? FORGE_VALUES.bowVolleySpread : BOW.volleySpread) * (1 + extraArrows * BOW.volleySpreadPerExtra);

/**
 * Weapon styles (bought with ash at the prep screen): price and effects. Multipliers are ×,
 * `speed` is added to the move speed, `flurryExtra` / `volleyExtra` are extra thrusts / arrows.
 * See StyleMods in styles.ts for the meaning of each key.
 */
export const STYLE = {
  sword_dancer: { cost: 120, atkSpeed: 1.25, dashStrike: 2, atkDmg: 0.85 },
  sword_cleaver: { cost: 180, finisher: 1.7, finisherReach: 1.2, atkSpeed: 0.85 },
  // a drawback must hit what the style makes you use: these two live on their Attaque puissante
  spear_zenith: { cost: 120, specialCd: 0.6, flurryExtra: 2, spcDmg: 0.85 },
  spear_guard: { cost: 180, dmgTaken: 0.8, finisher: 1.35, speed: -0.1 },
  bow_hawk: { cost: 120, perfectWindow: 2, perfectMult: 2.2, chargeSpeed: 0.8 },
  bow_rain: { cost: 180, volleyExtra: 4, specialCd: 0.8, spcDmg: 0.6 },
  axe_breaker: { cost: 120, spcDmg: 1.3, specialCd: 0.8, atkDmg: 0.85 },
  axe_tide: { cost: 180, atkSpeed: 1.25, dmgTaken: 1.15 },
  // third styles: a new mechanic (SWORD.parry*, SPEAR.charge*, BOW.rapid*, AXE.bounce*) and a drawback
  sword_parry: { cost: 220, mechanic: 'parry', dmgTaken: 1.1 },
  spear_charge: { cost: 220, mechanic: 'charge', atkDmg: 0.9 },
  bow_rapid: { cost: 220, mechanic: 'rapid', spcDmg: 0.8 },
  axe_ricochet: { cost: 220, mechanic: 'ricochet', atkDmg: 0.9 },
} as const;
/** `npm test` fails if a style's theoretical DPS leaves this range around its base weapon's (src/dps.ts). */
export const STYLE_DPS_RANGE = [0.85, 1.25] as const;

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
export const DASH_BLAST = {
  radius: 135,
  windKnock: 650,
  /** knockback of the other blasts */
  knock: 80,
  /** a fire blast also burns for this share of its damage */
  fireBurn: 0.5,
} as const;
/** Orage Errant (Fulgur passive). */
export const STORM = { interval: 2.5, range: 520 } as const;
/** Œil du Cyclone (Zéphyra passive): window after a dash. Keep it under dash duration + dash
 *  recharge, or dashing on cooldown makes the bonus permanent. */
export const CYCLONE_WINDOW = 0.5;
/** Faucheuse (Umbra passive): HP threshold. */
export const REAPER_THRESHOLD = 0.3;
/** Combustion (Ignis passive): blast radius. */
export const COMBUSTION_RADIUS = 100;
/** Alliances: radius of Tempête de Feu, and the burn it adds (share of its damage). */
export const FIRESTORM_RADIUS = 90;
export const FIRESTORM_BURN = 0.5;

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
  /** …and of the knockback */
  knightBlockKnock: 0.3,
  /** time an enemy takes to appear, during which it cannot act or be hit */
  spawnTime: 0.75,
  /** knockback dies out at this rate (higher = shorter slides) */
  knockFriction: 9,
  /** enemies that keep their distance switch strafing side every… (s, random in the range) */
  strafeFirst: [1, 2] as const,
  strafeSwitch: [1.2, 2.4] as const,
  /** share of a kiting enemy's move spent strafing around the player */
  kiteStrafe: 0.7,
  /** share of their ash an ordinary enemy drops (rounded at random) */
  ashDrop: 0.5,
  /** coins on death: the enemy's gold, plus bonusCoins with this chance; each coin is worth coinValue */
  bonusCoinChance: 0.4,
  bonusCoins: [1, 2] as const,
  coinValue: [1, 3] as const,
  /** where a wave appears: at least this far from the player (px), ranged enemies farther */
  spawnDist: 280,
  spawnDistRanged: 340,
  spawnDistChampion: 360,
  /** and at least this far from one another */
  spawnSpacing: 60,
} as const;

/**
 * How forgiving enemy attacks are: the share of the player's radius that must be inside a zone
 * (circle, line, cone) or a bullet for it to hit. Lower = more forgiving.
 */
export const HIT_GRACE = {
  circle: 0.5,
  line: 0.6,
  cone: 0.4,
  bullet: 0.75,
} as const;

/**
 * Enemy bullets: lifetime when the attack sets none (s), launch speed of hovering blades (px/s).
 * rays: a burst of bullets all around (guardians, Prisme) first shows each lane on the ground (length, half-width).
 */
export const BULLETS = { life: 6, launch: 500, rays: { length: 240, width: 5 } } as const;

export const ELITE = {
  hp: 1.8,
  /** armour = this share of their HP */
  armor: 0.6,
  speed: 1.1,
  /** body size */
  scale: 1.18,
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
  /** armour: this share of an elite's */
  armor: 0.5,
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
  /** ash only, on top of resourceMult */
  ashMult: 0.9,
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
  /** spike traps: warning, spikes up, rest before they can trigger again (s) */
  trapWarn: 0.5,
  trapUp: 0.45,
  trapCool: 1,
  /** a broken urn holds gold (urnCoins coins of 1) with this chance, otherwise maybe a potion */
  urnGoldChance: 0.35,
  urnCoins: [2, 4] as const,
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
  /** waves ready at the start (on top of the extra ones) */
  waves: 2,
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
  /** offers shown, out of the five */
  offers: 3,
  /** max HP a blood or ash pact must leave, and HP needed for Chair pour l'Or */
  minMaxHpLeft: 10,
  fleshMinHp: 5,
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
  /** Puissance: damage per level (against everything, guardians included) */
  mightDmg: 0.05,
  /** Avarice: gold gained per level, and starting gold per level */
  greedGold: 0.25,
  greedStart: 40,
  /** Foulée: movement speed per level */
  strideSpeed: 0.07,
  /** Œil Aiguisé: critical chance per level (see PLAYER.critBase) */
  keenCrit: 0.02,
  /** Fil du Destin: rerolls of a boon offer per adventure, per level */
  rerollsPerLevel: 1,
} as const;

/** Altar prices, level by level: the number of prices is the number of levels. */
export const META_COST = {
  vigor: [60, 110, 160, 210, 260],
  might: [80, 150, 220, 290, 360],
  swift: [200, 400],
  /** Sursis: one life per level (see PLAYER.reviveHp) */
  defy: [200, 650],
  crystal: [120, 260],
  greed: [50, 110, 170],
  favor: [100, 200, 300],
  reroll: [90, 180, 270],
  stride: [80, 160, 240],
  keen: [90, 180],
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
  /** at most this many supports (Chaman, Sonneur de Cor) in a wave */
  maxSupports: 1,
  /** an elite costs this many times its budget */
  eliteCost: 2,
  /** waves per combat room: 'early' for the first rooms of the first biome, 'late' from lateFrom on */
  waves: 2,
  wavesEarly: 1,
  earlyUpTo: 1,
  wavesLate: 3,
  lateFrom: 5,
  /** before the first wave, and before each next one (the next comes when at most one enemy is left) */
  firstWaveDelay: 1,
  waveDelay: 0.8,
} as const;

// ---------------------------------------------------------------- enemies, one by one
/**
 * Body of each enemy. hp is scaled by the room (MOBS, curses); speed in px/s (+ speedPerBiome ×
 * biome); heavy = resistance to knockback and Rafale (0..1); armor = share of HP as armour.
 * Ash and gold: dropped on death (ash defaults to 1, gold to 0).
 */
export interface MobStats { hp: number; r: number; speed: number; speedPerBiome?: number; heavy?: number; ash?: number; gold?: number; armor?: number }
export const MOB_STATS: Record<EnemyKind, MobStats> = {
  shade: { hp: 55, r: 16, speed: 150, speedPerBiome: 12 },
  archer: { hp: 42, r: 15, speed: 115, gold: 1 },
  skeleton: { hp: 24, r: 13, speed: 165, speedPerBiome: 10 },
  necro: { hp: 75, r: 16, speed: 95, ash: 2, gold: 2 },
  brute: { hp: 175, r: 28, speed: 80, speedPerBiome: 8, heavy: 0.7, ash: 2, gold: 3 },
  charger: { hp: 90, r: 22, speed: 95, heavy: 0.4, ash: 2, gold: 2 },
  bomber: { hp: 28, r: 13, speed: 215, speedPerBiome: 15 },
  salamander: { hp: 62, r: 17, speed: 125, gold: 1 },
  golem: { hp: 210, r: 30, speed: 70, heavy: 0.75, ash: 3, gold: 3 },
  magmalet: { hp: 30, r: 12, speed: 195, speedPerBiome: 10 },
  knight: { hp: 150, r: 20, speed: 100, heavy: 0.55, ash: 3, gold: 2 },
  seraph: { hp: 60, r: 15, speed: 115, gold: 1 },
  diver: { hp: 36, r: 13, speed: 150 },
  prism: { hp: 110, r: 22, speed: 0, heavy: 1, ash: 2, gold: 2 },
  toad: { hp: 82, r: 18, speed: 90, ash: 2, gold: 1 },
  jelly: { hp: 58, r: 16, speed: 70, gold: 1 },
  crab: { hp: 120, r: 21, speed: 115, heavy: 0.5, ash: 3, gold: 2, armor: 0.45 },
  siren: { hp: 66, r: 15, speed: 120, ash: 2, gold: 1 },
  polyp: { hp: 24, r: 11, speed: 150, speedPerBiome: 6 },
  wolf: { hp: 74, r: 17, speed: 180, gold: 1 },
  pup: { hp: 28, r: 12, speed: 200 },
  wisp: { hp: 52, r: 13, speed: 115, gold: 1 },
  sentinel: { hp: 105, r: 19, speed: 45, heavy: 0.7, ash: 2, gold: 2, armor: 0.3 },
  yeti: { hp: 210, r: 26, speed: 85, heavy: 0.65, ash: 4, gold: 3 },
  // supports: frail, they stay back and make the others dangerous
  shaman: { hp: 64, r: 15, speed: 115, ash: 2, gold: 2 },
  horn: { hp: 78, r: 15, speed: 120, ash: 2, gold: 2 },
};

/** A random duration or distance: [min, max]. */
type Range = readonly [number, number];

/**
 * Behaviour of each enemy. Times in s (before Gel and Frénésie), distances in px, speeds in px/s,
 * angles in rad. Common keys: firstCd / cd = delay before the first / the next attack (random in
 * the range); reach / range = distance from the player that starts the attack; kite = distance
 * band the enemy keeps; windup = warning before the hit (the dodge window); recover = pause after;
 * hitPad = extra contact reach of a lunge; lockAt = the aim stops following you this long before
 * the attack.
 */
export const MOB_AI = {
  shade: { reach: 105, windup: 0.5, windupPerBiome: 0.04, lunge: 0.2, lungeSpeed: 560, hitPad: 6, recover: 0.65 },
  archer: { firstCd: [1, 2.2] as Range, cd: [1.8, 2.8] as Range, kite: [280, 470] as Range, range: 760, aim: 0.8, lockAt: 0.25, arrowSpeed: 520, arrowR: 7 },
  skeleton: { reach: 62, windup: 0.4, coneR: 74, coneW: 0.95, recover: 0.55 },
  necro: {
    firstCd: [1.2, 2.2] as Range, cd: [4.5, 6] as Range, kite: [300, 440] as Range,
    /** raises skeletons while fewer than this many stand */
    maxMinions: 4, cast: 1, summons: 2, summonDist: [60, 130] as Range, minionSpawn: 0.3,
    /** size of the mark where a skeleton is about to rise */
    summonMark: 34,
    firstBolt: [1.5, 2.5] as Range, boltCd: [2.4, 3.4] as Range, boltSpeed: 190, boltR: 9, boltTurn: 0.9, boltLife: 4,
  },
  brute: { reach: 140, windup: 0.85, slamAhead: 55, slamR: 120, recover: 1 },
  charger: {
    firstCd: [0.8, 1.8] as Range, cd: [1.3, 2.4] as Range, range: 560, aim: 0.8, lockAt: 0.2,
    charge: 0.8, chargeSpeed: 760, chargeSpeedPerBiome: 40, hitPad: 4, wallStun: 1.1, wallRecover: 0.3, recover: 0.6,
  },
  /** explosion radius and damage: MOBS.bomber* */
  bomber: { weave: 30, reach: 75, fuse: 0.65 },
  salamander: {
    firstCd: [1.2, 2.2] as Range, cd: [2.4, 3.3] as Range, kite: [240, 400] as Range, range: 640, aim: 0.55,
    /** spits per volley: the first at you, the others scattered around, aimed where you are heading */
    spits: 3, scatter: 95, lead: 0.3, flight: 0.85, flightStep: 0.14, spitR: 62, poolR: 52, poolLife: 2.2,
  },
  golem: {
    reach: 140, windup: 0.9, slamAhead: 50, slamR: 115, poolR: 70, poolLife: 3, recover: 1.1,
    /** on death: two magmalets and a lava pool */
    minionSpawn: 0.25, deathPoolR: 60, deathPoolLife: 2.5,
  },
  magmalet: { reach: 80, windup: 0.34, lunge: 0.16, lungeSpeed: 540, hitPad: 4, recover: 0.5 },
  knight: {
    /** half-angle of the shield (MOBS.knightBlock) */
    shieldArc: 1.15, turnRate: 2.4, windupTurnRate: 1,
    reach: 135, windup: 0.55, lunge: 0.17, lungeSpeed: 560, hitPad: 12,
    /** charges in a row, then a pause where the shield is down */
    combo: 2, comboWindup: 0.35, tired: 1.3,
  },
  seraph: {
    firstCd: [1.4, 2.4] as Range, cd: [2, 2.8] as Range, kite: [260, 430] as Range, channel: 0.7,
    orbs: 3, orbSpread: 0.55, orbSpeed: 215, orbR: 9, orbTurn: 1.25, orbLife: 4.5,
    /** after this many volleys it vanishes (untargetable) and reappears near you */
    volleysPerBlink: 2, fade: 0.3, blinkDist: [260, 400] as Range, afterBlink: [1, 1.6] as Range,
  },
  diver: {
    firstCd: [0.6, 1.6] as Range, cd: [1.2, 2] as Range, closeIn: 300, kite: [180, 320] as Range, kiteSpeed: 0.8,
    range: 420, aim: 0.55, lockAt: 0.15, dive: 0.4, diveSpeed: 950, hitPad: 2, recover: 0.6,
  },
  prism: {
    firstCd: [1.2, 2.2] as Range, charge: 0.7,
    /** alternates: a ring of bullets, then a spinning stream */
    ring: 14, ringSpeed: 200, ringR: 8, ringCd: [2, 2.6] as Range,
    stream: 2, streamTurn: 1.1, streamEvery: 0.12, streamArms: 4, streamSpeed: 250, streamR: 7, streamCd: [2.2, 2.8] as Range,
  },
  toad: {
    firstCd: [1.2, 2.2] as Range, cd: [2.2, 3.2] as Range,
    /** small hops toward you between leaps */
    firstHop: [0.3, 0.8] as Range, hopEvery: [0.6, 1] as Range, hop: 0.28, hopSpeed: 2.4,
    range: 520, crouch: 0.5, leap: 0.7, lead: 0.35, leapR: 72, poolR: 62, poolLife: 2.6, recover: 0.8,
  },
  jelly: { firstCd: [1.5, 2.5] as Range, cd: [2.4, 3.2] as Range, kite: [150, 300] as Range, pulse: 0.85, pulseR: 95, bubbles: 8, bubbleSpeed: 150, bubbleR: 8, bubbleLife: 4 },
  crab: {
    firstCd: [0.6, 1.2] as Range, cd: [0.9, 1.6] as Range, strafeSwitch: [0.6, 1.2] as Range,
    /** walks in until this close, then backs off a little */
    closeIn: 110, reach: 150, pinch: 0.55, coneR: 125, coneW: 0.75, recover: 0.7,
  },
  siren: {
    firstCd: [1.2, 2] as Range, cd: [1.8, 2.6] as Range, kite: [280, 440] as Range,
    sing: 0.55, shots: 7, shotGap: 0.075, sway: 0.28, shotSpeed: 270, shotR: 7, shotLife: 3.5,
    /** after this many songs it dives (untargetable) and swims to a new spot */
    volleysPerDive: 2, dive: 0.4, swim: 1.1, swimDist: 340, swimSpeed: 260, surface: 0.35, afterSurface: [0.8, 1.4] as Range,
  },
  polyp: { biteEvery: 0.9, hitPad: 2 },
  wolf: { firstCd: [1, 2] as Range, cd: [1.4, 2.4] as Range, kite: [150, 230] as Range, range: 330, crouch: 0.5, lockAt: 0.12, pounce: 0.32, pounceSpeed: 920, hitPad: 6, recover: 0.55 },
  pup: { firstCd: [1, 2] as Range, cd: [1.4, 2.4] as Range, kite: [60, 120] as Range, range: 330, crouch: 0.4, lockAt: 0.12, pounce: 0.24, pounceSpeed: 920, hitPad: 6, recover: 0.55 },
  wisp: {
    firstCd: [1.2, 2.2] as Range, cd: [2.2, 3] as Range, kite: [270, 420] as Range, charge: 0.6,
    /** a big shard that bursts into a fan this far before reaching you */
    shardSpeed: 250, shardR: 10, burstBefore: 110, shardLife: [0.35, 1.6] as Range,
    splinters: 5, splinterSpeed: 300, splinterR: 6, splinterFan: 1.1,
  },
  sentinel: { firstCd: [1.4, 2.4] as Range, cd: [2.6, 3.4] as Range, kite: [300, 480] as Range, channel: 0.95, beams: 3, beamSpread: 0.32, beamLength: 560, beamWidth: 17 },
  yeti: {
    firstCd: [1, 1.8] as Range, cd: [1.6, 2.4] as Range,
    /** closer than this: a ground slam; farther: a thrown boulder */
    slamRange: 180, slamWindup: 0.8, slamR: 140, frostR: 95, frostLife: 2.8,
    throwWindup: 0.55, lead: 0.4, flight: 0.9, boulderR: 72, recover: 0.7,
  },
  shaman: {
    firstCd: [1.5, 2.5] as Range, cd: [3.5, 4.5] as Range, kite: [300, 460] as Range,
    /** chants for `chant`, then heals every wounded ally within healR (not itself, never a guardian) by heal × its max HP.
     *  Any hit during the chant breaks it, and the next try comes after interruptedCd. */
    chant: 1.1, healR: 240, heal: 0.3, interruptedCd: 2,
    firstBolt: [1.5, 2.5] as Range, boltCd: [2.6, 3.6] as Range, boltSpeed: 230, boltR: 8, boltLife: 3.5,
  },
  horn: {
    firstCd: [1.5, 2.5] as Range, cd: [6, 7.5] as Range, kite: [280, 440] as Range,
    /** blows for `windup` (cannot be interrupted), then every enemy within rallyR, itself included,
     *  acts rallyHaste times faster (moves, windups, recharges) for rallyTime */
    windup: 0.9, rallyR: 280, rallyTime: 5, rallyHaste: 1.35,
  },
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
  shaman: { bolt: atk('Éclat de braise', 8, 2) },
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

// ---------------------------------------------------------------- guardians: behaviour
/** A value per phase: [phase 1, phase 2]. */
const ph = (p1: number, p2: number) => [p1, p2] as const;

/**
 * How the guardians fight. Times in s, distances in px, speeds in px/s, angles in rad.
 * « (× tempo) » marks the timings that follow the guardian's pace: × common.tempo, and also
 * × BOSS.phase2Speed in phase 2. `w` = weight of each attack when the guardian picks the next
 * one; delay / warn / windup = time between the warning on the ground and the hit (dodge window);
 * end = pause after the attack (on top of common.pause).
 */
export const BOSS_AI = {
  common: {
    /** every « × tempo » timing is multiplied by this */
    tempo: 0.84,
    spawnTime: 1.2,
    heavy: 0.92,
    /** beyond far the player counts as kiting, within near as in melee */
    far: 360,
    near: 210,
    /** between attacks: walks in when farther than approach (faster when kiting), backs off when closer than retreat */
    approach: 240,
    retreat: 150,
    chaseBoost: 1.35,
    backOffSpeed: 0.6,
    /** pause before the first attack, then between two attacks: [phase 1 range], [phase 2 range] (× tempo) */
    firstPause: 1.4,
    pause: [[0.75, 1.1], [0.42, 0.72]],
    /** a kiting player makes the pause run this much faster */
    kitingPause: 1.6,
    /** attack weights × these: 'far' attacks against a kiting player, 'near' ones against a player in melee */
    farVsKiting: 2.2,
    nearVsKiting: 0.4,
    nearVsMelee: 1.6,
    farVsMelee: 0.8,
    /** the player's speed taken into account when a guardian aims ahead (dashes ignored) */
    predictMaxSpeed: 360,
    /** how far ahead aimed projectiles lead the player (1 = a perfect intercept) */
    lead: 0.85,
    /** Invocation: minions per call, around the guardian; never while this many enemies stand */
    summons: ph(2, 3),
    summonDist: 150,
    summonWindup: 0.6,
    summonEnd: 0.6,
    summonCap: 5,
    /** Fureur (start of phase 2): invulnerable, then a few minions */
    roarInvuln: 1.6,
    roarTime: 1.3,
    roarSummons: 2,
    roarEnd: 0.3,
  },
  /** Salve visée: fired at a player who stays farther than common.far, between two attacks */
  snap: {
    dmg: 8,
    shots: ph(3, 5),
    spread: 0.17,
    speed: 330,
    r: 8,
    life: 3.5,
    lead: 0.9,
    firstCd: 1.5,
    cd: [[1.9, 2.5], [1.3, 1.8]],
    /** not when the next attack is this close */
    minPause: 0.25,
  },
  guardians: [
    // ---- Morthra
    {
      r: 40, speed: 120,
      w: { reap: 3, blink: 2, souls: 2, graves: 2, summon: 1, nova: 2 },
      reap: { reps: ph(1, 2), approach: 0.45, closeIn: 130, stepSpeed: 340, windup: 0.65, coneR: 250, coneW: 1.2, recover: 0.35 },
      /** vanishes, reappears behind you (within ±behindSpread of your back) and slashes */
      blink: { reps: ph(2, 3), vanish: 0.3, behind: 140, behindSpread: 1.6, windup: 0.55, coneR: 215, coneW: 1, appear: 0.22, recover: 0.3 },
      souls: { skulls: ph(6, 8), volleys: ph(1, 2), speed: 190, lead: 0.7, spread: [0.36, 0.22], r: 11, turn: 2.1, life: 4.5, gap: 0.08, between: 0.35, end: 0.6 },
      /** graves at you and where you are heading (lead), plus a ring around her in phase 2 */
      graves: { count: ph(6, 8), lead: [0.15, 0.55], r: 70, delay: 0.7, gap: 0.26, ring: 8, ringDist: 200, ringR: 66, ringDelay: 0.9, end: 0.8 },
      /** warn: the lanes of the first ring show this long before it; each next ring's show during the gap */
      nova: { warn: 0.55, rings: 3, bullets: 20, twist: 0.16, speed: 210, r: 9, skullSpeed: 240, skullLead: 0.8, skullR: 11, skullTurn: 1.5, skullLife: 3, gap: 0.45, end: 0.4 },
    },
    // ---- Vulkar
    {
      r: 48, speed: 95,
      w: { leap: 3, meteors: 2, wave: 2, breath: 2, quake: 2, summon: 1 },
      /** lands where you will be after lead × the jump time */
      leap: { reps: ph(1, 2), time: 0.95, lead: 0.45, r: 160, fire: 14, fireSpeed: 250, fireR: 9, poolR: 110, poolLife: 3.5, recover: 0.65 },
      /** one meteor in aimedEvery falls where you are heading, the others scattered around you */
      meteors: { count: ph(11, 16), fall: [0.9, 1.2], aimedEvery: 3, lead: 0.8, scatter: [50, 260], r: 78, poolR: 50, poolLife: 2, gap: 0.13, end: 1 },
      /** rings of lava with a gap (half-width `gap`), never where you stand at first, then swinging by swing × π */
      /** the lanes (and the gap) show during the windup */
      wave: { waves: ph(2, 3), windup: 0.5, bullets: 46, gap: 0.4, firstJitter: 0.4, swing: [0.6, 1], speed: 205, r: 10, between: 0.85, end: 0.5 },
      breath: { windup: 0.65, coneR: 400, coneW: 0.55, time: 1.9, turnRate: 1.3, every: 0.045, jitter: 0.17, speed: [380, 460], r: 9, life: 0.95, end: 0.45 },
      quake: { sets: ph(2, 3), lines: 6, length: 820, width: 30, delay: 0.85, between: 0.6, end: 0.7 },
    },
    // ---- Nérëa
    {
      r: 40, speed: 115,
      w: { tide: 3, whirl: 2, tentacles: 2, bubbles: 2, dive: 2, summon: 1 },
      /** a wall of water with a gap, never within gapAway of you */
      tide: { waves: ph(2, 3), warn: 0.75, gap: 130, gapAway: 220, spacing: 44, speed: 235, r: 11, between: 0.95, end: 0.5 },
      /** a vortex that pulls you in (px/s) while spiral arms whirl out */
      whirl: { warn: 0.7, warnR: 90, poolR: 80, time: ph(2.6, 3.2), pull: 62, arms: ph(2, 3), spin: 1.6, every: 0.16, speed: 190, r: 8, life: 3, end: 0.6 },
      tentacles: { count: ph(6, 8), lead: [0.15, 0.6], back: 420, length: 860, width: 26, delay: 0.85, gap: 0.26, end: 0.9 },
      bubbles: { count: ph(3, 5), windup: 0.4, lead: 0.6, speed: 190, spread: 0.42, r: 18, life: [1.3, 1.9], burst: 10, burstSpeed: 190, burstR: 7, gap: 0.18, end: 1.1 },
      /** sinks, its shadow follows you for `follow` of the time, then she erupts */
      dive: { reps: ph(1, 2), sink: 0.4, time: 1.05, follow: 0.65, r: 120, ring: 14, ringTwist: 0.2, ringSpeed: 230, ringR: 8, recover: 0.7 },
    },
    // ---- Hrimgar
    {
      r: 46, speed: 100,
      w: { icicles: 3, breath: 2, prison: 2, spikes: 2, avalanche: 2, summon: 1 },
      icicles: { count: ph(11, 15), fall: [0.85, 1.15], aimedEvery: 3, lead: 0.8, scatter: [40, 240], r: 62, gap: 0.12, end: 0.9 },
      /** sweeps ±sweep across you, without tracking */
      breath: { sweep: 0.95, windup: 0.7, coneR: 380, coneW: 1, time: 1.7, every: 0.04, jitter: 0.1, speed: [360, 430], r: 8, life: 1, end: 0.5 },
      /** a square of walls (half-side `half`) around where you are heading, then the inside shatters */
      prison: { time: 1, lead: 0.35, half: 125, wallWidth: 18, shatter: 0.45, centerR: 0.95, ring: 10, ringSpeed: 210, ringR: 8, end: 0.6 },
      /** lines of spikes marching outward, one step every stepDelay */
      spikes: { dirs: ph(6, 8), sets: ph(1, 2), steps: 8, spacing: 78, r: 42, delay: 0.55, stepDelay: 0.1, between: 0.9, end: 0.6 },
      /** snowballs down the arena; every other one in your lane */
      avalanche: { windup: 0.5, balls: 6, lead: 0.4, warn: 0.55, laneWidth: 26, gap: 0.25, speed: 260, jitter: 0.06, r: 22, burst: 7, burstSpeed: 230, burstR: 7, end: 1.2 },
    },
    // ---- Aethon
    {
      r: 42, speed: 125,
      w: { blades: 3, beams: 2, judgment: 2, dash: 2, halo: 2, summon: 1 },
      /** a ring of blades around you; every other one aims ahead of you */
      blades: { count: ph(8, 12), dist: 270, delay: 0.9, stagger: 0.06, launch: 680, lead: 0.85, r: 9, life: 4, windup: 0.4, end: 1.3 },
      beams: { lines: ph(4, 6), reps: ph(3, 4), length: 1150, width: 26, delay: 0.75, gap: 0.5, end: 0.7 },
      /** a checkerboard of cells, struck one colour then the other */
      judgment: { cell: 180, r: 82, passes: 2, delay: 1.1, gap: 1, end: 0.6 },
      /** aims for `aim`, stops tracking after lockAt of it, then charges */
      dash: { reps: ph(3, 4), aim: 0.5, lockAt: 0.7, lead: 0.25, time: 0.36, speed: 1500, hitPad: 8, recover: 0.25, end: 0.4 },
      /** a spinning spiral; phase 2 adds a second one turning the other way */
      /** the arms' starting lanes show for warn (× tempo) before the spiral starts */
      halo: { warn: 0.6, time: 2.6, spin: 2, every: 0.09, arms: 4, speed: 225, r: 8, arms2: 3, spin2: 1.3, speed2: 175, r2: 7, end: 0.5 },
    },
  ],
} as const;
