// Player options (comfort & accessibility), saved in localStorage.
import type { Action } from './input';

const KEY = 'cendrelame.options';

/** One key binding: the physical key code, and the label shown to the player. */
export interface Bind { code: string; label: string }

export interface Options {
  /** screen shake strength, 0..1 */
  shake: number;
  /** fewer particles and no full-screen flashes */
  reducedFx: boolean;
  /** rooms lit by torches, fire and magic rather than evenly */
  lighting: boolean;
  /** symbols on status effects and elite variants, on top of the colours */
  colorblind: boolean;
  /** live damage-per-second meter during adventures (always on in training) */
  dpsMeter: boolean;
  /** custom keyboard bindings (primary key of each action) */
  keys: Partial<Record<Action, Bind>>;
}

function load(): Options {
  const def: Options = { shake: 1, reducedFx: false, lighting: true, colorblind: false, dpsMeter: false, keys: {} };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Options>;
    const keys: Options['keys'] = {};
    if (s.keys && typeof s.keys === 'object') {
      for (const [a, b] of Object.entries(s.keys)) if (b && typeof b.code === 'string') keys[a as Action] = { code: b.code, label: String(b.label ?? b.code) };
    }
    return {
      shake: typeof s.shake === 'number' ? Math.max(0, Math.min(1, s.shake)) : 1,
      reducedFx: !!s.reducedFx,
      lighting: s.lighting !== false,
      colorblind: !!s.colorblind,
      dpsMeter: !!s.dpsMeter,
      keys,
    };
  } catch {
    return def;
  }
}

export const options: Options = load();

export function saveOptions() {
  try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* storage unavailable */ }
}
