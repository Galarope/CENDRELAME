// Pixel-art guardians drawn in code: the 0x72 pack has three large creatures, for ten guardians.
// Each one is a pose function: frame 0..3, standing or moving, facing right.
import { TAU } from './math';
import { INK, Sculpt, sheetOf, type Grid, type Ramp, type Sheet } from './pixel';

type Pose = (f: number, run: boolean) => Grid;

const BONE: Ramp = ['#6a5a52', '#a8967e', '#dccfb0', '#fff8e0'];
const GOLD: Ramp = ['#6a3a10', '#b8741e', '#f0b83a', '#fff0a0'];
const IRON: Ramp = ['#2a2a38', '#4e5266', '#868ca4', '#d0d8e8'];
const WOOD: Ramp = ['#2e1a10', '#54331c', '#7e5230', '#b0804e'];

/** Breathing: 0, 0, 1, 1 (or a stride when moving). */
const breath = (f: number) => (f >> 1) & 1;
const sway = (f: number, k = 0) => Math.sin((f / 4) * TAU + k);

/** Morthra — a tall shroud, a skull under the hood and a scythe. */
const morthra: Pose = (f, run) => {
  const s = new Sculpt(46, 46);
  const b = breath(f);
  const w = sway(f) * (run ? 2.2 : 1);
  const SHROUD: Ramp = ['#1a0e2a', '#33204e', '#523680', '#8a62c0'];
  const DARK: Ramp = ['#0e0818', '#1c1230', '#2c1e48', '#46306c'];
  // scythe behind
  s.limb(35, 43, 33, 5, 0.9, 0.9, WOOD);
  s.poly([[33, 3], [22, 1], [11, 6], [6, 13], [15, 9], [25, 7], [34, 8]], IRON, (u, v) => 0.95 - v * 1.1);
  // shroud, torn at the hem
  s.poly([[13, 20 + b], [31, 20 + b], [36 + w, 41], [33 + w, 45], [30 + w, 41], [26 + w, 45], [22 + w, 41], [18 + w, 45], [14 + w, 41], [10 + w, 45], [8 + w, 40]], SHROUD, (u, v) => 0.75 - u * 1.1 + Math.sin(u * 16 + f) * 0.28 - v * 0.15);
  s.poly([[19, 24 + b], [25, 24 + b], [27 + w, 42], [18 + w, 42]], DARK, 0.1);
  // shoulders and hood
  s.ball(22, 20 + b, 11, 6, SHROUD);
  s.ball(22, 12 + b, 8, 9, SHROUD);
  s.ball(24, 13 + b, 5.6, 6.6, ['#07040c', '#07040c', '#0d0716', '#0d0716'], false);
  // skull
  s.ball(24.5, 12.5 + b, 4, 4.2, BONE, false);
  s.rect(22, 16 + b, 5, 2, '#dccfb0').dots(INK, [23, 17 + b], [25, 17 + b]);
  s.rect(22, 12 + b, 2, 2, '#12081c').rect(26, 12 + b, 2, 2, '#12081c').dots('#e08cff', [23, 12 + b], [27, 12 + b]);
  // bone crown
  for (const [x, h] of [[17, 3], [20, 5], [23, 6], [26, 5], [28, 3]] as const) s.limb(x, 6 + b, x, 6 + b - h, 1, 0.5, BONE);
  // sleeves and hands
  s.limb(30, 21 + b, 34, 27, 3, 2.2, SHROUD).ball(34, 28, 1.9, 1.9, BONE);
  s.limb(14, 22 + b, 11, 30 + b, 3, 2.4, SHROUD).ball(11, 32 + b, 1.7, 1.9, BONE);
  return s.outline();
};

/** Nérëa — crowned in coral, standing on her tentacles. */
const nerea: Pose = (f, run) => {
  const s = new Sculpt(48, 46);
  const b = breath(f);
  const SKIN: Ramp = ['#0e5a5e', '#1f8f8c', '#4cc8b8', '#a8f8e0'];
  const HAIR: Ramp = ['#10183e', '#1f3070', '#3454a8', '#6a94e0'];
  const SCALE: Ramp = ['#0a3a4e', '#12607a', '#1f90a0', '#5ad8d0'];
  const LEG: Ramp = ['#3a1450', '#66247e', '#9a3ea8', '#e07ad0'];
  const CORAL: Ramp = ['#8a2a3a', '#d04a4a', '#ff8a6a', '#ffd0b0'];
  // long hair flowing behind
  for (let k = 0; k < 4; k++) s.path([[19 - k, 10 + b], [13 - k * 2 + sway(f, k), 19 + b], [11 - k * 2 + sway(f, k + 1) * 1.8, 29 + b]], 3, 1, HAIR);
  // tentacles
  const spread = run ? 1.25 : 1;
  for (const k of [-3, 3, -2, 2, -1, 1, 0]) {
    const x = 23 + k * 2.6;
    const a = sway(f, k * 1.4) * 1.6;
    s.path([[x, 30], [x + k * 2.2 * spread + a * 0.5, 37], [x + k * 3.6 * spread + a, 42], [x + k * 4.4 * spread + a * 1.6 + Math.sign(k), 41 - Math.abs(k) * 0.6]], 3, 1, LEG);
    s.dots('#ffc0e8', [x + k * 2 * spread + a * 0.5, 37], [x + k * 3.2 * spread + a, 41]);
  }
  // armoured dress of scales
  s.poly([[17, 20 + b], [29, 20 + b], [28, 26 + b], [31, 33], [15, 33], [18, 26 + b]], SCALE, (u, v) => 0.9 - u * 1.1 + ((Math.floor(u * 8) + Math.floor(v * 9)) % 2 ? 0.2 : -0.15));
  s.rect(18, 26 + b, 10, 1, '#f0b83a').dots('#fff0a0', [22, 26 + b], [23, 26 + b]);
  // arms, trident
  s.limb(17, 21 + b, 12, 28 + b, 2, 1.6, SKIN).ball(11, 29 + b, 1.8, 1.8, SKIN);
  s.limb(38, 43, 38, 10, 0.8, 0.8, GOLD);
  s.poly([[33, 3], [35, 9], [38, 11], [41, 9], [43, 3], [43, 12], [38, 14], [33, 12]], GOLD, (u) => 0.9 - u);
  s.limb(38, 11, 38, 1, 1.2, 0.5, GOLD);
  s.limb(29, 21 + b, 36, 24, 2, 1.6, SKIN).ball(38, 24, 1.8, 1.8, SKIN);
  // shoulder shells
  s.ball(16.5, 20 + b, 3, 2.4, CORAL).ball(29.5, 20 + b, 3, 2.4, CORAL);
  // head
  s.ball(22, 11.5 + b, 6.4, 6.6, HAIR);
  s.ball(24, 12.5 + b, 4.8, 5.4, SKIN, false);
  s.rect(23, 12 + b, 2, 2, '#06262e').rect(27, 12 + b, 2, 2, '#06262e').dots('#fff6b0', [24, 12 + b], [28, 12 + b]).dots('#0a3a4e', [25, 16 + b], [26, 16 + b]);
  s.path([[17, 10 + b], [20, 7 + b], [28, 8 + b]], 1.6, 1, HAIR, false);
  // coral crown
  for (const [x, h, d] of [[17, 4, -1], [20, 6, -1], [23.5, 7, 0], [27, 6, 1], [30, 4, 1]] as const) s.limb(x, 7 + b, x + d, 7 + b - h, 1.1, 0.7, CORAL);
  s.dots('#fff0a0', [23, 6 + b], [24, 6 + b]);
  return s.outline();
};

/** Hrimgar — a bearded king under a fur mantle, crowned with ice, greatsword in hand. */
const hrimgar: Pose = (f, run) => {
  const s = new Sculpt(48, 46);
  const b = breath(f);
  const st = run ? sway(f) * 3 : 0;
  const PLATE: Ramp = ['#16264a', '#28497e', '#4a7ab8', '#9cc8f0'];
  const FUR: Ramp = ['#6a86a8', '#a4bcd4', '#dce8f4', '#ffffff'];
  const ICE: Ramp = ['#2a7ab0', '#5ab8e4', '#a8e8ff', '#ffffff'];
  const FACE: Ramp = ['#3a5a86', '#6a90b8', '#9cc0dc', '#d0e8f8'];
  // cape
  s.poly([[10, 18 + b], [34, 18 + b], [37, 42], [30, 44], [23, 42], [15, 44], [7, 42]], ['#0c1430', '#16244e', '#223a72', '#34549a'], (u) => 0.5 - u * 0.8 + Math.sin(u * 14 + f) * 0.2);
  // legs
  s.limb(17 - st, 33, 16 - st, 42, 4, 3.6, PLATE).limb(27 + st, 33, 28 + st, 42, 4, 3.6, PLATE);
  s.ball(16 - st, 43, 4.4, 2.4, FUR).ball(28 + st, 43, 4.4, 2.4, FUR);
  // chest and belt
  s.ball(22, 27 + b, 11, 10, PLATE);
  s.rect(13, 33 + b, 18, 2, '#16264a').rect(20, 32 + b, 4, 4, '#a8e8ff').dots('#ffffff', [20, 32 + b]);
  // ice greatsword
  s.poly([[38, 0], [42, 5], [41, 27], [35, 27], [34, 5]], ICE, (u, v) => (u < 0.45 ? 0.95 : 0.3) - v * 0.4);
  s.rect(32, 27, 12, 2, '#28497e').rect(37, 29, 2, 6, '#54331c');
  // arms
  s.limb(12, 21 + b, 8, 31 + b, 4, 3.4, PLATE).ball(8, 33 + b, 3.4, 3, FUR);
  s.limb(32, 21 + b, 37, 28, 4, 3.2, PLATE).ball(38, 30, 3, 2.8, FACE);
  // fur mantle
  for (const [x, y, r] of [[10, 19, 4.6], [34, 19, 4.6], [15, 17, 4.6], [29, 17, 4.6], [22, 18, 5]] as const) s.ball(x, y + b, r, r * 0.8, FUR);
  // head, beard
  s.ball(23, 11 + b, 5.8, 6, FACE);
  s.poly([[17, 12 + b], [29, 12 + b], [29, 18 + b], [27, 23 + b], [25, 21 + b], [23, 26 + b], [21, 21 + b], [18, 22 + b], [16, 17 + b]], FUR, (u, v) => 0.95 - u * 0.7 - v * 0.35);
  s.rect(18, 9 + b, 11, 3, '#1c3058').rect(20, 10 + b, 2, 2, '#7af4ff').rect(25, 10 + b, 2, 2, '#7af4ff').dots('#ffffff', [21, 10 + b], [26, 10 + b]).rect(18, 8 + b, 5, 1, '#ffffff').rect(24, 8 + b, 5, 1, '#ffffff');
  // crown of ice
  s.rect(17, 6 + b, 12, 2, '#4a7ab8');
  for (const [x, h] of [[17, 4], [20, 6], [23, 7], [26, 6], [29, 4]] as const) s.poly([[x - 1.7, 7 + b], [x, 7 + b - h], [x + 1.7, 7 + b]], ICE, (u) => (u < 0.5 ? 1 : 0.3));
  return s.outline();
};

/** Aethon — tarnished gold armour, burnt wings, a broken halo and a blade of light. */
const aethon: Pose = (f, run) => {
  const s = new Sculpt(56, 48);
  const b = breath(f);
  const flap = sway(f) * (run ? 4 : 2);
  const WING: Ramp = ['#1e1626', '#3a2c44', '#6a5570', '#c8a878'];
  const PLATE: Ramp = ['#7a5a34', '#b89456', '#ecd498', '#fffbe4'];
  const CAPE: Ramp = ['#2a0e30', '#4e1a4e', '#7e2e66', '#b8528a'];
  const LIGHT: Ramp = ['#ffb83a', '#ffe07a', '#fff8d0', '#ffffff'];
  // burnt wings, one feather after the other
  for (const side of [-1, 1]) for (let k = 0; k < 6; k++) {
    const a = -1.15 + k * 0.34;
    const L = 21 - k * 1.8;
    const x = 28 + side * 6;
    s.limb(x, 20 + b, x + side * Math.cos(a) * L, 20 + b + Math.sin(a) * L - flap * (1 - k / 7), 2.6, 1, WING);
  }
  // broken halo
  s.shape(GOLD, (x, y) => {
    const d = Math.hypot((x - 28) / 9.5, (y - 4 - b) / 3.2);
    const a = Math.atan2(y - 4 - b, x - 28);
    return d > 0.68 && d < 1.14 && !(a > -1.2 && a < -0.3) ? 0.95 - (x - 19) / 24 : NaN;
  });
  // cape and tasset: he hovers
  s.poly([[21, 22 + b], [35, 22 + b], [38 + sway(f), 42 + b], [34 + sway(f), 40 + b], [30 + sway(f), 46 + b], [26 + sway(f), 41 + b], [21 + sway(f), 45 + b], [18 + sway(f), 39 + b]], CAPE, (u) => 0.7 - u + Math.sin(u * 15 + f) * 0.25);
  s.poly([[22, 30 + b], [34, 30 + b], [33, 38 + b], [28, 42 + b], [23, 38 + b]], PLATE, (u) => (Math.floor(u * 5) % 2 ? 0.25 : 0.85) - u * 0.4);
  // chest
  s.ball(28, 24 + b, 7.6, 8, PLATE);
  s.poly([[28, 19 + b], [31, 24 + b], [28, 29 + b], [25, 24 + b]], ['#5a1040', '#a01a5a', '#ff3fa8', '#ffc0e0'], 0.6);
  // pauldrons, arms
  s.limb(20, 21 + b, 16, 30 + b, 2.8, 2.2, PLATE).ball(16, 32 + b, 2, 2, PLATE);
  s.ball(20, 19 + b, 4.4, 3.6, PLATE).ball(36, 19 + b, 4.4, 3.6, PLATE);
  // blade of light
  s.poly([[45, 2], [47.5, 6], [46.5, 28], [43.5, 28], [42.5, 6]], LIGHT, (u) => 1 - Math.abs(u - 0.5) * 1.5);
  s.rect(40, 28, 10, 2, '#b8741e').rect(44, 30, 2, 5, '#54331c');
  s.limb(36, 21 + b, 43, 30, 2.8, 2.2, PLATE).ball(45, 31, 2, 2, PLATE);
  // helm: a dark visor with two lit eyes
  s.ball(28, 13 + b, 5, 5.6, PLATE);
  s.rect(26, 12 + b, 7, 3, '#120a14').dots('#ff5ac0', [28, 13 + b], [31, 13 + b]).rect(29, 15 + b, 1, 3, '#7a5a34');
  s.rect(23, 9 + b, 10, 1, '#fff0a0');
  return s.outline();
};

/** Gromm — a brass-clad foreman: miner's lamp, two exhausts and a drill for an arm. */
const gromm: Pose = (f, run) => {
  const s = new Sculpt(52, 44);
  const b = breath(f);
  const st = run ? sway(f) * 2.6 : 0;
  const BRASS: Ramp = ['#5a2e10', '#98591e', '#d8983a', '#ffe09a'];
  const LEATHER: Ramp = ['#241410', '#43281c', '#6a432c', '#96684a'];
  const BEARD: Ramp = ['#6a2208', '#b0440e', '#ee7a22', '#ffb860'];
  const FACE: Ramp = ['#7a4a34', '#b07450', '#dca47a', '#f8d0a8'];
  // exhausts
  s.limb(10, 22 + b, 8, 7 + b, 2, 2, IRON).limb(15, 20 + b, 14, 4 + b, 2, 2, IRON);
  s.dots('#ff9a3a', [8, 6 + b], [9, 6 + b], [14, 3 + b], [15, 3 + b]);
  // legs
  s.limb(16 - st, 34, 15 - st, 39, 4.4, 4, LEATHER).limb(27 + st, 34, 28 + st, 39, 4.4, 4, LEATHER);
  s.ball(15 - st, 41, 5, 2.6, IRON).ball(29 + st, 41, 5, 2.6, IRON);
  // barrel chest
  s.ball(21, 27 + b, 12, 11, BRASS);
  s.rect(10, 31 + b, 22, 3, '#43281c').rect(19, 30 + b, 5, 5, '#ffe09a').rect(20, 31 + b, 3, 3, '#98591e');
  for (const x of [12, 16, 27, 30]) s.dots('#5a2e10', [x, 24 + b]).dots('#ffe09a', [x, 23 + b]);
  // left arm and fist
  s.limb(11, 23 + b, 6, 31 + b, 3.8, 3.2, LEATHER).ball(6, 33 + b, 3.8, 3.4, IRON);
  // drill: the spiral turns
  s.ball(34, 27, 5, 5.6, BRASS);
  s.poly([[36, 20], [38, 20], [51, 27.5], [38, 35], [36, 35]], IRON, (u, v) => (Math.floor(u * 6 + v * 1.6 - f * 0.5 + 8) % 2 ? 0.9 : 0.05) - v * 0.25);
  s.rect(35, 21, 2, 13, '#98591e');
  // head: beard, goggles, helmet with its lamp
  s.ball(23, 14 + b, 6.4, 6.4, FACE);
  s.poly([[16, 15 + b], [30, 15 + b], [31, 21 + b], [27, 27 + b], [24, 24 + b], [21, 28 + b], [17, 24 + b], [15, 19 + b]], BEARD, (u, v) => 0.8 - u * 0.8 + Math.sin(u * 18) * 0.25);
  s.ball(27.5, 15.5 + b, 1.8, 1.6, FACE);
  s.rect(19, 11 + b, 11, 3, '#241410').rect(20, 11 + b, 4, 2, '#8affe0').rect(26, 11 + b, 4, 2, '#8affe0').dots('#ffffff', [20, 11 + b], [26, 11 + b]);
  s.poly([[14, 10 + b], [16, 5 + b], [22, 2 + b], [28, 4 + b], [31, 10 + b]], BRASS, (u, v) => 1 - u * 0.8 - v * 0.4);
  s.rect(13, 10 + b, 20, 1, '#5a2e10');
  s.ball(28, 6 + b, 2.6, 2.6, ['#ffd050', '#ffe88a', '#fffbd8', '#ffffff']);
  return s.outline();
};

/** Malvoisin — wide hat, long beak, a coat full of flasks and a smoking censer. */
const malvoisin: Pose = (f, run) => {
  const s = new Sculpt(48, 46);
  const b = breath(f);
  const w = sway(f) * (run ? 2 : 0.8);
  const COAT: Ramp = ['#141018', '#28202e', '#443850', '#6e5c7e'];
  const HAT: Ramp = ['#0e0a12', '#1e1824', '#362c40', '#584868'];
  const GLASS: Ramp = ['#2a6a1a', '#58b02a', '#a0f050', '#f0ffc0'];
  // coat
  s.poly([[15, 21 + b], [29, 21 + b], [32, 32], [35 + w, 44], [26 + w, 45], [23 + w, 38], [19 + w, 45], [10 + w, 44], [12, 32]], COAT, (u, v) => 0.8 - u * 1.1 + Math.sin(u * 13 + f) * 0.22 - v * 0.1);
  s.rect(21, 23 + b, 1, 15, '#0e0a12');
  for (let k = 0; k < 4; k++) s.dots('#c8a050', [23, 24 + b + k * 3]);
  // bandolier of flasks
  s.path([[15, 23 + b], [22, 28 + b], [30, 32 + b]], 1, 1, WOOD);
  for (const [x, y, c, l] of [[17, 25, '#a0f050', '#f0ffc0'], [21, 28, '#e05ac0', '#ffc8f0'], [26, 31, '#ffb040', '#fff0b0']] as const) s.rect(x, y + b, 2, 3, c).dots(l, [x, y + b]);
  // far arm: a cane with a green flame
  s.limb(15, 23 + b, 10, 31 + b, 2.8, 2.2, COAT).ball(9.5, 32 + b, 2, 2, BONE);
  s.limb(8, 44, 9, 14, 0.9, 0.9, WOOD);
  s.ball(9, 11 + Math.round(sway(f) * 0.6), 2.8, 3.6, GLASS).dots('#ffffff', [8, 10]);
  // near arm: the censer swings
  s.limb(29, 23 + b, 35, 29 + b, 2.8, 2.2, COAT).ball(36, 30 + b, 2, 2, BONE);
  const cx = 38 + sway(f) * 2.4;
  s.limb(36, 31 + b, cx, 37, 0.6, 0.6, IRON, false);
  s.ball(cx, 39, 3, 2.8, GOLD).dots('#a0f050', [cx - 1, 39], [cx + 1, 39]);
  s.dots('#a0f050', [cx + 1, 34 - f], [cx + 3, 32 - f]).dots('#58b02a', [cx + 2, 30 - f]);
  // collar, mask and beak
  s.ball(22, 20 + b, 6, 3, HAT);
  s.ball(22, 14 + b, 5.6, 6, BONE);
  s.poly([[25, 11 + b], [30, 12 + b], [38, 18 + b], [39, 21 + b], [31, 19 + b], [25, 18 + b]], BONE, (u, v) => 0.9 - v * 1.1);
  s.dots('#6a5a52', [29, 17 + b], [31, 18 + b], [33, 19 + b]);
  s.ball(24.5, 13.5 + b, 2.4, 2.4, ['#14300c', '#2a6a1a', '#8af040', '#f0ffc0']);
  // hat
  s.ball(22, 9 + b, 12.5, 2.6, HAT);
  s.poly([[15, 8 + b], [16, 1 + b], [28, 1 + b], [29, 8 + b]], HAT, (u, v) => 0.95 - u * 1.1);
  s.rect(15, 7 + b, 14, 1, '#7a2a9a').rect(25, 6 + b, 2, 3, '#f0b83a');
  return s.outline();
};

/** Lunelle — antlered queen of the woods, moth wings open, a crescent on her staff. */
const lunelle: Pose = (f, run) => {
  const s = new Sculpt(56, 48);
  const b = breath(f);
  const flap = sway(f) * (run ? 0.22 : 0.1);
  const WING: Ramp = ['#4a5a9a', '#7e92cc', '#b8c8f0', '#f0f4ff'];
  const DRESS: Ramp = ['#12343a', '#1e5a56', '#3a8e78', '#8ed8a8'];
  const HAIR: Ramp = ['#7a86a8', '#aab8d4', '#dce6f8', '#ffffff'];
  const SKIN: Ramp = ['#8a7a9a', '#b8a8c0', '#e4d8e4', '#ffffff'];
  const ANTLER: Ramp = ['#4a3426', '#7a5a3e', '#ac8860', '#e0c498'];
  // moth wings
  for (const side of [-1, 1]) {
    s.ball(28 + side * 12, 32 + b, 7.4, 8, WING, true, side * (0.5 + flap));
    s.ball(28 + side * 15, 20 + b, 12.4, 8, WING, true, side * (-0.5 - flap));
    s.ball(28 + side * 17, 19 + b, 3.6, 3.4, ['#1e2450', '#2e3a78', '#5a6ab8', '#8a9ae0'], false).ball(28 + side * 17, 19 + b, 1.5, 1.5, GOLD, false);
    s.ball(28 + side * 13, 33 + b, 2, 2, ['#1e2450', '#2e3a78', '#5a6ab8', '#8a9ae0'], false);
  }
  // hair behind, leaf dress
  s.path([[25, 13 + b], [22, 22 + b], [20 + sway(f), 32 + b]], 3.4, 1.4, HAIR).path([[31, 13 + b], [34, 22 + b], [36 + sway(f), 32 + b]], 3.4, 1.4, HAIR);
  const w = sway(f, 1);
  s.poly([[24, 20 + b], [32, 20 + b], [32, 27 + b], [38 + w, 42 + b], [34 + w, 41 + b], [32 + w, 46 + b], [28 + w, 42 + b], [24 + w, 46 + b], [22 + w, 41 + b], [18 + w, 42 + b], [24, 27 + b]], DRESS, (u, v) => 0.85 - u * 0.9 + Math.sin(u * 17 + v * 6) * 0.25);
  s.rect(24, 26 + b, 8, 1, '#e0c498');
  // arms, crescent staff
  s.limb(24, 21 + b, 19, 28 + b, 1.7, 1.3, SKIN);
  s.limb(43, 45, 43, 16, 0.8, 0.8, ANTLER);
  s.shape(GOLD, (x, y) => (Math.hypot(x - 43, y - 11) < 5.4 && Math.hypot(x - 45.4, y - 9.4) > 4.4 ? 0.95 - (x - 38) / 14 : NaN));
  s.limb(32, 21 + b, 42, 26, 1.7, 1.3, SKIN).ball(43, 26, 1.6, 1.6, SKIN);
  // head
  s.ball(28, 13 + b, 4.6, 5.2, SKIN);
  s.path([[23, 14 + b], [25, 9 + b], [31, 8.5 + b], [33, 12 + b]], 1.8, 1.4, HAIR, false);
  s.rect(28, 13 + b, 1, 2, '#3a4a9a').rect(31, 13 + b, 1, 2, '#3a4a9a').dots('#b86a8a', [30, 16 + b]);
  // antlers
  for (const side of [-1, 1]) {
    s.path([[28 + side * 3, 9 + b], [28 + side * 6, 5 + b], [28 + side * 6, 1 + b]], 1.1, 0.7, ANTLER);
    s.limb(28 + side * 6, 5 + b, 28 + side * 10, 3 + b, 0.8, 0.6, ANTLER);
  }
  return s.outline();
};

/** Nyxar — the Eye itself: a lidded eyeball on writhing tentacles, smaller eyes at their tips. */
const nyxar: Pose = (f, run) => {
  const s = new Sculpt(52, 48);
  const b = [0, -1, -2, -1][f];
  const FLESH: Ramp = ['#1c0c34', '#3a1c66', '#6234a0', '#a070e0'];
  const WHITE: Ramp = ['#8a6ab0', '#cbb4e0', '#f0e4fa', '#ffffff'];
  const IRIS: Ramp = ['#6a0a4a', '#c81e78', '#ff5aa8', '#ffc0dc'];
  // tentacles: back row, then front row
  for (const [k, len] of [[-3, 17], [3, 17], [-2, 21], [2, 21], [0, 24], [-1, 23], [1, 23]] as const) {
    const x = 25 + k * 4;
    const a = sway(f, k * 1.3) * (run ? 3 : 2);
    const lean = run ? -4 : 0;
    s.path([[x, 28 + b], [x + k * 1.6 + a * 0.5 + lean * 0.4, 28 + b + len * 0.45], [x + k * 2.2 - a + lean, 26 + b + len * 0.8]], 3, 1.1, FLESH);
    if (k % 2) {
      const ex = x + k * 2.2 - a + lean;
      const ey = 26 + b + len * 0.8;
      s.ball(ex, ey, 2.2, 2.2, WHITE).dots('#c81e78', [ex, ey - 0.5]);
    }
  }
  // crown of spines
  for (let k = -3; k <= 3; k++) {
    const a = -Math.PI / 2 + k * 0.42;
    const c = Math.cos(a);
    const n = Math.sin(a);
    const L = 21 - Math.abs(k) + (k + f) % 2;
    s.limb(26 + c * 12, 20 + b + n * 12, 26 + c * L, 20 + b + n * L, 2.4, 0.6, FLESH);
  }
  // body and eyeball
  s.ball(26, 20 + b, 16, 14.5, FLESH);
  s.ball(27.5, 20.5 + b, 12, 10, WHITE);
  for (const [x, y, dx, dy] of [[17, 18, 1, 0], [18, 24, 1, -1], [37, 26, -1, -1], [22, 28, 1, -1]] as const) for (let i = 0; i < 4; i++) s.dots('#d05a98', [x + dx * i, y + b + (i > 1 ? dy : 0)]);
  // iris, slit pupil and its light
  s.ball(30, 20.5 + b, 6.6, 7.4, IRIS);
  s.ball(30.5, 20.5 + b, 2, 5.8, ['#0a0410', '#0a0410', '#0a0410', '#0a0410'], false);
  s.rect(27, 16 + b, 2, 2, '#ffffff').dots('#ffc0dc', [33, 24 + b]);
  // eyelids: they narrow on one frame out of four
  const lid = f === 3 && !run ? 5 : 1.6;
  s.shape(FLESH, (x, y) => {
    const u = (x - 27.5) / 12.8;
    if (Math.abs(u) > 1) return NaN;
    const half = Math.sqrt(1 - u * u) * 10.8;
    const cy = 20.5 + b;
    const top = cy - half;
    return y >= top - 0.5 && y < top + lid + Math.abs(u) * 2 ? 0.55 - u * 0.4 : y <= cy + half + 0.5 && y > cy + half - lid * 0.7 ? 0 : NaN;
  }, false);
  return s.outline();
};

/** Vulkar — a colossus of cooling rock: lava shows between the plates. */
const vulkar: Pose = (f, run) => {
  const s = new Sculpt(52, 46);
  const b = breath(f);
  const st = run ? sway(f) * 3 : 0;
  const ROCK: Ramp = ['#1e0e10', '#43201e', '#74382a', '#b0603c'];
  const HORN: Ramp = ['#2a1a18', '#5a4038', '#9a7a62', '#e0c8a0'];
  const LAVA = ['#ff5a14', '#ff8a24', '#ffb83a', '#ff8a24'][f];
  const seam = (...pts: [number, number][]) => { for (let i = 0; i < pts.length - 1; i++) { const n = Math.max(Math.abs(pts[i + 1][0] - pts[i][0]), Math.abs(pts[i + 1][1] - pts[i][1])); for (let k = 0; k <= n; k++) s.dots(LAVA, [pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * k) / n, pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * k) / n + b]); } };
  // legs
  s.limb(18 - st, 34, 17 - st, 41, 5, 4.6, ROCK).limb(32 + st, 34, 33 + st, 41, 5, 4.6, ROCK);
  s.ball(17 - st, 43, 5.6, 2.8, ROCK).ball(33 + st, 43, 5.6, 2.8, ROCK);
  // torso
  s.ball(25, 26 + b, 14, 12, ROCK);
  s.ball(25, 21 + b, 12, 7, ROCK, false);
  seam([25, 17], [23, 21], [27, 25], [24, 30], [26, 35]);
  seam([23, 21], [16, 23], [13, 28]);
  seam([27, 25], [34, 26], [37, 23]);
  // fists hang low
  s.limb(12, 19 + b, 7, 29 + b, 5, 4.4, ROCK).ball(7, 34 + b, 6, 5.6, ROCK);
  s.limb(38, 19 + b, 44, 29 + b, 5, 4.4, ROCK).ball(44, 34 + b, 6, 5.6, ROCK);
  seam([4, 33], [7, 35], [10, 33]);
  seam([41, 33], [44, 35], [48, 33]);
  // shoulders spiked with stone
  for (const x of [9, 13, 37, 41]) s.poly([[x - 3, 17 + b], [x + (x < 25 ? -2 : 2), 9 + b], [x + 3, 17 + b]], ROCK, (u) => 0.9 - u);
  // head: horns, burning mouth
  s.path([[20, 11 + b], [14, 8 + b], [12, 2 + b]], 2.4, 0.8, HORN).path([[32, 11 + b], [38, 8 + b], [40, 2 + b]], 2.4, 0.8, HORN);
  s.ball(26, 13 + b, 7, 6.6, ROCK);
  s.rect(22, 11 + b, 3, 2, '#ffe07a').rect(28, 11 + b, 3, 2, '#ffe07a').dots('#ffffff', [23, 11 + b], [29, 11 + b]);
  s.rect(22, 16 + b, 9, 2, LAVA).dots('#43201e', [24, 16 + b], [26, 17 + b], [28, 16 + b]);
  return s.outline();
};

/** Gorgoth — a moss-grown ogre wrapped in thorny vines, a tree trunk for a club. */
const gorgoth: Pose = (f, run) => {
  const s = new Sculpt(54, 46);
  const b = breath(f);
  const st = run ? sway(f) * 3 : 0;
  const SKIN: Ramp = ['#24381a', '#446828', '#749840', '#b4d06a'];
  const MOSS: Ramp = ['#142a14', '#245022', '#3e7a30', '#6cb04a'];
  const VINE: Ramp = ['#3a1a24', '#6a2c34', '#9a4a48', '#d0806a'];
  // club behind the shoulder
  s.limb(44, 34, 47, 8, 2.2, 5, WOOD);
  for (const [x, y] of [[41, 8], [52, 10], [47, 2], [42, 15], [51, 17]] as const) s.poly([[x - 1.6, y + 1.5], [x + (x < 46 ? -2 : 2), y - 2], [x + 1.6, y + 1.5]], BONE, 0.7);
  // legs
  s.limb(18 - st, 34, 17 - st, 41, 5, 4.6, SKIN).limb(31 + st, 34, 32 + st, 41, 5, 4.6, SKIN);
  s.ball(18 - st, 43, 5.4, 2.6, SKIN).ball(33 + st, 43, 5.4, 2.6, SKIN);
  // belly
  s.ball(24, 27 + b, 14, 12, SKIN);
  s.poly([[12, 33 + b], [36, 33 + b], [34, 40 + b], [29, 37 + b], [24, 42 + b], [19, 37 + b], [14, 40 + b]], MOSS, (u) => 0.7 - u + Math.sin(u * 16) * 0.25);
  // vines around the belly, with thorns
  s.path([[11, 22 + b], [20, 28 + b], [30, 29 + b], [37, 25 + b]], 1.4, 1.4, VINE);
  s.path([[36, 19 + b], [28, 23 + b], [18, 22 + b], [12, 29 + b]], 1.3, 1.3, VINE);
  for (const [x, y] of [[16, 24], [22, 27], [28, 27], [33, 26], [31, 20], [23, 21]] as const) s.dots('#f8e8c0', [x, y + b], [x, y - 1 + b]);
  // arms
  s.limb(11, 19 + b, 6, 29 + b, 4.6, 4, SKIN).ball(6, 33 + b, 4.4, 4, SKIN);
  s.limb(37, 19 + b, 42, 28, 4.6, 4, SKIN).ball(44, 30, 4, 3.8, SKIN);
  // mossy shoulders and flowers
  for (const [x, y, r] of [[11, 17, 5.4], [18, 15, 4], [37, 17, 5.4], [30, 15, 4]] as const) s.ball(x, y + b, r, r * 0.75, MOSS);
  s.dots('#ff8ab0', [9, 15 + b], [13, 16 + b], [36, 14 + b], [40, 17 + b]).dots('#ffe070', [10, 15 + b], [37, 14 + b]);
  // head: underbite, tusks, a crown of brambles
  s.ball(25, 11 + b, 7, 6.6, SKIN);
  s.ball(28, 15 + b, 5.4, 3.6, SKIN);
  s.rect(23, 9 + b, 2, 2, '#fff080').rect(29, 9 + b, 2, 2, '#fff080').dots('#3a1010', [24, 10 + b], [30, 10 + b]).rect(22, 8 + b, 4, 1, '#24381a').rect(28, 8 + b, 4, 1, '#24381a');
  s.rect(24, 14 + b, 9, 1, '#24381a').rect(24, 12 + b, 1, 3, '#fff8e0').rect(32, 12 + b, 1, 3, '#fff8e0');
  s.path([[17, 7 + b], [22, 4 + b], [28, 4 + b], [33, 7 + b]], 1.3, 1.3, VINE);
  for (const [x, y] of [[18, 4], [21, 2], [25, 1], [29, 2], [32, 4]] as const) s.dots('#f8e8c0', [x, y + b], [x, y + 1 + b]);
  return s.outline();
};

/** World units per pixel of a guardian. */
export const GUARDIAN_SCALE = 4;

/** BIOMES index → pose. */
const POSES: Record<number, Pose> = { 0: morthra, 1: vulkar, 2: nerea, 3: hrimgar, 4: aethon, 5: gorgoth, 6: gromm, 7: malvoisin, 8: lunelle, 9: nyxar };
export const DRAWN_GUARDIANS = Object.keys(POSES).map(Number);

const sheets = new Map<number, Sheet>();
/** Frames idle_f0..3 and run_f0..3 of a guardian drawn here (null for the others), made on first use. */
export function guardianSheet(biome: number): Sheet | null {
  const pose = POSES[biome];
  if (!pose) return null;
  let sh = sheets.get(biome);
  if (!sh) {
    const frames: Record<string, Grid> = {};
    for (let f = 0; f < 4; f++) { frames[`idle_f${f}`] = pose(f, false); frames[`run_f${f}`] = pose(f, true); }
    sh = sheetOf(frames);
    sheets.set(biome, sh);
  }
  return sh;
}
