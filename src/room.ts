import { BIOMES, type BiomeDef } from './data';
import { GODS, RARITY, deName } from './boons';
import { RUN, SURVIVOR, TRIAL } from './balance';
import { TAU, circleRect, dist, rand, randInt, random, rectsOverlap, type Rect } from './math';
import type { Reward } from './types';
import { sprites } from './sprites';

export const WALL = 110;
export const FACE = 72;
export const PILLAR_H = 46;
export const TILE = 64;

export type RoomKind = 'combat' | 'shop' | 'rest' | 'boss' | 'arena';

export interface Door { x: number; reward: Reward; open: boolean }
export interface Trap { x: number; y: number; s: number; state: 'idle' | 'warn' | 'up' | 'cool'; t: number; hit: Set<unknown> }
export interface Urn { x: number; y: number; r: number; alive: boolean }

export class Room {
  w: number;
  h: number;
  obstacles: Rect[] = [];
  walls: Rect[] = [];
  traps: Trap[] = [];
  urns: Urn[] = [];
  doors: Door[] = [];
  torches: { x: number; y: number }[] = [];
  base!: HTMLCanvasElement;
  overlay!: HTMLCanvasElement;
  entrance: { x: number; y: number };
  seed = Math.floor(random() * 100000);
  B: BiomeDef;

  /** biome: BIOMES index (look); depth: room of the biome; circle: difficulty (traps) */
  constructor(public kind: RoomKind, public biome: number, public depth: number, public circle = 0) {
    this.B = BIOMES[biome];
    if (kind === 'boss') { this.w = 1500; this.h = 1100; }
    else if (kind === 'arena') { this.w = SURVIVOR.arenaW; this.h = SURVIVOR.arenaH; }
    else if (kind === 'shop' || kind === 'rest') { this.w = 960; this.h = 720; }
    else { this.w = randInt(11, 15) * TILE; this.h = randInt(10, 14) * TILE; }
    this.entrance = { x: this.w / 2, y: this.h - 70 };
    const W = WALL;
    this.walls = [
      { x: -W, y: -W, w: this.w + 2 * W, h: W },
      { x: -W, y: this.h, w: this.w + 2 * W, h: W },
      { x: -W, y: 0, w: W, h: this.h },
      { x: this.w, y: 0, w: W, h: this.h },
    ];
    if (kind === 'combat') this.genObstacles();
    if (kind === 'arena') {
      // a few pillars to dance around
      const s = 90;
      for (const [fx, fy] of [[0.25, 0.3], [0.75, 0.3], [0.25, 0.72], [0.75, 0.72], [0.5, 0.5]]) this.obstacles.push({ x: Math.round(this.w * fx - s / 2), y: Math.round(this.h * fy - s / 2), w: s, h: s });
      this.entrance = { x: this.w / 2, y: this.h * 0.62 };
    }
    if (kind === 'boss') {
      const s = 80;
      this.obstacles.push(
        { x: 260, y: 260, w: s, h: s }, { x: this.w - 260 - s, y: 260, w: s, h: s },
        { x: 260, y: this.h - 300 - s, w: s, h: s }, { x: this.w - 260 - s, y: this.h - 300 - s, w: s, h: s },
      );
    }
    if (kind === 'combat') { this.genUrns(); this.genTraps(); }
    for (let x = 160; x < this.w - 100; x += 300) this.torches.push({ x, y: -FACE * 0.55 });
  }

  get solids(): Rect[] { return [...this.walls, ...this.obstacles]; }

  private clearZone(r: Rect): boolean {
    const pad = 40;
    const grown = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
    if (circleRect(this.entrance.x, this.entrance.y, 170, grown)) return false;
    if (r.y < 150) return false;
    if (r.x < 70 || r.y < 70 || r.x + r.w > this.w - 70 || r.y + r.h > this.h - 70) return false;
    for (const o of this.obstacles) if (rectsOverlap(grown, o)) return false;
    return true;
  }

  private genObstacles() {
    const layout = randInt(0, 4);
    const w = this.w;
    const h = this.h;
    const add = (r: Rect, mirror: boolean) => {
      const rr = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
      if (!this.clearZone(rr)) return;
      this.obstacles.push(rr);
      if (mirror) {
        const m = { x: w - rr.x - rr.w, y: rr.y, w: rr.w, h: rr.h };
        if (this.clearZone(m)) this.obstacles.push(m);
      }
    };
    switch (layout) {
      case 0: {
        const s = rand(64, 96);
        add({ x: w * 0.27 - s / 2, y: h * 0.32 - s / 2, w: s, h: s }, true);
        add({ x: w * 0.27 - s / 2, y: h * 0.66 - s / 2, w: s, h: s }, true);
        break;
      }
      case 1: {
        const bw = rand(160, 260);
        const bh = rand(90, 140);
        add({ x: w / 2 - bw / 2, y: h * 0.45 - bh / 2, w: bw, h: bh }, false);
        add({ x: w * 0.16, y: h * 0.25, w: 70, h: 70 }, true);
        break;
      }
      case 2: {
        const bh = rand(200, 320);
        add({ x: w * 0.3 - 30, y: h * 0.48 - bh / 2, w: 60, h: bh }, true);
        break;
      }
      case 3: {
        for (let i = 0; i < 8; i++) {
          const s = rand(55, 100);
          add({ x: rand(80, w / 2 - s - 20), y: rand(160, h - 200), w: s, h: s * rand(0.7, 1.4) }, true);
        }
        break;
      }
      default:
        break; // arène ouverte
    }
  }

  isFree(x: number, y: number, r: number): boolean {
    if (x < r + 10 || y < r + 10 || x > this.w - r - 10 || y > this.h - r - 10) return false;
    for (const o of this.obstacles) if (circleRect(x, y, r + 6, o)) return false;
    for (const u of this.urns) if (u.alive && dist(x, y, u.x, u.y) < r + u.r + 4) return false;
    return true;
  }

  private genUrns() {
    const n = randInt(3, 7);
    for (let i = 0; i < n * 5 && this.urns.length < n; i++) {
      const edge = random() < 0.6;
      const x = edge ? (random() < 0.5 ? rand(40, 90) : rand(this.w - 90, this.w - 40)) : rand(60, this.w - 60);
      const y = rand(120, this.h - 120);
      if (dist(x, y, this.entrance.x, this.entrance.y) < 160) continue;
      if (this.isFree(x, y, 22)) this.urns.push({ x, y, r: 15, alive: true });
    }
  }

  private genTraps() {
    if (this.depth < 2 && this.circle === 0) return;
    const n = randInt(0, Math.round(2 + this.circle * 1.5));
    for (let i = 0; i < n * 6 && this.traps.length < n; i++) {
      const x = randInt(1, Math.floor(this.w / TILE) - 2) * TILE;
      const y = randInt(3, Math.floor(this.h / TILE) - 3) * TILE;
      const r: Rect = { x, y, w: TILE, h: TILE };
      if (dist(x + 32, y + 32, this.entrance.x, this.entrance.y) < 200) continue;
      if (this.obstacles.some((o) => rectsOverlap(r, o))) continue;
      if (this.traps.some((t) => t.x === x && t.y === y)) continue;
      this.traps.push({ x, y, s: TILE, state: 'idle', t: 0, hit: new Set() });
    }
  }

  // --------------------------------------------------------------------
  render() {
    sprites.renderRoom(this, WALL, FACE);
  }








  drawBase(ctx: CanvasRenderingContext2D) {
    ctx.drawImage(this.base, -WALL, -WALL);
  }

  drawOverlay(ctx: CanvasRenderingContext2D) {
    ctx.drawImage(this.overlay, -WALL, this.h - 30);
  }

  drawPillar(ctx: CanvasRenderingContext2D, o: Rect) {
    sprites.drawPillar(ctx, o, PILLAR_H);
  }

  drawUrn(ctx: CanvasRenderingContext2D, u: Urn) {
    sprites.drawUrn(ctx, u);
  }

  drawDoors(ctx: CanvasRenderingContext2D, time: number) {
    for (const d of this.doors) {
      const x = d.x;
      const w = 96;
      const top = -FACE + 6;
      ctx.fillStyle = '#050308';
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 0);
      ctx.lineTo(x - w / 2, top + 22);
      ctx.arc(x, top + 22, w / 2, Math.PI, 0);
      ctx.lineTo(x + w / 2, 0);
      ctx.closePath();
      ctx.fill();
      const col = rewardColor(d.reward);
      if (d.open) {
        const g = ctx.createLinearGradient(0, top, 0, 0);
        g.addColorStop(0, col + '00');
        g.addColorStop(1, col + 'aa');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gl = ctx.createRadialGradient(x, 10, 0, x, 10, 110);
        gl.addColorStop(0, col + '55');
        gl.addColorStop(1, col + '00');
        ctx.fillStyle = gl;
        ctx.fillRect(x - 110, -100, 220, 210);
        ctx.restore();
      } else {
        ctx.strokeStyle = '#4a3a3a';
        ctx.lineWidth = 5;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(x + i * 18, top + 4);
          ctx.lineTo(x + i * 18, 0);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = this.B.wallTop;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 0);
      ctx.lineTo(x - w / 2, top + 22);
      ctx.arc(x, top + 22, w / 2, Math.PI, 0);
      ctx.lineTo(x + w / 2, 0);
      ctx.stroke();
      const bob = Math.sin(time * 2 + x) * 3;
      drawRewardIcon(ctx, d.reward, x, -FACE - 18 + bob, 17, d.open ? 1 : 0.55);
      // the name sits inside the dark archway, where it always reads (and stays on screen)
      drawRewardLabel(ctx, d.reward, x, -FACE + 34, d.open ? 1 : 0.7);
    }
  }
}

// ---------------------------------------------------------------------
export function rewardColor(r: Reward): string {
  switch (r.kind) {
    case 'boon': return GODS[r.god].color;
    case 'trial': return '#ffb347';
    case 'elite': return '#ffd84a';
    case 'event': return '#c07bff';
    case 'maxhp': return '#ff4a5a';
    case 'gold': return '#ffcf3a';
    case 'ash': return '#ff9a6a';
    case 'forge': return '#c8d0e0';
    case 'fruit': return '#9cff5a';
    case 'shop': return '#ffd27a';
    case 'rest': return '#7ad7ff';
    case 'boss': return '#ff3030';
    case 'nextBiome': return BIOMES[r.biome].accent;
    case 'onward': return '#e8d8b8';
    case 'arena': return '#ffcf6a';
  }
}

export function rewardGlyph(r: Reward): string {
  switch (r.kind) {
    case 'boon': return GODS[r.god].symbol;
    case 'trial': return '⧗';
    case 'elite': return '♜';
    case 'event': return '⛧';
    case 'maxhp': return '♥';
    case 'gold': return '¤';
    case 'ash': return '✦';
    case 'forge': return '⚒';
    case 'fruit': return '❂';
    case 'shop': return '⚖';
    case 'rest': return '❖';
    case 'boss': return '☠';
    case 'nextBiome': return '▲';
    case 'onward': return '➜';
    case 'arena': return '⚔';
  }
}

/** Short label shown above doors: the god's name for boons. */
export function rewardShort(r: Reward): string {
  switch (r.kind) {
    case 'boon': return GODS[r.god].name;
    case 'trial': return 'Épreuve';
    case 'elite': return 'Élites';
    case 'event': return 'Pacte';
    case 'maxhp': return 'Cœur de Titan';
    case 'forge': return 'Forge';
    default: return rewardName(r);
  }
}

export function drawRewardLabel(ctx: CanvasRenderingContext2D, r: Reward, x: number, y: number, alpha = 1) {
  const col = rewardColor(r);
  const txt = rewardShort(r);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(txt).width + 18;
  ctx.fillStyle = 'rgba(8,6,12,0.82)';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 11, w, 22, 11);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.fillText(txt, x, y + 1);
  ctx.restore();
}

export function rewardName(r: Reward): string {
  switch (r.kind) {
    case 'boon': return r.minRarity ? `Bienfait ${deName(GODS[r.god].name)} (${RARITY[r.minRarity].name} ou mieux)` : `Bienfait ${deName(GODS[r.god].name)}`;
    case 'trial': return `Épreuve ${deName(GODS[r.god].name)} : survivez ${TRIAL.duration} s`;
    case 'elite': return `Salle d’élite ${deName(GODS[r.god].name)}`;
    case 'event': return 'Autel du Pacte';
    case 'maxhp': return `Cœur de Titan (+${RUN.maxHpGain} PV max)`;
    case 'gold': return 'Trésor';
    case 'ash': return 'Cendres';
    case 'forge': return 'Marteau de la Forge';
    case 'fruit': return 'Fruit d’Éther';
    case 'shop': return 'Marchand';
    case 'rest': return 'Antichambre';
    case 'boss': return 'Gardien';
    case 'nextBiome': return BIOMES[r.biome].name;
    case 'onward': return 'Salle suivante';
    case 'arena': return 'Arène';
  }
}

export function drawRewardIcon(ctx: CanvasRenderingContext2D, r: Reward, x: number, y: number, size: number, alpha = 1) {
  const col = rewardColor(r);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(10,8,14,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.font = `bold ${Math.round(size * 1.1)}px "Segoe UI Symbol", "Noto Sans Symbols", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rewardGlyph(r), x, y + 1);
  ctx.restore();
}

/** Clamps a circle to a room's floor (w × h). Returns the inward normal when it had to clamp. */
export function keepInRoom(c: { x: number; y: number; r: number }, w: number, h: number): { x: number; y: number } | null {
  const x = Math.min(Math.max(c.x, c.r), w - c.r);
  const y = Math.min(Math.max(c.y, c.r), h - c.r);
  if (x === c.x && y === c.y) return null;
  const nx = Math.sign(x - c.x);
  const ny = Math.sign(y - c.y);
  const l = Math.hypot(nx, ny);
  c.x = x;
  c.y = y;
  return { x: nx / l, y: ny / l };
}
