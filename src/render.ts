// Drawing of the game world (rooms, entities, effects) and the screen-space overlays.
// The HUD itself is in hud.ts; the game state is only read here, except for purely visual
// animations (title embers, torch sparks).
import { INK, glow, glowTexture, magicOrb, rgba, shade, softShadow } from './art';
import { SURVIVOR } from './balance';
import { BIOMES } from './data';
import type { Game } from './game';
import { REVIVE_FX_TIME, drawHUD } from './hud';
import { TAU, clamp, lerp, rand } from './math';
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
  ctx.imageSmoothingEnabled = true;

  room.drawBase(ctx);
  drawTraps(g, ctx);
  room.drawDoors(ctx, g.time);
  drawTorches(g, ctx);
  drawPools(g, ctx);
  drawTelegraphs(g, ctx);
  drawLobShadows(g, ctx);

  // y-sorted drawables
  const list: { y: number; d: () => void }[] = [];
  if (g.player.alive || g.state !== 'dead') list.push({ y: g.player.y, d: () => sprites.drawPlayer(ctx, g.player, g) });
  for (const e of g.enemies) list.push({ y: e.y, d: () => e.draw(ctx, g) });
  for (const o of room.obstacles) list.push({ y: o.y + o.h, d: () => room.drawPillar(ctx, o) });
  for (const u of room.urns) if (u.alive) list.push({ y: u.y, d: () => room.drawUrn(ctx, u) });
  for (const k of g.pickups) list.push({ y: k.y, d: () => drawPickup(g, ctx, k) });
  for (const it of g.interactables) list.push({ y: it.y, d: () => drawInteractable(g, ctx, it) });
  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.d();

  drawProjectiles(g, ctx);
  drawBullets(g, ctx);
  drawLobs(g, ctx);
  g.fx.draw(ctx);
  drawMotes(g, ctx);
  room.drawOverlay(ctx);
  drawLights(g, ctx);

  // floating texts: same world transform, on the full-resolution text layer
  const hs = g.scale * g.hdpr;
  hctx.setTransform(hs, 0, 0, hs, (g.vw / 2 + sx) * g.hdpr - g.cam.x * hs, (g.vh / 2 + sy) * g.hdpr - g.cam.y * hs);
  g.fx.drawTexts(hctx);

  // ---------- screen space ----------
  ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
  const pp = worldToScreen(g, g.player.x, g.player.y);
  const vg = ctx.createRadialGradient(pp.x, pp.y, 140 * g.scale, pp.x, pp.y, Math.max(g.vw, g.vh) * 0.78);
  vg.addColorStop(0, B.ambient + '0)');
  vg.addColorStop(1, B.ambient + '0.7)');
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
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(size)}px Georgia, serif`;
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
    ctx.fillText('✚', 0, 0);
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
    ctx.beginPath();
    ctx.arc(e.x * w, e.y * h, e.s, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawTorches(g: Game, ctx: CanvasRenderingContext2D) {
  const room = g.room!;
  for (const t of room.torches) {
    if (room.doors.some((d) => Math.abs(d.x - t.x) < 80)) continue;
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(t.x - 4, t.y, 8, 18);
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(t.x - 9, t.y - 2, 18, 5);
    const f = Math.sin(g.time * 13 + t.x) * 2 + Math.sin(g.time * 7.3 + t.x * 0.3) * 1.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = BIOMES[room.biome].flame;
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 10, 6, 13 + f, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff2b0';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 6, 3, 7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (Math.random() < 0.05) g.fx.particle({ x: t.x + rand(-3, 3), y: t.y - 18, vy: -50, vx: rand(-15, 15), color: '#ffb050', size: 1.5, life: 0.8, kind: 'ember', drag: 0.5 });
  }
}

function drawLights(g: Game, ctx: CanvasRenderingContext2D) {
  const room = g.room!;
  const B = room.B;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const t of room.torches) {
    if (room.doors.some((d) => Math.abs(d.x - t.x) < 80)) continue;
    const fl = 0.9 + Math.sin(g.time * 9 + t.x) * 0.05 + Math.sin(g.time * 23 + t.x) * 0.04;
    const R = 230 * fl;
    ctx.globalAlpha = 0.28;
    ctx.drawImage(glowTexture(B.light), t.x - R, t.y - R, R * 2, R * 2);
  }
  // player light
  const p = g.player;
  ctx.globalAlpha = 0.1;
  ctx.drawImage(glowTexture('rgba(255,200,150,'), p.x - 200, p.y - 210, 400, 400);
  ctx.restore();
}

function drawTraps(g: Game, ctx: CanvasRenderingContext2D) {
  for (const t of g.room!.traps) sprites.drawTrap(ctx, t, g.time);
}

function drawTelegraphs(g: Game, ctx: CanvasRenderingContext2D) {
  ctx.save();
  for (const t of g.telegraphs) {
    const p = clamp(t.t / t.max, 0, 1);
    const c = t.color;
    if (t.kind === 'circle' || t.kind === 'ring') {
      ctx.fillStyle = `rgba(${c},${0.16 + p * 0.14})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(${c},${0.3 + p * 0.25})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r * p, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${c},0.95)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.stroke();
    } else if (t.kind === 'rays') {
      // every lane, faint, then filling outward; the gaps between them read as safe wedges
      const r0 = t.inner ?? 0;
      ctx.lineCap = 'round';
      ctx.lineWidth = t.w * 2;
      ctx.strokeStyle = `rgba(${c},${0.14 + p * 0.1})`;
      ctx.beginPath();
      for (const a of t.angs ?? []) { ctx.moveTo(t.x + Math.cos(a) * r0, t.y + Math.sin(a) * r0); ctx.lineTo(t.x + Math.cos(a) * t.r, t.y + Math.sin(a) * t.r); }
      ctx.stroke();
      const r1 = r0 + (t.r - r0) * p;
      ctx.strokeStyle = `rgba(${c},${0.35 + p * 0.4})`;
      ctx.beginPath();
      for (const a of t.angs ?? []) { ctx.moveTo(t.x + Math.cos(a) * r0, t.y + Math.sin(a) * r0); ctx.lineTo(t.x + Math.cos(a) * r1, t.y + Math.sin(a) * r1); }
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.strokeStyle = `rgba(${c},${0.5 + p * 0.45})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r0, 0, TAU);
      ctx.stroke();
    } else if (t.kind === 'cone') {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.fillStyle = `rgba(${c},${0.14 + p * 0.12})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.r, t.ang - t.w, t.ang + t.w);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(${c},${0.3 + p * 0.28})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.r * p, t.ang - t.w, t.ang + t.w);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${c},0.95)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.r, t.ang - t.w, t.ang + t.w);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.ang);
      const w = Math.max(3, t.w);
      if (t.w >= 6) {
        ctx.strokeStyle = `rgba(${c},0.85)`;
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -w, t.r, w * 2);
      }
      ctx.fillStyle = `rgba(${c},${0.16 + p * 0.12})`;
      ctx.fillRect(0, -w, t.r, w * 2);
      ctx.fillStyle = `rgba(${c},${0.32 + p * 0.3})`;
      ctx.fillRect(0, -w, t.r * p, w * 2);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawProjectiles(g: Game, ctx: CanvasRenderingContext2D) {
  for (const pr of g.projs) {
    const a = Math.atan2(pr.vy, pr.vx);
    ctx.save();
    ctx.translate(pr.x, pr.y);
    if (pr.kind === 'arrow') {
      ctx.rotate(a);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = pr.perfect ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -5);
      ctx.lineTo(4, 5);
      ctx.fill();
    } else if (pr.kind === 'cast') {
      magicOrb(ctx, 0, 0, 11, pr.color, g.time, pr.vx * 0.02, pr.vy * 0.02);
    } else if (pr.kind === 'axe') {
      sprites.drawAxe(ctx, 0, 0, g.time * 22);
    } else {
      ctx.rotate(a);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, pr.life * 4);
      ctx.strokeStyle = '#ffb070';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-20, 0, 40, -1.1, 1.1);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawBullets(g: Game, ctx: CanvasRenderingContext2D) {
  ctx.save();
  // dark rims first so bullets stay readable on light floors
  ctx.fillStyle = 'rgba(20,0,10,0.6)';
  for (const b of g.bullets) {
    if (b.shape === 'blade' || b.shape === 'shard') continue;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 3, 0, TAU);
    ctx.fill();
  }
  // ice shards: inked diamonds pointing where they fly
  for (const b of g.bullets) {
    if (b.shape !== 'shard') continue;
    const hex = b.color.length === 7 ? b.color : '#cfeeff';
    const ang = Math.atan2(b.vy, b.vx);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(ang);
    const L = b.r * 1.9;
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.lineTo(0, -b.r * 0.7);
    ctx.lineTo(-L * 0.8, 0);
    ctx.lineTo(0, b.r * 0.7);
    ctx.closePath();
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.strokeStyle = '#1a3050';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(L * 0.7, 0);
    ctx.lineTo(0, -b.r * 0.35);
    ctx.lineTo(-L * 0.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const b of g.bullets) {
    const hex = b.color.length === 7 ? b.color : '#ff6060';
    const ang = b.delay !== undefined && b.delay > 0 ? b.ang ?? 0 : Math.atan2(b.vy, b.vx);
    if (b.shape === 'blade') {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      const L = b.r * 2.4;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(-L * 0.4, -b.r * 0.55);
      ctx.lineTo(-L * 0.7, 0);
      ctx.lineTo(-L * 0.4, b.r * 0.55);
      ctx.closePath();
      ctx.fillStyle = shade(hex, 0.45);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      glow(ctx, b.x, b.y, b.r * 2.6, hex, b.delay && b.delay > 0 ? 0.35 + Math.sin(g.time * 30) * 0.15 : 0.45);
      continue;
    }
    if (b.shape === 'shard') continue;
    glow(ctx, b.x, b.y, b.r * 2.4, hex, 0.5);
    if (b.shape === 'bubble') {
      // translucent bubble with a bright rim and a highlight
      ctx.fillStyle = rgba(hex, 0.45);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = shade(hex, 0.5);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.28, b.r * 0.18, -0.6, 0, TAU);
      ctx.fill();
      if (b.burst) {
        // about to burst: pulsing core
        ctx.fillStyle = rgba('#ffffff', 0.35 + Math.sin(g.time * 18) * 0.2);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.45, 0, TAU);
        ctx.fill();
      }
    } else if (b.shape === 'skull') {
      ctx.fillStyle = shade(hex, 0.55);
      ctx.beginPath();
      ctx.arc(b.x, b.y - 1, b.r, 0, TAU);
      ctx.fill();
      ctx.fillRect(b.x - b.r * 0.55, b.y + b.r * 0.3, b.r * 1.1, b.r * 0.6);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.38, b.y - 1, b.r * 0.26, 0, TAU);
      ctx.arc(b.x + b.r * 0.38, b.y - 1, b.r * 0.26, 0, TAU);
      ctx.fill();
      // wisp tail
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(hex, 0.5);
      ctx.lineWidth = b.r * 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang) * b.r * 2.2, b.y - Math.sin(ang) * b.r * 2.2);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    } else if (b.shape === 'fire') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(hex, 0.8);
      ctx.beginPath();
      ctx.ellipse(b.x - Math.cos(ang) * b.r * 0.5, b.y - Math.sin(ang) * b.r * 0.5, b.r * 1.5, b.r * 0.9, ang, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff2c0';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.55, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.45, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const b of g.bullets) {
    if (!b.hard) continue;
    const R = b.shape === 'blade' ? b.r * 1.6 : b.r + 3.5;
    ctx.strokeStyle = 'rgba(30,0,8,0.9)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, R, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#ff3550';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPools(g: Game, ctx: CanvasRenderingContext2D) {
  for (const pl of g.pools) {
    const age = pl.max - pl.life;
    const a = clamp(Math.min(age * 4, pl.life * 1.5), 0, 1);
    const r = pl.r * (0.6 + 0.4 * Math.min(1, age * 5));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(pl.x, pl.y);
    ctx.scale(1, 0.62);
    // crust
    ctx.fillStyle = 'rgba(30,8,4,0.75)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.08, 0, TAU);
    ctx.fill();
    const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    grad.addColorStop(0, shade(pl.color, 0.55));
    grad.addColorStop(0.55, pl.color);
    grad.addColorStop(1, shade(pl.color, -0.5));
    ctx.fillStyle = grad;
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * TAU;
      const rr = r * (0.92 + Math.sin(t * 3 + pl.x) * 0.06 + Math.sin(g.time * 3 + t * 5) * 0.025);
      if (i === 0) ctx.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
      else ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
    }
    ctx.closePath();
    ctx.fill();
    // cooling dark plates
    ctx.fillStyle = 'rgba(40,10,4,0.45)';
    for (let i = 0; i < 4; i++) {
      const t = i * 1.7 + pl.y;
      ctx.beginPath();
      ctx.ellipse(Math.cos(t) * r * 0.5, Math.sin(t) * r * 0.5, r * 0.18, r * 0.11, t, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = a;
    glow(ctx, pl.x, pl.y, pl.r * 1.6, pl.color, 0.35);
    ctx.globalAlpha = 1;
  }
}

function drawLobShadows(g: Game, ctx: CanvasRenderingContext2D) {
  for (const l of g.lobs) {
    const u = clamp(l.t / l.dur, 0, 1);
    const gx = l.h === 0 ? l.x1 : lerp(l.x0, l.x1, u);
    const gy = l.h === 0 ? l.y1 : lerp(l.y0, l.y1, u);
    softShadow(ctx, gx, gy, l.size * (0.8 + u * 1.2), l.size * (0.4 + u * 0.5), 0.25 + u * 0.35);
  }
}

function drawLobs(g: Game, ctx: CanvasRenderingContext2D) {
  for (const l of g.lobs) {
    const u = clamp(l.t / l.dur, 0, 1);
    const x = lerp(l.x0, l.x1, u);
    const y = lerp(l.y0, l.y1, u) - l.h * 4 * u * (1 - u);
    const ang = Math.atan2(l.y1 - l.y0 - l.h * 4 * (1 - 2 * u), l.x1 - l.x0);
    glow(ctx, x, y, l.size * 3.2, l.color, 0.6);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.ellipse(-l.size * 0.6, 0, l.size * 1.8, l.size * 0.85, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3a1408';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, l.size * 0.8, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = shade(l.color, 0.5);
    ctx.beginPath();
    ctx.arc(x + l.size * 0.15, y - l.size * 0.1, l.size * 0.45, 0, TAU);
    ctx.fill();
  }
}

function drawMotes(g: Game, ctx: CanvasRenderingContext2D) {
  const kind = BIOMES[g.run.biome].mote;
  const col = ({ ember: '#ff9a3a', light: '#fff0b0', bubble: '#8affe0', snow: '#ffffff', dust: '#c8b8a0', spore: '#b8ff7a', firefly: '#e8ff8a', void: '#c890ff' } as const)[kind];
  ctx.save();
  ctx.globalCompositeOperation = kind === 'dust' || kind === 'snow' ? 'source-over' : 'lighter';
  ctx.fillStyle = col;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1;
  for (const m of g.motes) {
    const t = m.life / m.max;
    ctx.globalAlpha = Math.min(1, t * 3, (1 - t) * 3) * (kind === 'dust' ? 0.35 : kind === 'snow' ? 0.8 : 0.7);
    ctx.beginPath();
    if (kind === 'bubble') {
      ctx.arc(m.x, m.y, m.s * 1.4, 0, TAU);
      ctx.stroke();
      continue;
    }
    ctx.arc(m.x, m.y, m.s * (kind === 'ember' ? t + 0.3 : 1), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawPickup(g: Game, ctx: CanvasRenderingContext2D, k: Pickup) {
  const bob = Math.sin(g.time * 4 + k.x) * 3;
  if (k.kind === 'reward') {
    const r = k.reward!;
    const col = rewardColor(r);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = g.time * 0.8 + (i / 6) * TAU;
      ctx.fillStyle = col + '22';
      ctx.beginPath();
      ctx.moveTo(k.x, k.y - 30 + bob);
      ctx.lineTo(k.x + Math.cos(a) * 70, k.y - 30 + bob + Math.sin(a) * 70);
      ctx.lineTo(k.x + Math.cos(a + 0.25) * 70, k.y - 30 + bob + Math.sin(a + 0.25) * 70);
      ctx.fill();
    }
    const grad = ctx.createRadialGradient(k.x, k.y - 30 + bob, 0, k.x, k.y - 30 + bob, 50);
    grad.addColorStop(0, col + '88');
    grad.addColorStop(1, col + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(k.x, k.y - 30 + bob, 50, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(k.x, k.y + 6, 18, 6, 0, 0, TAU);
    ctx.fill();
    drawRewardIcon(ctx, r, k.x, k.y - 30 + bob, 22);
    return;
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(k.x, k.y + 4, 7, 3, 0, 0, TAU);
  ctx.fill();
  if (k.kind === 'gold') {
    sprites.drawCoin(ctx, k.x, k.y + bob * 0.5, g.time);
  } else if (k.kind === 'heal') {
    sprites.drawFlask(ctx, k.x, k.y + bob);
  } else if (k.kind === 'crystal') {
    magicOrb(ctx, k.x, k.y - 14 + bob, 9, g.castColor(), g.time);
  } else if (k.kind === 'xp') {
    magicOrb(ctx, k.x, k.y - 8 + bob, k.value >= SURVIVOR.xpBoss ? 10 : k.value > 2 ? 6 : 4, '#6affc8', g.time);
  }
}

function drawInteractable(g: Game, ctx: CanvasRenderingContext2D, it: Interactable) {
  const x = it.x;
  const y = it.y;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, y + 10, it.r * 1.1, it.r * 0.45, 0, 0, TAU);
  ctx.fill();
  if (it.kind === 'fountain') {
    ctx.fillStyle = '#6a6478';
    ctx.beginPath();
    ctx.ellipse(x, y - 4, it.r, it.r * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#4a4458';
    ctx.fillRect(x - it.r, y - 4, it.r * 2, 14);
    ctx.beginPath();
    ctx.ellipse(x, y + 10, it.r, it.r * 0.55, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = it.used ? '#2a3038' : '#3aa8d8';
    ctx.beginPath();
    ctx.ellipse(x, y - 6, it.r * 0.82, it.r * 0.4, 0, 0, TAU);
    ctx.fill();
    if (!it.used) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(180,240,255,0.5)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        const rr = ((g.time * 0.6 + i * 0.5) % 1) * it.r * 0.8;
        ctx.beginPath();
        ctx.ellipse(x, y - 6, rr, rr * 0.45, 0, 0, TAU);
        ctx.stroke();
      }
      const grad = ctx.createRadialGradient(x, y - 10, 0, x, y - 10, 110);
      grad.addColorStop(0, 'rgba(90,200,255,0.25)');
      grad.addColorStop(1, 'rgba(90,200,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 110, y - 120, 220, 220);
      ctx.restore();
    }
    ctx.fillStyle = '#7a7488';
    ctx.fillRect(x - 6, y - 46, 12, 40);
    ctx.beginPath();
    ctx.ellipse(x, y - 46, 14, 6, 0, 0, TAU);
    ctx.fill();
  } else if (it.kind === 'shrine') {
    // Autel du Pacte: a dark altar with a violet flame
    ctx.fillStyle = '#3a2a44';
    ctx.fillRect(x - 30, y - 34, 60, 44);
    ctx.fillStyle = '#4e3a5c';
    ctx.fillRect(x - 36, y - 40, 72, 10);
    ctx.fillStyle = '#241a2c';
    ctx.fillRect(x - 30, y + 4, 60, 6);
    ctx.fillStyle = '#c07bff';
    ctx.font = 'bold 22px "Segoe UI Symbol", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛧', x, y - 8);
    if (!it.used) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = 1 + Math.sin(g.time * 7) * 0.12;
      const grad = ctx.createRadialGradient(x, y - 58, 0, x, y - 58, 70 * fl);
      grad.addColorStop(0, 'rgba(190,120,255,0.55)');
      grad.addColorStop(1, 'rgba(190,120,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 80, y - 130, 160, 150);
      ctx.fillStyle = '#e0b0ff';
      ctx.beginPath();
      ctx.ellipse(x, y - 52, 7 * fl, 13 * fl, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // merchant: table + hooded figure
    ctx.fillStyle = '#4a3020';
    ctx.fillRect(x - 46, y - 6, 92, 16);
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(x - 46, y + 10, 92, 6);
    const items = ['#ff5a6a', '#ffd27a', '#9cff5a'];
    items.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x - 28 + i * 28, y - 10, 6, 0, TAU);
      ctx.fill();
    });
    ctx.fillStyle = '#2a2030';
    ctx.beginPath();
    ctx.moveTo(x, y - 78);
    ctx.quadraticCurveTo(x + 26, y - 60, x + 24, y - 12);
    ctx.lineTo(x - 24, y - 12);
    ctx.quadraticCurveTo(x - 26, y - 60, x, y - 78);
    ctx.fill();
    ctx.fillStyle = '#0a0608';
    ctx.beginPath();
    ctx.ellipse(x, y - 56, 11, 10, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(x - 6, y - 58, 3, 3);
    ctx.fillRect(x + 3, y - 58, 3, 3);
    // lantern
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(x + 34, y - 40, 0, x + 34, y - 40, 90);
    grad.addColorStop(0, 'rgba(255,200,100,0.35)');
    grad.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 60, y - 130, 190, 190);
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(x + 30, y - 46, 8, 10);
    ctx.restore();
  }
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
