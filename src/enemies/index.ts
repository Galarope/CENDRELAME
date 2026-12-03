// Every enemy kind: the base class lives in base.ts, the monsters in one file per region.
import type { EnemyKind } from '../data';
import type { Enemy } from './base';
import { Shade, Archer, Skeleton, Necro, Brute } from './catacombs';
import { Charger, Bomber, Salamander, Golem, Magmalet } from './furnace';
import { Knight, Seraph, Diver, Prism } from './citadel';
import { Toad, Jelly, Crab, Siren, Polyp } from './abyss';
import { Wolf, Wisp, Sentinel, Yeti, Pup, Shaman, Hornblower } from './frost';
import { Swarmling } from './swarm';
import { Pumpkin, Sporecap, Gardener } from './gardens';
import { Sapper, Burrower, Foreman, Crossbow } from './mines';
import { Plaguedoc, Bloater, Witch } from './mire';
import { Ranger, Dryad, Treant } from './moonwood';
import { VoidImp, Blob, Astromancer } from './void';

export { AFFIXES, DOOM_TIME, Enemy, affixDef, type Affix } from './base';

export function createEnemy(kind: EnemyKind, x: number, y: number, hpScale: number, tier: number): Enemy {
  switch (kind) {
    case 'thornling': case 'leech': case 'moth': case 'splitling': return new Swarmling(kind, x, y, hpScale, tier);
    case 'pumpkin': return new Pumpkin(x, y, hpScale, tier);
    case 'sporecap': return new Sporecap(x, y, hpScale, tier);
    case 'gardener': return new Gardener(x, y, hpScale, tier);
    case 'sapper': return new Sapper(x, y, hpScale, tier);
    case 'burrower': return new Burrower(x, y, hpScale, tier);
    case 'foreman': return new Foreman(x, y, hpScale, tier);
    case 'crossbow': return new Crossbow(x, y, hpScale, tier);
    case 'plaguedoc': return new Plaguedoc(x, y, hpScale, tier);
    case 'bloater': return new Bloater(x, y, hpScale, tier);
    case 'witch': return new Witch(x, y, hpScale, tier);
    case 'ranger': return new Ranger(x, y, hpScale, tier);
    case 'dryad': return new Dryad(x, y, hpScale, tier);
    case 'treant': return new Treant(x, y, hpScale, tier);
    case 'voidimp': return new VoidImp(x, y, hpScale, tier);
    case 'blob': return new Blob(x, y, hpScale, tier);
    case 'astromancer': return new Astromancer(x, y, hpScale, tier);
    case 'shaman': return new Shaman(x, y, hpScale, tier);
    case 'horn': return new Hornblower(x, y, hpScale, tier);
    case 'shade': return new Shade(x, y, hpScale, tier);
    case 'archer': return new Archer(x, y, hpScale, tier);
    case 'brute': return new Brute(x, y, hpScale, tier);
    case 'necro': return new Necro(x, y, hpScale, tier);
    case 'skeleton': return new Skeleton(x, y, hpScale, tier);
    case 'charger': return new Charger(x, y, hpScale, tier);
    case 'bomber': return new Bomber(x, y, hpScale, tier);
    case 'salamander': return new Salamander(x, y, hpScale, tier);
    case 'golem': return new Golem(x, y, hpScale, tier);
    case 'magmalet': return new Magmalet(x, y, hpScale, tier);
    case 'knight': return new Knight(x, y, hpScale, tier);
    case 'seraph': return new Seraph(x, y, hpScale, tier);
    case 'diver': return new Diver(x, y, hpScale, tier);
    case 'prism': return new Prism(x, y, hpScale, tier);
    case 'toad': return new Toad(x, y, hpScale, tier);
    case 'jelly': return new Jelly(x, y, hpScale, tier);
    case 'crab': return new Crab(x, y, hpScale, tier);
    case 'siren': return new Siren(x, y, hpScale, tier);
    case 'polyp': return new Polyp(x, y, hpScale, tier);
    case 'wolf': return new Wolf(x, y, hpScale, tier);
    case 'wisp': return new Wisp(x, y, hpScale, tier);
    case 'sentinel': return new Sentinel(x, y, hpScale, tier);
    case 'yeti': return new Yeti(x, y, hpScale, tier);
    case 'pup': return new Pup(x, y, hpScale, tier);
  }
}
