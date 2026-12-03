// Every guardian: the Boss class lives in base.ts, each guardian in its own file.
import type { Boss } from './base';
import { Morthra } from './morthra';
import { Vulkar } from './vulkar';
import { Nerea } from './nerea';
import { Hrimgar } from './hrimgar';
import { Aethon } from './aethon';
import { Gorgoth } from './gorgoth';
import { Gromm } from './gromm';
import { Malvoisin } from './malvoisin';
import { Lunelle } from './lunelle';
import { Nyxar } from './nyxar';

export { Boss } from './base';

export function createBoss(biome: number, x: number, y: number, hpScale: number, tier: number): Boss {
  switch (biome) {
    case 0: return new Morthra(x, y, hpScale, tier);
    case 1: return new Vulkar(x, y, hpScale, tier);
    case 2: return new Nerea(x, y, hpScale, tier);
    case 3: return new Hrimgar(x, y, hpScale, tier);
    case 4: return new Aethon(x, y, hpScale, tier);
    case 5: return new Gorgoth(x, y, hpScale, tier);
    case 6: return new Gromm(x, y, hpScale, tier);
    case 7: return new Malvoisin(x, y, hpScale, tier);
    case 8: return new Lunelle(x, y, hpScale, tier);
    default: return new Nyxar(x, y, hpScale, tier);
  }
}
