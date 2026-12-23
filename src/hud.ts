// Screen-space HUD: health, dash / cast pips, currencies, location, boons, boss & champion bars,
// timers (Épreuve, Sablier), DPS meter, prompts and banners. Drawn on the full-resolution text layer.
import { TIMER_DPS, TIMER_LIMITS, curseRank, heat } from './curses';
import { GODS, type Slot } from './boons';
import { BIOMES } from './data';
import { TAU, clamp } from './math';
import { iconText } from './icons';
import { orbImage } from './object-art';
import { stamp } from './pixel';
import { drawRewardIcon, rewardName } from './room';
import { SLOT_CAP } from './player';
import { keyLabel, moveKeysLabel } from './input';
import { options } from './options';
import type { Game } from './game';
import { xpNeed } from './survivor';

/** Duration of the full-screen effect when a Sursis is used (same as game.ts). */
export const REVIVE_FX_TIME = 2.4;
const FONT = 'Georgia, "Palatino Linotype", serif';

/** HUD text with a cheap hard drop shadow (shadowBlur is very slow on many GPUs). */
function hudText(ctx: CanvasRenderingContext2D, txt: string, x: number, y: number) {
  const f = ctx.fillStyle;
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  iconText(ctx, txt, x + 1, y + 1.5);
  ctx.fillStyle = f;
  iconText(ctx, txt, x, y);
}

/** A dark band behind texts, fading out toward one side: they stay readable on a bright floor or wall. */
function shadeBand(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number) {
  const lg = ctx.createLinearGradient(x0, 0, x1, 0);
  lg.addColorStop(0, 'rgba(0,0,0,0)');
  lg.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  lg.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = lg;
  ctx.fillRect(Math.min(x0, x1), y, Math.abs(x1 - x0), h);
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;

/** A wide bar at the bottom of the screen (guardian, champion). */
function bigBar(g: Game, ctx: CanvasRenderingContext2D, ratio: number, color: string, label: string, y: number, mid = 0) {
  const bw = Math.min(620, g.vw * 0.6);
  const bx = g.vw / 2 - bw / 2;
  // the name must read over any floor
  for (const side of [-1, 1]) shadeBand(ctx, g.vw / 2 + side * 230, g.vw / 2, y - 29, 26);
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(bx - 3, y - 3, bw + 6, 20);
  ctx.fillStyle = '#4a0a10';
  ctx.fillRect(bx, y, bw, 14);
  ctx.fillStyle = color;
  ctx.fillRect(bx, y, bw * clamp(ratio, 0, 1), 14);
  if (mid > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(bx + bw * mid - 1, y, 2, 14);
  }
  ctx.strokeStyle = '#c9a36a';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx - 3, y - 3, bw + 6, 20);
  ctx.textAlign = 'center';
  ctx.font = `bold 17px ${FONT}`;
  ctx.fillStyle = '#ffd0c0';
  hudText(ctx, label, g.vw / 2, y - 16);
}

export function drawHUD(g: Game, ctx: CanvasRenderingContext2D) {
  const p = g.player;
  const run = g.run;
  const font = FONT;
  ctx.save();
  // ---- health
  const x = 24;
  const y = 22;
  const w = 290;
  const h = 20;
  shadeBand(ctx, 420, 0, 8, g.training || options.dpsMeter ? 118 : 94);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = '#3a0a10';
  ctx.fillRect(x, y, w, h);
  const ratio = clamp(p.hp / p.maxHp, 0, 1);
  const hg = ctx.createLinearGradient(0, y, 0, y + h);
  hg.addColorStop(0, '#ff5a5a');
  hg.addColorStop(1, '#a01020');
  ctx.fillStyle = hg;
  ctx.fillRect(x, y, w * ratio, h);
  ctx.strokeStyle = '#c9a36a';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = '#fff';
  ctx.font = `bold 14px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  hudText(ctx, `${Math.ceil(p.hp)} / ${p.maxHp}`, x + 8, y + h / 2 + 1);
  // death defiance
  for (let i = 0; i < p.deathDefiance; i++) {
    ctx.fillStyle = '#ffe080';
    ctx.font = `bold 18px ${font}`;
    hudText(ctx, '✚', x + w + 12 + i * 20, y + h / 2 + 1);
  }
  // the one just used blinks out
  if (g.reviveT > 0) {
    ctx.globalAlpha = Math.min(1, g.reviveT) * (0.5 + 0.5 * Math.sin(g.time * 18));
    ctx.fillStyle = '#ff6a4a';
    ctx.font = `bold ${Math.round(18 + (REVIVE_FX_TIME - g.reviveT) * 8)}px ${font}`;
    hudText(ctx, '✚', x + w + 12 + p.deathDefiance * 20, y + h / 2 + 1);
    ctx.globalAlpha = 1;
  }
  // ---- dash pips
  let yy = y + h + 14;
  ctx.font = `12px ${font}`;
  ctx.fillStyle = '#c8c0d8';
  hudText(ctx, 'Ruée', x, yy + 5);
  for (let i = 0; i < p.stats.dashMax; i++) {
    ctx.fillStyle = i < p.dashCharges ? '#9fb0ff' : 'rgba(255,255,255,0.15)';
    ctx.fillRect(x + 42 + i * 22, yy, 18, 10);
  }
  // ---- cast ammo
  ctx.fillStyle = '#c8c0d8';
  hudText(ctx, 'Sort', x + 130, yy + 5);
  const cc = g.castColor();
  for (let i = 0; i < p.stats.castMax; i++) {
    const cx = x + 172 + i * 20;
    if (i < p.castAmmo) stamp(ctx, orbImage(cc, 3), cx, yy + 5, 2);
    else {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, yy + 5, 6, 0, TAU);
      ctx.stroke();
    }
  }
  // ---- special cooldown (only shown when the special has one)
  if (p.specialMax > 0.6) {
    const cx = x + 250;
    const k = 1 - clamp(p.specialCd / p.specialMax, 0, 1);
    ctx.fillStyle = '#c8c0d8';
    hudText(ctx, 'Puiss.', cx - 4, yy + 5);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(cx + 40, yy, 40, 10);
    ctx.fillStyle = k >= 1 ? '#ffb070' : 'rgba(255,176,112,0.45)';
    ctx.fillRect(cx + 40, yy, 40 * k, 10);
  }
  // ---- currencies
  yy += 28;
  ctx.font = `bold 16px ${font}`;
  ctx.fillStyle = '#ffcf3a';
  if (g.training) {
    ctx.font = `bold 14px ${font}`;
    ctx.fillStyle = '#9ad0ff';
    hudText(ctx, 'Entraînement — aucune récompense', x, yy);
  } else if (run.surv) {
    ctx.font = `bold 14px ${font}`;
    ctx.fillStyle = '#6affc8';
    hudText(ctx, `Mode Survie · ${run.kills} ennemis vaincus`, x, yy);
  } else {
    hudText(ctx, `¤ ${p.gold}`, x, yy);
    ctx.fillStyle = '#ff9a6a';
    hudText(ctx, `✦ ${run.ash}`, x + 90, yy);
    const hh = heat(run.curses);
    if (hh > 0) {
      ctx.fillStyle = '#ff6a5a';
      ctx.font = `bold 14px ${font}`;
      hudText(ctx, `Fardeau ${hh}`, x + 170, yy);
    }
  }
  // ---- DPS meter (always in training; optional in adventures)
  if (g.training || options.dpsMeter) {
    yy += 24;
    ctx.font = `bold 14px ${font}`;
    ctx.fillStyle = '#ffd27a';
    const fight = g.training ? Math.max(1, run.time) : 0;
    const avg = g.training ? ` · moyenne ${Math.round(g.log.totalDealt / fight)}` : '';
    hudText(ctx, `DPS ${Math.round(g.log.dps(run.time))}${avg}`, x, yy);
  }

  // ---- location (top right)
  const B = BIOMES[run.biome];
  shadeBand(ctx, g.vw - 380, g.vw, 8, g.roomReward && !g.cleared ? 100 : 58);
  ctx.textAlign = 'right';
  ctx.font = `bold 16px ${font}`;
  ctx.fillStyle = '#e8d8b8';
  hudText(ctx, run.daily ? `${B.name} · Défi du jour` : B.name, g.vw - 24, 30);
  ctx.font = `14px ${font}`;
  ctx.fillStyle = '#c4b6a4';
  hudText(ctx, g.training ? `Entraînement · ${B.bossName}` : run.surv ? g.roomLabel() : `${g.roomLabel()} · Profondeur ${run.depth}`, g.vw - 24, 52);
  if (g.roomReward && !g.cleared) {
    drawRewardIcon(ctx, g.roomReward, g.vw - 43, 86, 2);
    ctx.fillStyle = '#c8c0d8';
    ctx.font = `13px ${font}`;
    hudText(ctx, rewardName(g.roomReward), g.vw - 70, 87);
  }

  // ---- timers: Épreuve countdown, Sablier limit (top centre)
  {
    let ty = 30;
    ctx.textAlign = 'center';
    if (g.roomMode === 'trial' && !g.cleared) {
      ctx.font = `bold 26px ${font}`;
      ctx.fillStyle = g.trialT < 5 ? '#ffe080' : '#ffb347';
      hudText(ctx, `⧗ ${Math.ceil(g.trialT)} s`, g.vw / 2, ty);
      ctx.font = `13px ${font}`;
      ctx.fillStyle = '#c8b8a8';
      hudText(ctx, 'Survivez jusqu’à la fin de l’Épreuve', g.vw / 2, ty + 22);
      ty += 50;
    }
    const rank = curseRank(run.curses, 'timer');
    if (rank && !g.cleared && g.room?.kind === 'combat' && !g.training) {
      const left = TIMER_LIMITS[rank - 1] - g.roomTime;
      ctx.font = `bold 16px ${font}`;
      ctx.fillStyle = left > 15 ? '#e8d8b8' : left > 0 ? '#ffb347' : '#ff5a4a';
      hudText(ctx, left > 0 ? `Sablier : ${mmss(left)}` : `Sablier écoulé : −${TIMER_DPS} PV/s`, g.vw / 2, ty);
    }
  }

  // ---- boons (bottom left): one pill per slot, up to SLOT_CAP icons each
  const slots: Slot[] = ['attack', 'special', 'cast', 'dash'];
  const labels: Record<string, string> = { attack: 'Att', special: 'Puiss', cast: 'Sort', dash: 'Ruée' };
  let bx = 24;
  const by = g.vh - 34;
  ctx.textAlign = 'center';
  for (const sl of slots) {
    const owned = p.inSlot(sl);
    const pw = 30 * SLOT_CAP + 30;
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.beginPath();
    ctx.roundRect(bx, by - 17, pw, 34, 17);
    ctx.fill();
    ctx.strokeStyle = owned.length ? 'rgba(201,163,106,0.8)' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#a89888';
    ctx.font = `bold 10px ${font}`;
    hudText(ctx, labels[sl], bx + 16, by + 1);
    for (let i = 0; i < SLOT_CAP; i++) {
      const b = owned[i];
      const cx = bx + 44 + i * 30;
      ctx.beginPath();
      ctx.arc(cx, by, 12, 0, TAU);
      ctx.fillStyle = b ? GODS[b.def.god].dark : 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.strokeStyle = b ? GODS[b.def.god].color : 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (b) {
        ctx.fillStyle = GODS[b.def.god].color;
        ctx.font = `bold 16px ${font}`;
        hudText(ctx, GODS[b.def.god].symbol, cx, by);
        if (b.level > 1) { ctx.font = `bold 10px ${font}`; ctx.fillStyle = '#fff'; hudText(ctx, `${b.level}`, cx + 10, by + 11); }
      }
    }
    bx += pw + 8;
  }
  for (const b of p.boons.filter((o) => o.def.slot === 'passive')) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(bx + 12, by, 12, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = GODS[b.def.god].color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (b.def.duo) {
      // an Alliance: ring in the second god's colour
      ctx.strokeStyle = GODS[b.def.duo].color;
      ctx.beginPath();
      ctx.arc(bx + 12, by, 15, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = GODS[b.def.god].color;
    ctx.font = `bold 15px ${font}`;
    hudText(ctx, b.def.duo ? '✦' : GODS[b.def.god].symbol, bx + 12, by);
    bx += 30;
  }
  if (p.boons.length) {
    ctx.textAlign = 'left';
    ctx.font = `12px ${font}`;
    ctx.fillStyle = 'rgba(216,203,184,0.55)';
    hudText(ctx, `${keyLabel('pause')} : détails`, 24, by - 30);
  }

  // ---- mode survie: experience toward the next level
  if (run.surv) {
    const sv = run.surv;
    const bw = Math.min(520, g.vw * 0.45);
    const bx = g.vw / 2 - bw / 2;
    const y = 14;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(bx - 3, y - 3, bw + 6, 16);
    ctx.fillStyle = '#0c3a30';
    ctx.fillRect(bx, y, bw, 10);
    ctx.fillStyle = '#6affc8';
    ctx.fillRect(bx, y, bw * clamp(sv.xp / xpNeed(sv.level), 0, 1), 10);
    ctx.strokeStyle = '#3aa888';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 3, y - 3, bw + 6, 16);
    ctx.textAlign = 'center';
    ctx.font = `bold 15px ${font}`;
    ctx.fillStyle = '#c8ffe8';
    hudText(ctx, `Niveau ${sv.level} · ${mmss(run.time)}`, g.vw / 2, y + 30);
  }

  // ---- boss bar, or the champion's
  if (g.boss && g.boss.alive && g.boss.spawnT <= 0) {
    bigBar(g, ctx, g.boss.hp / g.boss.maxHp, g.boss.phase === 2 ? '#ff4040' : '#d02a3a', `${g.boss.name}, ${g.boss.title}`, g.vh - 58, g.boss.phase2At);
  } else if (g.champion && g.champion.alive && g.champion.spawnT <= 0) {
    const c = g.champion;
    bigBar(g, ctx, (c.hp + c.armor) / (c.maxHp + c.maxArmor), '#d8a030', `Champion : ${c.fullName}`, g.vh - 58);
  }

  // ---- prompt
  if (g.prompt && g.state === 'play') {
    ctx.textAlign = 'center';
    ctx.font = `bold 17px ${font}`;
    const tw = ctx.measureText(g.prompt).width;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(g.vw / 2 - tw / 2 - 14, g.vh * 0.72 - 16, tw + 28, 32);
    ctx.fillStyle = '#ffe8c0';
    hudText(ctx, g.prompt, g.vw / 2, g.vh * 0.72);
  }

  // ---- controls hint
  if (g.hintT > 0 && run.depth === 1) {
    ctx.globalAlpha = Math.min(1, g.hintT);
    ctx.textAlign = 'center';
    ctx.font = `14px ${font}`;
    ctx.fillStyle = '#d8cbb8';
    const t1 = `${moveKeysLabel()} : bouger · Clic gauche / ${keyLabel('attack')} : Attaque · Clic droit / ${keyLabel('special')} : Attaque puissante · ${keyLabel('dash')} : Ruée · ${keyLabel('cast')} : Sort · ${keyLabel('pause')} : Arsenal`;
    const tw = ctx.measureText(t1).width;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(g.vw / 2 - tw / 2 - 12, g.vh - 112, tw + 24, 28);
    ctx.fillStyle = '#e8dcc8';
    hudText(ctx, t1, g.vw / 2, g.vh - 97);
    ctx.globalAlpha = 1;
  }

  // ---- a character speaks
  if (g.speech) {
    const sp = g.speech;
    const a = Math.min(1, (sp.max - sp.t) * 4, sp.t * 2);
    ctx.globalAlpha = Math.max(0, a);
    ctx.font = `italic 17px ${font}`;
    const maxW = Math.min(680, g.vw - 80);
    const words = `« ${sp.text} »`.split(' ');
    const rows: string[] = [];
    let cur = '';
    for (const w of words) {
      const tryRow = cur ? cur + ' ' + w : w;
      if (ctx.measureText(tryRow).width > maxW && cur) { rows.push(cur); cur = w; } else cur = tryRow;
    }
    if (cur) rows.push(cur);
    const w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 44;
    const h = 40 + rows.length * 23;
    const x = g.vw / 2 - w / 2;
    const y = g.vh - 150 - h;
    ctx.fillStyle = 'rgba(10,6,10,0.82)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = sp.color;
    ctx.globalAlpha = Math.max(0, a) * 0.6;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.globalAlpha = Math.max(0, a);
    ctx.textAlign = 'left';
    ctx.font = `bold 15px ${font}`;
    ctx.fillStyle = sp.color;
    hudText(ctx, sp.name, x + 22, y + 22);
    ctx.font = `italic 17px ${font}`;
    ctx.fillStyle = '#efe2cc';
    rows.forEach((r, i) => hudText(ctx, r, x + 22, y + 46 + i * 23));
    ctx.globalAlpha = 1;
  }

  // ---- banner
  if (g.banner.t > 0) {
    const t = g.banner.t;
    const a = Math.min(1, t * 1.5, (3.4 - t) * 2);
    ctx.globalAlpha = Math.max(0, a);
    ctx.textAlign = 'center';
    const cy = g.vh * 0.24;
    const lg = ctx.createLinearGradient(g.vw / 2 - 360, 0, g.vw / 2 + 360, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.5, 'rgba(0,0,0,0.7)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(g.vw / 2 - 360, cy - 44, 720, 84);
    ctx.font = `bold 38px ${font}`;
    ctx.fillStyle = g.banner.color;
    hudText(ctx, g.banner.title, g.vw / 2, cy - 8);
    ctx.font = `italic 17px ${font}`;
    ctx.fillStyle = '#c8b8a8';
    hudText(ctx, g.banner.sub, g.vw / 2, cy + 24);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
