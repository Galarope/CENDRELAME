// Characters, weapons and rooms in pixel art. The creatures and the hero come from the 0x72
// DungeonTileset II pack (CC0), recoloured for each region; the guardians (guardian-art.ts), the
// scenery (decor.ts) and the objects (object-art.ts) are drawn in code, in the same pixels.
import atlasUrl from './assets/0x72/atlas.png';
import { ATLAS } from './sprite-atlas';
import { TAU, clamp, hash2, lerp } from './math';
import type { Enemy } from './enemies';
import type { EnemyKind } from './data';
import type { Game } from './game';
import { FLURRY_GAP, type Player } from './player';
import type { Room, Trap, Urn } from './room';
import type { Rect } from './math';
import { CAP, FACE_PX, LOOKS, PIX, capTone, paintFloor, paintPillar, paintWallFace, placeProps, propImage, propLight } from './decor';
import { GUARDIAN_SCALE, guardianSheet } from './guardian-art';
import { airLayer, groundLayer, shineLayer } from './layers';
import { PX, SPEARS, bannerImage, urnImage, wallFountainImage } from './object-art';
import { Grid, Sheet, newCanvas, recolouredSheet, stamp } from './pixel';

const WHITE = '#ffffff';
const FROST = '#8fe6ff';
const GOLD = '#ffd24a';
/** Regions whose containers are barrels rather than pots. */
const BARRELS = new Set(['forge', 'mine', 'swamp', 'grove']);
/** Regions built by hands: columns along the back wall. */
const COLUMNS = new Set(['crypt', 'citadel', 'void']);

interface BlitOpts { flip?: boolean; flat?: string; alpha?: number }

class SpriteStyle {
  ready = false;
  /** the pack */
  private base: Sheet | null = null;
  /** recoloured creatures, built on first use */
  private recoloured = new Map<string, Sheet>();
  private weapons = new Map<string, HTMLCanvasElement>();
  private urls = new Map<string, string>();
  private pillars = new WeakMap<Rect, HTMLCanvasElement>();
  private last = new WeakMap<object, { x: number; y: number; moving: number }>();

  load(): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.base = new Sheet(img, ATLAS);
        this.ready = true;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = atlasUrl;
    });
  }

  // -------------------------------------------------------------------
  // Menus
  // -------------------------------------------------------------------
  private url(key: string, make: () => HTMLCanvasElement | null): string {
    let u = this.urls.get(key);
    if (u === undefined) { u = make()?.toDataURL() ?? ''; this.urls.set(key, u); }
    return u;
  }

  /** Weapon sprite as an image URL, at its native pixel size: the base style's unless told otherwise. */
  weaponIcon(weapon: string, style = `${weapon}_base`): string {
    return this.url(style, () => {
      const im = this.weaponImage(style);
      if (!im || weapon !== 'bow') return im;
      // a bow with an arrow nocked across it
      const ar = this.weaponImage('arrow')!;
      const c = newCanvas(im.width + 12, Math.max(im.height, ar.height));
      const x = c.getContext('2d')!;
      x.drawImage(im, 8, (c.height - im.height) / 2);
      x.translate(c.width / 2, c.height / 2);
      x.rotate(Math.PI / 2);
      x.drawImage(ar, -ar.width / 2, -ar.height / 2 - 2);
      return c;
    });
  }

  /** Portrait of a guardian as an image URL. */
  bossIcon(biome: number): string {
    return this.url(`boss${biome}`, () => guardianSheet(biome)?.icon('idle_f0') ?? null);
  }

  /** Sprite of a weapon style (or of the arrow), blade up. */
  private weaponImage(id: string): HTMLCanvasElement | null {
    let c = this.weapons.get(id);
    if (!c) {
      const a = WEAPON_ART[id];
      const made = SPEARS[id] ? SPEARS[id].canvas() : a && this.base ? (a.tint ? recolouredSheet(this.base, [a.sprite], a.tint, a.bright) : this.base).icon(a.sprite) : null;
      if (!made) return null;
      c = made;
      this.weapons.set(id, c);
    }
    return c;
  }

  // -------------------------------------------------------------------
  // Characters
  // -------------------------------------------------------------------
  /** Draws a frame with its bottom-centre at (x, y); `flat`: its silhouette in one colour. */
  private blit(ctx: CanvasRenderingContext2D, sheet: Sheet, name: string, x: number, y: number, scale: number, o: BlitOpts = {}) {
    const f = sheet.frames[name];
    if (!f) return;
    const [sx, sy, sw, sh] = f;
    const w = sw * scale;
    const h = sh * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
    ctx.translate(x, y);
    if (o.flip) ctx.scale(-1, 1);
    ctx.drawImage(o.flat ? sheet.flat(o.flat) : sheet.img, sx, sy, sw, sh, -w / 2, -h, w, h);
    ctx.restore();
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

  /** Sheet, animations and size of an enemy. */
  private look(e: Enemy): { sheet: Sheet; idle: string; run: string; scale: number } | null {
    if (e.kind === 'boss') {
      const sheet = guardianSheet((e as unknown as { biome: number }).biome);
      return sheet && { sheet, idle: 'idle', run: 'run', scale: GUARDIAN_SCALE };
    }
    const def = CREATURES[e.kind];
    if (!def || !this.base) return null;
    let sheet: Sheet | undefined = this.base;
    if (def.tint) {
      sheet = this.recoloured.get(e.kind);
      if (!sheet) {
        const names = [def.idle, ...(def.run ? [def.run] : [])].flatMap((a) => [0, 1, 2, 3].map((i) => `${a}_f${i}`)).filter((n) => ATLAS[n]);
        sheet = recolouredSheet(this.base, names, def.tint, def.bright, def.vary);
        this.recoloured.set(e.kind, sheet);
      }
    }
    // whole multiples only, so that every pixel of the screen has the same size
    return { sheet, idle: def.idle, run: def.run ?? def.idle, scale: (def.scale ?? PX) + (e.champion ? 1 : 0) };
  }

  /** Draws an enemy's body. */
  drawEnemyBody(ctx: CanvasRenderingContext2D, e: Enemy, g: Game) {
    const look = this.look(e);
    if (!look) return;
    const { sheet, scale } = look;
    const moving = this.moving(e);
    const name = `${moving ? look.run : look.idle}_f${Math.floor(e.anim * (moving ? 10 : 6)) % 4}`;
    const flip = Math.cos(e.face) < 0;
    const y = e.y + e.r * 0.55 - e.lift;
    const alpha = e.visAlpha;
    if (alpha < 0.98 && e.kind === 'siren') {
      // submerged: only a ripple shows
      const x = airLayer.ctx;
      x.strokeStyle = `rgba(140,255,230,${0.6 * (1 - alpha) + 0.2})`;
      x.lineWidth = PX;
      x.beginPath();
      x.ellipse(e.x, e.y + 4, 22 + Math.sin(e.anim * 4) * 2, 9, 0, 0, TAU);
      x.stroke();
    }
    if (alpha <= 0.02) return;
    if (e.elite && !e.isBoss) {
      // elites and champions: a golden outline, one pixel wide
      const a = alpha * (0.75 + Math.sin(e.anim * 6) * 0.25);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.blit(ctx, sheet, name, e.x + dx * scale, y + dy * scale, scale, { flip, flat: GOLD, alpha: a });
    }
    this.blit(ctx, sheet, name, e.x, y, scale, { flip, alpha });
    if (e.chill > 0) this.blit(ctx, sheet, name, e.x, y, scale, { flip, flat: FROST, alpha: alpha * (0.25 + e.chill * 0.08) });
    if (e.flash > 0) this.blit(ctx, sheet, name, e.x, y, scale, { flip, flat: WHITE, alpha: alpha * (e.isBoss ? 0.35 : 0.55) });
    if (e.isBoss && (e as unknown as { phase?: number }).phase === 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.blit(ctx, sheet, name, e.x, y, scale, { flip, flat: '#ff5040', alpha: 0.12 + Math.sin(g.time * 6) * 0.08 });
      ctx.restore();
    }
    // the Celestial Knight's frontal shield must stay readable
    if (e.kind === 'knight' && e.state !== 'tired' && e.stun <= 0) {
      const x = airLayer.ctx;
      for (const [w, c] of [[9, 'rgba(90,170,255,0.45)'], [PX, 'rgba(225,245,255,0.95)']] as const) {
        x.strokeStyle = c;
        x.lineWidth = w;
        x.beginPath();
        x.arc(e.x, e.y - e.r, e.r * 1.6, e.face - 1, e.face + 1);
        x.stroke();
      }
    }
  }

  /** The body a fallen enemy leaves for a moment: it tips over, whitens and sinks into the ground. */
  corpse(e: Enemy): Corpse | null {
    const look = this.look(e);
    if (!look || e.visAlpha <= 0.02) return null;
    return { sheet: look.sheet, frame: `${look.idle}_f0`, scale: look.scale, x: e.x, y: e.y + e.r * 0.55, flip: Math.cos(e.face) < 0, t: 0, dur: e.isBoss ? 1.6 : 0.6 };
  }

  drawCorpse(ctx: CanvasRenderingContext2D, c: Corpse) {
    const f = c.sheet.frames[c.frame];
    if (!f) return;
    const u = clamp(c.t / c.dur, 0, 1);
    const fall = Math.min(1, u * 2.2);
    const w = f[2] * c.scale;
    const h = f[3] * c.scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(c.x, c.y);
    // guardians are too big to topple: they only sink
    if (h < 120) ctx.rotate((c.flip ? 1 : -1) * fall * fall * (Math.PI / 2) * 0.92);
    if (c.flip) ctx.scale(-1, 1);
    // the bottom of the body goes first, as if burnt to ash
    const left = Math.max(1, Math.ceil(f[3] * (1 - Math.max(0, u - 0.35) / 0.65)));
    ctx.globalAlpha = 1 - Math.max(0, u - 0.6) / 0.4;
    ctx.drawImage(c.sheet.img, f[0], f[1], f[2], left, -w / 2, -left * c.scale, w, left * c.scale);
    ctx.globalAlpha *= 0.55 * (1 - fall) + 0.1;
    ctx.drawImage(c.sheet.flat(WHITE), f[0], f[1], f[2], left, -w / 2, -left * c.scale, w, left * c.scale);
    ctx.restore();
  }

  drawPlayer(ctx: CanvasRenderingContext2D, p: Player, g: Game) {
    const sheet = this.base;
    if (!sheet) return;
    const moving = Math.hypot(p.vx, p.vy) > 25;
    const fr = Math.floor(g.time * (moving ? 12 : 6)) % 4;
    const name = p.hurtFlash > 0 ? 'knight_m_hit_anim_f0' : `knight_m_${moving ? 'run' : 'idle'}_anim_f${fr}`;
    const flip = Math.cos(p.facing) < 0;
    for (const t of p.trail) this.blit(ctx, sheet, 'knight_m_run_anim_f1', t.x, t.y + 12, PX, { flip: Math.cos(t.a) < 0, flat: FROST, alpha: (t.life / 0.22) * 0.5 });
    const blink = p.invuln > 0 && p.dashing <= 0 && Math.floor(g.time * 20) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;
    const behind = Math.sin(p.facing) < -0.2;
    if (behind) this.drawWeapon(ctx, p, g);
    this.blit(ctx, sheet, name, p.x, p.y + 14, PX, { flip });
    if (p.hurtFlash > 0) this.blit(ctx, sheet, name, p.x, p.y + 14, PX, { flip, flat: WHITE, alpha: 0.6 });
    if (!behind) this.drawWeapon(ctx, p, g);
    ctx.restore();
  }

  /** Blade-up sprite held at (0, 0) and pointing up, its foot `foot` units below. */
  private held(ctx: CanvasRenderingContext2D, im: HTMLCanvasElement, s: number, foot: number) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(im, (-im.width * s) / 2, -im.height * s + foot, im.width * s, im.height * s);
  }

  /** Sword special: an ember double of the blade orbits the player with a fiery trail. */
  private drawWhirl(ctx: CanvasRenderingContext2D, p: Player, blade: HTMLCanvasElement) {
    const reach = p.whirlReach;
    const hilt = 34;
    const cy = p.y - 10;
    const fade = Math.min(1, p.whirlT / 0.15);
    const x = shineLayer.ctx;
    x.lineWidth = reach - hilt;
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const a1 = p.whirlAng - (i / segs) * 1.5;
      x.strokeStyle = `rgba(255,140,60,${0.4 * (1 - i / segs) * fade})`;
      x.beginPath();
      x.arc(p.x, cy, (reach + hilt) / 2, a1 - 1.5 / segs, a1);
      x.stroke();
    }
    ctx.save();
    ctx.globalAlpha *= fade * 0.85;
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(p.x + Math.cos(p.whirlAng) * hilt, cy + Math.sin(p.whirlAng) * hilt);
    ctx.rotate(p.whirlAng + Math.PI / 2);
    this.held(ctx, blade, Math.max(PX, Math.round((reach - hilt + 10) / blade.height)), 10);
    ctx.restore();
  }

  /** An axe in flight, spinning (rot in rad). */
  drawAxe(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, style: string) {
    const im = this.weaponImage(style) ?? this.weaponImage('axe_base');
    if (im) stamp(ctx, im, x, y, PX, rot);
  }

  /** An arrow pointing toward `ang`. */
  drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number) {
    const im = this.weaponImage('arrow');
    if (im) stamp(ctx, im, x, y, 2, ang + Math.PI / 2);
  }

  private drawWeapon(ctx: CanvasRenderingContext2D, p: Player, g: Game) {
    const im = this.weaponImage(p.style.id) ?? this.weaponImage(`${p.weapon}_base`);
    if (!im) return;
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
      if (p.whirlT > 0) this.drawWhirl(ctx, p, im);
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
    ctx.save();
    ctx.translate(p.x + Math.cos(ang) * (10 + ext), p.y - 10 + Math.sin(ang) * (10 + ext));
    ctx.imageSmoothingEnabled = false;
    if (p.weapon === 'bow') {
      ctx.rotate(ang);
      // the bow sprite is vertical: draw it standing at the hand, facing the aim
      ctx.drawImage(im, 4, (-im.height * PX) / 2, im.width * PX, im.height * PX);
      const arrow = p.charging && this.weaponImage('arrow');
      if (arrow) {
        ctx.rotate(Math.PI / 2);
        this.held(ctx, arrow, PX, -14 + clamp(p.chargeT / 0.5, 0, 1) * 12);
      }
    } else {
      // blade sprites point up: rotate so that "up" follows the aim
      ctx.rotate(ang + Math.PI / 2);
      this.held(ctx, im, PX, 10);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------
  // Rooms
  // -------------------------------------------------------------------
  /** Paints the room once, one pixel for PIX world units, and lists its lights and wall ornaments. */
  renderRoom(room: Room, faceH: number) {
    const { theme } = room.B;
    const { seed } = room;
    const w = Math.round(room.w / PIX);
    const h = Math.round(room.h / PIX);
    const F = Math.round(faceH / PIX);
    const c = newCanvas(w + 2 * CAP, h + F + 2 * CAP);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    // the walls seen from above, all around
    ctx.drawImage(new Grid(c.width, c.height).fill((px, py) => {
      const x = px - CAP;
      const y = py - CAP - F;
      const dx = Math.max(-1 - x, x - w);
      const dy = Math.max(-F - 1 - y, y - h);
      const d = Math.max(dx, dy);
      return d < 0 ? 0 : capTone(theme, d, dx > dy ? y + 900 : x + 900, seed);
    }).canvas(), 0, 0);
    ctx.translate(CAP, CAP + F);
    ctx.drawImage(paintFloor(theme, w, h, seed), 0, 0);
    ctx.drawImage(paintWallFace(theme, w, F, seed), 0, -F);
    // shadows of the pillars, cast to the right and down
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    room.glows = [];
    room.obstacles.forEach((o, i) => {
      const ow = Math.round(o.w / PIX);
      const od = Math.round(o.h / PIX);
      ctx.fillRect(Math.round(o.x / PIX) + 2, Math.round(o.y / PIX) + 2, ow, od);
      this.pillars.set(o, paintPillar(theme, ow, od, seed + i * 7));
      const light = theme === 'forge' ? '#ff7a2a' : theme === 'void' ? '#9a5cf0' : '';
      if (light) room.glows.push({ x: o.x + o.w / 2, y: o.y + o.h / 2, r: Math.max(o.w, o.h) * 0.75 + 70, color: light, a: 0.4 });
    });
    const clear = (x: number, y: number) => room.isFree(x, y, 18)
      && !room.traps.some((t) => x > t.x - 24 && x < t.x + t.s + 24 && y > t.y - 24 && y < t.y + t.s + 24);
    for (const p of placeProps(theme, room.w, room.h, seed, clear)) {
      const im = propImage(p.id);
      ctx.save();
      ctx.translate(Math.round(p.x / PIX), Math.round(p.y / PIX));
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-Math.floor(im.width / 2) + 1, Math.floor(im.height / 2) - 1, im.width - 1, 2);
      if (p.flip) ctx.scale(-1, 1);
      const l = propLight(p.id);
      // duller than what matters: enemies, pickups, projectiles
      if (!l) ctx.globalAlpha = 0.72;
      ctx.drawImage(im, -Math.floor(im.width / 2), -Math.floor(im.height / 2));
      ctx.restore();
      if (l) room.glows.push({ x: p.x, y: p.y, r: 90, color: l, a: 0.5 });
    }
    if (theme === 'forge') for (let x = 66; x < w; x += 75) room.glows.push({ x: x * PIX, y: -20, r: 130, color: '#ff8a30', a: 0.55 });
    room.base = c;
    // the near wall is drawn again over the characters
    const o = newCanvas(c.width, CAP);
    o.getContext('2d')!.drawImage(c, 0, -(c.height - CAP));
    room.overlay = o;

    // on the back wall: columns, banners, and a fountain where fights take place
    const T = LOOKS[theme].wall;
    room.ornaments = [];
    if (COLUMNS.has(theme)) {
      const col = this.wallColumn(theme, T[3]);
      if (col) for (let x = 85; x < room.w - 40; x += 300) room.ornaments.push({ x, y: 8, half: 32, frames: [col] });
    }
    for (let x = 235; x < room.w - 60; x += 300) room.ornaments.push({ x, y: -10, half: 24, frames: [bannerImage(room.B.accent)] });
    if (room.kind !== 'boss') {
      // between a banner and a column
      const x = 310 + 300 * Math.floor(hash2(1, 9, seed) * Math.floor((room.w - 90) / 300));
      room.ornaments.push({ x, y: 40, half: 40, frames: [0, 1, 2, 3].map((f) => wallFountainImage(T, room.B.fountain === 'red', f)) });
    }
  }

  /** A column of the pack, shortened to the height of the wall and in the colour of its stone. */
  private wallColumn(theme: string, tone: string): HTMLCanvasElement | null {
    const key = `column|${theme}`;
    let c = this.weapons.get(key);
    if (!c) {
      const im = this.base && recolouredSheet(this.base, ['column'], tone, 0.12).icon('column');
      if (!im) return null;
      c = newCanvas(16, 26);
      const x = c.getContext('2d')!;
      x.drawImage(im, 0, 4, 16, 17, 0, 0, 16, 17);
      x.drawImage(im, 0, 29, 16, 9, 0, 17, 16, 9);
      this.weapons.set(key, c);
    }
    return c;
  }

  drawPillar(ctx: CanvasRenderingContext2D, o: Rect) {
    const im = this.pillars.get(o);
    if (!im) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(im, o.x + (o.w - im.width * PIX) / 2, o.y + o.h - (im.height - FACE_PX) * PIX - FACE_PX * PIX, im.width * PIX, im.height * PIX);
  }

  drawUrn(ctx: CanvasRenderingContext2D, u: Urn, room: Room) {
    const im = urnImage(room.B.rubble, BARRELS.has(room.B.theme));
    stamp(ctx, im, u.x, u.y + 12 - (im.height * PX) / 2, PX);
  }

  drawTrap(ctx: CanvasRenderingContext2D, t: Trap, time: number, room: Room) {
    const f = t.state === 'up' ? 3 : t.state === 'warn' ? (Math.floor(time * 16) % 2 ? 1 : 0) : t.state === 'cool' ? 2 : 0;
    const key = `spikes|${room.B.theme}`;
    let sheet = this.recoloured.get(key);
    if (!sheet) {
      if (!this.base) return;
      sheet = recolouredSheet(this.base, [0, 1, 2, 3].map((i) => `floor_spikes_anim_f${i}`), LOOKS[room.B.theme].floor[4], 0.08);
      this.recoloured.set(key, sheet);
    }
    this.blit(ctx, sheet, `floor_spikes_anim_f${f}`, t.x + t.s / 2, t.y + t.s, t.s / 16);
    const x = groundLayer.ctx;
    x.lineWidth = PX;
    x.strokeStyle = t.state === 'warn' ? '#ff4040' : 'rgba(20,10,14,0.7)';
    x.strokeRect(t.x + 1.5, t.y + 1.5, t.s - 3, t.s - 3);
  }

  drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
    if (this.base) this.blit(ctx, this.base, `coin_anim_f${Math.floor(time * 10 + x) % 4}`, x, y, PX);
  }

  drawFlask(ctx: CanvasRenderingContext2D, x: number, y: number) {
    if (this.base) this.blit(ctx, this.base, 'flask_big_red', x, y, 2);
  }

  /** The chest a room's reward comes out of, `t` seconds after it appeared. */
  drawChest(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    if (this.base) this.blit(ctx, this.base, `chest_full_open_anim_f${clamp(Math.floor((t - 0.15) * 9), 0, 2)}`, x, y, PX);
  }
}

export interface Corpse { sheet: Sheet; frame: string; scale: number; x: number; y: number; flip: boolean; t: number; dur: number }

interface SpriteDef { idle: string; run?: string; scale?: number; tint?: string; bright?: number; vary?: number }

const anim = (n: string, o: Omit<SpriteDef, 'idle' | 'run'> = {}): SpriteDef => ({ idle: `${n}_idle_anim`, run: `${n}_run_anim`, ...o });
const single = (n: string, o: Omit<SpriteDef, 'idle' | 'run'> = {}): SpriteDef => ({ idle: `${n}_anim`, ...o });

/** Enemy kind → sprite. Each region has its own creatures; `scale`: world units per pixel (PX by default). */
export const CREATURES: Record<EnemyKind, SpriteDef> = {
  // supports
  shaman: anim('orc_shaman'),
  horn: anim('dwarf_m'),
  // Catacombes
  shade: single('ice_zombie', { tint: '#7a78c8' }),
  archer: anim('skelet'),
  skeleton: anim('skelet', { tint: '#c09a50', bright: -0.25 }),
  necro: single('necromancer'),
  brute: anim('big_zombie'),
  // Fournaise
  charger: anim('chort'),
  bomber: anim('imp'),
  salamander: anim('lizard_m', { tint: '#e8702a', bright: 0.06 }),
  golem: anim('ogre', { tint: '#c8502a', vary: 0.1 }),
  magmalet: single('tiny_slug', { tint: '#ff7a2a', bright: 0.1 }),
  // Citadelle
  knight: anim('masked_orc', { tint: '#c8a858', bright: 0.1 }),
  seraph: anim('angel'),
  diver: anim('elf_f'),
  prism: anim('wizzard_m'),
  // Abysses
  toad: single('swampy', { tint: '#a8a040' }),
  jelly: single('muddy', { tint: '#e080c8', bright: 0.24 }),
  crab: anim('goblin', { tint: '#ff5a2a' }),
  siren: anim('lizard_f', { tint: '#20c8b0' }),
  polyp: single('tiny_slug', { tint: '#e07aa0', bright: 0.12 }),
  // Cimes de Givre
  wolf: anim('chort', { tint: '#6ab0ff', bright: 0.2 }),
  wisp: single('ice_zombie'),
  sentinel: anim('wizzard_f', { tint: '#4ab8ff', bright: 0.15 }),
  yeti: anim('big_zombie', { tint: '#a8d0f0', bright: 0.3 }),
  pup: anim('tiny_zombie', { tint: '#6ab0ff', bright: 0.2 }),
  // Jardins Putrides
  pumpkin: anim('pumpkin_dude'),
  sporecap: single('slug', { scale: 4, tint: '#c8a0c0', bright: 0.1 }),
  gardener: anim('dwarf_f', { tint: '#8a9a40' }),
  thornling: anim('tiny_zombie', { tint: '#6ad040', bright: 0.05 }),
  // Mines Hurlantes
  sapper: anim('wogol'),
  burrower: anim('imp', { tint: '#b08a5a' }),
  foreman: anim('orc_warrior', { scale: 4 }),
  crossbow: anim('knight_f', { tint: '#c0a070' }),
  // Bourbier Pestilentiel
  plaguedoc: anim('doc', { tint: '#9a70c0' }),
  bloater: anim('big_zombie', { tint: '#8aa040' }),
  witch: anim('lizard_f', { tint: '#a060d0' }),
  leech: single('tiny_slug', { tint: '#c03040' }),
  // Bois d'Ombrelune
  ranger: anim('elf_m'),
  dryad: anim('wizzard_f', { tint: '#60c070', bright: 0.05 }),
  treant: anim('big_zombie', { tint: '#8a6a40' }),
  moth: anim('angel', { tint: '#c8b8ff', bright: 0.15 }),
  // Néant Murmurant
  voidimp: anim('imp', { tint: '#8a4ad0', bright: 0.05 }),
  blob: single('muddy', { scale: 4, tint: '#7a40c0', bright: 0.12 }),
  splitling: single('muddy', { scale: 2, tint: '#9a60e0', bright: 0.18 }),
  astromancer: anim('wizzard_m', { tint: '#8a50ff', bright: 0.05 }),
};

/** Weapon style → sprite of the pack (the spears of the bought styles are drawn in object-art.ts). */
export const WEAPON_ART: Record<string, { sprite: string; tint?: string; bright?: number }> = {
  sword_base: { sprite: 'weapon_lavish_sword' },
  sword_dancer: { sprite: 'weapon_katana' },
  sword_cleaver: { sprite: 'weapon_anime_sword' },
  sword_parry: { sprite: 'weapon_duel_sword' },
  spear_base: { sprite: 'weapon_spear' },
  bow_base: { sprite: 'weapon_bow' },
  bow_hawk: { sprite: 'weapon_bow_2', tint: '#d8a040' },
  bow_rain: { sprite: 'weapon_bow', tint: '#4a9ae0' },
  bow_rapid: { sprite: 'weapon_bow_2', tint: '#50b060' },
  axe_base: { sprite: 'weapon_waraxe' },
  axe_breaker: { sprite: 'weapon_double_axe' },
  axe_tide: { sprite: 'weapon_waraxe', tint: '#4a8ae8' },
  axe_ricochet: { sprite: 'weapon_throwing_axe' },
  arrow: { sprite: 'weapon_arrow' },
};
/** Does a weapon style have a sprite of its own? */
export const hasWeaponArt = (id: string) => id in WEAPON_ART || id in SPEARS;

export const sprites = new SpriteStyle();
