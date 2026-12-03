// Mode survie: an open arena, endless waves, a level-up choice of boons; only the best time is kept.
import { audio } from './audio';
import { hasAch, unlock } from './achievements';
import { BOSS, SHOP, SURVIVOR } from './balance';
import { ELEMENTS, makeOffer, makeUpgradeOffer, type Offer } from './boons';
import { createBoss, type Boss } from './boss';
import { BIOMES, CIRCLES, metaLvl, saveMeta } from './data';
import { AFFIXES, createEnemy, type Affix } from './enemies';
import type { Game } from './game';
import { TAU, chance, clamp, dist, pick, rand, shuffle, weightedPick } from './math';
import { randomPerk, type PerkDef } from './perks';

/** Time, level and experience, what comes next. */
export interface SurvivorState {
  level: number;
  xp: number;
  /** level-ups waiting for their choice */
  pending: number;
  spawnT: number;
  bossT: number;
  bosses: number;
  /** kills toward the next heal of Festin des Ombres */
  feast: number;
  /** aptitudes of the current level-up choice (set by levelOffers) */
  perks: PerkDef[];
}

export function newSurvivorState(): SurvivorState {
  return { level: 1, xp: 0, pending: 0, spawnT: SURVIVOR.spawnEvery[0], bossT: SURVIVOR.bossEvery, bosses: 0, feast: 0, perks: [] };
}

/** Experience needed to go from `level` to the next. */
export function xpNeed(level: number) {
  return Math.round(SURVIVOR.xpBase * Math.pow(SURVIVOR.xpGrowth, level - 1));
}

/** A SURVIVOR ramp: from r[0] to r[1] over `over` seconds of survival. */
function ramp(g: Game, r: readonly [number, number], over: number) {
  return r[0] + (r[1] - r[0]) * Math.min(1, g.run.time / over);
}

export function updateSurvivor(g: Game, dt: number) {
  const S = SURVIVOR;
  const sv = g.run.surv!;
  const room = g.room!;
  // a level-up pauses the game for its choice
  if (sv.pending > 0 && g.state === 'play' && !g.ui.visible) { sv.pending--; offerLevel(g); return; }
  for (const t of S.achieveAt) if (g.run.time >= t && !hasAch(g.meta, `surv_${t}`)) g.grant([unlock(g.meta, `surv_${t}`)]);
  // the enemies come from the circles reached so far, and hit as hard as there
  const tier = Math.min(CIRCLES - 1, Math.floor(g.run.time / S.tierEvery));
  g.run.circle = tier;
  const bossAlive = !!g.boss && g.boss.alive;
  sv.spawnT -= dt * (bossAlive ? S.bossSpawnMult : 1);
  if (sv.spawnT <= 0) {
    sv.spawnT = ramp(g, S.spawnEvery, S.spawnRamp);
    const alive = g.enemies.filter((e) => e.alive && !e.isBoss).length;
    const n = Math.min(Math.round(ramp(g, S.maxAlive, S.maxRamp)) - alive, Math.round(ramp(g, S.spawnGroup, S.spawnRamp)));
    const pool = BIOMES.filter((b) => b.circle <= tier).flatMap((b) => b.pool);
    for (let i = 0; i < n; i++) {
      const def = weightedPick(pool.map((q) => ({ item: q, w: q.w })));
      const spot = survivorSpot(g);
      if (!spot) continue;
      const e = createEnemy(def.kind, spot.x, spot.y, g.mobHpScale(), tier);
      if (def.kind !== 'bomber' && chance(ramp(g, S.eliteChance, S.eliteRamp))) e.makeElite(shuffle(AFFIXES.map((a) => a.id)).slice(0, 1) as Affix[]);
      g.enemies.push(e);
    }
    if (n > 0) audio.play('spawn', 0.4);
  }
  sv.bossT -= dt;
  if (sv.bossT <= 0 && !bossAlive) {
    sv.bossT = S.bossEvery;
    const biome = pick(BIOMES.map((b, i) => ({ b, i })).filter(({ b }) => b.circle <= tier).map(({ i }) => i));
    const spot = survivorSpot(g) ?? { x: room.w / 2, y: room.h / 2 };
    const b = createBoss(biome, spot.x, spot.y, S.bossHp * g.dangerHp(), tier);
    g.boss = b;
    g.enemies.push(b);
    g.log.bossStart = g.run.time;
    audio.play('roar');
    audio.intensity = 2;
    g.showBanner(BIOMES[biome].bossName, BIOMES[biome].bossTitle, '#ff6a5a');
  }
}

/** A free spot off screen, around the player. */
function survivorSpot(g: Game) {
  const room = g.room!;
  const p = g.player;
  const S = SURVIVOR;
  for (let i = 0; i < 12; i++) {
    const a = rand(0, TAU);
    const d = rand(...S.spawnDist);
    const x = clamp(p.x + Math.cos(a) * d, 80, room.w - 80);
    const y = clamp(p.y + Math.sin(a) * d, 110, room.h - 110);
    if (dist(x, y, p.x, p.y) < S.spawnDist[0] / 2) continue;
    if (room.isFree(x, y, 30)) return { x, y };
  }
  return null;
}

export function survivorBossDown(g: Game, b: Boss) {
  g.log.bosses.push({ name: b.name, time: g.run.time - g.log.bossStart });
  g.run.surv!.bosses++;
  g.run.guardians++;
  g.boss = null;
  g.player.heal(g.player.maxHp * BOSS.victoryHeal, g);
  g.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, 'La horde revient…', '#ffcf6a');
}

export function gainXp(g: Game, v: number) {
  const sv = g.run.surv;
  if (!sv) return;
  sv.xp += v;
  while (sv.xp >= xpNeed(sv.level)) {
    sv.xp -= xpNeed(sv.level);
    sv.level++;
    sv.pending++;
    g.fx.text(g.player.x, g.player.y - 80, `Niveau ${sv.level} !`, '#6affc8', 24, 1.4);
    g.fx.ring(g.player.x, g.player.y, 10, 120, '#6affc8', 0.6, 6);
    audio.play('boon');
  }
}

/** Level-up: a new boon or an upgrade of one you hold; every SURVIVOR.forgeEvery levels, a Forge upgrade. */
function offerLevel(g: Game) {
  const sv = g.run.surv!;
  const level = sv.level - sv.pending;
  // the choice ignores input for a moment: no pick by accident in the middle of a fight
  if (level % SURVIVOR.forgeEvery === 0 && g.offerForge(`Niveau ${level} — Marteau de la Forge`)) { g.ui.lockInput(SURVIVOR.choiceLock); return; }
  const offers = levelOffers(g);
  if (!offers.length && !sv.perks.length) { g.player.heal(g.player.maxHp * SHOP.potionHeal, g); return; }
  g.openModal();
  g.showBoonChoice(offers, () => levelOffers(g), undefined, `Niveau ${level}`, sv.perks);
  g.ui.lockInput(SURVIVOR.choiceLock);
}

/** Two new boons of different gods and one upgrade (three new boons when nothing can be upgraded);
 *  with SURVIVOR.perkChance, an aptitude takes the place of a new boon. */
function levelOffers(g: Game): Offer[] {
  const sv = g.run.surv!;
  const owned = g.player.boons;
  const luck = metaLvl(g.meta, 'favor');
  const perk = chance(SURVIVOR.perkChance) ? randomPerk(g.player.perks) : null;
  sv.perks = perk ? [perk] : [];
  const cards = 3 - sv.perks.length;
  const ups = makeUpgradeOffer(owned);
  const fresh: Offer[] = [];
  for (const god of shuffle([...ELEMENTS])) {
    if (fresh.length >= (ups.length ? cards - 1 : cards)) break;
    const o = makeOffer(god, owned, luck).find((x) => !x.upgrade && !fresh.some((f) => f.def.id === x.def.id));
    if (o) fresh.push(o);
  }
  return shuffle([...fresh, ...ups.slice(0, cards - fresh.length)]);
}

/** The run is over: the best time is kept, nothing else. */
export function endSurvivor(g: Game, cause?: string) {
  const m = g.meta;
  const r = g.run;
  const sv = r.surv!;
  const record = r.time > m.survivorBest;
  if (record) m.survivorBest = Math.round(r.time);
  m.survivorLevel = Math.max(m.survivorLevel, sv.level);
  m.totalKills += r.kills;
  saveMeta(m);
  audio.intensity = 0;
  g.ui.endScreen(false, {
    depth: r.depth, kills: r.kills, time: r.time, ash: 0, biome: r.biome, weapon: r.weapon, boons: g.player.boons, cause, heat: 0,
    log: g.log.summary(), survivor: { level: sv.level, best: m.survivorBest, record, bosses: sv.bosses },
  }, () => g.goTitle());
}
