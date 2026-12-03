// Malédictions: optional handicaps chosen before an adventure. Their total weight is the
// Fardeau; every point of Fardeau raises the ash earned during the run.

import { ELITE } from './balance';

export type CurseId = 'hp' | 'dmg' | 'haste' | 'elite' | 'heal' | 'boss' | 'nodefy' | 'price' | 'armor' | 'timer';

export interface CurseDef {
  id: CurseId;
  name: string;
  icon: string;
  max: number;
  /** Fardeau per rank */
  points: number;
  /** effect per rank (meaning depends on the curse, see desc) */
  per: number;
  desc: (rank: number) => string;
  /** only on offer once this Autel upgrade (META_UPGRADES id) has at least one level */
  needsAltar?: string;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Ash bonus per point of Fardeau. */
export const HEAT_ASH = 0.06;

/** Sablier: time limit of a combat room per rank, and the damage per second once it runs out. */
export const TIMER_LIMITS = [120, 75];
export const TIMER_DPS = 2;

/** Gardiens Implacables: phase 2 starts under this share of HP instead of BOSS.phase2. */
export const CURSE_PHASE2 = 0.65;

/** Builds a curse whose description reads its own per-rank value. */
const curse = (d: Omit<CurseDef, 'desc'>, desc: (rank: number, per: number) => string): CurseDef => ({ ...d, desc: (r) => desc(r, d.per) });

export const CURSES: CurseDef[] = [
  curse({ id: 'hp', name: 'Chair de Pierre', icon: '⛊', max: 3, points: 1, per: 0.15 }, (r, p) => `Ennemis et gardiens : <b>+${pct(p * r)}</b> PV.`),
  curse({ id: 'dmg', name: 'Lames Empoisonnées', icon: '⚔', max: 3, points: 1, per: 0.15 }, (r, p) => `Vous subissez <b>+${pct(p * r)}</b> de dégâts.`),
  curse({ id: 'haste', name: 'Frénésie', icon: '»', max: 2, points: 2, per: 0.1 }, (r, p) => `Les ennemis agissent <b>${pct(p * r)}</b> plus vite (déplacements, attaques, recharges).`),
  curse({ id: 'elite', name: 'Légion d’Élite', icon: '♜', max: 3, points: 1, per: 0.12 }, (r, p) => `<b>+${pct(p * r)}</b> de chances qu’un ennemi soit une élite (à partir du cercle ${ELITE.fromBiome + 1}).`),
  curse({ id: 'heal', name: 'Sang Maudit', icon: '✚', max: 2, points: 1, per: 0.25 }, (r, p) => `Tous les soins reçus : <b>−${pct(p * r)}</b>.`),
  curse({ id: 'boss', name: 'Gardiens Implacables', icon: '☠', max: 2, points: 2, per: 0.25 }, (r, p) => `Gardiens : <b>+${pct(p * r)}</b> PV, et leur phase 2 commence à <b>${pct(CURSE_PHASE2)}</b> de PV.`),
  // 3 points: it takes away up to three lives; it needs a Sursis, or it would be free Fardeau
  curse({ id: 'nodefy', name: 'Sans Retour', icon: '✝', max: 1, points: 3, per: 1, needsAltar: 'defy' }, () => 'Vos <b>Sursis</b> de l’Autel ne fonctionnent pas.'),
  curse({ id: 'price', name: 'Usure', icon: '¤', max: 2, points: 1, per: 0.3 }, (r, p) => `Tout ce qui se paie en or (Marchand, Autel du Pacte) coûte <b>+${pct(p * r)}</b>.`),
  curse({ id: 'armor', name: 'Carapace', icon: '◈', max: 2, points: 1, per: 0.2 }, (r, p) => `Les ennemis ordinaires portent une armure de <b>${pct(p * r)}</b> de leurs PV.`),
  curse({ id: 'timer', name: 'Sablier', icon: '⧗', max: 2, points: 1, per: 1 }, (r) => r > 0 ? `Chaque salle de combat doit être purifiée en <b>${TIMER_LIMITS[r - 1]} s</b> ; ensuite vous perdez <b>${TIMER_DPS} PV/s</b>.` : `Chaque salle de combat a un temps limite (${TIMER_LIMITS.join(' s puis ')} s) ; ensuite vous perdez ${TIMER_DPS} PV/s.`),
];

export type CurseRanks = Partial<Record<CurseId, number>>;

export const curseRank = (c: CurseRanks, id: CurseId) => c[id] ?? 0;

/** Total Fardeau of a set of curses. */
export function heat(c: CurseRanks): number {
  return CURSES.reduce((s, d) => s + curseRank(c, d.id) * d.points, 0);
}

export const MAX_HEAT = CURSES.reduce((s, d) => s + d.max * d.points, 0);

/** Multiplier on ash gained. */
export const heatAshMult = (c: CurseRanks) => 1 + heat(c) * HEAT_ASH;

/** Value of a curse at its current rank (0 when off). */
export const curseValue = (c: CurseRanks, id: CurseId) => {
  const d = CURSES.find((x) => x.id === id)!;
  return curseRank(c, id) * d.per;
};

/** Keeps only known curses at valid ranks. */
export function cleanCurses(raw: unknown): CurseRanks {
  const out: CurseRanks = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const d of CURSES) {
    const v = Math.floor(Number((raw as Record<string, unknown>)[d.id]) || 0);
    if (v > 0) out[d.id] = Math.min(d.max, v);
  }
  return out;
}
