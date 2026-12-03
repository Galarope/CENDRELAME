// « Sprites (démo) » graphic style: renders characters and rooms with the
// 0x72 DungeonTileset II pixel-art pack (CC0). The hand-drawn style stays the default.
import atlasUrl from './assets/0x72/atlas.png';
import { ATLAS } from './sprite-atlas';
import { TAU, clamp, hash2, lerp } from './math';
import type { Enemy } from './enemies';
import type { Game } from './game';
import { FLURRY_GAP, type Player } from './player';
import type { Room, Trap, Urn } from './room';
import { BIOMES, type Theme } from './data';
import { CHAMPION } from './balance';
import type { Rect } from './math';

const T = 64; // world tile size (16 px × 4)
const LEDGE = '#a8927c'; // stone ledge colour of the pack

class SpriteStyle {
  ready = false;
  img: HTMLImageElement | null = null;
  /** White silhouettes (hit flash) and icy tint, same layout as the atlas. */
  white: HTMLCanvasElement | null = null;
  ice: HTMLCanvasElement | null = null;
  private last = new WeakMap<object, { x: number; y: number; moving: number }>();
  /** recoloured copies of the atlas, built on first use */
  private tints = new Map<string, HTMLCanvasElement>();

  /** The atlas multiplied by a colour (keeps shading, unlike a flat silhouette). */
  private tintSrc(color: string, bright = 0): HTMLCanvasElement | undefined {
    if (!this.img) return undefined;
    const key = color + bright;
    let c = this.tints.get(key);
    if (!c) { c = colorized(this.img, color, bright); this.tints.set(key, c); }
    return c;
  }

  private icons = new Map<string, string>();

  /** Weapon sprite as an image URL (for the HTML menus), at its native pixel size. */
  weaponIcon(weapon: string): string {
    const cached = this.icons.get(weapon);
    if (cached !== undefined) return cached;
    let url = '';
    if (this.img) {
      const f = ATLAS[({ sword: 'weapon_lavish_sword', spear: 'weapon_spear', bow: 'weapon_bow', axe: 'weapon_waraxe' } as Record<string, string>)[weapon] ?? 'weapon_bow'];
      const c = document.createElement('canvas');
      if (weapon === 'bow') {
        // bow with an arrow nocked across it
        const ar = ATLAS.weapon_arrow;
        c.width = f[2] + 12;
        c.height = Math.max(f[3], ar[3]);
        const x = c.getContext('2d')!;
        x.drawImage(this.img, f[0], f[1], f[2], f[3], 8, (c.height - f[3]) / 2, f[2], f[3]);
        x.translate(c.width / 2, c.height / 2);
        x.rotate(Math.PI / 2);
        x.drawImage(this.img, ar[0], ar[1], ar[2], ar[3], -ar[2] / 2, -ar[3] / 2 - 2, ar[2], ar[3]);
      } else {
        c.width = f[2];
        c.height = f[3];
        c.getContext('2d')!.drawImage(this.img, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
      }
      url = c.toDataURL();
    }
    this.icons.set(weapon, url);
    return url;
  }

  /** Boss portrait (first idle frame, recoloured like in game) as an image URL. */
  bossIcon(biome: number): string {
    const key = 'boss' + biome;
    const cached = this.icons.get(key);
    if (cached !== undefined) return cached;
    let url = '';
    const def = BOSS[biome];
    const f = def && ATLAS[`${def.idle}_f0`];
    const src = def?.tint ? this.tintSrc(def.tint, def.bright) : this.img;
    if (f && src) {
      const c = document.createElement('canvas');
      c.width = f[2];
      c.height = f[3];
      c.getContext('2d')!.drawImage(src, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
      url = c.toDataURL();
    }
    this.icons.set(key, url);
    return url;
  }

  load(): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.img = img;
        this.white = tinted(img, '#ffffff');
        this.ice = tinted(img, '#8fe6ff');
        this.ready = true;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = atlasUrl;
    });
  }

  // -------------------------------------------------------------------
  /** Draws a frame with its bottom-centre at (x, y). */
  blit(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale: number, o: { flip?: boolean; src?: CanvasImageSource; alpha?: number } = {}) {
    const f = ATLAS[name];
    if (!f || !this.img) return;
    const [sx, sy, sw, sh] = f;
    const w = sw * scale;
    const h = sh * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
    ctx.translate(x, y);
    if (o.flip) ctx.scale(-1, 1);
    ctx.drawImage(o.src ?? this.img, sx, sy, sw, sh, -w / 2, -h, w, h);
    ctx.restore();
  }

  /** Same as blit, but the frame is stretched/clipped into a rectangle. */
  tile(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, w: number, h: number) {
    const f = ATLAS[name];
    if (!f || !this.img) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.img, f[0], f[1], f[2], f[3], x, y, w, h);
  }

  private moving(o: { x: number; y: number }): boolean {
    let m = this.last.get(o);
    if (!m) { m = { x: o.x, y: o.y, moving: 0 }; this.last.set(o, m); }
    const d = Math.hypot(o.x - m.x, o.y - m.y);
    m.moving = d > 0.4 ? 0.12 : Math.max(0, m.moving - 1 / 60);
    m.x = o.x;
    m.y = o.y;
    return m.moving > 0;
  }

  // -------------------------------------------------------------------
  /** Draws an enemy's body. */
  drawEnemyBody(ctx: CanvasRenderingContext2D, e: Enemy, g: Game) {
    const isBoss = e.kind === 'boss';
    const def = isBoss ? BOSS[(e as unknown as { biome: number }).biome] : ENEMY[e.kind];
    if (!def) return;
    const b = e as unknown as { phase?: number };
    const moving = this.moving(e);
    const fr = Math.floor(e.anim * (moving ? 10 : 6)) % 4;
    const base = moving && def.run ? def.run : def.idle;
    const name = `${base}_f${fr}`;
    const scale = def.scale * (e.champion ? CHAMPION.scale : e.elite ? 1.15 : 1) * (e.minion ? 0.85 : 1);
    const flip = Math.cos(e.face) < 0;
    const y = e.y + e.r * 0.55 - e.lift;
    const alpha = e.visAlpha;
    if (alpha < 0.98 && e.kind === 'siren') {
      // submerged: only a ripple shows
      ctx.strokeStyle = `rgba(140,255,230,${0.6 * (1 - alpha) + 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 4, 22 + Math.sin(e.anim * 4) * 2, 8, 0, 0, TAU);
      ctx.stroke();
    }
    if (alpha <= 0.02) return;
    this.blit(ctx, name, e.x, y, scale, { flip, alpha, src: def.tint ? this.tintSrc(def.tint, def.bright) : undefined });
    if (e.chill > 0 && this.ice) this.blit(ctx, name, e.x, y, scale, { flip, src: this.ice, alpha: alpha * (0.25 + e.chill * 0.08) });
    if (e.flash > 0 && this.white) this.blit(ctx, name, e.x, y, scale, { flip, src: this.white, alpha: alpha * 0.85 });
    if (isBoss && (b.phase ?? 1) === 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.blit(ctx, name, e.x, y, scale, { flip, src: this.white ?? undefined, alpha: 0.08 + Math.sin(g.time * 6) * 0.05 });
      ctx.restore();
    }
    // the Celestial Knight's frontal shield must stay readable
    if (e.kind === 'knight' && e.state !== 'tired' && e.stun <= 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(160,220,255,0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(e.x, e.y - e.r, e.r * 1.6, e.face - 1.0, e.face + 1.0);
      ctx.stroke();
      ctx.restore();
    }
    return true;
  }

  // -------------------------------------------------------------------
  drawPlayer(ctx: CanvasRenderingContext2D, p: Player, g: Game) {
    const moving = Math.hypot(p.vx, p.vy) > 25;
    const fr = Math.floor(g.time * (moving ? 12 : 6)) % 4;
    const name = p.hurtFlash > 0 ? 'knight_m_hit_anim_f0' : `knight_m_${moving ? 'run' : 'idle'}_anim_f${fr}`;
    const flip = Math.cos(p.facing) < 0;
    const S = 3;
    for (const t of p.trail) {
      this.blit(ctx, 'knight_m_run_anim_f1', t.x, t.y + 12, S, { flip: Math.cos(t.a) < 0, src: this.ice ?? undefined, alpha: (t.life / 0.22) * 0.5 });
    }
    const blink = p.invuln > 0 && p.dashing <= 0 && Math.floor(g.time * 20) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 12, 17, 6, 0, 0, TAU);
    ctx.fill();
    const behind = Math.sin(p.facing) < -0.2;
    if (behind) this.drawWeapon(ctx, p, g);
    this.blit(ctx, name, p.x, p.y + 14, S, { flip });
    if (p.hurtFlash > 0 && this.white) this.blit(ctx, name, p.x, p.y + 14, S, { flip, src: this.white, alpha: 0.7 });
    if (!behind) this.drawWeapon(ctx, p, g);
    ctx.restore();
    if (p.charging) {
      const frac = clamp(p.chargeT / 0.5, 0, 1);
      const perfect = p.chargeT >= 0.5 && p.chargeT <= 0.66;
      ctx.strokeStyle = perfect ? '#ffffff' : '#c58bff';
      ctx.lineWidth = perfect ? 5 : 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 10, 34, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
      ctx.stroke();
    }
  }

  /** Sword special: an ember double of the blade orbits the player with a fiery trail. */
  private drawWhirl(ctx: CanvasRenderingContext2D, p: Player) {
    const reach = p.whirlReach;
    const hilt = 34;
    const cy = p.y - 10;
    const fade = Math.min(1, p.whirlT / 0.15);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    ctx.lineWidth = reach - hilt;
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const a1 = p.whirlAng - (i / segs) * 1.5;
      const a0 = p.whirlAng - ((i + 1) / segs) * 1.5;
      ctx.strokeStyle = `rgba(255,150,70,${0.22 * (1 - i / segs) * fade})`;
      ctx.beginPath();
      ctx.arc(p.x, cy, (reach + hilt) / 2, a0, a1);
      ctx.stroke();
    }
    ctx.restore();
    const f = ATLAS.weapon_lavish_sword;
    const s = (reach - hilt + 10) / f[3];
    ctx.save();
    ctx.globalAlpha *= fade * 0.85;
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(p.x + Math.cos(p.whirlAng) * hilt, cy + Math.sin(p.whirlAng) * hilt);
    ctx.rotate(p.whirlAng + Math.PI / 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.img!, f[0], f[1], f[2], f[3], (-f[2] * s) / 2, -f[3] * s + 10, f[2] * s, f[3] * s);
    ctx.restore();
  }

  /** Hache du Ressac in flight, spinning (rot in rad). */
  drawAxe(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number) {
    const f = ATLAS.weapon_waraxe;
    const s = 2.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.img!, f[0], f[1], f[2], f[3], (-f[2] * s) / 2, (-f[3] * s) / 2, f[2] * s, f[3] * s);
    ctx.restore();
  }

  private drawWeapon(ctx: CanvasRenderingContext2D, p: Player, g: Game) {
    const a = p.atk;
    let ang = p.facing;
    let ext = 0;
    if (p.weapon === 'axe') {
      // every axe in flight: empty hands
      if (g.axesOut() >= p.axeMax) return;
      if (a && a.kind === 'throw') ang = a.ang + lerp(-2.2, 0.4, clamp(a.t / Math.max(0.01, a.hitAt), 0, 1));
      if (a && a.kind === 'slam') ang = a.ang + lerp(-2.6, 0.2, clamp(a.t / a.hitAt, 0, 1));
    } else if (p.weapon === 'sword') {
      if (a && a.kind === 'swing') {
        const t = clamp(a.t / Math.max(0.01, a.hitAt * 1.6), 0, 1);
        ang = a.ang + (a.combo === 1 ? -1 : 1) * lerp(-1.4, 1.4, t);
      }
      if (p.whirlT > 0) this.drawWhirl(ctx, p);
    } else if (p.weapon === 'spear') {
      if (a && (a.kind === 'thrust' || a.kind === 'dashStrike')) ext = Math.sin(clamp(a.t / a.dur, 0, 1) * Math.PI) * 30;
      if (a && a.kind === 'flurry') {
        // each thrust peaks on its hit frame
        const ph = ((((a.t - a.hitAt) / FLURRY_GAP + 0.5) % 1) + 1) % 1;
        ext = Math.sin(ph * Math.PI) * 38;
        ang = a.ang;
      }
      if (a && a.kind === 'spin') ang = a.ang + (a.t / a.dur) * TAU * 1.2;
    }
    const hx = p.x + Math.cos(ang) * (10 + ext);
    const hy = p.y - 10 + Math.sin(ang) * (10 + ext);
    ctx.save();
    ctx.translate(hx, hy);
    if (p.weapon === 'bow') {
      ctx.rotate(ang);
      const f = ATLAS.weapon_bow;
      ctx.imageSmoothingEnabled = false;
      // the bow sprite is vertical: draw it standing at the hand, facing the aim
      ctx.drawImage(this.img!, f[0], f[1], f[2], f[3], 4, -f[3] * 1.5, f[2] * 3, f[3] * 3);
      if (p.charging) {
        const pull = clamp(p.chargeT / 0.5, 0, 1) * 12;
        const ar = ATLAS.weapon_arrow;
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(this.img!, ar[0], ar[1], ar[2], ar[3], -ar[2] * 1.5, -ar[3] * 3 - 14 + pull, ar[2] * 3, ar[3] * 3);
      }
    } else {
      // blade sprites point up: rotate so that "up" follows the aim
      ctx.rotate(ang + Math.PI / 2);
      const name = p.weapon === 'sword' ? 'weapon_lavish_sword' : p.weapon === 'axe' ? 'weapon_waraxe' : 'weapon_spear';
      const f = ATLAS[name];
      const s = p.weapon === 'spear' ? 3 : 2.6;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.img!, f[0], f[1], f[2], f[3], (-f[2] * s) / 2, -f[3] * s + 10, f[2] * s, f[3] * s);
    }
    ctx.restore();
    void g;
  }

  // -------------------------------------------------------------------
  renderRoom(room: Room, W: number, FACE: number) {
    const cw = room.w + 2 * W;
    const ch = room.h + 2 * W;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(W, W);
    ctx.fillStyle = '#0e0a10';
    ctx.fillRect(-W, -W, cw, ch);
    const H = (a: number, b: number) => hash2(a, b, room.seed);
    // floor
    const cols = Math.ceil(room.w / T);
    const rows = Math.ceil(room.h / T);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const n = H(i, j);
        const name = n < 0.72 ? 'floor_1' : `floor_${2 + Math.floor(H(i + 9, j + 3) * 7)}`;
        this.tile(ctx, name, i * T, j * T, T, T);
      }
    }
    // biome colouring of the shared dungeon palette
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const B = BIOMES[room.biome];
    const theme: Theme = B.theme;
    ctx.fillStyle = B.tint;
    ctx.fillRect(0, 0, room.w, room.h);
    ctx.restore();
    if (B.wash) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = B.wash;
      ctx.fillRect(0, 0, room.w, room.h);
      ctx.restore();
    }
    if (theme === 'swamp' || theme === 'garden') {
      // murky puddles and moss
      ctx.save();
      for (let k = 0; k < 9; k++) {
        const x = 80 + H(k, 71) * (room.w - 160);
        const y = 100 + H(k, 72) * (room.h - 200);
        const r = 36 + H(k, 73) * 70;
        ctx.fillStyle = theme === 'swamp' ? 'rgba(70,90,30,0.5)' : 'rgba(60,100,30,0.35)';
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.5, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    if (theme === 'void' || theme === 'grove') {
      // faint specks of light on the floor
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = theme === 'void' ? 'rgba(180,120,255,0.3)' : 'rgba(160,200,255,0.22)';
        ctx.fillRect(Math.round(H(k, 80) * room.w / 4) * 4, Math.round(H(k, 81) * room.h / 4) * 4, 4, 4);
      }
      ctx.restore();
    }
    if (theme === 'abyss') {
      ctx.save();
      for (let k = 0; k < 7; k++) {
        const x = 80 + H(k, 41) * (room.w - 160);
        const y = 100 + H(k, 42) * (room.h - 200);
        const r = 40 + H(k, 43) * 60;
        ctx.fillStyle = 'rgba(30,120,125,0.45)';
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(150,255,230,0.25)';
        ctx.fillRect(Math.round((x - r * 0.4) / 4) * 4, Math.round((y - r * 0.15) / 4) * 4, Math.round(r * 0.3 / 4) * 4, 4);
      }
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 30; k++) {
        ctx.fillStyle = 'rgba(90,255,215,0.35)';
        ctx.fillRect(Math.round(H(k, 50) * room.w / 4) * 4, Math.round(H(k, 51) * room.h / 4) * 4, 4, 4);
      }
      ctx.restore();
    }
    if (theme === 'frost') {
      ctx.save();
      for (let k = 0; k < 26; k++) {
        const side = k % 3;
        const x = side === 0 ? H(k, 60) * 40 : side === 1 ? room.w - H(k, 60) * 40 : H(k, 61) * room.w;
        const y = side === 2 ? 10 + H(k, 62) * 30 : 100 + H(k, 63) * (room.h - 150);
        const r = 18 + H(k, 64) * 24;
        ctx.fillStyle = '#f2f8ff';
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.5, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    if (theme === 'forge') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 6; k++) {
        const x = H(k, 41) * room.w;
        const y = H(k, 42) * room.h;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, 150);
        gr.addColorStop(0, 'rgba(255,80,20,0.16)');
        gr.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(x - 150, y - 150, 300, 300);
      }
      ctx.restore();
    }
    // scattered props
    for (let k = 0; k < 14; k++) {
      const x = 40 + H(k, 11) * (room.w - 80);
      const y = 60 + H(k, 12) * (room.h - 120);
      if (B.prop === 'skull') this.blit(ctx, 'skull', x, y + 16, 2, { alpha: 0.85 });
      else if (B.prop === 'hole' && k < 5) this.blit(ctx, 'hole', x, y + 32, 2, { alpha: 0.8 });
    }
    // soft shadows: along walls and under obstacles
    const ao = (x: number, y: number, w: number, h: number, x2: number, y2: number) => {
      const gr = ctx.createLinearGradient(x, y, x2, y2);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, w, h);
    };
    ao(0, 0, room.w, 80, 0, 80);
    ao(0, 0, 40, room.h, 40, 0);
    ao(room.w - 40, 0, 40, room.h, room.w - 40 + 40, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (const o of room.obstacles) ctx.fillRect(o.x + 8, o.y + 8, o.w, o.h);
    // top wall: crenellated top + brick face
    for (let x = -W; x < room.w + W; x += T) {
      this.tile(ctx, 'wall_top_mid', x, -FACE - T, T, T);
      const n = H(Math.floor(x / T) + 50, 7);
      const name = n < 0.08 ? 'wall_hole_1' : n < 0.14 ? 'wall_hole_2' : 'wall_mid';
      this.tile(ctx, name, x, -FACE, T, FACE);
    }
    ctx.fillStyle = '#0e0a10';
    ctx.fillRect(-W, -W, cw, W - FACE - T + 4);
    // banners and fountains on the wall
    for (let x = 10 + 225; x < room.w - 60; x += 300) this.tile(ctx, B.banner, x - T / 2, -FACE + 4, T, T);
    if (room.kind !== 'boss') {
      const fx = Math.floor(room.w / T / 2) * T - (theme === 'citadel' ? 3 : 2) * T;
      const col = B.fountain;
      if (fx > 0) {
        this.tile(ctx, 'wall_fountain_top_1', fx, -FACE - T, T, T);
        this.tile(ctx, `wall_fountain_mid_${col}_anim_f0`, fx, -FACE, T, FACE);
      }
    }
    // side walls
    ctx.fillStyle = '#1a1420';
    ctx.fillRect(-W, -FACE, W, room.h + FACE);
    ctx.fillRect(room.w, -FACE, W, room.h + FACE);
    // side walls are seen from above: dark top with a stone ledge on the inner edge
    ctx.fillStyle = LEDGE;
    ctx.fillRect(-8, -FACE - 8, 8, room.h + FACE + 8);
    ctx.fillRect(room.w, -FACE - 8, 8, room.h + FACE + 8);
    ctx.fillStyle = '#000000';
    ctx.fillRect(-10, -FACE - 8, 2, room.h + FACE + 8);
    ctx.fillRect(room.w + 8, -FACE - 8, 2, room.h + FACE + 8);
    room.base = c;

    // overlay: bottom wall
    const o = document.createElement('canvas');
    o.width = cw;
    o.height = W + 30;
    const octx = o.getContext('2d')!;
    octx.imageSmoothingEnabled = false;
    octx.fillStyle = '#0e0a10';
    octx.fillRect(0, 30, cw, W);
    octx.fillStyle = LEDGE;
    octx.fillRect(W - 8, 30, room.w + 16, 8);
    const og = octx.createLinearGradient(0, 0, 0, 30);
    og.addColorStop(0, 'rgba(0,0,0,0)');
    og.addColorStop(1, 'rgba(0,0,0,0.45)');
    octx.fillStyle = og;
    octx.fillRect(W, 0, room.w, 30);
    room.overlay = o;
  }

  drawPillar(ctx: CanvasRenderingContext2D, o: Rect, PILLAR_H: number) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(o.x, o.y - PILLAR_H, o.w, o.h + PILLAR_H);
    ctx.clip();
    for (let x = o.x; x < o.x + o.w; x += T) this.tile(ctx, 'wall_mid', x, o.y + o.h - PILLAR_H, T, PILLAR_H);
    ctx.restore();
    // top of the block: dark, framed by a stone ledge
    ctx.fillStyle = '#17121b';
    ctx.fillRect(o.x, o.y - PILLAR_H, o.w, o.h);
    ctx.strokeStyle = LEDGE;
    ctx.lineWidth = 8;
    ctx.strokeRect(o.x + 4, o.y - PILLAR_H + 4, o.w - 8, o.h - 8);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(o.x, o.y - PILLAR_H, o.w, o.h + PILLAR_H);
  }

  drawUrn(ctx: CanvasRenderingContext2D, u: Urn) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 8, 15, 6, 0, 0, TAU);
    ctx.fill();
    this.blit(ctx, 'crate', u.x, u.y + 10, 2.2);
  }

  drawTrap(ctx: CanvasRenderingContext2D, t: Trap, time: number) {
    const f = t.state === 'up' ? 3 : t.state === 'warn' ? (Math.floor(time * 16) % 2 ? 1 : 0) : t.state === 'cool' ? 2 : 0;
    this.tile(ctx, `floor_spikes_anim_f${f}`, t.x, t.y, t.s, t.s);
    if (t.state === 'warn') {
      ctx.strokeStyle = '#ff4040';
      ctx.lineWidth = 2;
      ctx.strokeRect(t.x + 3, t.y + 3, t.s - 6, t.s - 6);
    }
  }

  drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
    this.blit(ctx, `coin_anim_f${Math.floor(time * 10 + x) % 4}`, x, y, 2.5);
  }

  drawFlask(ctx: CanvasRenderingContext2D, x: number, y: number) {
    this.blit(ctx, 'flask_big_red', x, y, 2.2);
  }
}

interface SpriteDef { idle: string; run?: string; scale: number; single?: boolean; tint?: string; bright?: number }

// Enemy kind → sprite. Each biome uses its own creatures.
const ENEMY: Record<string, SpriteDef> = {
  // supports
  shaman: { idle: 'orc_shaman_idle_anim', run: 'orc_shaman_run_anim', scale: 3 },
  horn: { idle: 'dwarf_m_idle_anim', run: 'dwarf_m_run_anim', scale: 2.8 },
  // Catacombes
  shade: { idle: 'ice_zombie_anim', scale: 3.2, single: true },
  archer: { idle: 'skelet_idle_anim', run: 'skelet_run_anim', scale: 3.4 },
  skeleton: { idle: 'skelet_idle_anim', run: 'skelet_run_anim', scale: 3 },
  necro: { idle: 'necromancer_anim', scale: 3.2, single: true },
  brute: { idle: 'big_zombie_idle_anim', run: 'big_zombie_run_anim', scale: 2.4 },
  // Fournaise
  charger: { idle: 'chort_idle_anim', run: 'chort_run_anim', scale: 3.2 },
  bomber: { idle: 'imp_idle_anim', run: 'imp_run_anim', scale: 3 },
  salamander: { idle: 'lizard_m_idle_anim', run: 'lizard_m_run_anim', scale: 2.6 },
  golem: { idle: 'ogre_idle_anim', run: 'ogre_run_anim', scale: 2.5 },
  magmalet: { idle: 'tiny_slug_anim', scale: 3, single: true },
  // Citadelle
  knight: { idle: 'masked_orc_idle_anim', run: 'masked_orc_run_anim', scale: 3 },
  seraph: { idle: 'angel_idle_anim', run: 'angel_run_anim', scale: 3.6 },
  diver: { idle: 'elf_f_idle_anim', run: 'elf_f_run_anim', scale: 2.6 },
  prism: { idle: 'wizzard_m_idle_anim', run: 'wizzard_m_run_anim', scale: 2.8 },
  // Abysses
  toad: { idle: 'swampy_anim', scale: 3.2, single: true },
  jelly: { idle: 'muddy_anim', scale: 3, single: true, tint: '#20e0c0', bright: 0.15 },
  crab: { idle: 'goblin_idle_anim', run: 'goblin_run_anim', scale: 3.2, tint: '#ff5a2a' },
  siren: { idle: 'lizard_f_idle_anim', run: 'lizard_f_run_anim', scale: 2.6, tint: '#20c8b0' },
  polyp: { idle: 'tiny_slug_anim', scale: 2.6, single: true, tint: '#20e0c0', bright: 0.2 },
  // Cimes de Givre
  wolf: { idle: 'chort_idle_anim', run: 'chort_run_anim', scale: 3, tint: '#6ab0ff', bright: 0.35 },
  wisp: { idle: 'ice_zombie_anim', scale: 3, single: true },
  sentinel: { idle: 'wizzard_f_idle_anim', run: 'wizzard_f_run_anim', scale: 2.8, tint: '#4ab8ff', bright: 0.25 },
  yeti: { idle: 'big_zombie_idle_anim', run: 'big_zombie_run_anim', scale: 2.4, tint: '#8ac8ff', bright: 0.5 },
  pup: { idle: 'tiny_zombie_idle_anim', run: 'tiny_zombie_run_anim', scale: 3, tint: '#6ab0ff', bright: 0.35 },
  // Jardins Putrides
  pumpkin: { idle: 'pumpkin_dude_idle_anim', run: 'pumpkin_dude_run_anim', scale: 3 },
  sporecap: { idle: 'slug_anim', scale: 3.6, single: true, tint: '#b8d070', bright: 0.1 },
  gardener: { idle: 'dwarf_f_idle_anim', run: 'dwarf_f_run_anim', scale: 2.8, tint: '#8a9a40' },
  thornling: { idle: 'tiny_zombie_idle_anim', run: 'tiny_zombie_run_anim', scale: 2.6, tint: '#6ad040', bright: 0.1 },
  // Mines Hurlantes
  sapper: { idle: 'wogol_idle_anim', run: 'wogol_run_anim', scale: 3 },
  burrower: { idle: 'imp_idle_anim', run: 'imp_run_anim', scale: 3, tint: '#a08060' },
  foreman: { idle: 'orc_warrior_idle_anim', run: 'orc_warrior_run_anim', scale: 3.4 },
  crossbow: { idle: 'knight_f_idle_anim', run: 'knight_f_run_anim', scale: 2.8, tint: '#c0a070' },
  // Bourbier Pestilentiel
  plaguedoc: { idle: 'doc_idle_anim', run: 'doc_run_anim', scale: 2.8, tint: '#9a70c0' },
  bloater: { idle: 'big_zombie_idle_anim', run: 'big_zombie_run_anim', scale: 2.4, tint: '#8aa040' },
  witch: { idle: 'lizard_f_idle_anim', run: 'lizard_f_run_anim', scale: 2.6, tint: '#a060d0' },
  leech: { idle: 'tiny_slug_anim', scale: 2.6, single: true, tint: '#c03040' },
  // Bois d'Ombrelune
  ranger: { idle: 'elf_m_idle_anim', run: 'elf_m_run_anim', scale: 2.8 },
  dryad: { idle: 'wizzard_f_idle_anim', run: 'wizzard_f_run_anim', scale: 2.8, tint: '#60c070', bright: 0.1 },
  treant: { idle: 'big_zombie_idle_anim', run: 'big_zombie_run_anim', scale: 2.5, tint: '#8a6a40' },
  moth: { idle: 'angel_idle_anim', run: 'angel_run_anim', scale: 2.6, tint: '#c8b8ff', bright: 0.3 },
  // Néant Murmurant
  voidimp: { idle: 'imp_idle_anim', run: 'imp_run_anim', scale: 3, tint: '#6a3aa0', bright: 0.1 },
  blob: { idle: 'muddy_anim', scale: 4.2, single: true, tint: '#7a40c0', bright: 0.1 },
  splitling: { idle: 'muddy_anim', scale: 2.4, single: true, tint: '#9a60e0', bright: 0.15 },
  astromancer: { idle: 'wizzard_m_idle_anim', run: 'wizzard_m_run_anim', scale: 2.8, tint: '#8a50ff', bright: 0.1 },
};

const BOSS: SpriteDef[] = [
  { idle: 'necromancer_anim', scale: 6, single: true }, // Morthra
  { idle: 'big_demon_idle_anim', run: 'big_demon_run_anim', scale: 4.2 }, // Vulkar
  { idle: 'big_zombie_idle_anim', run: 'big_zombie_run_anim', scale: 4, tint: '#20d0b8', bright: 0.1 }, // Nérëa
  { idle: 'big_demon_idle_anim', run: 'big_demon_run_anim', scale: 4.2, tint: '#5aa8ff', bright: 0.3 }, // Hrimgar
  { idle: 'ogre_idle_anim', run: 'ogre_run_anim', scale: 4 }, // Aethon
  { idle: 'ogre_idle_anim', run: 'ogre_run_anim', scale: 4.2, tint: '#7aa83a' }, // Gorgoth
  { idle: 'big_demon_idle_anim', run: 'big_demon_run_anim', scale: 4.2, tint: '#c8963c' }, // Gromm
  { idle: 'doc_idle_anim', run: 'doc_run_anim', scale: 6 }, // Malvoisin
  { idle: 'angel_idle_anim', run: 'angel_run_anim', scale: 6.4, tint: '#c8d8ff', bright: 0.3 }, // Lunelle
  { idle: 'big_demon_idle_anim', run: 'big_demon_run_anim', scale: 4.4, tint: '#6a3ab0', bright: 0.1 }, // Nyxar
];

function tinted(img: HTMLImageElement, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Recolours the atlas: hue and saturation of `color`, luminosity of the pixels (alpha kept). */
function colorized(img: HTMLImageElement, color: string, bright = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'color';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  if (bright > 0) {
    x.globalCompositeOperation = 'screen';
    x.fillStyle = `rgba(255,255,255,${bright})`;
    x.fillRect(0, 0, c.width, c.height);
  }
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(img, 0, 0);
  return c;
}

export const sprites = new SpriteStyle();
