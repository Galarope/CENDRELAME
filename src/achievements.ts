// Achievements ("Succès") and the codex of boons / forge upgrades picked during adventures.
import { SURVIVOR } from './balance';
import { BOONS } from './boons';
import { BIOMES, FORGE, META_UPGRADES, WEAPONS, metaLvl, type MetaSave, type WeaponId } from './data';

export interface AchievementDef { id: string; name: string; desc: string; icon: string }

const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
const SURVIVOR_NAMES = ['Tenir bon', 'Rempart vivant', 'Indestructible'];
const minutes = (t: number) => (t % 60 ? `${Math.floor(t / 60)} min ${t % 60} s` : `${t / 60} minutes`);

export const ACHIEVEMENTS: AchievementDef[] = [
  ...BIOMES.map((B, i) => ({ id: `boss_${i}`, name: `Tombeur de ${B.bossName}`, desc: `Vaincre ${B.bossName}, ${B.bossTitle}, au cours d’une aventure.`, icon: '☠' })),
  ...META_UPGRADES.map((u) => ({ id: `altar_${u.id}`, name: `${u.name} au maximum`, desc: `Porter « ${u.name} » à son niveau maximal à l’Autel des Cendres.`, icon: u.icon })),
  { id: 'altar_all', name: 'Autel accompli', desc: 'Porter toutes les améliorations de l’Autel des Cendres à leur niveau maximal.', icon: '✦' },
  ...WEAPON_IDS.map((w) => ({ id: `win_${w}`, name: ({ sword: 'Maître de la Lame', spear: 'Maître de la Lance', bow: 'Maître de l’Arc', axe: 'Maître de la Hache' } as Record<string, string>)[w] ?? WEAPONS[w].name, desc: `Finir le jeu avec ${WEAPONS[w].name}.`, icon: '♛' })),
  { id: 'win_all', name: 'Maître d’armes', desc: 'Finir le jeu avec chacune des armes.', icon: '♚' },
  { id: 'heat_5', name: 'Fardeau assumé', desc: 'S’évader avec un Fardeau d’au moins 5.', icon: '⚖' },
  { id: 'heat_12', name: 'Fardeau écrasant', desc: 'S’évader avec un Fardeau d’au moins 12.', icon: '⚖' },
  { id: 'heat_max', name: 'Toutes les malédictions', desc: 'S’évader avec chaque malédiction à son rang maximal.', icon: '☠' },
  { id: 'daily_play', name: 'Rendez-vous quotidien', desc: 'Terminer un Défi du jour.', icon: '☼' },
  { id: 'daily_win', name: 'Maître du jour', desc: 'S’évader lors d’un Défi du jour.', icon: '☀' },
  { id: 'champion', name: 'Tueur de champions', desc: 'Vaincre un Champion au cours d’une aventure.', icon: '♜' },
  ...SURVIVOR.achieveAt.map((t, i) => ({ id: `surv_${t}`, name: SURVIVOR_NAMES[i] ?? `Survivant ${i + 1}`, desc: `Survivre ${minutes(t)} en mode Survie.`, icon: '⧗' })),
  { id: 'codex_all', name: 'Codex complet', desc: 'Choisir au moins une fois chaque bienfait et chaque amélioration de la Forge.', icon: '❖' },
];

/** Everything that can be recorded in the codex: every boon and every forge upgrade. */
export const CODEX_IDS: string[] = [...BOONS.map((b) => b.id), ...FORGE.map((f) => f.id)];

export const hasAch = (m: MetaSave, id: string) => m.ach.includes(id);

/** Unlocks one achievement; returns its definition if it is new. */
export function unlock(m: MetaSave, id: string): AchievementDef | null {
  if (m.ach.includes(id)) return null;
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return null;
  m.ach.push(id);
  return def;
}

/** Unlocks every achievement whose condition follows from the save (altar, all weapons, codex). */
export function checkDerived(m: MetaSave): AchievementDef[] {
  const out: AchievementDef[] = [];
  const add = (id: string) => { const d = unlock(m, id); if (d) out.push(d); };
  for (const u of META_UPGRADES) if (metaLvl(m, u.id) >= u.max) add(`altar_${u.id}`);
  if (META_UPGRADES.every((u) => metaLvl(m, u.id) >= u.max)) add('altar_all');
  if (WEAPON_IDS.every((w) => m.ach.includes(`win_${w}`))) add('win_all');
  if (CODEX_IDS.every((id) => m.codex.includes(id))) add('codex_all');
  return out;
}

/** Records a boon / forge upgrade in the codex. Returns true if it was new. */
export function record(m: MetaSave, id: string): boolean {
  if (m.codex.includes(id)) return false;
  m.codex.push(id);
  return true;
}
