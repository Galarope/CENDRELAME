// What happened during a run: damage dealt per source, damage taken per source, guardian
// fights. Shown in the pause menu, at the end of a run and (live DPS) in training.
// Also: what the last adventures say about the build (history screen).
import type { RunRecord } from './data';

export interface BossTime { name: string; time: number }

/** How the adventures holding one thing (a boon, a style…) went. */
export interface GroupStat { key: string; runs: number; wins: number; /** average depth reached */ depth: number }

export interface HistoryStats {
  /** adventures counted: abandons are left out, they say nothing about the build */
  runs: number;
  /** average depth of those adventures */
  depth: number;
  /** damage per source, summed (each adventure keeps only its top sources) */
  dealt: [string, number][];
  totalDealt: number;
  /** by boon id, then by style id: most played first */
  boons: GroupStat[];
  styles: GroupStat[];
}

export function historyStats(history: RunRecord[]): HistoryStats {
  const H = history.filter((r) => r.cause !== 'Abandon');
  const dealt = new Map<string, number>();
  const boons = new Map<string, GroupStat>();
  const styles = new Map<string, GroupStat>();
  const add = (m: Map<string, GroupStat>, key: string, r: RunRecord) => {
    const g = m.get(key) ?? { key, runs: 0, wins: 0, depth: 0 };
    g.runs++;
    if (r.win) g.wins++;
    g.depth += r.depth; // a sum until the end
    m.set(key, g);
  };
  let totalDealt = 0;
  let depth = 0;
  for (const r of H) {
    totalDealt += r.totalDealt;
    depth += r.depth;
    for (const [k, v] of r.dealt) dealt.set(k, (dealt.get(k) ?? 0) + v);
    for (const id of new Set(r.boons.map((b) => b.id))) add(boons, id, r);
    add(styles, r.style, r);
  }
  const done = (m: Map<string, GroupStat>) => [...m.values()]
    .map((g) => ({ ...g, depth: g.depth / g.runs }))
    .sort((a, b) => b.runs - a.runs || b.wins - a.wins || b.depth - a.depth);
  return {
    runs: H.length,
    depth: H.length ? depth / H.length : 0,
    dealt: [...dealt.entries()].sort((a, b) => b[1] - a[1]),
    totalDealt,
    boons: done(boons),
    styles: done(styles),
  };
}

export interface LogSummary {
  dealt: [string, number][];
  taken: [string, number][];
  totalDealt: number;
  totalTaken: number;
  healed: number;
  hitsTaken: number;
  biggest: { value: number; source: string };
  bosses: BossTime[];
  champions: number;
}

/** Sliding window for the live DPS meter (training). */
const WINDOW = 5;

export class RunLog {
  private dealt = new Map<string, number>();
  private taken = new Map<string, number>();
  private recent: { t: number; v: number }[] = [];
  healed = 0;
  hitsTaken = 0;
  biggest = { value: 0, source: '' };
  bosses: BossTime[] = [];
  champions = 0;
  /** time the current guardian fight started (run time), or -1 */
  bossStart = -1;

  deal(source: string, v: number, now: number) {
    if (v <= 0) return;
    this.dealt.set(source, (this.dealt.get(source) ?? 0) + v);
    this.recent.push({ t: now, v });
    if (v > this.biggest.value) this.biggest = { value: v, source };
  }

  take(source: string, v: number) {
    if (v <= 0) return;
    this.taken.set(source, (this.taken.get(source) ?? 0) + v);
    this.hitsTaken++;
  }

  heal(v: number) { this.healed += Math.max(0, v); }

  /** Damage per second over the last few seconds. */
  dps(now: number): number {
    while (this.recent.length && this.recent[0].t < now - WINDOW) this.recent.shift();
    const sum = this.recent.reduce((s, r) => s + r.v, 0);
    return sum / WINDOW;
  }

  get totalDealt() { let s = 0; for (const v of this.dealt.values()) s += v; return s; }

  summary(): LogSummary {
    const sorted = (m: Map<string, number>) => [...m.entries()].map(([k, v]) => [k, Math.round(v)] as [string, number]).sort((a, b) => b[1] - a[1]);
    const dealt = sorted(this.dealt);
    const taken = sorted(this.taken);
    return {
      dealt, taken,
      totalDealt: dealt.reduce((s, x) => s + x[1], 0),
      totalTaken: taken.reduce((s, x) => s + x[1], 0),
      healed: Math.round(this.healed),
      hitsTaken: this.hitsTaken,
      biggest: { value: Math.round(this.biggest.value), source: this.biggest.source },
      bosses: [...this.bosses],
      champions: this.champions,
    };
  }
}
