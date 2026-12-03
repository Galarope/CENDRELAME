// What happened during a run: damage dealt per source, damage taken per source, guardian
// fights. Shown in the pause menu, at the end of a run and (live DPS) in training.

export interface BossTime { name: string; time: number }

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
