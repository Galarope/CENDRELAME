// Mode survie: "aptitudes", run-only upgrades offered among the boons at a level-up.
// Their numbers live in balance.ts (SURVIVOR.perks).
import { SURVIVOR } from './balance';
import { pick } from './math';

export type PerkId = keyof typeof SURVIVOR.perks;
export type PerkRanks = Partial<Record<PerkId, number>>;

export interface PerkDef { id: PerkId; name: string; icon: string; desc: string }

const P = SURVIVOR.perks;
const pct = (x: number) => `${Math.round(x * 100)} %`;

export const PERKS: PerkDef[] = [
  { id: 'dash', name: 'Second Souffle', icon: '➶', desc: '<b>+1</b> charge de Ruée.' },
  { id: 'cast', name: 'Cristal Surnuméraire', icon: '◆', desc: '<b>+1</b> charge de Sort.' },
  { id: 'vigor', name: 'Carrure', icon: '♥', desc: `<b>+${P.vigor.hp}</b> PV max (et autant de PV).` },
  { id: 'speed', name: 'Pas Léger', icon: '»', desc: `<b>+${pct(P.speed.value)}</b> de vitesse de déplacement.` },
  { id: 'magnet', name: 'Aimant d’Âmes', icon: '✧', desc: `Les éclats d’âme viennent à vous de <b>+${pct(P.magnet.value)}</b> plus loin.` },
];

export const perkRank = (r: PerkRanks, id: PerkId) => r[id] ?? 0;

/** An aptitude not yet at its maximum rank, at random (null when all are maxed). */
export function randomPerk(r: PerkRanks): PerkDef | null {
  const open = PERKS.filter((p) => perkRank(r, p.id) < P[p.id].max);
  return open.length ? pick(open) : null;
}
