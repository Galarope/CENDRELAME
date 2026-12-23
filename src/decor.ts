// The look of each region, painted in pixel art when a room is entered: floor, walls, pillars,
// props and the rock (or sky) beyond the walls. Purely visual, and drawn from the room's seed only:
// it never touches the game's random stream, so the Défi du jour builds the same rooms.
import type { Theme } from './data';
import { TAU, clamp, hash2 } from './math';
import { Grid, INK, cells, dim, fbm, fromText, int, valueNoise } from './pixel';

/** World units per pixel of the scenery. */
export const PIX = 4;
type Five = readonly [string, string, string, string, string];
type Paint = (x: number, y: number) => number;

interface Look {
  /** floor and wall tones, dark → light */
  floor: Five;
  wall: Five;
  /** what lies beyond the walls */
  mass: 'rock' | 'leaves' | 'stars' | 'clouds';
  /** light left in the dark corners of a room (each channel 0..255) */
  ambient: readonly [number, number, number];
  props: readonly PropId[];
}

export const LOOKS: Record<Theme, Look> = {
  crypt: { floor: ['#23202f', '#34304a', '#403b5a', '#4c476a', '#5e587e'], wall: ['#1c1828', '#3a3450', '#544c6e', '#726a90', '#9c94b8'], mass: 'rock', ambient: [112, 106, 150], props: ['skull', 'bones', 'candle', 'grave'] },
  forge: { floor: ['#1c0f0e', '#33191a', '#452322', '#582e29', '#704036'], wall: ['#1a0a0a', '#46201a', '#6e3424', '#9a4e30', '#d08048'], mass: 'rock', ambient: [142, 96, 88], props: ['embers', 'chain', 'anvil', 'slag'] },
  abyss: { floor: ['#0f262c', '#1a3c42', '#235055', '#2e656a', '#458488'], wall: ['#0a1c22', '#1c4448', '#2e6666', '#4a8c86', '#80c4b4'], mass: 'rock', ambient: [80, 126, 140], props: ['shell', 'starfish', 'weed', 'coral'] },
  frost: { floor: ['#50688a', '#6c86a8', '#86a0c0', '#9cb6d2', '#c2d8ea'], wall: ['#2a3c5c', '#506c94', '#7c9cc0', '#aecae2', '#eaf6ff'], mass: 'clouds', ambient: [140, 156, 200], props: ['shards', 'snow', 'frozen'] },
  citadel: { floor: ['#75654e', '#998668', '#af9b7a', '#c4b190', '#e0d0ae'], wall: ['#5a4a3a', '#8e7a5e', '#bca684', '#e0cea8', '#fff4d4'], mass: 'clouds', ambient: [178, 166, 184], props: ['feather', 'rubble', 'sunplate'] },
  garden: { floor: ['#1a2814', '#2a3e20', '#38522a', '#486734', '#648444'], wall: ['#16200f', '#364428', '#54643a', '#788850', '#a8b46e'], mass: 'leaves', ambient: [112, 136, 96], props: ['flowers', 'mushroom', 'tuft', 'tuft'] },
  mine: { floor: ['#241b13', '#3a2c1f', '#4b392a', '#5c4836', '#765f48'], wall: ['#1c140e', '#43321f', '#644c30', '#8a6c46', '#b8946a'], mass: 'rock', ambient: [134, 112, 92], props: ['pick', 'ore', 'lantern', 'slag'] },
  swamp: { floor: ['#1a2014', '#2a331f', '#37422a', '#465236', '#5e6c48'], wall: ['#141a10', '#343e28', '#4e5a3a', '#6e7a52', '#98a474'], mass: 'leaves', ambient: [104, 126, 92], props: ['reeds', 'bones', 'toadstool', 'tuft'] },
  grove: { floor: ['#122126', '#1e343a', '#294549', '#35585c', '#4d7678'], wall: ['#0e181c', '#2c3a3e', '#465a5a', '#64807a', '#94b0a4'], mass: 'leaves', ambient: [96, 118, 164], props: ['fern', 'glowcap', 'leaves', 'glowcap'] },
  void: { floor: ['#120b20', '#221735', '#2f2148', '#3d2c5c', '#543e7a'], wall: ['#0c0618', '#2a1a48', '#432c6c', '#644694', '#9a78cc'], mass: 'stars', ambient: [112, 92, 156], props: ['rune', 'floating', 'rune', 'eyelet'] },
};

const tones = (r: Five) => r.map(int);
const H = hash2;

// ---------------------------------------------------------------------
// Floors: one painter per region, for a room of w × h pixels
// ---------------------------------------------------------------------
const FLOORS: Record<Theme, (w: number, h: number, seed: number, T: number[]) => Paint> = {
  /** worn slabs, some engraved, cracked in places */
  crypt: (_w, _h, seed, T) => {
    const wear = fbm(26, seed);
    const crack = cells(19, seed + 3);
    return (x, y) => {
      const row = Math.floor(y / 16);
      const u = x + (row % 2) * 8;
      const pair = Math.floor(u / 32);
      const wide = H(pair, row, seed) < 0.35;
      const W = wide ? 32 : 16;
      const col = wide ? pair * 2 : Math.floor(u / 16);
      const lx = u - Math.floor(u / W) * W;
      const ly = y - row * 16;
      if (lx === 0 || ly === 0) return T[0];
      const n = wear(x, y);
      if (n > 0.6 && crack(x, y).edge < 0.05) return T[0];
      const id = H(col, row, seed + 1);
      const t = id < 0.3 ? 1 : id > 0.86 ? 3 : 2;
      if (lx === 1 || ly === 1) return T[Math.min(4, t + 1)];
      if (lx === W - 1 || ly === 15) return T[Math.max(0, t - 1)];
      // engraved: a cross in a frame
      if (!wide && id > 0.94) {
        const cx = Math.abs(lx - 8);
        const cy = Math.abs(ly - 8);
        if (Math.max(cx, cy) === 5 || (cx === 0 && cy < 4) || (ly === 6 && cx < 3)) return T[1];
      }
      return n < 0.3 && H(x, y, seed) < 0.25 ? T[t - 1] : T[t];
    };
  },
  /** basalt plates, embers dying in the cracks (dull on purpose: bright lava on the floor is a danger) */
  forge: (_w, _h, seed, T) => {
    const plates = cells(15, seed);
    const heat = fbm(44, seed + 2);
    const grain = valueNoise(3, seed + 4);
    const L = ['#4e1a12', '#7a2414', '#a8381a'].map(int);
    return (x, y) => {
      const c = plates(x, y);
      const e = c.edge;
      const hot = heat(x, y);
      if (e < 0.09) return hot > 0.62 ? L[e < 0.04 ? 2 : 1] : hot > 0.56 ? L[0] : T[0];
      const t = c.id < 0.35 ? 1 : c.id > 0.85 ? 3 : 2;
      if (e < 0.17) return c.dx + c.dy < 0 ? T[Math.min(4, t + 1)] : T[t - 1];
      return grain(x, y) > 0.8 ? T[t - 1] : T[t];
    };
  },
  /** wet cobbles, sand and still pools */
  abyss: (_w, _h, seed, T) => {
    const cob = cells(9, seed);
    const deep = fbm(40, seed + 1);
    const W = ['#14505c', '#1c6a74', '#2c8a90', '#7ae4d8'].map(int);
    const S = ['#3e6458', '#50786a', '#668e7c'].map(int);
    return (x, y) => {
      const n = deep(x, y);
      if (n > 0.64) {
        if (n < 0.655) return T[0];
        const rip = Math.sin(x * 0.32 + Math.sin(y * 0.21) * 2.2 + y * 0.9);
        return rip > 0.97 ? W[3] : rip > 0.75 ? W[2] : n > 0.72 ? W[0] : W[1];
      }
      if (n < 0.33) return H(x, y, seed) < 0.05 ? S[2] : Math.sin(y * 0.8 + x * 0.12 + n * 30) > 0.6 ? S[0] : S[1];
      const c = cob(x, y);
      if (c.edge < 0.12) return T[0];
      const t = c.id < 0.3 ? 1 : c.id > 0.85 ? 3 : 2;
      return c.dx + c.dy < -0.35 ? T[Math.min(4, t + 1)] : c.dx + c.dy > 0.4 ? T[t - 1] : T[t];
    };
  },
  /** wind-blown snow and patches of clear ice */
  frost: (_w, _h, seed, T) => {
    const drift = fbm(38, seed);
    const ice = fbm(52, seed + 7);
    const crack = cells(26, seed + 2);
    const I = ['#4a86b4', '#64a4cc', '#84c0e0', '#d0f0ff'].map(int);
    return (x, y) => {
      const k = ice(x, y);
      if (k > 0.6) {
        if (k < 0.615) return T[4];
        if (crack(x, y).edge < 0.03) return I[0];
        const d = (x + y * 2 + Math.floor(k * 40)) % 37;
        return d < 2 ? I[3] : d < 5 ? I[2] : I[1];
      }
      const n = drift(x + Math.sin(y * 0.09) * 6, y * 1.8);
      if (H(x, y, seed) < 0.004) return T[4];
      return n < 0.34 ? T[1] : n < 0.6 ? T[2] : n < 0.72 ? T[3] : T[4];
    };
  },
  /** veined marble in a chequer, a golden sun in the middle */
  citadel: (w, h, seed, T) => {
    const vein = cells(23, seed);
    const soft = fbm(30, seed + 1);
    const G = ['#8a6420', '#c89a38', '#f0cc68'].map(int);
    const cx = Math.floor(w / 32) * 16;
    const cy = Math.floor(h / 32) * 16;
    return (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 31) {
        const a = Math.atan2(y - cy, x - cx);
        if (d > 29 || (d > 23 && d < 24.4)) return G[1];
        if (d < 6) return d > 4.6 ? G[0] : G[2];
        if (d < 22 && Math.abs(((a / TAU) * 12 + 24) % 1 - 0.5) * 2 > 0.35 + d / 34) return G[d < 12 ? 1 : 0];
        return d > 24 ? T[1] : T[3];
      }
      const lx = x % 16;
      const ly = y % 16;
      const odd = (Math.floor(x / 16) + Math.floor(y / 16)) % 2;
      if (Math.min(lx, 16 - lx) + Math.min(ly, 16 - ly) < 3) return G[Math.min(lx, 16 - lx) + Math.min(ly, 16 - ly) === 0 ? 2 : 0];
      if (lx === 0 || ly === 0) return T[0];
      const t = odd ? 1 : 3;
      if (vein(x, y).edge < 0.03 && soft(x, y) > 0.45) return T[t === 3 ? 2 : 0];
      return lx === 1 || ly === 1 ? T[t + 1] : soft(x, y) < 0.36 ? T[Math.max(1, t - 1)] : T[t];
    };
  },
  /** overgrown lawn around the remains of a paved path */
  garden: (w, _h, seed, T) => {
    const lawn = fbm(30, seed);
    const edge = valueNoise(17, seed + 3);
    const slab = cells(11, seed + 5);
    const S = ['#262c1c', '#4e543a', '#62684a', '#7a8060'].map(int);
    const F = ['#ffd870', '#f0a0c0', '#d8e8ff'].map(int);
    return (x, y) => {
      const path = Math.abs(x - w / 2 - Math.sin(y * 0.05 + seed) * 9) + edge(x, y) * 22;
      if (path < 24) {
        const c = slab(x, y);
        if (c.id > 0.24 && c.edge > 0.13) return c.dx + c.dy < -0.3 ? S[3] : c.dx + c.dy > 0.45 ? S[1] : S[2];
        if (c.edge > 0.1 && c.id > 0.24) return S[0];
      }
      const r = H(x, y, seed);
      if (r < 0.0016) return F[Math.floor(r * 1875)];
      const n = lawn(x, y);
      const t = n < 0.36 ? 1 : n < 0.62 ? 2 : 3;
      // blades of grass: two pixels, light at the tip
      if (H(x, y, seed + 1) < 0.045) return T[Math.min(4, t + 1)];
      return H(x, y - 1, seed + 1) < 0.045 ? T[t] : H(x, y - 2, seed + 1) < 0.045 ? T[t - 1] : T[t];
    };
  },
  /** trodden earth, pebbles and a cart track */
  mine: (w, h, seed, T) => {
    const earth = fbm(24, seed);
    const stone = cells(7, seed + 1);
    const wood = ['#2e2014', '#4a3420', '#64482c'].map(int);
    const rail = ['#5a5a66', '#9a9aa6', '#30303a'].map(int);
    const tx = Math.round(w * (H(1, 1, seed) < 0.5 ? 0.2 : 0.8));
    const ty = Math.round(h * 0.62);
    /** the track: along one axis `d` across, `a` along */
    const track = (d: number, a: number): number => {
      const k = Math.abs(d);
      if (k === 5 || k === 4) return k === 5 ? rail[d < 0 ? 1 : 0] : rail[d < 0 ? 0 : 2];
      const m = ((a % 9) + 9) % 9;
      if (k < 9 && m < 3 && H(Math.floor(a / 9), 3, seed) > 0.12) return wood[m === 0 ? 2 : m === 1 ? 1 : 0];
      return 0;
    };
    return (x, y) => {
      const v = track(x - tx, y) || (H(2, 2, seed) < 0.5 ? track(y - ty, x) : 0);
      if (v) return v;
      const n = earth(x, y);
      const c = stone(x, y);
      const t = n < 0.38 ? 1 : n < 0.64 ? 2 : 3;
      if (c.id < 0.12) { const d = Math.hypot(c.dx, c.dy * 1.3); if (d < 0.26) return c.dx + c.dy < 0 ? T[4] : T[3]; if (d < 0.38 && c.dy > 0) return T[0]; }
      return H(x, y, seed) < 0.03 ? T[t - 1] : T[t];
    };
  },
  /** mud, stagnant water and lily pads */
  swamp: (_w, _h, seed, T) => {
    const mud = fbm(22, seed);
    const wet = fbm(46, seed + 2);
    const pad = cells(17, seed + 6);
    const W = ['#1e3024', '#28402c', '#345236', '#5c7c48'].map(int);
    const P = ['#2e6a2a', '#4a9038', '#7cc050'].map(int);
    return (x, y) => {
      const k = wet(x, y);
      if (k > 0.57) {
        if (k < 0.585) return T[0];
        const c = pad(x, y);
        const d = Math.hypot(c.dx, c.dy * 1.5);
        if (k > 0.6 && c.id < 0.4 && d < 0.24 && !(c.dx > 0 && Math.abs(c.dy) < 0.05)) return d > 0.19 ? P[0] : c.dx + c.dy < -0.1 ? P[2] : P[1];
        const b = H(x, y, seed);
        return b < 0.004 ? W[3] : Math.sin(x * 0.2 + y * 1.1 + k * 20) > 0.9 ? W[2] : k > 0.68 ? W[0] : W[1];
      }
      const n = mud(x, y);
      const t = n < 0.4 ? 1 : n < 0.63 ? 2 : 3;
      if (n > 0.6 && H(x, y, seed + 1) < 0.08) return T[4];
      return H(x, y, seed) < 0.04 ? T[t - 1] : T[t];
    };
  },
  /** moss and roots under a carpet of night leaves */
  grove: (_w, _h, seed, T) => {
    const moss = fbm(28, seed);
    const root = fbm(58, seed + 4);
    const R = ['#1e1a1c', '#3e3230', '#5a4840'].map(int);
    const L = ['#4a5aa0', '#7a6ab8', '#3a7a8a', '#a0b8e8'].map(int);
    return (x, y) => {
      const r = Math.abs(root(x, y) - 0.5);
      if (r < 0.011) return root(x, y - 1) < root(x, y) ? R[2] : R[1];
      if (r < 0.018) return R[0];
      // two-pixel leaves
      const a = H(x >> 1, y, seed + 2);
      if (a < 0.007) return L[Math.floor(a * 571)];
      const n = moss(x, y);
      const t = n < 0.37 ? 1 : n < 0.62 ? 2 : 3;
      return H(x, y, seed) < 0.05 ? T[t + 1] : H(x, y - 1, seed) < 0.05 ? T[t - 1] : T[t];
    };
  },
  /** great tiles adrift: some seams glow, and in places the slabs turn to glass over the stars */
  void: (_w, _h, seed, T) => {
    const gone = fbm(34, seed + 1);
    const V = ['#1a1030', '#6a3ab8', '#b884ff', '#e8d8ff'].map(int);
    return (x, y) => {
      const n = gone(x, y);
      const c = Math.floor(x / 24);
      const r = Math.floor(y / 24);
      const lx = x % 24;
      const ly = y % 24;
      if (lx === 0 || ly === 0) {
        const lit = lx === 0 ? H(c, r, seed + 2) : H(c, r, seed + 3);
        return lit < 0.2 ? V[(x + y) % 7 < 2 ? 2 : 1] : T[0];
      }
      if (n > 0.6) {
        const s = H(x, y, seed);
        return s < 0.01 ? V[3] : s < 0.03 ? V[1] : lx === 1 || ly === 1 ? T[1] : V[0];
      }
      const id = H(c, r, seed);
      const t = id < 0.35 ? 1 : id > 0.8 ? 3 : 2;
      if (lx === 1 || ly === 1) return T[t + 1];
      if (lx === 23 || ly === 23) return T[t - 1];
      // a rune carved in a few tiles
      if (id > 0.9) { const dx = Math.abs(lx - 12); const dy = Math.abs(ly - 12); if (dx + dy === 7 || (dx === 0 && dy < 4) || (dy === 0 && dx < 3)) return V[1]; }
      return T[t];
    };
  },
};

/** Darkens the floor in four steps along the walls (contact shadows). */
function contact(x: number, y: number, w: number): number {
  const top = y < 4 ? 0.5 : y < 8 ? 0.66 : y < 13 ? 0.82 : 1;
  const side = Math.min(x, w - 1 - x);
  return top * (side < 2 ? 0.7 : side < 5 ? 0.85 : 1);
}

export function paintFloor(theme: Theme, w: number, h: number, seed: number): HTMLCanvasElement {
  const p = FLOORS[theme](w, h, seed, tones(LOOKS[theme].floor));
  return new Grid(w, h).fill((x, y) => { const k = contact(x, y, w); return k < 1 ? dim(p(x, y), k) : p(x, y); }).canvas();
}

// ---------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------
/** The face of the back wall, w × h pixels (h = 18: 72 world units). */
export function paintWallFace(theme: Theme, w: number, h: number, seed: number): HTMLCanvasElement {
  const T = tones(LOOKS[theme].wall);
  const rock = cells(9, seed + 21);
  const grow = valueNoise(5, seed + 22);
  const brick: Paint = (x, y) => {
    const row = Math.floor(y / 6);
    const lx = (x + (row % 2) * 6) % 12;
    const ly = y % 6;
    if (lx === 0 || ly === 5) return T[0];
    const id = H(Math.floor((x + (row % 2) * 6) / 12), row, seed);
    const t = id < 0.2 ? 1 : id > 0.85 ? 3 : 2;
    return ly === 0 ? T[t + 1] : lx === 11 ? T[t - 1] : T[t];
  };
  const stone: Paint = (x, y) => {
    const c = rock(x, y * 1.4);
    if (c.edge < 0.12) return T[0];
    const t = c.id < 0.35 ? 1 : 2;
    return c.dy + c.dx < -0.3 ? T[t + 1] : c.dy > 0.4 ? T[t - 1] : T[t];
  };
  const hang = (x: number, reach: number) => Math.floor(grow(x, 3) * reach);
  const paints: Record<Theme, Paint> = {
    crypt: brick,
    forge: (x, y) => {
      // furnace mouths glow between the bricks
      const m = (x % 75) - 60;
      if (m > 0 && m < 12 && y > 6 && y < 15) { const e = Math.min(m, 12 - m, y - 6, 15 - y); return e === 1 ? T[0] : int(m % 3 === 0 ? '#2a0e0a' : y > 11 ? '#ffb040' : y > 9 ? '#ff6a1a' : '#a02a10'); }
      return brick(x, y);
    },
    abyss: (x, y) => (y < hang(x, 13) && H(x, y, seed) < 0.8 ? int(H(x, 0, seed) < 0.5 ? '#1e7a5a' : '#2ea070') : stone(x, y)),
    frost: (x, y) => {
      const drop = (x % 3 === 1 ? 1 : 0.55) * hang(Math.floor(x / 3) * 3, 14);
      if (y < drop) return int(y > drop - 2 ? '#ffffff' : x % 3 === 1 ? '#d8f4ff' : '#90c8e8');
      const c = brick(x, y);
      return (x + y * 2) % 29 < 2 ? T[4] : c;
    },
    citadel: (x, y) => {
      if (y < 2 || y > h - 3) return int(y === 0 || y === h - 2 ? '#fff0a8' : '#c8963a');
      const lx = x % 24;
      if (lx < 5) return T[[2, 4, 3, 2, 1][lx]];
      const e = Math.min(lx - 5, 23 - lx, y - 2, h - 3 - y);
      return e === 1 ? T[1] : e === 2 ? T[4] : (x * 3 + y * 5) % 41 < 2 ? T[2] : T[3];
    },
    garden: (x, y) => (y < 3 + hang(x, 14) && grow(x * 2, y * 2 + 40) > 0.24 ? int(['#1e3a18', '#2e5a22', '#4a8030', '#6ea844'][Math.floor(H(x, y, seed) * 4)]) : brick(x, y)),
    mine: (x, y) => {
      const lx = x % 37;
      const W = ['#2a1a0e', '#54361c', '#7c5430', '#a47646'].map(int);
      if (y < 4) return W[[3, 2, 1, 0][y]];
      if (lx < 5) return W[[2, 3, 2, 1, 0][lx]];
      return H(Math.floor(x / 2), Math.floor(y / 2), seed) < 0.012 ? int('#ffd050') : stone(x, y);
    },
    swamp: (x, y) => { const g = hang(x, 12); return y < g ? int(y === g - 1 ? '#a8d850' : x % 2 ? '#5a8a2a' : '#6ea034') : brick(x, y); },
    grove: (x, y) => {
      // a palisade of living trunks
      const lx = x % 11;
      const n = Math.floor(x / 11);
      if (lx === 0) return T[0];
      if (y < 2 + hang(x, 8)) return int(H(x, y, seed) < 0.4 ? '#3a7a78' : '#28565a');
      const t = lx < 3 ? 3 : lx < 7 ? 2 : lx < 9 ? 1 : 0;
      return H(x, Math.floor((y + n * 3) / 5), seed) < 0.2 ? T[Math.max(0, t - 1)] : T[t];
    },
    void: (x, y) => {
      const lx = x % 18;
      const n = Math.floor(x / 18);
      if (lx === 0 || y === 0) return T[0];
      if (lx === 1 || y === 1) return T[3];
      const gx = Math.abs(lx - 9);
      const gy = Math.abs(y - 9);
      if (n % 2 && (gx + gy === 5 || (gx < 2 && gy < 2))) return int(gx + gy === 5 ? '#8a50e0' : '#e0b8ff');
      return y > 14 ? T[1] : T[2];
    },
  };
  const p = paints[theme];
  return new Grid(w, h).fill((x, y) => (y >= h - 2 ? dim(p(x, y), 0.62) : p(x, y))).canvas();
}

/** The wall seen from above: `n` pixels thick, from its lit inner edge to its outer one. */
export const CAP = 6;
export function capTone(theme: Theme, d: number, along: number, seed: number): number {
  const T = tones(LOOKS[theme].wall);
  if (d >= CAP - 1) return int(INK);
  const chip = H(Math.floor(along / 9), 5, seed) < 0.12 ? 1 : 0;
  if (along % 9 === 0 && d > 0) return T[0];
  return T[Math.max(0, [4, 3, 3, 2, 1][d] - chip)];
}

const MASS = 96;
const masses = new Map<Theme, HTMLCanvasElement>();
/** Beyond the walls: a tile that repeats every MASS pixels. */
export function massTile(theme: Theme): HTMLCanvasElement {
  let c = masses.get(theme);
  if (c) return c;
  const L = LOOKS[theme];
  const T = tones(L.wall).map((v) => dim(v, 0.62));
  const kind = L.mass;
  const big = cells(12, 7, MASS / 12);
  const small = cells(6, 11, MASS / 6);
  const paint: Paint = kind === 'stars'
    ? (x, y) => { const s = H(x, y, 3); const m = big(x, y); return int(s < 0.004 ? '#ffffff' : s < 0.014 ? '#8a5ad8' : m.edge < 0.12 ? '#0b0518' : m.id < 0.3 ? '#0e0720' : '#080312'); }
    : kind === 'clouds'
      ? (x, y) => { const c2 = big(x, y * 2 % MASS); const t = Math.hypot(c2.dx, c2.dy); return dim(T[t < 0.35 ? 2 : t < 0.55 ? 1 : 0], 0.8); }
      : kind === 'leaves'
        ? (x, y) => { const c2 = small(x, y); return c2.edge < 0.14 ? dim(T[0], 0.7) : c2.dx + c2.dy < -0.2 ? T[2] : c2.id < 0.5 ? T[1] : dim(T[1], 0.8); }
        : (x, y) => { const c2 = big(x, y); return c2.edge < 0.09 ? dim(T[0], 0.6) : c2.edge < 0.2 && c2.dx + c2.dy < 0 ? T[1] : c2.id < 0.4 ? dim(T[1], 0.62) : dim(T[1], 0.75); };
  c = new Grid(MASS, MASS).fill(paint).canvas();
  masses.set(theme, c);
  return c;
}

// ---------------------------------------------------------------------
// Pillars: w × d pixels seen from above, over a face `FACE_PX` pixels high
// ---------------------------------------------------------------------
export const FACE_PX = 12;

export function paintPillar(theme: Theme, w: number, d: number, seed: number): HTMLCanvasElement {
  const T = tones(LOOKS[theme].wall);
  const c1 = cells(8, seed);
  const soft = fbm(9, seed + 2);
  const h = d + FACE_PX;
  const g = new Grid(w, h);
  /** distance to the border of the top, and light from the top left */
  const rim = (x: number, y: number) => Math.min(x, y, w - 1 - x, d - 1 - y);
  const brick: Paint = (x, y) => {
    const row = Math.floor(y / 5);
    const lx = (x + (row % 2) * 5) % 10;
    if (lx === 0 || y % 5 === 4) return T[0];
    return y % 5 === 0 ? T[3] : T[H(Math.floor((x + (row % 2) * 5) / 10), row, seed) < 0.3 ? 1 : 2];
  };
  const LEAF = (theme === 'garden' ? ['#16300f', '#25501a', '#3a7426', '#5c9a38', '#90c858'] : ['#12262c', '#1e4046', '#2e5e62', '#4a8684', '#84bcb0']).map(int);
  const leaf: Paint = (x, y) => {
    const c = c1(x * 1.7, y * 1.7);
    if (c.edge < 0.16) return LEAF[0];
    return LEAF[c.dx + c.dy < -0.35 ? 4 : c.dx + c.dy < 0 ? 3 : c.id < 0.5 ? 2 : 1];
  };
  /** top(x, y) and face(x, y from the ridge) of each region */
  const P: Record<Theme, { top: Paint; face: Paint; round: number }> = {
    // a tomb: moulded lid, a cross in relief
    crypt: {
      round: 0, face: brick,
      top: (x, y) => {
        const r = rim(x, y);
        if (r < 2) return T[x < 2 || y < 2 ? 4 : 2];
        if (r === 2) return T[0];
        const cx = Math.abs(x - (w - 1) / 2);
        const cy = y - d * 0.5;
        const arm = Math.min(w, d) * 0.3;
        if (Math.min(w, d) > 11 && ((cx < 1.6 && Math.abs(cy) < arm) || (cx < arm * 0.72 && Math.abs(cy + arm * 0.32) < 1.6))) return T[cx < 1 && cy < -arm + 1.5 ? 4 : 3];
        return T[soft(x, y) < 0.35 ? 1 : 2];
      },
    },
    // a block of basalt split by lava
    forge: {
      round: 1,
      top: (x, y) => { const c = c1(x, y); const r = rim(x, y); if (r > 1 && c.edge < 0.12) return int(c.edge < 0.05 ? '#ffd060' : '#ff6a1a'); return r === 0 ? T[3] : T[c.id < 0.4 ? 1 : 2]; },
      face: (x, y) => { const len = H(Math.floor(x / 2), 1, seed) < 0.22 ? 3 + H(Math.floor(x / 2), 2, seed) * 8 : 0; return y < len ? int(y < len - 2 ? '#ff7a1e' : '#ffd060') : c1(x, y + d).edge < 0.12 ? T[0] : T[y < 2 ? 2 : 1]; },
    },
    // a reef: rock crusted with coral
    abyss: {
      round: 3,
      top: (x, y) => { const c = c1(x * 1.3, y * 1.3); if (c.id < 0.26 && Math.hypot(c.dx, c.dy) < 0.36) return int(c.dx + c.dy < 0 ? '#ffb090' : c.id < 0.13 ? '#e8607a' : '#f08a4a'); return c.edge < 0.12 ? T[0] : T[c.dx + c.dy < -0.2 ? 3 : 2]; },
      face: (x, y) => { const c = c1(x * 1.3, (y + d) * 1.3); return y < soft(x * 2, 1) * 9 ? int(x % 2 ? '#2ea070' : '#1e7a5a') : c.edge < 0.14 ? T[0] : T[1]; },
    },
    // clear ice in facets
    frost: {
      round: 2,
      top: (x, y) => { const c = c1(x * 0.8, y * 0.8); return c.edge < 0.06 ? int('#ffffff') : int(['#8cc8ec', '#a8dcf6', '#c8ecff', '#74b4de'][Math.floor(c.id * 4)]); },
      face: (x, y) => { const c = c1(x * 0.8, (y * 0.5 + d) * 0.8); return c.edge < 0.05 ? int('#c8ecff') : int(['#4a8cc0', '#5c9ed0', '#3c78ac', '#6cb0de'][Math.floor(c.id * 4)]); },
    },
    // a marble plinth edged with gold
    citadel: {
      round: 0,
      top: (x, y) => { const r = rim(x, y); return r === 0 ? T[4] : r === 1 ? int('#d8a840') : r === 2 ? T[2] : c1(x * 0.6, y * 0.6).edge < 0.05 ? T[2] : T[3]; },
      face: (x, y) => (y < 2 || y > FACE_PX - 3 ? int(y === 0 || y === FACE_PX - 2 ? '#fff0a8' : '#b88630') : T[[4, 3, 2, 1][x % 4]]),
    },
    // a clipped hedge
    garden: { round: 2, top: (x, y) => { const f = H(x, y, seed); return f < 0.012 ? int(f < 0.006 ? '#ffd0e8' : '#ff80a8') : leaf(x, y); }, face: (x, y) => (y > FACE_PX - 3 ? T[x % 7 === 0 ? 0 : 2] : dim(leaf(x, y + d), 0.72)) },
    // a rock veined with gold, shored up with timber
    mine: {
      round: 1,
      top: (x, y) => { const c = c1(x, y); if (c.id < 0.22 && Math.hypot(c.dx, c.dy) < 0.3) return int(c.dx + c.dy < 0 ? '#fff0a0' : '#e8a830'); return c.edge < 0.1 ? T[0] : T[c.dx + c.dy < -0.2 ? 3 : 2]; },
      face: (x, y) => (x < 3 || x > w - 4 || y < 2 ? int(['#a47646', '#7c5430', '#54361c'][y < 2 ? y : x < 3 ? x : w - 1 - x]) : c1(x, y + d).edge < 0.12 ? T[0] : T[1]),
    },
    // a mound of mud and moss, toadstools on top
    swamp: {
      round: 3,
      top: (x, y) => { const c = c1(x, y); const m = Math.hypot(c.dx, c.dy); if (c.id < 0.2 && m < 0.4) return int(m < 0.12 ? '#fff0d8' : c.dy > 0.2 ? '#6a2030' : '#c84a50'); const n = soft(x, y); return n > 0.52 ? int(H(x, y, seed) < 0.3 ? '#7ca040' : '#5a7e30') : T[n < 0.35 ? 1 : 2]; },
      face: (x, y) => (y < soft(x * 2, 1) * 10 ? int(x % 2 ? '#5a7e30' : '#466626') : T[H(x, y >> 1, seed) < 0.25 ? 0 : 1]),
    },
    // a felled giant: rings and bark
    grove: {
      round: 3,
      top: (x, y) => {
        const r = rim(x, y);
        if (r < 2) return int(r === 0 ? '#5a4a44' : '#3a2e2c');
        const e = Math.hypot((x - w / 2) / (w / 2), (y - d / 2) / (d / 2)) + (soft(x, y) - 0.5) * 0.25;
        if (e > 0.96 || soft(x + 40, y) > 0.68) return leaf(x, y);
        return int(['#b89a78', '#9a7c5e'][Math.floor(Math.max(0, e) * Math.min(w, d) * 0.28) % 2]);
      },
      face: (x, y) => (y < soft(x * 2, 1) * 7 ? leaf(x, y + d) : int(['#5a4a44', '#463834', '#342826', '#463834', '#241c1c'][(x + (H(x >> 2, y >> 2, seed) < 0.3 ? 1 : 0)) % 5])),
    },
    // a monolith of obsidian, runes lit from within
    void: {
      round: 0,
      top: (x, y) => { const r = rim(x, y); if (r === 0) return T[4]; if (r === 3) return int((x + y) % 5 < 3 ? '#9a5cf0' : '#5a2ca8'); return T[r < 3 ? 2 : 1]; },
      face: (x, y) => { const gx = x % 9; const on = (gx === 4 && y > 2 && y < 9) || (y === 3 + (Math.floor(x / 9) % 3) * 2 && gx > 2 && gx < 7); return on ? int(y < 5 ? '#e0b8ff' : '#a060ff') : T[y === 0 ? 3 : gx === 0 ? 0 : 1]; },
    },
  };
  const { top, face, round } = P[theme];
  const cut = (x: number, y: number, hh: number) => {
    const cx = Math.min(x, w - 1 - x);
    const cy = Math.min(y, hh - 1 - y);
    return cx + cy < round + (round > 1 ? Math.floor(H(cx, cy + (y > hh / 2 ? 9 : 0) + (x > w / 2 ? 20 : 0), seed) * 2) : 0);
  };
  g.fill((x, y) => {
    if (cut(x, y, h)) return 0;
    if (y < d && !(round && d > 6 && cut(x, y, d) && y > d / 2)) return top(x, y);
    const f = y - d;
    const v = f < 0 ? face(x, 0) : face(x, f);
    return f > FACE_PX - 3 ? dim(v, 0.7) : v;
  });
  // ink on the border, inside the drawing: its size stays that of the obstacle
  const src = g.d.slice();
  const empty = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || src[y * w + x] === 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!empty(x, y) && (empty(x - 1, y) || empty(x + 1, y) || empty(x, y - 1) || empty(x, y + 1))) g.set(x, y, int(INK));
  return g.canvas();
}

// ---------------------------------------------------------------------
// Props: flat decoration, never in the way
// ---------------------------------------------------------------------
const PAL = { k: INK, w: '#fff4dc', b: '#cbb894', d: '#8a7860', g: '#ffd050', o: '#ff8a2a', r: '#d04040', R: '#7a2028', p: '#c07bff', P: '#6a3ab8', c: '#a8ecff', C: '#5aa8d8', s: '#9a9aae', S: '#5a5a70', D: '#34344a', l: '#7cc050', L: '#3e7a30', m: '#24481e', t: '#8affd8', T: '#2ea08a', n: '#8a5a34', N: '#4e3220', f: '#f0a0c0', i: '#e8f8ff', y: '#fff0a0', a: '#a88434', A: '#806226', e: '#c8a450' };
export type PropId = 'skull' | 'bones' | 'candle' | 'grave' | 'embers' | 'chain' | 'anvil' | 'slag' | 'shell' | 'starfish' | 'weed' | 'coral' | 'shards' | 'snow' | 'frozen' | 'feather' | 'rubble' | 'sunplate' | 'flowers' | 'mushroom' | 'tuft' | 'pick' | 'ore' | 'lantern' | 'reeds' | 'toadstool' | 'fern' | 'glowcap' | 'leaves' | 'rune' | 'floating' | 'eyelet';

/** `light`: colour of the halo of a prop that glows. */
const PROPS: Record<PropId, { art: string[]; light?: string }> = {
  skull: { art: ['.kkkkk.', 'kwwwwbk', 'kwwwwbk', 'kkwkkbk', 'kwwwbbk', '.kbkbk.', '..kkk..'] },
  bones: { art: ['.kk....kk.', 'kwwk..kwbk', '.kwwkkwbk.', '..kkwwkk..', '.kwbkkwwk.', 'kwbk..kwbk', '.kk....kk.'] },
  candle: { art: ['....y....', '....g....', '....o....', '.y.kwk...', '.o.kwbk..', 'kwkkwbkk.', 'kbkkwbkwk', 'kbbkbbkbk', '.kkkkkkk.'], light: '#ffb050' },
  grave: { art: ['..kkkkkk..', '.kssssSSk.', 'kssssssSSk', 'kssSSSsSSk', 'ksssSssSSk', 'ksssSssSSk', 'kssssssSSk', 'kssssssSDk', 'kDDDDDDDDk', '.kkkkkkkk.'] },
  embers: { art: ['...o.....', '.k.g.kk..', 'kNogokNk.', '.kgyogokk', 'kNkogyoNk', '.kkNokkk.'], light: '#ff7a2a' },
  chain: { art: ['.kkk........', 'ksSkkk......', 'kSksskkkk...', '.kkkSksskkk.', '...kkkSkssSk', '......kkkSkk', '........kk..'] },
  anvil: { art: ['kkkkkkkkkkk.', 'kssssssssSSk', '.kkSSSSSSkk.', '...kSSSDk...', '...kSSDDk...', '..kSSSDDDk..', '..kkkkkkkk..'] },
  slag: { art: ['...kkk...', '.kkSSDk..', 'kSSsSDDk.', 'kSsSSDDDk', 'kDSDDDDDk', '.kkkkkkk.'] },
  shell: { art: ['...kkk...', '.kkfffkk.', 'kfwfwfwfk', 'kfwfwfwrk', '.kfwfwrk.', '..kfwrk..', '...kkk...'] },
  starfish: { art: ['....k....', '...kok...', 'kkkoookkk', 'koogogook', '.kkooork.', '.kookork.', 'kook.kork', '.kk...kk.'] },
  weed: { art: ['..T...t..', '.T..T..T.', '.TT.T.TT.', '..TT.TT..', 'T..TTT..t', '.TT.T.TT.', '..TTTTT..', '...kkk...'] },
  coral: { art: ['.kk..k.kk.', 'krrkkrkrRk', '.krrkrrRk.', '..krrrRk.k', 'kk.krrkkrk', 'krkkrrrrRk', '.krrrRkkk.', '...krRk...', '...kkkk...'] },
  shards: { art: ['....k.....', '...kik.k..', '...kiCkik.', '.k.kiCkiCk', 'kikkiCkiCk', 'kiCkiCkiCk', 'kiCkccCkCk', '.kkkkkkkk.'], light: '#8ad8ff' },
  snow: { art: ['....iiii....', '..iiiiiiii..', '.iiiiiiiiii.', 'iiiiiiiiiicc', '.cciiiiccc..', '...cccc.....'] },
  frozen: { art: ['..kkkkkk..', '.kiccccCk.', 'kicckkccCk', 'kckwwbkcCk', 'kckwkbkcCk', 'kcckbkccCk', 'kCccccccCk', '.kkkkkkkk.'] },
  feather: { art: ['.......ww', '.....wwwb', '...wwwbb.', '..wwbwb..', '.wbwwb...', 'wbwbb....', 'db.......', 'd........'] },
  rubble: { art: ['..kkkk....', '.kwwbbkkk.', 'kwwbbdkwbk', 'kwbbddkbdk', 'kkkkkkkkdk', 'kwbkkwbbkk', '.kkkkkkkk.'] },
  sunplate: { art: ['....A....', '.A.aaa.A.', '..aeeea..', '.aeaaaea.', 'AaeaAaeaA', '.aeaaaea.', '..aeeea..', '.A.aaa.A.', '....A....'] },
  flowers: { art: ['.f...y....', 'fyf.ygy.f.', '.f.l.y.fyf', '.l.ll.l.f.', '..lLllL.l.', '.LlLLlLL..', '...LmLL...'] },
  mushroom: { art: ['..kkkk...', '.krwrrk..', 'krrrwrRk.', 'kwrrrrRk.', '.kkbbkkkk', '..kwbkrRk', '..kwbkkbk', '...kkkkk.'] },
  tuft: { art: ['.l....l..', '.L.l..L.l', 'lL.Ll.L.L', '.LlLL.LlL', '..LLmLLL.', '...mmmm..'] },
  pick: { art: ['..kkkkkk...', '.ksssssSk..', 'ksskkknSSk.', 'kSk..kNnkSk', '.k..kNnk.kk', '...kNnk....', '..kNnk.....', '.kNnk......', '.kkk.......'] },
  ore: { art: ['...kkkk..', '.kkSggDk.', 'kSSSyoDDk', 'kgySSSDgk', 'kogSgyDok', '.kkkkkkk.'] },
  lantern: { art: ['..kkk..', '.k...k.', '.kkkkk.', 'kNnnnNk', 'kNygyNk', 'kNgwgNk', 'kNygyNk', 'kNnnnNk', '.kkkkk.'], light: '#ffc060' },
  reeds: { art: ['..N....N.', '..n..N.n.', '..n..n.N.', '..L..n.L.', 'l.L..L.L.', 'Ll.L.L.Ll', '.L.L.LL.L', '.LLLLLLL.', '..mmmmm..'] },
  toadstool: { art: ['...kkkk..', '.kkPppPk.', 'kPpwppPPk', 'kpppPwpPk', '.kkkbbkk.', '...kwbk..', '...kkkk..'], light: '#a060e0' },
  fern: { art: ['T...T...T', 'TT.TtT.TT', '.TT.T.TT.', 'T.TTTTT.T', '.TT.T.TT.', '..TTTTT..', '...kTk...'] },
  glowcap: { art: ['...ttt...', '.tttwttt.', 'tTttttTTt', '...bw....', '.tt.bw.t.', 'tTTtbwtTt', '..w.bw.w.', '..kkkkkk.'], light: '#6affe0' },
  leaves: { art: ['..CC......', '.CcC...P..', '..C...PpP.', '.....C.P..', 'P...CcC...', 'pP...C....'] },
  rune: { art: ['...ppp...', '.pP...Pp.', '.P..p..P.', 'p..ppp..p', 'p.p.p.p.p', 'p...p...p', '.P..p..P.', '.pP...Pp.', '...ppp...'], light: '#a060ff' },
  floating: { art: ['...kkkk..', '.kkpPPDk.', 'kpPPPDDDk', '.kPPDDDk.', '..kPDDk..', '...kDk...', '....k....'], light: '#6a3ab8' },
  eyelet: { art: ['..kkkkk..', '.kwwwwwk.', 'kwwrkrwwk', '.kwwrwwk.', '..kkkkk..'] },
};

const propArt = new Map<PropId, HTMLCanvasElement>();
export function propImage(id: PropId): HTMLCanvasElement {
  let c = propArt.get(id);
  if (!c) { c = fromText(PROPS[id].art, PAL).canvas(); propArt.set(id, c); }
  return c;
}
export const PROP_IDS = Object.keys(PROPS) as PropId[];
export const propLight = (id: PropId) => PROPS[id].light;

/** Where the props of a room go: near walls and pillars rather than in the open. World units. */
export function placeProps(theme: Theme, w: number, h: number, seed: number, free: (x: number, y: number) => boolean): { id: PropId; x: number; y: number; flip: boolean }[] {
  const ids = LOOKS[theme].props;
  const n = Math.round(clamp((w * h) / 42000, 8, 60));
  const out: { id: PropId; x: number; y: number; flip: boolean }[] = [];
  for (let k = 0; k < n * 3 && out.length < n; k++) {
    const side = H(k, 90, seed);
    const a = H(k, 91, seed);
    const b = H(k, 92, seed);
    const inset = 34 + b * 46;
    const x = side < 0.35 ? inset : side < 0.7 ? w - inset : 60 + a * (w - 120);
    const y = side < 0.7 ? 70 + a * (h - 130) : 40 + b * (h - 90);
    if (!free(x, y) || out.some((o) => Math.hypot(o.x - x, o.y - y) < 60)) continue;
    out.push({ id: ids[Math.floor(H(k, 93, seed) * ids.length)], x: Math.round(x / PIX) * PIX, y: Math.round(y / PIX) * PIX, flip: H(k, 94, seed) < 0.5 });
  }
  return out;
}

// ---------------------------------------------------------------------
// Doors
// ---------------------------------------------------------------------
/** An archway 32 × 20 pixels: barred, or open on the colour of its reward. */
export function paintDoor(theme: Theme, open: boolean, color: string): HTMLCanvasElement {
  const T = tones(LOOKS[theme].wall);
  const lit = int(color);
  const W = 32;
  const Hh = 20;
  const g = new Grid(W, Hh);
  g.fill((x, y) => {
    const dx = Math.abs(x - 15.5);
    const r = y < 11 ? Math.hypot(dx, (11 - y) * 1.15) : dx;
    if (r > 15.6) return 0;
    if (r > 14.6) return int(INK);
    if (r > 11.6) {
      const joint = y < 11 ? Math.floor(Math.atan2(11 - y, dx) * 5) : y % 5 === 0 ? 1 : 0;
      if (y < 11 ? Math.abs(Math.atan2(11 - y, dx) * 5 - joint) < 0.12 : joint) return T[0];
      if (dx < 2.6 && y < 4) return open ? lit : T[3];
      return T[r > 13.4 ? 4 : r > 12.4 ? 3 : 2];
    }
    if (r > 10.8) return int(INK);
    if (open) return dim(lit, [0.08, 0.12, 0.18, 0.28, 0.42, 0.62][clamp(Math.floor((y - 1) / 3), 0, 5)]);
    const bar = Math.round(x) % 5;
    return bar === 1 ? int('#7a6a72') : bar === 2 ? int('#3e3440') : y === 13 || y === 7 ? int('#54464e') : int('#07040a');
  });
  return g.canvas();
}

