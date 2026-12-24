import type { Element, Rarity, Slot } from './boons';
import type { Enemy } from './enemies';

export type Reward =
  | { kind: 'boon'; god: Element; minRarity?: Rarity }
  /** Épreuve: survive a timed onslaught for a better boon */
  | { kind: 'trial'; god: Element }
  /** Salle d'élite: mostly elites, for a better boon */
  | { kind: 'elite'; god: Element }
  /** Autel du Pacte: trade-offs, no fight */
  | { kind: 'event' }
  | { kind: 'maxhp' }
  | { kind: 'gold' }
  | { kind: 'ash' }
  | { kind: 'forge' }
  | { kind: 'fruit' }
  | { kind: 'shop' }
  | { kind: 'rest' }
  | { kind: 'boss' }
  /** after a guardian: on to one of the next circle's biomes (BIOMES index) */
  | { kind: 'nextBiome'; biome: number }
  /** mode sans fin: on to the next room (no reward) */
  | { kind: 'onward' }
  /** mode survie: the arena */
  | { kind: 'arena' };

export interface Hitbox {
  shape: 'arc' | 'circle' | 'rect';
  x: number;
  y: number;
  r: number; // radius (arc/circle) or length (rect)
  ang: number;
  half: number; // half angle (arc) or half width (rect)
  dmg: number;
  slot: Slot | null;
  knock: number;
  life: number;
  hit: Set<Enemy>;
  follow?: boolean;
  ox?: number; // offset from player when following
  oy?: number;
  heavy?: boolean;
  /** hits without applying the slot's boon element (multi-hit specials proc once) */
  noProc?: boolean;
  /** shared by the hitboxes of one multi-hit attack: the element procs once per enemy, on the first hit that lands */
  procOnce?: Set<Enemy>;
}

export type ProjKind = 'arrow' | 'cast' | 'wave' | 'axe';

export interface PlayerProj {
  kind: ProjKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  slot: Slot | null;
  pierce: number;
  life: number;
  knock: number;
  hit: Set<Enemy>;
  returning: boolean;
  travelled: number;
  maxDist: number;
  dead: boolean;
  color: string;
  perfect?: boolean;
  /** trigger coefficient (PROC), 1 by default */
  proc?: number;
  /** shared by the arrows of one Volée: the element procs once per enemy */
  procOnce?: Set<Enemy>;
  /** axe: flight speed, bounces left (Hache Ricochet), recalled by the Attaque puissante */
  spd?: number;
  bounce?: number;
  recalled?: boolean;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  life: number;
  color: string;
  dead: boolean;
  accel?: number;
  /** homing turn rate (rad/s) */
  turn?: number;
  /** hovers in place for this long, aiming at the player, then launches */
  delay?: number;
  launch?: number;
  /** on launch, aims ahead of the moving player (0 = at the player, 1 = full interception) */
  lead?: number;
  ang?: number;
  shape?: 'orb' | 'blade' | 'skull' | 'fire' | 'bubble' | 'shard' | 'thorn' | 'spore' | 'icicle' | 'cart' | 'fly' | 'crescent' | 'stick';
  /** bounces off walls and pillars this many times before it breaks */
  bounce?: number;
  /** a path of its own: called at each step, before the bullet moves (sets vx, vy, life…) */
  step?: (b: Bullet, dt: number) => void;
  /** time since launch (deflection grace period) */
  age?: number;
  /** reinforced: cannot be destroyed by melee swings (red-ringed) */
  hard?: boolean;
  /** splits into a ring (or a fan) of smaller bullets when it expires or hits a wall */
  burst?: BulletBurst;
  /** who fired it (damage log, death screen) */
  by?: string;
}

export interface BulletBurst {
  n: number;
  speed: number;
  dmg: number;
  color: string;
  r: number;
  /** total fan angle around the travel direction; omitted = full ring */
  fan?: number;
}

export interface BulletOpts {
  life?: number;
  turn?: number;
  delay?: number;
  launch?: number;
  lead?: number;
  shape?: Bullet['shape'];
  bounce?: number;
  step?: Bullet['step'];
  burst?: BulletBurst;
  /** force the reinforced flag (otherwise every other bullet is reinforced) */
  hard?: boolean;
}

/** Lingering ground hazard (lava, holy fire…). */
export interface Pool {
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
  dmg: number;
  color: string;
  /** shown on the death screen */
  name?: string;
}

/** Purely visual arcing projectile (lobbed fireball, meteor). */
export interface Lob {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  h: number;
  color: string;
  size: number;
  shape?: Bullet['shape'];
  /** once landed, lies on the ground for this long (s) */
  stay?: number;
}

export interface Telegraph {
  /**
   * ring: from inner to r. poly: the shape `pts`. dark: everything within r except the `safe` circles.
   * rays: one lane per projectile of a burst (angles in angs), from inner to r; path: a line through pts.
   * Rays and paths never deal damage.
   */
  kind: 'circle' | 'line' | 'ring' | 'cone' | 'rays' | 'poly' | 'path' | 'dark';
  angs?: number[];
  inner?: number;
  pts?: readonly (readonly [number, number])[];
  safe?: { x: number; y: number; r: number }[];
  /** a beam that is burning right now (its owner deals the damage), not a warning */
  live?: boolean;
  x: number;
  y: number;
  r: number; // radius, or length for line
  ang: number;
  w: number; // line half width, or cone half angle
  t: number;
  max: number;
  color: string;
  onDone?: () => void;
  follow?: { x: number; y: number; alive: boolean; face?: number };
}

export type PickupKind = 'gold' | 'heal' | 'crystal' | 'reward' | 'xp';

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  t: number;
  reward?: Reward;
  dead: boolean;
}

export interface Interactable {
  kind: 'fountain' | 'merchant' | 'shrine';
  x: number;
  y: number;
  r: number;
  used: boolean;
}
