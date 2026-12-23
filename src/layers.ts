// Low-resolution layers over the world, and the light of a room.
import { glowTexture } from './art';
import { LOOKS } from './decor';
import type { Game } from './game';
import { clamp } from './math';
import { PX } from './object-art';
import { newCanvas } from './pixel';
import { rewardColor } from './room';
import { telegraphPath } from './zones';

/**
 * Smooth shapes (danger zones, slashes, sparks…) are drawn here, one pixel for `cell` world units,
 * then enlarged without smoothing: they come out in the same pixels as the sprites. The grid is
 * anchored to the world, so nothing shimmers when the camera moves.
 */
export class Layer {
  private c: HTMLCanvasElement | null = null;
  ctx!: CanvasRenderingContext2D;
  private ox = 0;
  private oy = 0;
  constructor(private cell: number, private smooth = false) {}

  /** Clears the layer and returns its context, in world coordinates. */
  begin(g: Game): CanvasRenderingContext2D {
    const w = Math.ceil(g.vw / g.scale / this.cell) + 3;
    const h = Math.ceil(g.vh / g.scale / this.cell) + 3;
    if (!this.c) { this.c = newCanvas(w, h); this.ctx = this.c.getContext('2d')!; }
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    const x = this.ctx;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, w, h);
    this.ox = (Math.floor((g.cam.x - g.vw / 2 / g.scale) / this.cell) - 1) * this.cell;
    this.oy = (Math.floor((g.cam.y - g.vh / 2 / g.scale) / this.cell) - 1) * this.cell;
    x.setTransform(1 / this.cell, 0, 0, 1 / this.cell, -this.ox / this.cell, -this.oy / this.cell);
    return x;
  }
  /** Fills the whole layer. */
  flood(color: string) { this.ctx.fillStyle = color; this.ctx.fillRect(this.ox, this.oy, this.c!.width * this.cell, this.c!.height * this.cell); }

  /** Puts the layer on the world. */
  end(ctx: CanvasRenderingContext2D, op: GlobalCompositeOperation = 'source-over') {
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.imageSmoothingEnabled = this.smooth;
    ctx.drawImage(this.c!, this.ox, this.oy, this.c!.width * this.cell, this.c!.height * this.cell);
    ctx.restore();
  }
}

/** on the ground, under the characters */
export const groundLayer = new Layer(PX);
/** above them */
export const airLayer = new Layer(PX);
/** above them, added to the picture (sparks, halos) */
export const shineLayer = new Layer(PX);
const lightLayer = new Layer(8, true);

/**
 * Darkens the room where no light reaches: the region's ambient tone, plus torches, the player,
 * whatever burns or glows, and a little around every enemy and danger zone, which must always read.
 */
export function drawDarkness(g: Game, ctx: CanvasRenderingContext2D) {
  const room = g.room!;
  const B = room.B;
  const L = lightLayer;
  const x = L.begin(g);
  L.flood(`rgb(${LOOKS[B.theme].ambient.join(',')})`);
  x.globalCompositeOperation = 'lighter';
  const light = (lx: number, ly: number, r: number, col: string, a: number) => {
    x.globalAlpha = clamp(a, 0, 1);
    x.drawImage(glowTexture(col), lx - r, ly - r, r * 2, r * 2);
  };
  const hex = (c: string) => (c.length === 7 && c[0] === '#' ? c : '#ffb0a0');
  for (const t of room.torches) if (!room.nearDoor(t.x)) light(t.x, t.y + 20, 330 + Math.sin(g.time * 9 + t.x) * 10 + Math.sin(g.time * 23 + t.x) * 6, B.flame, 0.75);
  for (const l of room.glows) light(l.x, l.y, l.r * (1 + Math.sin(g.time * 5 + l.x) * 0.06), l.color, l.a);
  for (const d of room.doors) { light(d.x, -30, 110, '#ffffff', 0.5); if (d.open) light(d.x, 0, 230, rewardColor(d.reward), 0.8); }
  const p = g.player;
  light(p.x, p.y - 10, 400, '#ffe2bc', 0.62);
  light(p.x, p.y - 10, 170, '#ffffff', 0.35);
  for (const e of g.enemies) if (e.spawnT <= 0) light(e.x, e.y - e.r * 0.5, e.isBoss ? 300 : e.r * 5, '#ffffff', e.isBoss ? 0.55 : 0.34);
  for (const it of g.interactables) light(it.x, it.y - 30, 210, it.kind === 'fountain' ? '#8ad8ff' : it.kind === 'shrine' ? '#c890ff' : '#ffd090', it.used ? 0.25 : 0.8);
  for (const k of g.pickups) if (k.kind === 'reward') light(k.x, k.y - 30, 200, rewardColor(k.reward!), 0.8); else light(k.x, k.y, 46, k.kind === 'heal' ? '#ff9a9a' : k.kind === 'gold' ? '#ffe090' : '#a0ffe0', 0.5);
  for (const pl of g.pools) light(pl.x, pl.y, pl.r * 2.1, hex(pl.color), 0.8);
  for (const t of room.traps) light(t.x + t.s / 2, t.y + t.s / 2, t.s * 1.1, t.state === 'warn' ? '#ff6060' : '#ffffff', t.state === 'idle' ? 0.22 : 0.5);
  for (const pr of g.projs) light(pr.x, pr.y, 130, hex(pr.color), 0.55);
  let n = 0;
  for (const b of g.bullets) { if (++n > 160) break; light(b.x, b.y, b.r * 7, hex(b.color), 0.4); }
  for (const l of g.lobs) light(l.x1, l.y1, l.size * 7, hex(l.color), 0.4);
  for (const f of g.fx.flashes) light(f.x, f.y, f.r * 1.5, '#ffffff', (f.life / f.max) * 0.7);
  for (const b of g.fx.bolts) { const m = b.pts[b.pts.length >> 1]; light(m.x, m.y, 170, hex(b.color), (b.life / b.max) * 0.8); }
  // danger zones are lit over their whole area, border included
  x.globalAlpha = 0.7;
  x.fillStyle = x.strokeStyle = '#ffffff';
  for (const t of g.telegraphs) {
    if (t.kind === 'dark') { for (const s of t.safe ?? []) light(s.x, s.y, s.r * 1.9, '#ffffff', 1); x.globalAlpha = 0.7; x.fillStyle = '#ffffff'; continue; }
    telegraphPath(x, t);
    if (t.kind === 'rays' || t.kind === 'path') { x.lineWidth = t.w * 3; x.stroke(); } else { x.fill(); x.lineWidth = PX * 3; x.stroke(); }
  }
  x.globalAlpha = 1;
  L.end(ctx, 'multiply');
}
