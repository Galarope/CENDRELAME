// Pixel art of the things in a room: projectiles, orbs, gems, urns, torches, weapon variants, and
// the merchant, the fountain and the altar. Drawn once, then stamped.
import { shade } from './art';
import { iconRows } from './icons';
import { TAU } from './math';
import { Grid, INK, Sculpt, cached, fromText, int, type Ramp } from './pixel';
import type { Bullet } from './types';

/** World units per pixel of characters and objects (the scenery uses PIX = 4). */
export const PX = 3;

/** Dark → light around one colour. */
export const rampOf = (c: string): Ramp => [shade(c, -0.6), shade(c, -0.3), c, shade(c, 0.45)];
const alpha = (hex: string, a: number) => ((int(hex) & 0xffffff) | (Math.round(a * 255) << 24)) >>> 0;

/** Copies a drawing with `m` empty pixels around it. */
function pad(g: Grid, m: number): Grid {
  const o = new Grid(g.w + 2 * m, g.h + 2 * m);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.set(x + m, y + m, g.get(x, y));
  return o;
}

/** A small glowing ball, lit from the top left. */
function ball(r: number, c: string): Grid {
  const n = Math.ceil(r) * 2 + 1;
  const m = (n - 1) / 2;
  const tone = ['#ffffff', shade(c, 0.5), c, shade(c, -0.3)].map(int);
  return new Grid(n, n).fill((x, y) => {
    const d = Math.hypot(x - m, y - m);
    if (d > r + 0.35) return 0;
    const q = Math.hypot(x - m + r * 0.22, y - m + r * 0.22);
    return q <= r * 0.42 ? tone[0] : q <= r * 0.78 ? tone[1] : q <= r * 1.12 ? tone[2] : tone[3];
  });
}

const SKULL = ['.ooooo.', 'ollllo.', 'olllllo', 'kklkklo', 'kklkklo', 'ollollo', '.olllo.', '.o.o.o.'];

/** Mine cart, seen from above and rolling right: k rim, w wood, o ore. */
const CART = [
  '..sss.....sss..',
  '.KKKKKKKKKKKKK.',
  'KWWWWWWWWWWWWWK',
  'KWkkkkkkkkkkkWK',
  'KWkooOooOOookWK',
  'KWkoOOooOooOkWK',
  'KWkOooOooOOokWK',
  'KWkkkkkkkkkkkWK',
  'KwwwwwwwwwwwwwK',
  '.KKKKKKKKKKKKK.',
  '..sss.....sss..',
];
/** A bundle of dynamite with its burning fuse. */
const STICK = ['......y.', '.....y..', '....k...', '.rrrrrr.', 'rRrrrrrr', 'kkkkkkkk', 'rRrrrrrr', '.rrrrrr.'];
const FLY = ['ww.ww', '.wkw.', '.kKk.', '..k..'];

/** An enemy projectile; `hard`: ringed in red (melee swings do not break it). It points right. */
export function bulletImage(shape: Bullet['shape'], color: string, r: number, hard: boolean): HTMLCanvasElement {
  const rp = Math.max(2, Math.round(r / PX));
  return cached(`b|${shape}|${color}|${rp}|${hard}`, () => {
    let g: Grid;
    if (shape === 'skull') g = fromText(SKULL, { o: color, l: shade(color, 0.6), k: INK });
    else if (shape === 'cart') g = fromText(CART, { K: '#4a4654', k: '#2a1c14', W: '#a87444', w: '#7a5230', s: '#8a8a98', o: shade(color, -0.45), O: color });
    else if (shape === 'stick') g = fromText(STICK, { r: '#c83a2a', R: '#ff8a6a', k: '#4a3a30', y: '#ffe08a' });
    else if (shape === 'fly') g = fromText(FLY, { w: '#e6f0d8', k: '#1c2a12', K: color });
    else if (shape === 'thorn') {
      // a ball of brambles: spikes all around
      const m = rp + 2;
      const t = [shade(color, 0.25), shade(color, -0.25), shade(color, -0.55)].map(int);
      g = new Grid(m * 2 + 1, m * 2 + 1).fill((x, y) => {
        const d = Math.hypot(x - m, y - m);
        const a = Math.atan2(y - m, x - m);
        if (d > rp - 0.4) return d < rp + 2.2 && Math.cos(a * 7) > 0.62 + (d - rp) * 0.14 ? int('#e8dca8') : 0;
        const w = Math.sin(a * 3 + d * 1.5) + Math.cos(x * 1.3 - y * 0.9);
        return w > 0.7 ? t[0] : w > -0.6 ? t[1] : t[2];
      });
    } else if (shape === 'spore') {
      // a puffball, swollen and speckled
      const m = rp + 1;
      const t = [shade(color, 0.5), color, shade(color, -0.35)].map(int);
      g = new Grid(m * 2 + 1, m * 2 + 1).fill((x, y) => {
        const d = Math.hypot(x - m, y - m);
        if (d > m) return 0;
        if ((x * 5 + y * 3) % 7 === 0 && d < m - 1) return int('#fff4c0');
        return x + y < m * 1.6 ? t[0] : x + y < m * 2.6 ? t[1] : t[2];
      });
    } else if (shape === 'icicle') {
      // a stalactite planted in the floor, point up
      const w = Math.max(3, rp);
      const h = rp * 4;
      const t = ['#ffffff', shade(color, 0.3), color, shade(color, -0.4)].map(int);
      g = new Grid(w * 2 + 1, h).fill((x, y) => {
        const half = (w * (y + 1.5)) / h * (y > h - 3 ? 1.1 : 1);
        const u = (x - w) / Math.max(0.6, half);
        return Math.abs(u) > 1 ? 0 : u < -0.45 ? t[1] : u < -0.1 ? t[0] : u < 0.5 ? t[2] : t[3];
      });
    } else if (shape === 'crescent') {
      const m = rp + 1;
      const t = ['#ffffff', color, shade(color, -0.3)].map(int);
      g = new Grid(m * 2 + 1, m * 2 + 1).fill((x, y) => {
        const d = Math.hypot(x - m, y - m);
        const cut = Math.hypot(x - m + rp * 0.55, y - m) / (rp * 0.9);
        return d > rp + 0.4 || cut < 1 ? 0 : d > rp - 0.8 ? t[0] : cut > 1.25 ? t[1] : t[2];
      });
    }
    else if (shape === 'blade' || shape === 'shard') {
      const L = Math.round(rp * (shape === 'blade' ? 2.6 : 2));
      const t = [shade(color, 0.7), color, shade(color, -0.35)].map(int);
      g = new Grid(L * 2 + 1, rp * 2 + 1).fill((x, y) => {
        const u = (x - L) / L;
        const v = (y - rp) / (rp * (shape === 'blade' ? 0.75 : 0.9));
        const tail = u < 0 ? -u * 1.35 : u;
        return tail + Math.abs(v) > 1 ? 0 : v < -0.05 ? t[0] : v < 0.4 ? t[1] : t[2];
      });
    } else if (shape === 'bubble') {
      const m = rp + 1;
      g = new Grid(m * 2 + 1, m * 2 + 1).fill((x, y) => {
        const d = Math.hypot(x - m, y - m);
        if (d > m + 0.3) return 0;
        if (d > m - 0.8) return int(shade(color, 0.45));
        return x + y < m * 2 - 1 && Math.hypot(x - m * 0.7, y - m * 0.7) < m * 0.32 ? int('#ffffff') : alpha(color, 0.5);
      });
    } else if (shape === 'fire') {
      const b = ball(rp, '#ffb040');
      const L = rp * 2;
      g = new Grid(b.w + L, b.h);
      const m = (b.h - 1) / 2;
      for (let y = 0; y < b.h; y++) for (let x = 0; x < L + rp; x++) {
        const k = x / (L + rp);
        if (Math.abs(y - m) <= rp * k * (0.75 + 0.25 * Math.sin(x * 2.1 + y))) g.set(x, y, int(k < 0.4 ? shade(color, -0.35) : k < 0.75 ? color : '#ffb040'));
      }
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.get(x, y)) g.set(x + L, y, b.get(x, y));
    } else g = ball(rp, color);
    g = pad(g, hard ? 3 : 1).outline('#1a0610');
    if (hard) g.outline('#ff3550').outline('#2a0410');
    return g.canvas();
  });
}

/** The Sort's orb, also used for soul crystals. */
export const orbImage = (color: string, rp: number) => cached(`o|${color}|${rp}`, () => pad(ball(rp, color), 1).outline(shade(color, -0.7)).canvas());

/** A soul shard: a cut gem, bigger when it is worth more. */
export const gemImage = (color: string, size: number) => cached(`g|${color}|${size}`, () => {
  const t = [shade(color, 0.75), shade(color, 0.25), color, shade(color, -0.4)].map(int);
  return pad(new Grid(size * 2 + 1, size * 3 + 1).fill((x, y) => {
    const u = (x - size) / (size + 0.4);
    const v = (y - size * 1.5) / (size * 1.5 + 0.4);
    if (Math.abs(u) + Math.abs(v) > 1) return 0;
    return u < 0 ? (v < 0 ? t[0] : t[2]) : v < 0 ? t[1] : t[3];
  }), 1).outline().canvas();
});

/** Breakable container: a pot, or a barrel in the regions that work or rot. */
export const urnImage = (color: string, barrel: boolean) => cached(`u|${color}|${barrel}`, () => {
  const s = new Sculpt(13, 15);
  const R = rampOf(color);
  if (barrel) {
    s.poly([[2, 3], [11, 3], [12, 8], [11, 14], [2, 14], [1, 8]], R, (u) => (Math.floor(u * 5) % 2 ? 0.6 : 0.2) - u * 0.5);
    s.rect(1, 5, 11, 1, '#6a6a78').rect(1, 11, 11, 1, '#6a6a78').dots('#b0b0c0', [2, 5], [3, 5], [2, 11], [3, 11]);
    s.ball(6.5, 3, 4.6, 1.8, R);
  } else {
    s.ball(6.5, 9, 5.4, 5.2, R);
    s.rect(4, 2, 5, 3, R[1]).rect(3, 1, 7, 1, R[3]).dots(R[0], [8, 3], [8, 4]);
    s.rect(2, 8, 9, 1, R[0]).dots(R[3], [3, 10], [5, 10], [7, 10], [9, 10]);
  }
  return s.outline().canvas();
});

const FLAMES = [
  ['...m...', '..mm...', '..mfm..', '.mffm..', '.mfhfm.', '.fhhhf.', '..fhf..'],
  ['....m..', '...mm..', '..mffm.', '..mfffm', '.mfhhfm', '.fhhhf.', '..fhf..'],
  ['...m...', '...mm..', '..mfm..', '.mfffm.', 'mfhhfm.', '.fhhhf.', '..fhf..'],
  ['..m....', '..mm...', '.mffm..', 'mfffm..', 'mfhhfm.', '.fhhhf.', '..fhf..'],
];
export const flameImage = (color: string, f: number) => cached(`f|${color}|${f}`, () => fromText(FLAMES[f], { m: shade(color, -0.35), f: color, h: '#fff6d0' }).canvas());
export const sconceImage = () => cached('sconce', () => fromText(['kkkkkkk', 'kaaabbk', '.kabbk.', '..kbk..', '..kbk..', '..kbk..', '...k...'], { k: INK, a: '#a07850', b: '#5a4030' }).canvas());

// ---- spears of the bought styles (the pack has a single one), blade up like the weapons of the pack
const W = { k: INK, w: '#ffffff', s: '#b8c4d8', S: '#74809c', D: '#444e68', g: '#ffe080', G: '#d89a30', o: '#8a5420', n: '#8a5a34', N: '#54331c', b: '#8ad0ff', B: '#3a78c0', r: '#e05050', R: '#8a2030' };
const shaft = (n: number, w: number) => Array.from({ length: n }, () => '.'.repeat((w - 4) >> 1) + 'knNk' + '.'.repeat(w - 4 - ((w - 4) >> 1)));
export const SPEARS: Record<string, Grid> = {
  /** a sun at the foot of a long golden point */
  spear_zenith: fromText(['.....k.....', '....kgk....', '....kgk....', '...kwgGk...', '...kwgGk...', '...kwgGk...', '...kwgGk...', '.k..kgk..k.', 'kGkkgggkkGk', '.kkgwwggkk.', '.kggwggGgk.', 'kGggggGGgGk', '.kkgGGGGkk.', 'kGkkGoGkkGk', '.k..koGk.k.', ...shaft(15, 11).map((r) => r.slice(0, 11)), '...kkkk....'], W),
  /** a broad glaive, half a shield */
  spear_guard: fromText(['....kk.....', '...kwsk....', '..kwssSk...', '..kwssSSk..', '.kwsssSSk..', '.kwssbSSSk.', '.kwsbBbSSk.', '.kwssbSSSk.', '.kwsssSSk..', '..kwssSSk..', '..kwssSk...', '...kssSk...', '..kkGGGkk..', '.kGggggGGk.', '..kkkkkkk..', ...shaft(15, 11), '...kkkk....'], W),
  /** a jousting lance: a cone and its guard */
  spear_charge: fromText(['.....k.....', '.....k.....', '....kwk....', '....kwk....', '....kwk....', '...kwrRk...', '...kwsSk...', '...kwsSk...', '...kwrRk...', '..kwssSSk..', '..kwssSSk..', '..kwrrRRk..', '..kwssSSk..', '.kwsssSSDk.', '.kwsssSSDk.', '.kwrrrRRRk.', '.kwsssSSDk.', '.kwsssSSDk.', 'kGggggGGGok', 'kGgggGGGook', '.kkkkkkkkk.', ...shaft(9, 11), '...kkkk....'], W),
};

// ---- the people and places of the quiet rooms
const STONE: Ramp = ['#3a3648', '#5e5870', '#8a8498', '#c0bccc'];
const HOOD: Ramp = ['#1a1220', '#33243a', '#50385a', '#7c5c86'];
const TABLE: Ramp = ['#3a2012', '#643a1e', '#96602e', '#cc9250'];
const BRASS: Ramp = ['#6a4010', '#b07820', '#e8b440', '#fff0a0'];

/** Le Marchand Sans Visage, behind his stall. */
export const merchantImage = (f: number) => cached(`merchant|${f}`, () => {
  const s = new Sculpt(42, 36);
  const b = f % 4 > 1 ? 1 : 0;
  s.poly([[12, 14 + b], [28, 14 + b], [31, 30], [9, 30]], HOOD, (u) => 0.8 - u * 1.1 + Math.sin(u * 14) * 0.2);
  s.ball(20, 11 + b, 8.5, 9, HOOD);
  s.ball(21, 12.5 + b, 5.6, 6, ['#060408', '#060408', '#0c0810', '#0c0810'], false);
  s.dots('#ffd27a', [19, 12 + b], [23, 12 + b]);
  s.limb(12, 18 + b, 8, 24, 2.4, 2, HOOD).limb(28, 18 + b, 32, 23, 2.4, 2, HOOD);
  // stall, its cloth and its goods
  s.poly([[2, 25], [40, 25], [40, 29], [2, 29]], TABLE, (u, v) => (v < 0.3 ? 0.9 : 0.3) - u * 0.2);
  s.poly([[3, 29], [39, 29], [39, 35], [3, 35]], ['#3a0e1c', '#6a1a2e', '#9a2e42', '#d06070'], (u) => (Math.floor(u * 9) % 2 ? 0.7 : 0.15));
  s.ball(8, 22.5, 2.4, 3, ['#5a1020', '#a02038', '#f04a5a', '#ffc0c0']).rect(7, 19, 2, 1, '#cbb894');
  s.ball(15, 23, 2.2, 2.2, ['#1a4a10', '#3a8a20', '#8ae050', '#e8ffc0']);
  s.ball(33, 23.5, 3, 2, BRASS).dots('#fff0a0', [31, 21], [34, 21]);
  // lantern on its pole
  s.limb(38, 25, 38, 7, 0.7, 0.7, TABLE).limb(38, 7, 34, 7, 0.7, 0.7, TABLE);
  s.rect(32, 9, 5, 6, '#5a4030').rect(33, 10, 3, 4, f % 2 ? '#ffd27a' : '#ffe8a0').dots('#ffffff', [34, 11]);
  return s.outline().canvas();
});

/** The Fontaine de Léthé; `used`: dry. */
export const fountainImage = (f: number, used: boolean) => cached(`fountain|${used ? 0 : f}|${used}`, () => {
  const s = new Sculpt(36, 34);
  const WATER: Ramp = used ? ['#1c1a24', '#24222e', '#2e2c3a', '#3a3848'] : ['#1a5a9a', '#2e8ad0', '#6ac8f8', '#ffffff'];
  s.ball(18, 25, 16, 7, STONE).ball(18, 23, 14, 5, STONE, false);
  s.shape(WATER, (x, y) => { const d = Math.hypot((x - 18) / 12.6, (y - 23) / 4); return d > 1 ? NaN : used ? 0.2 : Math.sin(d * 9 - (f / 4) * TAU) > 0.6 ? 0.9 : 0.5 - d * 0.7; }, false);
  s.limb(18, 23, 18, 11, 2.6, 2, STONE);
  s.ball(18, 11, 7, 3, STONE).ball(18, 10, 5.4, 1.8, WATER, false);
  s.limb(18, 9, 18, 4, 1.6, 1, STONE).ball(18, 3.5, 2, 2, used ? STONE : ['#1a5a9a', '#4aa8e8', '#a8e8ff', '#ffffff']);
  if (!used) for (const side of [-1, 1]) for (let k = 0; k < 7; k++) if ((k + f) % 4) s.dots(k % 2 ? '#a8e8ff' : '#ffffff', [18 + side * (6 + k * 0.35), 12 + k * 1.4]);
  return s.outline().canvas();
});

/** Autel du Pacte: horned altar and its violet flame, out once `used`. */
export const shrineImage = (f: number, used: boolean) => cached(`shrine|${used ? 0 : f}|${used}`, () => {
  const s = new Sculpt(34, 42);
  const DARK: Ramp = ['#1c1226', '#36244a', '#543a70', '#8060a4'];
  s.poly([[4, 38], [30, 38], [32, 41], [2, 41]], DARK, 0.2);
  s.poly([[7, 26], [27, 26], [28, 38], [6, 38]], DARK, (u) => 0.7 - u);
  s.poly([[3, 22], [31, 22], [31, 26], [3, 26]], DARK, (u, v) => 0.95 - v * 0.7 - u * 0.3);
  for (const side of [-1, 1]) s.path([[17 + side * 12, 22], [17 + side * 15, 17], [17 + side * 13, 12]], 1.8, 0.7, ['#6a5a52', '#a8967e', '#dccfb0', '#fff8e0']);
  const rune = used ? '#4a3468' : '#d8a0ff';
  s.dots(rune, [17, 28], [16, 29], [18, 29], [15, 30], [19, 30], [16, 31], [17, 31], [18, 31], [17, 32], [17, 33], [16, 34], [18, 34], [15, 28], [19, 28]);
  if (!used) {
    const sw = Math.sin((f / 4) * TAU);
    s.ball(17, 18, 4.4, 4.4, ['#5a1ea0', '#8a3ae0', '#c07bff', '#f0d8ff'], false);
    s.poly([[12.8, 18], [15 + sw, 8], [17 + sw * 2, 3], [19.5 + sw, 9], [21.2, 18]], ['#5a1ea0', '#8a3ae0', '#c07bff', '#f0d8ff'], (u, v) => 0.1 + v * 0.9 - Math.abs(u - 0.5), false);
    s.ball(17, 18.5, 2, 2.6, ['#f0d8ff', '#f8e8ff', '#ffffff', '#ffffff'], false);
  }
  return s.outline().canvas();
});

// ---- on the back wall
/** A banner in the colour of the region. */
export const bannerImage = (color: string) => cached(`banner|${color}`, () => {
  const R = rampOf(color);
  const s = new Sculpt(16, 18);
  s.poly([[3, 3], [13, 3], [13, 15], [10.5, 12.5], [8, 16], [5.5, 12.5], [3, 15]], [R[0], R[0], R[1], R[2]], (u, v) => 0.75 - u * 0.5 + Math.sin(u * 9) * 0.25 - v * 0.2);
  s.rect(3, 3, 10, 1, R[3]).dots(R[3], [8, 6], [7, 7], [9, 7], [6, 8], [10, 8], [7, 9], [9, 9], [8, 10], [8, 8]);
  s.rect(1, 1, 14, 2, '#a07850').rect(1, 2, 14, 1, '#5a4030').dots('#ffe0a0', [1, 1], [14, 1]);
  return s.outline().canvas();
});

/** A beast's mask spitting water (or blood) into a basin. */
export const wallFountainImage = (wall: readonly string[], red: boolean, f: number) => cached(`wf|${wall[2]}|${red}|${f}`, () => {
  const S: Ramp = [wall[1], wall[2], wall[3], wall[4]];
  const L: Ramp = red ? ['#7a1018', '#b82830', '#f05a48', '#ffc8a0'] : ['#1a5a9a', '#2e8ad0', '#6ac8f8', '#ffffff'];
  const s = new Sculpt(22, 28);
  s.poly([[4, 5], [7, 1], [15, 1], [18, 5], [18, 20], [4, 20]], S, 0.2);
  s.poly([[6, 6], [8.5, 3], [13.5, 3], [16, 6], [16, 20], [6, 20]], ['#0c0810', '#0c0810', '#0c0810', '#0c0810'], 0, false);
  s.ball(11, 7.5, 4.4, 4, S).ball(11, 10, 2.6, 2, S);
  s.dots(red ? '#ffb040' : '#a8f0ff', [9, 7], [13, 7]).dots('#0c0810', [10, 11], [11, 11], [12, 11]);
  for (let y = 11; y < 22; y++) for (let x = 10; x <= 12; x++) s.dots(L[(y * 2 + x - f * 2 + 40) % 8 < 2 ? 3 : x === 12 ? 1 : 2], [x, y]);
  s.ball(11, 23, 10, 4.6, S).ball(11, 21.5, 8, 2.6, L, false);
  s.shape(L, (x, y) => { const d = Math.hypot((x - 11) / 7.6, (y - 21.6) / 2.3); return d > 1 ? NaN : Math.sin(d * 8 - (f / 4) * TAU) > 0.55 ? 0.9 : 0.3; }, false);
  s.dots('#ffffff', [9 + (f % 2), 20], [13 - (f % 2), 21]);
  return s.outline().canvas();
});

/** A round badge holding a symbol: rewards, above the doors and in the rooms. */
export const badgeImage = (glyph: string, color: string) => cached(`badge|${glyph}|${color}`, () => {
  const rows = iconRows(glyph) ?? [];
  const [ring, dark, back, ink] = [color, shade(color, -0.5), '#0e0a12', INK].map(int);
  return new Grid(19, 19).fill((x, y) => {
    const d = Math.hypot(x - 9, y - 9);
    if (d > 9.4) return 0;
    if (d > 8.4) return ink;
    if (d > 7.4) return x + y < 19 ? ring : dark;
    if (rows[y - 4]?.[x - 4] && d < 7.2) return ring;
    return back;
  }).canvas();
});
