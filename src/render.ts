// Drawing of the game world (rooms, entities, effects) and the screen-space overlays.
// The HUD itself is in hud.ts; the game state is only read here, except for purely visual
// animations (title embers, torch sparks). Smooth shapes go through low-resolution layers
// (layers.ts), so that everything on screen is made of the same pixels.
import { glow, glowTexture, shade } from './art';
import { BOW, SURVIVOR } from './balance';
import { BIOMES } from './data';
import type { Game } from './game';
import { REVIVE_FX_TIME, drawHUD } from './hud';
import { drawIcon } from './icons';
import { airLayer, drawDarkness, groundLayer, shineLayer } from './layers';
import { telegraphPath } from './zones';
import { TAU, clamp, lerp, rand } from './math';
import { PX, bulletImage, flameImage, fountainImage, gemImage, merchantImage, orbImage, sconceImage, shrineImage } from './object-art';
import { options } from './options';
import { stamp } from './pixel';
import { drawRewardIcon, rewardColor } from './room';
import { sprites } from './sprites';
import type { Interactable, Pickup } from './types';

/** Embers rising on the title screen (screen fractions). */
let embers: { x: number; y: number; v: number; s: number }[] | null = null;
function titleEmbers() {
  embers ??= Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), v: rand(0.02, 0.08), s: rand(1, 3) }));
  return embers;
}

export function drawGame(g: Game) {
  const ctx = g.ctx;
  const hctx = g.hctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#07050a';
  ctx.fillRect(0, 0, g.canvas.width, g.canvas.height);
  hctx.setTransform(1, 0, 0, 1, 0, 0);
  hctx.clearRect(0, 0, g.hud.width, g.hud.height);
  if (g.state === 'title' || !g.room) { drawTitleBg(g); return; }
  const room = g.room;
  const B = room.B;
  const s = g.scale * g.dpr;
  let sx = 0;
  let sy = 0;
  if (g.shakeAmt > 0) { sx = rand(-1, 1) * g.shakeAmt; sy = rand(-1, 1) * g.shakeAmt; }
  ctx.setTransform(s, 0, 0, s, (g.vw / 2 + sx) * g.dpr - g.cam.x * s, (g.vh / 2 + sy) * g.dpr - g.cam.y * s);

  const ground = groundLayer.begin(g);
  const air = airLayer.begin(g);
  const shine = shineLayer.begin(g);

  room.drawBase(ctx, g.time);
  for (const t of room.traps) sprites.drawTrap(ctx, t, g.time, room);
  room.drawDoors(ctx, g.time);
  drawTorches(g, ctx);
  const showPlayer = g.player.alive || g.state !== 'dead';
  drawShadows(g, ground, showPlayer);
  drawPools(g, ground);
  for (const e of g.enemies) e.drawGround(ground, g);
  drawTelegraphs(g, ground);
  groundLayer.end(ctx);

  // y-sorted drawables
  const list: { y: number; d: () => void }[] = [];
  if (showPlayer) list.push({ y: g.player.y, d: () => sprites.drawPlayer(ctx, g.player, g) });
  for (const c of g.corpses) list.push({ y: c.y - 6, d: () => sprites.drawCorpse(ctx, c) });
  for (const e of g.enemies) list.push({ y: e.y, d: () => e.draw(ctx, g) });
  for (const o of room.obstacles) list.push({ y: o.y + o.h, d: () => sprites.drawPillar(ctx, o) });
  for (const u of room.urns) if (u.alive) list.push({ y: u.y, d: () => sprites.drawUrn(ctx, u, room) });
  for (const k of g.pickups) list.push({ y: k.y, d: () => drawPickup(g, ctx, k) });
  for (const it of g.interactables) list.push({ y: it.y, d: () => drawInteractable(g, ctx, it) });
  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.d();
  room.drawOverlay(ctx);

  // the light of the room; what follows shines by itself
  if (options.lighting) drawDarkness(g, ctx);
  drawTorchLight(g, ctx);
  for (const e of g.enemies) e.drawInfo(ctx);
  if (showPlayer) drawCharge(g, air);
  drawLiveBeams(g, air, shine);
  g.fx.drawSolid(air);
  g.fx.drawShine(shine);
  drawProjectiles(g, ctx, shine);
  drawBullets(g, ctx, shine);
  drawLobs(g, ctx, shine);
  airLayer.end(ctx);
  shineLayer.end(ctx, 'lighter');
  drawMotes(g, ctx);

  // floating texts: same world transform, on the full-resolution text layer
  const hs = g.scale * g.hdpr;
  hctx.setTransform(hs, 0, 0, hs, (g.vw / 2 + sx) * g.hdpr - g.cam.x * hs, (g.vh / 2 + sy) * g.hdpr - g.cam.y * hs);
  g.fx.drawTexts(hctx);

  // ---------- screen space ----------
  ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
  const pp = worldToScreen(g, g.player.x, g.player.y);
  const vg = ctx.createRadialGradient(pp.x, pp.y, 140 * g.scale, pp.x, pp.y, Math.max(g.vw, g.vh) * 0.78);
  vg.addColorStop(0, B.ambient + '0)');
  // the light map already darkens what is far from the lights
  vg.addColorStop(1, B.ambient + (options.lighting ? '0.35)' : '0.7)'));
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, g.vw, g.vh);
  if (g.hurtVig > 0 || (g.player.hp / g.player.maxHp < 0.25 && g.player.alive)) {
    const low = g.player.hp / g.player.maxHp < 0.25 ? 0.25 + Math.sin(g.time * 5) * 0.1 : 0;
    const a = Math.max(g.hurtVig * 0.55, low);
    const rg = ctx.createRadialGradient(g.vw / 2, g.vh / 2, Math.min(g.vw, g.vh) * 0.35, g.vw / 2, g.vh / 2, Math.max(g.vw, g.vh) * 0.7);
    rg.addColorStop(0, 'rgba(180,0,0,0)');
    rg.addColorStop(1, `rgba(180,0,0,${a})`);
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, g.vw, g.vh);
  }
  // everything below sits on the text layer, above the floating texts
  hctx.setTransform(g.hdpr, 0, 0, g.hdpr, 0, 0);
  drawReviveFx(g, hctx);
  drawHUD(g, hctx);
  if (g.state === 'dead') {
    hctx.fillStyle = `rgba(20,0,0,${Math.min(0.75, g.deathT * 0.5)})`;
    hctx.fillRect(0, 0, g.vw, g.vh);
  }
  if (g.fade > 0) {
    hctx.fillStyle = `rgba(0,0,0,${g.fade})`;
    hctx.fillRect(0, 0, g.vw, g.vh);
  }
  if (g.state === 'play' && !g.input.usingPad) drawCrosshair(g, hctx);
  if (g.showFps) {
    hctx.font = 'bold 13px monospace';
    hctx.textAlign = 'left';
    hctx.fillStyle = 'rgba(0,0,0,0.7)';
    hctx.fillRect(g.vw / 2 - 90, 4, 180, 20);
    hctx.fillStyle = g.fps < 45 ? '#ff7a6a' : '#9cff5a';
    hctx.fillText(`${Math.round(g.fps)} FPS · rendu ${Math.round(g.dpr * 100)} %`, g.vw / 2 - 82, 18);
  }
}

/** Sursis used: golden flash, glowing edges and the lost ✚ shattering big in the middle of the screen. */
function drawReviveFx(g: Game, ctx: CanvasRenderingContext2D) {
  if (g.reviveT <= 0) return;
  const t = REVIVE_FX_TIME - g.reviveT; // time since the revive
  const w = g.vw;
  const h = g.vh;
  ctx.save();
  // white-gold flash
  const flash = Math.max(0, 1 - t / 0.45);
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,236,170,${0.7 * flash})`;
    ctx.fillRect(0, 0, w, h);
  }
  // pulsing golden edges for the whole effect
  const edge = Math.min(1, g.reviveT / 0.6) * (0.55 + Math.sin(t * 9) * 0.15);
  const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
  rg.addColorStop(0, 'rgba(255,200,80,0)');
  rg.addColorStop(1, `rgba(255,200,80,${edge})`);
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);
  // the lost ✚: pops in, then cracks and fades
  const cx = w / 2;
  const cy = h * 0.42;
  const pop = Math.min(1, t / 0.18);
  const fade = Math.min(1, g.reviveT / 0.5);
  const size = 120 * (0.6 + 0.4 * pop) * (1 + Math.max(0, t - 1.2) * 0.25);
  ctx.globalAlpha = fade;
  ctx.shadowColor = '#ffcf6a';
  ctx.shadowBlur = 40;
  const split = Math.max(0, t - 0.7) * 60; // the cross breaks in two
  ctx.fillStyle = '#ffe080';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.beginPath();
    if (side < 0) ctx.rect(0, 0, cx, h); else ctx.rect(cx, 0, w - cx, h);
    ctx.clip();
    ctx.translate(cx + side * split, cy + split * 0.4);
    ctx.rotate(side * split * 0.004);
    drawIcon(ctx, '✚', 0, 0, size * 0.8);
    ctx.restore();
  }
  ctx.restore();
}

function worldToScreen(g: Game, x: number, y: number) {
  return { x: (x - g.cam.x) * g.scale + g.vw / 2, y: (y - g.cam.y) * g.scale + g.vh / 2 };
}

function drawTitleBg(g: Game) {
  const ctx = g.ctx;
  ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
  const w = g.vw;
  const h = g.vh;
  const grad = ctx.createRadialGradient(w / 2, h * 1.1, 50, w / 2, h * 0.9, Math.max(w, h));
  grad.addColorStop(0, '#5a1a0a');
  grad.addColorStop(0.35, '#1e0a10');
  grad.addColorStop(1, '#050308');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (const e of titleEmbers()) {
    e.y -= e.v * 0.016;
    e.x += Math.sin(g.time + e.v * 100) * 0.0004;
    if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
    const a = 0.4 + Math.sin(g.time * 3 + e.v * 50) * 0.3;
    ctx.fillStyle = `rgba(255,${120 + Math.floor(e.v * 1000) % 80},40,${a})`;
    const n = Math.ceil(e.s) * 2;
    ctx.fillRect(Math.round((e.x * w) / 2) * 2, Math.round((e.y * h) / 2) * 2, n, n);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawTorches(g: Game, ctx: CanvasRenderingContext2D) {
  const room = g.room!;
  for (const t of room.torches) {
    if (room.nearDoor(t.x)) continue;
    const f = Math.floor(g.time * 9 + t.x) % 4;
    stamp(ctx, sconceImage(), t.x, t.y + 9, PX);
    stamp(ctx, flameImage(room.B.flame, f), t.x, t.y - 9, PX);
    if (Math.random() < 0.05) g.fx.particle({ x: t.x + rand(-3, 3), y: t.y - 18, vy: -50, vx: rand(-15, 15), color: '#ffb050', size: 1.5, life: 0.8, kind: 'ember', drag: 0.5 });
  }
}

/** Halo of the torches and of what glows, added over the room. */
function drawTorchLight(g: Game, ctx: CanvasRenderingContext2D) {
  const room = g.room!;
  const k = options.lighting ? 0.6 : 1;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;
  const halo = (x: number, y: number, r: number, col: string, a: number) => {
    ctx.globalAlpha = a * k;
    ctx.drawImage(glowTexture(col), x - r, y - r, r * 2, r * 2);
  };
  for (const t of room.torches) if (!room.nearDoor(t.x)) halo(t.x, t.y, 230 * (0.9 + Math.sin(g.time * 9 + t.x) * 0.05 + Math.sin(g.time * 23 + t.x) * 0.04), room.B.light, 0.28);
  for (const l of room.glows) halo(l.x, l.y, l.r * 0.8, l.color, l.a * 0.4);
  for (const d of room.doors) if (d.open) halo(d.x, 6, 110, rewardColor(d.reward), 0.35);
  ctx.restore();
}

/** Flat shadows of the player and of what lies in the room. */
function drawShadows(g: Game, x: CanvasRenderingContext2D, showPlayer: boolean) {
  x.fillStyle = 'rgba(0,0,0,0.4)';
  x.beginPath();
  const oval = (cx: number, cy: number, rx: number, ry: number) => { x.moveTo(cx + rx, cy); x.ellipse(cx, cy, rx, ry, 0, 0, TAU); };
  if (showPlayer) oval(g.player.x, g.player.y + 12, 18, 7);
  for (const u of g.room!.urns) if (u.alive) oval(u.x, u.y + 9, 18, 7);
  for (const k of g.pickups) if (k.kind === 'reward') oval(k.x, k.y + 14, 26, 8); else oval(k.x, k.y + 4, 9, 4);
  for (const it of g.interactables) oval(it.x, it.y + 12, it.r * 1.35, it.r * 0.5);
  for (const l of g.lobs) {
    const u = clamp(l.t / l.dur, 0, 1);
    oval(l.h === 0 ? l.x1 : lerp(l.x0, l.x1, u), l.h === 0 ? l.y1 : lerp(l.y0, l.y1, u), l.size * (0.7 + u), l.size * (0.35 + u * 0.45));
  }
  x.fill();
}

/** Danger zones: a tinted area that fills up, inside a sharp border. */
function drawTelegraphs(g: Game, x: CanvasRenderingContext2D) {
  x.save();
  for (const t of g.telegraphs) {
    const p = clamp(t.t / t.max, 0, 1);
    const c = t.color;
    if (t.live) continue;
    if (t.kind === 'path') {
      x.strokeStyle = `rgba(${c},${0.4 + p * 0.45})`;
      x.lineWidth = t.w * 2;
      telegraphPath(x, t);
      x.stroke();
      continue;
    }
    if (t.kind === 'dark') {
      // night falls on the room, except where it is lit
      const { w, h } = g.room!;
      x.save();
      x.beginPath();
      x.rect(0, 0, w, h);
      x.clip();
      x.fillStyle = `rgba(${c},${0.3 + p * 0.45})`;
      telegraphPath(x, t);
      x.fill();
      x.restore();
      for (const s of t.safe ?? []) {
        x.beginPath();
        x.arc(s.x, s.y, s.r, 0, TAU);
        x.fillStyle = 'rgba(236,242,255,0.22)';
        x.fill();
        x.strokeStyle = '#ffffff';
        x.lineWidth = PX;
        x.stroke();
        // the time left, closing around the light
        x.beginPath();
        x.arc(s.x, s.y, s.r + PX * 3, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p));
        x.stroke();
      }
      continue;
    }
    if (t.kind === 'rays') {
      // every lane, faint, then filling outward; the gaps between them read as safe wedges
      const r0 = t.inner ?? 0;
      x.lineWidth = t.w * 2;
      x.strokeStyle = `rgba(${c},${0.18 + p * 0.1})`;
      telegraphPath(x, t);
      x.stroke();
      x.strokeStyle = `rgba(${c},${0.4 + p * 0.4})`;
      telegraphPath(x, t, r0 + (t.r - r0) * p);
      x.stroke();
      x.strokeStyle = `rgba(${c},${0.5 + p * 0.45})`;
      x.lineWidth = PX;
      x.beginPath();
      x.arc(t.x, t.y, r0, 0, TAU);
      x.stroke();
      continue;
    }
    // aiming lines are thin: stronger, since they have no border
    const thin = t.kind === 'line' && t.w < 6 ? 0.25 : 0;
    x.fillStyle = `rgba(${c},${0.17 + thin + p * 0.13})`;
    telegraphPath(x, t);
    x.fill();
    x.fillStyle = `rgba(${c},${0.3 + thin + p * 0.28})`;
    telegraphPath(x, t, t.r * p);
    x.fill();
    if (thin) continue;
    x.strokeStyle = `rgba(${c},0.95)`;
    x.lineWidth = PX;
    telegraphPath(x, t);
    x.stroke();
  }
  x.restore();
}

/** Beams burning right now (Rayons tournants): above everything, unlike a warning on the ground. */
function drawLiveBeams(g: Game, air: CanvasRenderingContext2D, shine: CanvasRenderingContext2D) {
  for (const t of g.telegraphs) {
    if (!t.live) continue;
    const k = 0.88 + Math.sin(g.time * 40) * 0.12;
    for (const [x, w, col] of [[air, 1, `rgba(${t.color},0.85)`], [air, 0.45, '#ffffff'], [shine, 2, `rgba(${t.color},0.3)`]] as const) {
      x.fillStyle = col;
      telegraphPath(x, { ...t, w: t.w * w * k });
      x.fill();
    }
  }
}

/** Bow: the ring that closes while an arrow is drawn, white during the Tir parfait window. */
function drawCharge(g: Game, x: CanvasRenderingContext2D) {
  const p = g.player;
  if (!p.charging) return;
  const perfect = p.chargeT >= BOW.chargeTime && p.chargeT <= BOW.chargeTime + (BOW.perfectEnd - BOW.chargeTime) * (p.style.mods.perfectWindow ?? 1);
  for (const [w, c] of [[PX * 3, 'rgba(20,10,30,0.7)'], [perfect ? PX * 2 : PX, perfect ? '#ffffff' : '#c58bff']] as const) {
    x.strokeStyle = c;
    x.lineWidth = w;
    x.beginPath();
    x.arc(p.x, p.y - 10, 36, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.chargeT / BOW.chargeTime, 0, 1));
    x.stroke();
  }
}

/** A tail of shrinking squares behind something that flies. */
function tail(x: CanvasRenderingContext2D, px: number, py: number, ang: number, len: number, w: number, color: string, a: number) {
  x.fillStyle = color;
  const n = Math.max(1, Math.round(len / (PX * 2)));
  for (let i = 1; i <= n; i++) {
    const s = Math.max(PX, w * (1 - i / (n + 1)));
    x.globalAlpha = a * (1 - i / (n + 1));
    x.fillRect(px - Math.cos(ang) * i * PX * 2 - s / 2, py - Math.sin(ang) * i * PX * 2 - s / 2, s, s);
  }
  x.globalAlpha = 1;
}

/** An orb of magic: its ball, a halo, and sparks circling around it. */
function orb(ctx: CanvasRenderingContext2D, shine: CanvasRenderingContext2D, x: number, y: number, rp: number, color: string, time: number) {
  glow(shine, x, y, rp * PX * 2.6, color, 0.5);
  stamp(ctx, orbImage(color, rp), x, y, PX);
  shine.fillStyle = shade(color, 0.5);
  for (let k = 0; k < 3; k++) {
    const a = time * 4 + (k / 3) * TAU;
    shine.fillRect(x + Math.cos(a) * rp * PX * 1.7 - 1.5, y + Math.sin(a) * rp * PX * 0.8 - 1.5, PX, PX);
  }
}

function drawProjectiles(g: Game, ctx: CanvasRenderingContext2D, shine: CanvasRenderingContext2D) {
  for (const pr of g.projs) {
    const a = Math.atan2(pr.vy, pr.vx);
    if (pr.kind === 'arrow') {
      tail(shine, pr.x - Math.cos(a) * 12, pr.y - Math.sin(a) * 12, a, pr.perfect ? 66 : 42, pr.perfect ? 12 : 6, pr.color, 0.9);
      if (pr.perfect) glow(shine, pr.x, pr.y, 30, '#ffffff', 0.5);
      sprites.drawArrow(ctx, pr.x, pr.y, a);
    } else if (pr.kind === 'cast') {
      tail(shine, pr.x, pr.y, a, 40, 21, pr.color, 0.45);
      orb(ctx, shine, pr.x, pr.y, 4, pr.color, g.time);
    } else if (pr.kind === 'axe') {
      glow(shine, pr.x, pr.y, 42, pr.color.length === 7 ? pr.color : '#8ad8ff', 0.35);
      sprites.drawAxe(ctx, pr.x, pr.y, g.time * 22, g.player.style.id);
    } else {
      // shockwave
      shine.globalAlpha = Math.min(1, pr.life * 4);
      const cx = pr.x - Math.cos(a) * 20;
      const cy = pr.y - Math.sin(a) * 20;
      for (const [w, c] of [[9, '#ff8a40'], [PX, '#ffffff']] as const) {
        shine.strokeStyle = c;
        shine.lineWidth = w;
        shine.beginPath();
        shine.arc(cx, cy, 40, a - 1.1, a + 1.1);
        shine.stroke();
      }
      shine.globalAlpha = 1;
    }
  }
}

function drawBullets(g: Game, ctx: CanvasRenderingContext2D, shine: CanvasRenderingContext2D) {
  for (const b of g.bullets) {
    const hex = b.color.length === 7 ? b.color : '#ff6060';
    const waiting = b.delay !== undefined && b.delay > 0;
    const ang = waiting ? b.ang ?? 0 : Math.atan2(b.vy, b.vx);
    const turned = b.shape === 'blade' || b.shape === 'shard' || b.shape === 'fire';
    if (b.shape !== 'cart') glow(shine, b.x, b.y, b.r * 2.5, hex, waiting ? 0.35 + Math.sin(g.time * 30) * 0.2 : 0.42);
    if (b.shape === 'skull') tail(shine, b.x, b.y, ang, b.r * 2.6, b.r, hex, 0.6);
    const rolls = b.shape === 'thorn' || b.shape === 'crescent';
    const im = bulletImage(b.shape, hex, b.r, !!b.hard);
    // a fireball's head, not its middle, is where it hits
    const back = b.shape === 'fire' ? Math.max(2, Math.round(b.r / PX)) * PX : 0;
    // an icicle stands on the spot it hits
    const up = b.shape === 'icicle' ? (im.height * PX) / 2 - 9 : 0;
    stamp(ctx, im, b.x - Math.cos(ang) * back, b.y - Math.sin(ang) * back - up, PX, turned || b.shape === 'cart' ? ang : rolls ? g.time * (b.vx < 0 ? -9 : 9) : 0);
    // about to burst: pulsing core
    if (b.burst) glow(shine, b.x, b.y, b.r, '#ffffff', 0.5 + Math.sin(g.time * 18) * 0.35);
  }
}

/** Lava, holy fire, poison…: flat bands from a dark crust to a bright heart. */
function drawPools(g: Game, x: CanvasRenderingContext2D) {
  for (const pl of g.pools) {
    const age = pl.max - pl.life;
    const r = pl.r * (0.6 + 0.4 * Math.min(1, age * 5));
    x.globalAlpha = clamp(Math.min(age * 4, pl.life * 1.5), 0, 1);
    const blob = (k: number, col: string, wob: number) => {
      x.fillStyle = col;
      x.beginPath();
      for (let i = 0; i < 18; i++) {
        const t = (i / 18) * TAU;
        const rr = r * k * (0.95 + Math.sin(t * 3 + pl.x) * wob + Math.sin(g.time * 3 + t * 5) * wob * 0.5);
        x.lineTo(pl.x + Math.cos(t) * rr, pl.y + Math.sin(t) * rr * 0.62);
      }
      x.closePath();
      x.fill();
    };
    blob(1.08, shade(pl.color, -0.8), 0.05);
    blob(0.96, shade(pl.color, -0.4), 0.05);
    blob(0.78, pl.color, 0.07);
    blob(0.42, shade(pl.color, 0.45), 0.1);
    // bubbles rise and pop
    for (let i = 0; i < 4; i++) {
      const u = (g.time * 0.8 + i * 0.37 + pl.y * 0.01) % 1;
      const t = i * 1.7 + pl.y;
      const n = PX * (1 + Math.round(u * 1.4));
      x.fillStyle = u > 0.85 ? '#ffffff' : shade(pl.color, 0.7);
      x.fillRect(pl.x + Math.cos(t) * r * 0.55, pl.y + Math.sin(t) * r * 0.34, n, n);
    }
  }
  x.globalAlpha = 1;
}

function drawLobs(g: Game, ctx: CanvasRenderingContext2D, shine: CanvasRenderingContext2D) {
  for (const l of g.lobs) {
    const u = clamp(l.t / l.dur, 0, 1);
    const x = lerp(l.x0, l.x1, u);
    const y = lerp(l.y0, l.y1, u) - l.h * 4 * u * (1 - u);
    const ang = Math.atan2(l.y1 - l.y0 - l.h * 4 * (1 - 2 * u), l.x1 - l.x0);
    const col = l.color.length === 7 ? l.color : '#ff8a3a';
    glow(shine, x, y, l.size * 3, col, 0.5);
    if (l.shape) { stamp(ctx, bulletImage(l.shape, col, l.size, false), x, y - (u < 1 ? 0 : 6), PX, u < 1 ? g.time * 12 : 0); continue; }
    const back = Math.max(2, Math.round(l.size / PX)) * PX;
    stamp(ctx, bulletImage('fire', col, l.size, false), x - Math.cos(ang) * back, y - Math.sin(ang) * back, PX, ang);
  }
}

function drawMotes(g: Game, ctx: CanvasRenderingContext2D) {
  const kind = BIOMES[g.run.biome].mote;
  const col = ({ ember: '#ff9a3a', light: '#fff0b0', bubble: '#8affe0', snow: '#ffffff', dust: '#c8b8a0', spore: '#b8ff7a', firefly: '#e8ff8a', void: '#c890ff' } as const)[kind];
  ctx.save();
  ctx.globalCompositeOperation = kind === 'dust' || kind === 'snow' ? 'source-over' : 'lighter';
  ctx.fillStyle = col;
  for (const m of g.motes) {
    const t = m.life / m.max;
    ctx.globalAlpha = Math.min(1, t * 3, (1 - t) * 3) * (kind === 'dust' ? 0.35 : kind === 'snow' ? 0.8 : 0.7);
    if (kind === 'bubble') {
      // a ring of four pixels
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillRect(m.x + dx * 2.5, m.y + dy * 2.5, 2.5, 2.5);
      continue;
    }
    const n = m.s > 1.7 ? 4 : 2.5;
    ctx.fillRect(m.x, m.y, n, n);
  }
  ctx.restore();
}

function drawPickup(g: Game, ctx: CanvasRenderingContext2D, k: Pickup) {
  const bob = Math.sin(g.time * 4 + k.x) * 3;
  const shine = shineLayer.ctx;
  if (k.kind === 'reward') {
    const col = rewardColor(k.reward!);
    // the chest opens, then its reward rises above it
    const up = clamp((k.t - 0.25) / 0.35, 0, 1);
    const y = k.y - 6 - (44 + bob) * up;
    for (let i = 0; i < 6; i++) {
      const a = g.time * 0.8 + (i / 6) * TAU;
      shine.fillStyle = col + '2c';
      shine.beginPath();
      shine.moveTo(k.x, y);
      shine.lineTo(k.x + Math.cos(a) * 74 * up, y + Math.sin(a) * 74 * up);
      shine.lineTo(k.x + Math.cos(a + 0.28) * 74 * up, y + Math.sin(a + 0.28) * 74 * up);
      shine.fill();
    }
    glow(shine, k.x, y, 54 * up, col, 0.45);
    sprites.drawChest(ctx, k.x, k.y + 18, k.t);
    if (up > 0) drawRewardIcon(ctx, k.reward!, k.x, y, up < 0.6 ? 2 : PX);
  } else if (k.kind === 'gold') sprites.drawCoin(ctx, k.x, k.y + bob * 0.5, g.time);
  else if (k.kind === 'heal') sprites.drawFlask(ctx, k.x, k.y + bob);
  else if (k.kind === 'crystal') orb(ctx, shine, k.x, k.y - 14 + bob, 3, g.castColor(), g.time);
  else {
    const size = k.value >= SURVIVOR.xpBoss ? 3 : k.value > 2 ? 2 : 1;
    glow(shine, k.x, k.y - 8 + bob, 10 + size * 8, '#6affc8', 0.4);
    stamp(ctx, gemImage('#4ae0b0', size), k.x, k.y - 8 + bob, PX);
  }
}

function drawInteractable(g: Game, ctx: CanvasRenderingContext2D, it: Interactable) {
  const f = Math.floor(g.time * 6) % 4;
  const im = it.kind === 'fountain' ? fountainImage(f, it.used) : it.kind === 'shrine' ? shrineImage(f, it.used) : merchantImage(Math.floor(g.time * 2.5) % 4);
  stamp(ctx, im, it.x, it.y + 18 - (im.height * PX) / 2, PX);
  const shine = shineLayer.ctx;
  if (it.kind === 'merchant') glow(shine, it.x + 40, it.y - 50, 90, '#ffc864', 0.35);
  else if (!it.used) glow(shine, it.x, it.y - (it.kind === 'shrine' ? 80 : 30), it.kind === 'shrine' ? 80 : 110, it.kind === 'shrine' ? '#be78ff' : '#5ac8ff', it.kind === 'shrine' ? 0.5 : 0.25);
}

function drawCrosshair(g: Game, ctx: CanvasRenderingContext2D) {
  const x = g.input.mouseX;
  const y = g.input.mouseY;
  ctx.strokeStyle = 'rgba(255,220,180,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 15, y); ctx.lineTo(x - 5, y);
  ctx.moveTo(x + 5, y); ctx.lineTo(x + 15, y);
  ctx.moveTo(x, y - 15); ctx.lineTo(x, y - 5);
  ctx.moveTo(x, y + 5); ctx.lineTo(x, y + 15);
  ctx.stroke();
}
