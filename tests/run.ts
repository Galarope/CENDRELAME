// Unit tests: `npm test` (built with Vite in SSR mode, then run with Node).
// The game modules are pure data + logic at import time; only drawing touches the DOM.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BOSS, BOSS_AI, BOW, BURN, CHAIN, COMBUSTION_RADIUS, CYCLONE_WINDOW, FORGE_VALUES, ICE, MOB_ATK, PLAYER, PROC, ROOMS, STYLE_DPS_RANGE, SURVIVOR } from '../src/balance';
import { ACHIEVEMENTS } from '../src/achievements';
import { BOONS, DOOM_CAP, DOOM_SPLASH, DOOM_SPLASH_R, DOOM_STACK, JUDGE_MAX, SECOND_EFF, SLOT_MAX, boonValue, makeOffer, rarityChances, type OwnedBoon } from '../src/boons';
import { CURSES, HEAT_ASH, MAX_HEAT, cleanCurses, heat, heatAshMult } from '../src/curses';
import { BIOMES, CIRCLES, META_UPGRADES, WEAPONS, biomesOfCircle, type RunRecord, type WeaponId } from '../src/data';
import { createBoss } from '../src/boss';
import { createEnemy, type Enemy } from '../src/enemies';
import { CAP, FACE_PX, LOOKS, PROP_IDS, capTone, massTile, paintDoor, paintFloor, paintPillar, paintWallFace, placeProps, propImage } from '../src/decor';
import { DRAWN_GUARDIANS } from '../src/guardian-art';
import { ICONS, iconRows } from '../src/icons';
import { ATLAS } from '../src/sprite-atlas';
import { CREATURES, WEAPON_ART, hasWeaponArt } from '../src/sprites';
import { MOBS, MOB_STATS, mobDmg, type MobAttack } from '../src/balance';
import { applyElement, chainLightning, damageEnemy, hitDamage, killEffects, type CombatHost, type HitOpts } from '../src/combat';
import { Fx } from '../src/fx';
import { Player } from '../src/player';
import { RunLog } from '../src/runlog';
import { GUARDIAN, NO_BOONS, TYPICAL_BOONS, dpsTable, vsBase } from '../src/dps';
import { historyStats } from '../src/runlog';
import { hashString, random, resolveCircleRect, seededRandom, withRandom } from '../src/math';
import { Room, keepInRoom } from '../src/room';
import { STYLES, styleById } from '../src/styles';
import { guardianMoves, renderWiki } from '../src/wiki';
import { castRay, halfRoom, inPolygon, sight, zoneHits } from '../src/zones';
import { Input } from '../src/input';
import type { Bullet, BulletOpts, Telegraph } from '../src/types';
import { Game } from '../src/game';
import { lineCount, recall, remember, say, type TalkCtx, type TalkKey } from '../src/dialogue';
import { SAVE_VERSION, loadMeta, migrateSave, newMeta, parseMeta } from '../src/data';

let failed = 0;
let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✘ ${name}\n    ${(e as Error).message.split('\n').join('\n    ')}`);
  }
}

console.log('Collisions');
test('a circle pushed hard into a corner stays inside the room', () => {
  const room = withRandom(seededRandom(1), () => new Room('combat', 0, 1));
  const r = 17;
  const rng = seededRandom(42);
  // corners and a step as big as a dash on a 50 ms frame, in every outward direction
  const corners = [[r, r], [room.w - r, r], [r, room.h - r], [room.w - r, room.h - r]];
  for (const [cx, cy] of corners) {
    for (let k = 0; k < 200; k++) {
      const c = { x: cx + (rng() - 0.5) * 40, y: cy + (rng() - 0.5) * 40, r };
      keepInRoom(c, room.w, room.h);
      const a = rng() * Math.PI * 2;
      const step = 1150 * 0.05;
      // same resolution as Game.movePlayer: sub-steps of ≤ 12 px
      const n = Math.ceil(step / 12);
      for (let i = 0; i < n; i++) {
        c.x += (Math.cos(a) * step) / n;
        c.y += (Math.sin(a) * step) / n;
        for (const s of room.walls) resolveCircleRect(c, s);
        for (const s of room.obstacles) resolveCircleRect(c, s);
        keepInRoom(c, room.w, room.h);
      }
      assert.ok(c.x >= r - 1e-6 && c.x <= room.w - r + 1e-6 && c.y >= r - 1e-6 && c.y <= room.h - r + 1e-6, `escaped at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}`);
    }
  }
});
test('keepInRoom returns the inward normal', () => {
  const c = { x: -50, y: 300, r: 10 };
  const nrm = keepInRoom(c, 800, 600);
  assert.deepEqual({ x: c.x, y: c.y }, { x: 10, y: 300 });
  assert.deepEqual(nrm, { x: 1, y: 0 });
  assert.equal(keepInRoom({ x: 400, y: 300, r: 10 }, 800, 600), null);
});

console.log('Random');
test('a seed always gives the same sequence (Défi du jour)', () => {
  const a = seededRandom(hashString('daily:2026-12-03'));
  const b = seededRandom(hashString('daily:2026-12-03'));
  for (let i = 0; i < 50; i++) assert.equal(a(), b());
  assert.notEqual(seededRandom(hashString('daily:2026-12-04'))(), seededRandom(hashString('daily:2026-12-03'))());
});
test('withRandom swaps the source and puts it back', () => {
  const seq = withRandom(seededRandom(7), () => [random(), random(), random()]);
  const again = withRandom(seededRandom(7), () => [random(), random(), random()]);
  assert.deepEqual(seq, again);
  const after = random();
  assert.ok(after >= 0 && after < 1);
});

console.log('Bienfaits');
const own = (id: string, level = 1): OwnedBoon => ({ def: BOONS.find((b) => b.id === id)!, level, rarity: 0 });
test('boon value = (base + perLevel × (level − 1)) × rarity', () => {
  const b = BOONS.find((x) => x.id === 'fire_atk')!;
  assert.equal(boonValue(b, 1, 0), b.base);
  assert.equal(boonValue(b, 3, 0), b.base + 2 * b.perLevel);
  assert.equal(boonValue(b, 1, 3), Math.round(b.base * 2));
});
test('rarity chances add up to 100 %', () => {
  for (let l = 0; l <= 3; l++) assert.ok(Math.abs(rarityChances(l).reduce((s, x) => s + x, 0) - 1) < 1e-9);
});
test('an Alliance needs an active boon of both gods', () => {
  const duo = BOONS.filter((b) => b.duo);
  assert.ok(duo.length >= 10, 'ten Alliances');
  const seen = new Set<string>();
  withRandom(seededRandom(3), () => {
    for (let i = 0; i < 300; i++) {
      for (const o of makeOffer('fire', [own('fire_atk')], 0)) assert.ok(!o.def.duo, `${o.def.id} offered without its pair`);
      for (const o of makeOffer('fire', [own('fire_atk'), own('ice_spc')], 0)) if (o.def.duo) seen.add(o.def.id);
    }
  });
  assert.ok(seen.has('duo_fire_ice'), 'Choc Thermique becomes available');
  for (const id of seen) assert.ok(id.includes('fire') && id.includes('ice'), `${id} needs fire + ice`);
});
test('a full slot gets no new boon', () => {
  const owned = [own('fire_atk'), own('ice_atk')];
  assert.equal(owned.length, SLOT_MAX);
  withRandom(seededRandom(5), () => {
    for (let i = 0; i < 200; i++) for (const o of makeOffer('lightning', owned, 0)) assert.ok(o.upgrade || o.def.slot !== 'attack');
  });
});
test('minimum rarity is respected (Épreuve, Salle d’élite)', () => {
  withRandom(seededRandom(9), () => {
    for (let i = 0; i < 200; i++) for (const o of makeOffer('wind', [], 0, 2)) if (!o.def.unique) assert.ok(o.rarity >= 2);
  });
});

console.log('Malédictions & styles');
test('Fardeau and ash multiplier', () => {
  assert.equal(heat({ hp: 2, haste: 1 }), 4);
  assert.equal(heatAshMult({ hp: 2, haste: 1 }), 1 + 4 * HEAT_ASH);
  assert.equal(MAX_HEAT, CURSES.reduce((s, c) => s + c.max * c.points, 0));
  assert.deepEqual(cleanCurses({ hp: 9, dmg: -2, nope: 3, heal: '1' }), { hp: 3, heal: 1 });
});
test('each weapon has exactly one free base style', () => {
  for (const w of Object.keys(WEAPONS) as WeaponId[]) {
    assert.equal(STYLES.filter((s) => s.weapon === w && s.cost === 0).length, 1, w);
    assert.equal(styleById('unknown', w).cost, 0);
    assert.equal(styleById('sword_dancer', w).weapon, w, 'a style of another weapon falls back');
  }
});

console.log('Données');
test('every enemy that spawns has its attacks in balance.ts', () => {
  for (const B of BIOMES) for (const k of [...B.pool.map((p) => p.kind), ...B.summons]) {
    // the bomber's blast lives in MOBS; the Sonneur de Cor does not attack
    if (k === 'bomber' || k === 'horn') continue;
    assert.ok((k === 'pup' ? 'wolf' : k) in MOB_ATK, `MOB_ATK.${k}`);
  }
  assert.equal(ROOMS.doorCount.length, 3);
});
test('every circle offers two regions, each with its own enemies and guardian', () => {
  const seen = new Set<string>();
  for (let c = 0; c < CIRCLES; c++) {
    const list = biomesOfCircle(c);
    assert.equal(list.length, 2, `circle ${c}`);
    for (const i of list) assert.equal(BIOMES[i].circle, c);
  }
  // the mode sans fin loops over the circles
  assert.deepEqual(biomesOfCircle(CIRCLES), biomesOfCircle(0));
  BIOMES.forEach((B, i) => {
    const b = createBoss(i, 0, 0, 1, B.circle);
    assert.equal(b.biome, i);
    assert.equal(b.maxHp, BOSS.hp[B.circle], B.bossName);
    assert.ok(!seen.has(b.name), `unique guardian ${b.name}`);
    seen.add(b.name);
    assert.ok(B.pool.some((p) => p.kind === B.champion), `${B.name}: champion from its pool`);
    for (const p of B.pool) createEnemy(p.kind, 0, 0, 1, B.circle);
  });
  // a guardian past the last circle keeps the last circle's HP
  assert.equal(createBoss(0, 0, 0, 1, CIRCLES + 3).maxHp, BOSS.hp[BOSS.hp.length - 1]);
});
test('one achievement per survival time, unique ids', () => {
  for (const s of SURVIVOR.achieveAt) assert.ok(ACHIEVEMENTS.some((a) => a.id === `surv_${s}` && !a.desc.includes('undefined')), `surv_${s}`);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});
test('the survival arena is open and has no trap', () => {
  const r = new Room('arena', 0, 0, 0);
  assert.ok(r.w > 2000 && r.h > 1500);
  assert.ok(r.isFree(r.entrance.x, r.entrance.y, 20));
  assert.equal(r.traps.length, 0);
});

console.log('Combat');
/** A player with these boons (Commun, level 1), no crit, and enemies to hit: combat.ts without the game. */
function arena(boons: string[] = []) {
  const player = new Player('sword', newMeta());
  for (const id of boons) player.addBoon({ def: BOONS.find((b) => b.id === id)!, level: 1, rarity: 0 });
  player.recompute();
  player.stats.crit = 0;
  const h: CombatHost = {
    player, enemies: [], fx: new Fx(), log: new RunLog(), run: { time: 0 }, hitstopT: 0,
    shake() { /* no screen */ },
    killEnemy(e) { killEffects(h, e); },
  };
  return h;
}
/** A plain enemy of the first region, ready to be hit, with a lot of HP so it survives. */
function mob(h: CombatHost, x: number, y = 0, hp = 10000) {
  const e = createEnemy(BIOMES[0].pool[0].kind, x, y, 1, 0);
  e.spawnT = 0;
  e.maxHp = e.hp = hp;
  e.armor = e.maxArmor = 0;
  h.enemies.push(e);
  return e;
}
const lost = (e: { maxHp: number; hp: number }) => e.maxHp - e.hp;
const owned = (id: string) => ({ def: BOONS.find((b) => b.id === id)!, level: 1, rarity: 0 as const });
test('a slot hit is multiplied by the player stats; an effect (raw) is not', () => {
  const h = arena();
  h.player.stats.dmg = 2;
  h.player.stats.atkMult = 1.5;
  const e = mob(h, 50);
  assert.equal(hitDamage(h, e, 10, { slot: 'attack' }).dmg, 30);
  assert.equal(hitDamage(h, e, 10, { slot: null, raw: true }).dmg, 10);
});
test('guardians resist elemental damage by BOSS.elemResist', () => {
  const h = arena();
  const b = createBoss(0, 0, 0, 1, 0);
  assert.equal(hitDamage(h, b, 100, { slot: null, raw: true, elem: 'fire' }).dmg, Math.round(100 * (1 - BOSS.elemResist)));
  assert.equal(hitDamage(h, b, 100, { slot: null, raw: true }).dmg, 100);
});
test('the second boon of a slot works at SECOND_EFF of its value, the first at 100%', () => {
  const h = arena(['fire_atk', 'light_atk']);
  const [first, second] = h.player.slotElements('attack');
  assert.deepEqual(first, { el: 'fire', value: boonValue(owned('fire_atk').def, 1, 0), eff: 1 });
  assert.deepEqual(second, { el: 'lightning', value: Math.round(boonValue(owned('light_atk').def, 1, 0) * SECOND_EFF), eff: SECOND_EFF });
});
test('armour absorbs damage before HP', () => {
  const h = arena();
  const e = mob(h, 50);
  e.armor = e.maxArmor = 30;
  damageEnemy(h, e, 50, { slot: null, raw: true });
  assert.equal(e.armor, 0);
  assert.equal(lost(e), 20);
});
test('a slot boon procs its element once per enemy for a multi-hit attack', () => {
  const h = arena(['fire_atk']);
  const e = mob(h, 50);
  const once = new Set<Enemy>();
  const v = boonValue(owned('fire_atk').def, 1, 0);
  damageEnemy(h, e, 1, { slot: 'attack', procOnce: once });
  damageEnemy(h, e, 1, { slot: 'attack', procOnce: once });
  assert.equal(e.burnDps, v);
  assert.equal(e.burnT, BURN.duration);
});
test('Gel: ICE.stacks stacks shatter the enemy and hurt everything around it', () => {
  const h = arena();
  const e = mob(h, 0);
  const near = mob(h, ICE.shatterRadius / 2);
  const far = mob(h, ICE.shatterRadius * 3);
  for (let i = 0; i < ICE.stacks - 1; i++) applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(lost(near), 0);
  applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(e.chill, 0);
  assert.equal(lost(near), ICE.shatterDmg);
  assert.equal(lost(e), ICE.shatterDmg);
  assert.equal(lost(far), 0);
});
test('Éclair: the chain jumps CHAIN.bounces times, only within CHAIN.range', () => {
  const h = arena();
  const line = Array.from({ length: CHAIN.bounces + 2 }, (_, i) => mob(h, i * CHAIN.range * 0.8));
  const alone = mob(h, 0, CHAIN.range * 10);
  chainLightning(h, line[0], 10);
  assert.equal(line.filter((e) => lost(e) > 0).length, CHAIN.bounces);
  assert.equal(lost(alone), 0);
});
test('Fatalité: hits feed the mark up to DOOM_CAP; it goes off on death and splashes DOOM_SPLASH around', () => {
  const h = arena();
  const marked = mob(h, 0, 0, 1);
  const near = mob(h, DOOM_SPLASH_R / 2);
  const far = mob(h, DOOM_SPLASH_R * 3);
  applyElement(h, marked, 'shadow', 20, 0, 0);
  assert.equal(marked.doomDmg, 20);
  applyElement(h, marked, 'shadow', 20, 0, 0);
  assert.equal(marked.doomDmg, 20 + 20 * DOOM_STACK);
  for (let i = 0; i < 50; i++) applyElement(h, marked, 'shadow', 20, 0, 0);
  assert.equal(marked.doomDmg, 20 * DOOM_CAP);
  // the marked enemy dies from another hit: its mark goes off on the corpse
  damageEnemy(h, marked, 5, { slot: null, raw: true });
  assert.equal(marked.alive, false);
  assert.equal(lost(near), Math.round(20 * DOOM_CAP * h.player.stats.doomMult * DOOM_SPLASH));
  assert.equal(lost(far), 0);
});
test('Gel: after an Éclat the enemy takes no Gel for ICE.immunity', () => {
  const h = arena();
  const e = mob(h, 0);
  for (let i = 0; i < ICE.stacks * 3; i++) applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(lost(e), ICE.shatterDmg, 'one Éclat only');
  assert.equal(e.chill, 0);
  assert.equal(e.slow, 1);
  e.chillImmune = 0;
  applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(e.chill, 1);
});
test('Gel: the second boon of a slot adds SECOND_EFF of a stack', () => {
  const h = arena(['fire_atk', 'ice_atk']);
  const e = mob(h, 50);
  damageEnemy(h, e, 1, { slot: 'attack' });
  assert.equal(e.chill, SECOND_EFF);
});
test('Gel slows guardians by BOSS.chillSlow, the others by ICE.slow', () => {
  const h = arena();
  const e = mob(h, 0);
  const b = createBoss(0, 5000, 0, 1, 0);
  for (const t of [e, b]) applyElement(h, t, 'ice', 0, 0, 0);
  assert.equal(e.slow, 1 - ICE.slow);
  assert.equal(b.slow, 1 - BOSS.chillSlow);
});
test('the trigger coefficient scales Éclair, Gel, Brûlure and the reinforcement of a mark, not the mark itself', () => {
  const val = (id: string) => boonValue(owned(id).def, 1, 0);
  const hit = (boon: string, n = 1) => {
    const h = arena([boon]);
    const e = mob(h, 50);
    for (let i = 0; i < n; i++) damageEnemy(h, e, 1, { slot: 'attack', proc: 0.5 });
    return e;
  };
  assert.equal(lost(hit('light_atk')), 1 + val('light_atk') * 0.5);
  assert.equal(hit('ice_atk').chill, 0.5);
  assert.equal(hit('fire_atk').burnDps, val('fire_atk') * 0.5);
  assert.equal(hit('fire_atk', 50).burnDps, val('fire_atk') * BURN.maxStacks);
  assert.equal(hit('shadow_atk').doomDmg, val('shadow_atk'));
  assert.equal(hit('shadow_atk', 2).doomDmg, val('shadow_atk') * (1 + DOOM_STACK * 0.5));
});
test('Supraconduction: chain lightning hurts frozen enemies more and adds no Gel', () => {
  const h = arena(['ice_atk', 'light_spc', 'duo_ice_light']);
  const [frozen, plain] = [mob(h, 0), mob(h, 100)];
  applyElement(h, frozen, 'ice', 0, 0, 0);
  chainLightning(h, frozen, 100);
  assert.equal(lost(plain), 100);
  assert.equal(lost(frozen), 100 + h.player.passive('duo_ice_light'));
  assert.equal(frozen.chill, 1);
  assert.equal(plain.chill, 0);
});
test('Choc Thermique raises Brûlure and Éclat, nothing else', () => {
  const h = arena(['ice_atk', 'fire_spc', 'duo_fire_ice']);
  const k = 1 + h.player.passive('duo_fire_ice') / 100;
  const e = mob(h, 0);
  applyElement(h, e, 'fire', 10, 0, 0);
  applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(hitDamage(h, e, 100, { slot: null, raw: true, elem: 'lightning' }).dmg, 100);
  assert.equal(hitDamage(h, e, 100, { slot: null, raw: true, elem: 'fire', src: 'Combustion' }).dmg, 100);
  assert.equal(hitDamage(h, e, 100, { slot: 'cast' }).dmg, 100);
  assert.equal(hitDamage(h, e, 100, { slot: null, raw: true, elem: 'fire', thermal: true }).dmg, Math.round(100 * k));
  for (let i = 1; i < ICE.stacks; i++) applyElement(h, e, 'ice', 0, 0, 0);
  assert.equal(lost(e), Math.round(ICE.shatterDmg * k), 'the enemy that shatters counts as frozen');
});
test('Jugement reinforces a mark JUDGE_MAX times at most', () => {
  const h = arena(['light_atk', 'shadow_spc', 'duo_light_shadow']);
  const judge = h.player.passive('duo_light_shadow');
  const e = mob(h, 0);
  applyElement(h, e, 'shadow', 20, 0, 0);
  chainLightning(h, e, 1);
  assert.equal(e.doomDmg, 20 + judge);
  for (let i = 0; i < 50; i++) chainLightning(h, e, 1);
  assert.equal(e.doomDmg, 20 + judge * JUDGE_MAX);
});
/** The real projectiles of the game (arrows, axe) in an empty room, without a screen. */
function range(weapon: WeaponId, style: string, forge: string[], boons: string[]) {
  const h = arena(boons);
  const player = new Player(weapon, newMeta(), style);
  player.boons = h.player.boons;
  for (const f of forge) player.forge.add(f);
  player.recompute();
  player.stats.crit = 0;
  const g = Object.assign(Object.create(Game.prototype), h, { player, projs: [], hitboxes: [], bullets: [], room: { walls: [], obstacles: [], urns: [] } });
  g.killEnemy = () => { /* targets survive */ };
  const priv = player as unknown as { fireRapid(g: Game): void; fireAttack(a: object, g: Game): void };
  const hits: { proc: number; fresh: boolean }[] = [];
  g.damageEnemy = (e: Enemy, d: number, o: HitOpts) => { hits.push({ proc: o.proc ?? 1, fresh: !o.procOnce?.has(e) }); damageEnemy(g, e, d, o); };
  return {
    g, hits,
    rapid: () => priv.fireRapid(g),
    fire: (kind: string) => priv.fireAttack({ kind, ang: 0, combo: 0 }, g),
    fly: () => { for (let i = 0; i < 240; i++) g.updateProjectiles(1 / 120); },
  };
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} instead of ${b}`);
test('Arc du Zéphyr and Triple Tir: each arrow carries its trigger coefficient', () => {
  const t = range('bow', 'bow_rapid', ['bow_triple'], ['ice_atk']);
  const e = mob(t.g, 60);
  t.rapid();
  t.fly();
  assert.equal(t.hits.length, FORGE_VALUES.bowTripleCount);
  near(e.chill, PROC.rapid * (1 + PROC.tripleSide * (FORGE_VALUES.bowTripleCount - 1)));
});
test('Hache du Ressac: the way out and the way back each carry their coefficient, less with Haches Jumelles', () => {
  for (const [forge, k] of [[[], 1], [['axe_twin'], FORGE_VALUES.axeTwinMult]] as [string[], number][]) {
    const t = range('axe', 'axe_base', forge, ['ice_atk']);
    const e = mob(t.g, 150);
    t.fire('throw');
    t.fly();
    assert.equal(t.hits.length, 2);
    near(t.hits[0].proc, PROC.axeOut * k);
    near(t.hits[1].proc, PROC.axeBack * k);
    near(e.chill, (PROC.axeOut + PROC.axeBack) * k);
  }
});
test('Volée: the element procs once per enemy, whatever the number of arrows that land', () => {
  const t = range('bow', 'bow_base', [], ['ice_spc']);
  const e = mob(t.g, 40);
  t.fire('volley');
  t.fly();
  assert.ok(t.hits.length > 1 && t.hits.length <= BOW.volleyCount, `${t.hits.length} arrows`);
  assert.equal(t.hits.filter((x) => x.fresh).length, 1);
  assert.equal(e.chill, 1);
});
test('Combustion: a burning enemy that dies hurts the enemies around it', () => {
  const h = arena();
  h.player.stats.combustion = 30;
  const burning = mob(h, 0, 0, 1);
  const near = mob(h, COMBUSTION_RADIUS / 2);
  applyElement(h, burning, 'fire', 5, 0, 0);
  damageEnemy(h, burning, 5, { slot: null, raw: true });
  assert.equal(lost(near), 30);
  // not burning: no explosion
  const cold = mob(h, 0, 0, 1);
  const near2 = mob(h, 0, COMBUSTION_RADIUS / 2);
  damageEnemy(h, cold, 5, { slot: null, raw: true });
  assert.equal(lost(near2), 0);
});

console.log('Graphismes');
/** Just enough of a canvas to read back what is painted, one number per pixel (0 = nothing). */
interface FakeCanvas { width: number; height: number; px: Uint32Array }
(globalThis as { document?: unknown }).document = {
  createElement: () => {
    const c = {
      width: 0, height: 0, px: new Uint32Array(0),
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (im: { data: Uint8ClampedArray }) => { c.px = new Uint32Array(im.data.buffer); },
      }),
    };
    return c;
  },
};
const holes = (c: unknown) => (c as FakeCanvas).px.reduce((n, v) => n + (v === 0 ? 1 : 0), 0);
test('every region paints its floor, walls, pillars and doors without a hole, whatever the room', () => {
  for (const { theme } of BIOMES) {
    assert.equal(holes(massTile(theme)), 0, `${theme}: beyond the walls`);
    for (const open of [false, true]) paintDoor(theme, open, '#ff8040');
    for (let seed = 0; seed < 24; seed++) {
      assert.equal(holes(paintFloor(theme, 90, 70, seed * 977)), 0, `${theme}: floor, seed ${seed * 977}`);
      assert.equal(holes(paintWallFace(theme, 176, 18, seed * 977)), 0, `${theme}: wall, seed ${seed * 977}`);
      for (let d = 0; d < CAP; d++) for (let k = 0; k < 60; k++) assert.ok(capTone(theme, d, k, seed) > 0, `${theme}: top of the wall`);
      for (const [w, d] of [[14, 10], [16, 16], [15, 80], [65, 35], [25, 18]]) {
        const c = paintPillar(theme, w, d, seed * 977) as unknown as FakeCanvas;
        assert.equal(c.height, d + FACE_PX);
        // only the rounded corners may be empty
        for (let y = 0; y < c.height; y++) for (let x = 0; x < w; x++) {
          if (Math.min(x, w - 1 - x) + Math.min(y, c.height - 1 - y) > 5) assert.ok(c.px[y * w + x], `${theme}: pillar ${w}×${d}, seed ${seed * 977}, hole at ${x}, ${y}`);
        }
      }
    }
  }
});
test('every region has at least two props of its own, and every prop is drawn', () => {
  for (const { theme } of BIOMES) assert.ok(new Set(LOOKS[theme].props).size >= 2, theme);
  for (const id of PROP_IDS) assert.ok(holes(propImage(id)) < (propImage(id).width * propImage(id).height), id);
  const free = () => true;
  assert.deepEqual(placeProps('mine', 800, 700, 5, free), placeProps('mine', 800, 700, 5, free));
});
test('painting a room does not touch the random stream of the Défi du jour', () => {
  const after = (paint: boolean) => withRandom(seededRandom(7), () => {
    const room = new Room('combat', 4, 2);
    if (paint) { paintFloor('citadel', 60, 60, room.seed); paintPillar('citadel', 20, 20, room.seed); placeProps('citadel', room.w, room.h, room.seed, (x, y) => room.isFree(x, y, 18)); }
    return random();
  });
  assert.equal(after(true), after(false));
});
test('every creature, guardian and weapon style has its sprite', () => {
  for (const k of Object.keys(MOB_STATS) as (keyof typeof CREATURES)[]) {
    const c = CREATURES[k];
    for (const a of [c.idle, ...(c.run ? [c.run] : [])]) for (let f = 0; f < 4; f++) assert.ok(ATLAS[`${a}_f${f}`], `${k}: ${a}_f${f}`);
    assert.ok(Number.isInteger(c.scale ?? 3), `${k}: pixels of another size`);
  }
  assert.deepEqual([...DRAWN_GUARDIANS].sort((a, b) => a - b), BIOMES.map((_, i) => i));
  for (const s of STYLES) assert.ok(hasWeaponArt(s.id), s.id);
  for (const [id, a] of Object.entries(WEAPON_ART)) assert.ok(ATLAS[a.sprite], id);
  // two styles of the same weapon never look the same
  const looks = Object.values(WEAPON_ART).map((a) => `${a.sprite}|${a.tint}`);
  assert.equal(new Set(looks).size, looks.length);
});
test('every symbol the game shows is a well-formed pixel icon', () => {
  for (const ch of ICONS) {
    const rows = iconRows(ch)!;
    assert.equal(rows.length, 11, ch);
    for (const r of rows) assert.equal(r.length, 11, ch);
  }
  // the arrows name the keyboard's arrow keys: letters, not symbols
  const shown = new Set<string>();
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('icons.ts'));
  for (const f of files) {
    const code = readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    for (const m of code.matchAll(/[\u2190-\u21ff\u2300-\u27bf\u2900-\u2bff\u{1f300}-\u{1faff}∞≋ϟ๑¤]/gu)) shown.add(m[0]);
  }
  const missing = [...shown].filter((ch) => !'↑↓←→'.includes(ch) && !ICONS.includes(ch));
  assert.ok(shown.size > 30, 'no symbol found in the sources');
  assert.deepEqual(missing, []);
});

console.log('README');
test('the README names every weapon, style, region and guardian', () => {
  const flat = (s: string) => s.replace(/[’']/g, "'");
  const readme = flat(readFileSync('README.md', 'utf8'));
  const names = [
    ...Object.values(WEAPONS).map((w) => w.name),
    ...STYLES.map((s) => s.name),
    ...BIOMES.flatMap((b, i) => [b.name, createBoss(i, 0, 0, 1, b.circle).name]),
  ];
  const missing = names.filter((n) => !readme.includes(flat(n)));
  assert.deepEqual(missing, [], `missing from README.md: ${missing.join(', ')}`);
});

console.log('Sauvegarde');
test('a save without version is migrated and keeps its progress', () => {
  const old = { ash: 120, up: { might: 2 }, runs: 7, wins: 1, ach: ['win_sword', 3], history: [{ date: '2026-01-01' }, null] };
  const m = parseMeta(JSON.stringify(old));
  assert.equal(m.ash, 120);
  assert.equal(m.up.might, 2);
  assert.equal(m.runs, 7);
  assert.deepEqual(m.ach, ['win_sword']);
  assert.equal(m.history.length, 1);
  assert.equal(m.survivorBest, 0);
  assert.equal(migrateSave({}).v, SAVE_VERSION);
});
test('a corrupt or foreign save gives a fresh one', () => {
  for (const raw of [null, '', '{', '[]', '42', 'null', '{"ash":"beaucoup"}']) {
    const m = parseMeta(raw);
    assert.equal(m.ash, 0, String(raw));
    assert.deepEqual(m.up, {});
  }
});

console.log('Dialogues & historique');
const ctx: Omit<TalkCtx, 'met'> = { runs: 3, wins: 0, kills: 0, deaths: 0, heat: 0, daily: false, weapon: 'sword', gods: [], lastDeath: '', hpRatio: 1, gold: 100, biome: 0 };
test('a new save starts empty', () => {
  const m = loadMeta();
  assert.deepEqual(m.history, []);
  assert.deepEqual(m.talk, { counts: {}, seen: [] });
  assert.equal(m.survivorBest, 0);
});
test('the first meeting line comes first, then new lines, then repeats', () => {
  const m = loadMeta();
  const first = say(m, 'fire:offer', ctx);
  assert.match(first!, /étincelle/);
  assert.equal(recall(m, 'met:fire:offer'), 1);
  const n = lineCount('fire:offer');
  const said = new Set([first]);
  for (let i = 0; i < 40; i++) said.add(say(m, 'fire:offer', ctx));
  // generic lines only (no Ignis-specific conditions hold): every one of them got said
  assert.ok(said.size >= 4 && said.size <= n, `${said.size} lines`);
  for (let i = 0; i < 30; i++) assert.doesNotMatch(say(m, 'fire:offer', ctx)!, /étincelle/, 'the first-meeting line never repeats');
});
test('guardians remember being beaten', () => {
  const m = loadMeta();
  say(m, 'boss0:intro', ctx);
  remember(m, 'kill:boss0');
  const line = say(m, 'boss0:intro', { ...ctx, kills: recall(m, 'kill:boss0') });
  assert.match(line!, /renvoyée/);
});
test('every character has lines', () => {
  const keys: TalkKey[] = ['fire:offer', 'ice:offer', 'lightning:offer', 'wind:offer', 'shadow:offer', 'merchant:shop', 'pact:offer'];
  for (let b = 0; b < BIOMES.length; b++) for (const e of ['intro', 'defeat', 'victory']) keys.push(`boss${b}:${e}` as TalkKey);
  for (const k of keys) {
    assert.ok(lineCount(k) >= 2, k);
    assert.ok(say(loadMeta(), k, { ...ctx, lastDeath: 'Morthra' }), k);
  }
});

test('altar: one price per level, each level dearer than the last', () => {
  for (const u of META_UPGRADES) {
    const costs = Array.from({ length: u.max }, (_, l) => u.cost(l));
    for (let l = 1; l < costs.length; l++) assert.ok(costs[l] > costs[l - 1], `${u.id} level ${l + 1}`);
  }
});

console.log('Équilibrage');
test('every style stays near its base weapon, with each forge upgrade, with or without boons (npm run dps)', () => {
  const [lo, hi] = STYLE_DPS_RANGE;
  for (const boost of [NO_BOONS, TYPICAL_BOONS]) {
    const rows = dpsTable(GUARDIAN, boost);
    for (const r of rows) {
      const k = vsBase(r, rows);
      assert.ok(k >= lo && k <= hi, `${r.style.name}${r.forge ? ` + ${r.forge}` : ''} (bienfaits ×${boost.atk}/×${boost.spc}) : ×${k.toFixed(2)} de l’arme de base`);
    }
  }
});
test('every bought style is a trade-off: its description has a drawback', () => {
  for (const s of STYLES.filter((x) => x.cost > 0)) assert.match(s.desc, /, mais /, s.name);
});
test('Œil du Cyclone cannot be kept up by dashing on cooldown', () => {
  assert.ok(CYCLONE_WINDOW < PLAYER.dash.duration + PLAYER.dash.regen);
});
test('a curse that needs an Autel upgrade names a real one', () => {
  for (const c of CURSES.filter((x) => x.needsAltar)) assert.ok(META_UPGRADES.some((u) => u.id === c.needsAltar), c.id);
});
test('history trends: abandons left out, averages per boon and style', () => {
  const rec = (o: Partial<RunRecord>): RunRecord => ({
    date: '2026-01-01T00:00:00Z', win: false, weapon: 'sword', style: 'sword_base', heat: 0, daily: null, depth: 10, biome: 1,
    kills: 0, time: 100, ash: 0, boons: [], forge: [], bosses: [], dealt: [], totalDealt: 0, totalTaken: 0, ...o,
  });
  const b = (id: string) => ({ id, level: 1, rarity: 0 });
  const S = historyStats([
    rec({ win: true, depth: 30, boons: [b('fire_atk'), b('ice_p1')], dealt: [['Attaque', 600]], totalDealt: 1000 }),
    rec({ depth: 10, boons: [b('fire_atk')], style: 'sword_dancer', dealt: [['Attaque', 200], ['Brûlure', 100]], totalDealt: 400 }),
    rec({ depth: 2, cause: 'Abandon', boons: [b('ice_p1')], totalDealt: 9999 }),
  ]);
  assert.equal(S.runs, 2);
  assert.equal(S.depth, 20);
  assert.equal(S.totalDealt, 1400);
  assert.deepEqual(S.dealt, [['Attaque', 800], ['Brûlure', 100]]);
  assert.deepEqual(S.boons[0], { key: 'fire_atk', runs: 2, wins: 1, depth: 20 });
  assert.deepEqual(S.boons[1], { key: 'ice_p1', runs: 1, wins: 1, depth: 30 });
  assert.deepEqual(S.styles.map((g) => g.key).sort(), ['sword_base', 'sword_dancer']);
});

test('what a blast or a death leaves (pools, bubbles) deals its damage × the multiplier of its source', () => {
  /** What the test reaches inside the real game. */
  type Fight = Omit<Game, 'actAs' | 'updateTelegraphs'> & { actAs: (e: Enemy, fn: () => void) => void; updateTelegraphs: (dt: number) => void };
  const leaves = new Set<string>();
  for (const [where, mult] of [['combat', MOBS.roomDmg], ['boss', 1]] as const) BIOMES.forEach((B, biome) => {
    for (const { kind } of B.pool) withRandom(seededRandom(biome * 7 + 3), () => {
      if (kind === 'bomber' || kind === 'horn') return;
      const atks = MOB_ATK[(kind === 'pup' ? 'wolf' : kind) as keyof typeof MOB_ATK] as Record<string, MobAttack>;
      const allowed = Object.values(atks).map((a) => mobDmg(a, B.circle) * mult);
      const room = new Room(where, biome, 1);
      const player = new Player('sword', newMeta());
      const g = Object.create(Game.prototype) as Fight;
      Object.assign(g, {
        room, player, enemies: [], corpses: [], pickups: [], telegraphs: [], pools: [], bullets: [], lobs: [], fx: new Fx(), log: new RunLog(), state: 'play', time: 0, hitstopT: 0,
        shakeAmt: 0, shakeT: 0, dmgMult: 1, curBy: '', bulletSerial: 0, champion: null, training: null, meta: newMeta(),
        run: { kills: 0, surv: null, endless: false, endlessRooms: 0, depth: 1, circle: B.circle, biome, time: 0, curses: {} },
      });
      const e = createEnemy(kind, room.w / 2 + 90, room.h / 2, 1, B.circle);
      e.spawnT = 0;
      g.enemies.push(e);
      const seen = () => {
        for (const p of g.pools) leaves.add(kind);
        for (const x of [...g.pools, ...g.bullets]) assert.ok(allowed.some((d) => Math.abs(d - x.dmg) < 1e-6), `${e.name} (${where}): ${x.dmg} instead of one of ${allowed.join(', ')}`);
        g.pools = [];
        g.bullets = [];
      };
      const step = (dt: number) => {
        player.x = room.w / 2;
        player.y = room.h / 2;
        player.hp = player.maxHp;
        player.invuln = 1;
        if (e.alive) g.actAs(e, () => e.update(dt, g as unknown as Game));
        g.updateTelegraphs(dt);
        seen();
      };
      for (let t = 0; t < 15; t += 1 / 60) step(1 / 60);
      e.alive = false;
      g.killEnemy(e);
      seen();
      for (let t = 0; t < 2; t += 1 / 60) step(1 / 60);
    });
  });
  // every enemy with such an attack was seen leaving something
  for (const [kind, atks] of Object.entries(MOB_ATK)) if (['pool', 'frost', 'cloud'].some((k) => k in atks)) assert.ok(leaves.has(kind), `${kind} left nothing`);
});

console.log('Zones de danger');
const zoneOf = (o: Partial<Telegraph>): Telegraph => ({ kind: 'circle', x: 0, y: 0, r: 100, ang: 0, w: 0, t: 0, max: 1, color: '0,0,0', ...o });
test('a ring spares its middle, an eclipse spares its circles of light, a warning never hurts', () => {
  const ring = zoneOf({ kind: 'ring', inner: 100, r: 200 });
  assert.deepEqual([40, 150, 260].map((x) => zoneHits(ring, x, 0, 17)), [false, true, false]);
  const dark = zoneOf({ kind: 'dark', r: 1000, safe: [{ x: 300, y: 0, r: 80 }] });
  assert.deepEqual([0, 230, 300, 370, 500].map((x) => zoneHits(dark, x, 0, 17)), [true, false, false, false, true]);
  for (const kind of ['rays', 'path'] as const) assert.ok(!zoneHits(zoneOf({ kind, pts: [[-50, -50], [50, -50], [0, 50]] }), 0, 0, 17), kind);
});
test('a pillar casts a shadow in the gaze of Nyxar', () => {
  const pillar = { x: 200, y: -40, w: 80, h: 80 };
  assert.equal(castRay(0, 0, 0, 1000, [pillar]), 200);
  assert.equal(castRay(0, 0, Math.PI / 2, 1000, [pillar]), 1000);
  const seen = sight(0, 0, 0, 0.5, 1000, [pillar]);
  assert.ok(inPolygon(150, 0, seen), 'in front of the pillar');
  assert.ok(!inPolygon(400, 0, seen), 'behind it');
  assert.ok(inPolygon(400, 170, seen), 'beside it');
  assert.ok(!inPolygon(0, 300, seen), 'out of the cone');
});
test('the two halves of a room cover it once', () => {
  const [w, h] = [1500, 1100];
  const a = halfRoom(w, h, 700, 500, 0.7);
  const b = halfRoom(w, h, 700, 500, 0.7 + Math.PI);
  for (let x = 25; x < w; x += 50) for (let y = 25; y < h; y += 50) assert.ok(inPolygon(x, y, a) !== inPolygon(x, y, b), `${x},${y}`);
});

console.log('Gardiens');
type Attack = { id: string; w: number; p2?: boolean; run: () => Generator<number, void, number> };
/** What the tests reach inside a guardian. */
type Inner = { g: Game; co: Generator<number, void, number> | null; patterns: () => Attack[] };
/** A guardian in its room with a player who walks in circles: just enough of the game to run its attacks. */
function duel(biome: number, seed: number) {
  const room = new Room('boss', biome, 1);
  const player = new Player('sword', newMeta());
  const boss = createBoss(biome, room.w / 2, room.h / 2 - 60, 1, 0);
  boss.spawnT = 0;
  const made = { bullets: 0, zones: 0, spawned: 0, touches: 0 };
  const g = {
    room, player, enemies: [boss], fx: new Fx(), telegraphs: [] as Telegraph[], bullets: [] as Bullet[], pools: [] as { life: number }[], time: 0,
    shake() { /* no screen */ }, lob() { /* drawing only */ },
    damagePlayer() { made.touches++; },
    movePlayer() { /* the player follows their circle */ },
    spawnEnemy() { made.spawned++; },
    asNow: <T,>(fn: T) => fn,
    addTelegraph(t: Telegraph) { g.telegraphs.push(t); },
    rays(x: number, y: number, angs: number[], o: { len: number; delay: number }) { const t = zoneOf({ kind: 'rays', x, y, angs, r: o.len, max: o.delay }); g.telegraphs.push(t); return t; },
    zone(kind: Telegraph['kind'], x: number, y: number, r: number, o: Partial<Telegraph> & { delay: number; dmg: number; onBoom?: () => void }) {
      made.zones++;
      const t = zoneOf({ kind, x, y, r, ang: o.ang ?? 0, w: o.w ?? 0, max: Math.max(0.05, o.delay), follow: o.follow, inner: o.inner, pts: o.pts, safe: o.safe });
      t.onDone = () => { if (o.dmg > 0) zoneHits(t, player.x, player.y, player.r); o.onBoom?.(); };
      g.telegraphs.push(t);
      return t;
    },
    addPool(x: number, y: number, r: number, life: number) { const p = { x, y, r, life, max: life, dmg: 0, color: '' }; g.pools.push(p); return p; },
    addBullet(x: number, y: number, ang: number, speed: number, dmg: number, color: string, r = 7, o: BulletOpts = {}) {
      made.bullets++;
      const b = { x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r, dmg, color, dead: false, age: 0, ang, ...o, life: o.life ?? 5 } as Bullet;
      g.bullets.push(b);
      return b;
    },
  };
  const inner = boss as unknown as Inner;
  inner.g = g as unknown as Game;
  const rng = seededRandom(seed);
  const turn = rng() * 6;
  const step = (dt: number) => {
    g.time += dt;
    const a = turn + g.time * 0.9;
    player.x = room.w / 2 + Math.cos(a) * 300;
    player.y = room.h / 2 + Math.sin(a) * 220;
    player.vx = -Math.sin(a) * 270;
    player.vy = Math.cos(a) * 200;
    boss.think(dt, g as unknown as Game);
    if (boss.airborne <= 0) {
      for (const s of [...room.walls, ...room.obstacles]) if (resolveCircleRect(boss, s)) boss.hitWall = true;
      if (keepInRoom(boss, room.w, room.h)) boss.hitWall = true;
    }
    for (const t of g.telegraphs) { t.t += dt; if (t.follow) { t.x = t.follow.x; t.y = t.follow.y; } }
    const done = g.telegraphs.filter((t) => t.t >= t.max);
    g.telegraphs = g.telegraphs.filter((t) => t.t < t.max);
    for (const t of done) t.onDone?.();
    for (const b of g.bullets) {
      if (b.delay && b.delay > 0) { b.delay -= dt; continue; }
      b.age = (b.age ?? 0) + dt;
      b.step?.(b, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
    }
    g.bullets = g.bullets.filter((b) => b.life > 0 && !b.dead);
    for (const p of g.pools) p.life -= dt;
    g.pools = g.pools.filter((p) => p.life > 0);
  };
  const sane = (what: string) => {
    for (const v of [boss.x, boss.y, boss.face]) assert.ok(Number.isFinite(v), `${what}: guardian at ${boss.x}, ${boss.y}`);
    for (const b of g.bullets) assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy), `${what}: projectile`);
    for (const t of g.telegraphs) assert.ok(Number.isFinite(t.x + t.y + t.r + t.ang + t.max), `${what}: zone`);
  };
  return { boss, inner, g, room, player, made, step, sane };
}
test('each attack of each guardian is described in the wiki, under a name of its own', () => {
  const texts = guardianMoves();
  const names = new Map<string, string>();
  BIOMES.forEach((B, i) => {
    const moves = createBoss(i, 0, 0, 1, B.circle).moves;
    assert.deepEqual(Object.keys(texts[i]).sort(), moves.map((m) => m.id).sort(), B.bossName);
    assert.deepEqual(Object.keys(BOSS_AI.guardians[i].w).sort(), moves.map((m) => m.id).sort(), `${B.bossName}: weights`);
    assert.ok(moves.every((m) => m.w > 0), `${B.bossName}: an attack never comes out`);
    assert.ok(moves.some((m) => m.p2 && m.id !== 'summon'), `${B.bossName}: nothing new in phase 2`);
    for (const [id, [name]] of Object.entries(texts[i])) {
      if (id === 'summon') continue;
      assert.ok(!names.has(name), `« ${name} »: ${B.bossName} and ${names.get(name)}`);
      names.set(name, B.bossName);
    }
  });
});
test('every attack of every guardian does something, ends, and leaves him standing in the room', () => {
  BIOMES.forEach((B, i) => {
    for (const phase of [1, 2]) for (const { id, p2 } of createBoss(i, 0, 0, 1, 0).moves) for (const seed of [1, 2, 3]) {
      if (p2 && phase === 1) continue;
      const what = `${B.bossName}, ${id}, phase ${phase}`;
      withRandom(seededRandom(seed * 97 + i), () => {
        const d = duel(i, seed);
        d.boss.phase = phase;
        d.boss.hp = phase === 2 ? 1 : d.boss.maxHp;
        d.inner.co = d.inner.patterns().find((x) => x.id === id)!.run();
        let t = 0;
        for (; d.inner.co && t < 15; t += 1 / 60) { d.step(1 / 60); d.sane(what); }
        assert.ok(t < 10, `${what}: lasts ${t.toFixed(1)} s`);
        assert.ok(d.made.bullets + d.made.zones + d.made.spawned + d.made.touches > 0, `${what}: does nothing`);
        assert.ok(!d.boss.untargetable && d.boss.raise === 0, `${what}: pose not reset`);
        assert.ok(d.room.isFree(d.boss.x, d.boss.y, d.boss.r * 0.5), `${what}: ends inside a wall`);
        assert.ok(!d.g.telegraphs.some((z) => z.live), `${what}: a beam is left`);
      });
    }
  });
});
test('phase 2 can interrupt any attack: nothing is left behind, and he is not stuck', () => {
  BIOMES.forEach((B, i) => {
    for (const { id, p2 } of createBoss(i, 0, 0, 1, 0).moves) for (const at of [0.3, 0.9, 1.5, 2.2, 3]) {
      if (p2) continue;
      const what = `${B.bossName}, ${id} cut at ${at} s`;
      withRandom(seededRandom(i * 31 + at * 10), () => {
        const d = duel(i, 5);
        d.inner.co = d.inner.patterns().find((x) => x.id === id)!.run();
        for (let t = 0; t < at; t += 1 / 60) d.step(1 / 60);
        d.boss.hp = 1;
        d.step(1 / 60);
        assert.equal(d.boss.phase, 2, what);
        assert.ok(d.room.isFree(d.boss.x, d.boss.y, d.boss.r * 0.5), `${what}: inside a wall`);
        for (let t = 0; t < 0.5; t += 1 / 60) d.step(1 / 60);
        assert.ok(!d.g.telegraphs.some((z) => z.live), `${what}: a beam is left`);
        assert.ok(!d.g.bullets.some((b) => b.shape === 'icicle' && b.life > 0.3), `${what}: icicles are left`);
        for (let t = 0; t < 5; t += 1 / 60) { d.step(1 / 60); d.sane(what); }
      });
    }
  });
});
test('the eclipse of Lunelle always leaves a light within reach', () => {
  const E = BOSS_AI.guardians[8].eclipse;
  for (let seed = 0; seed < 120; seed++) withRandom(seededRandom(seed), () => {
    const d = duel(8, seed);
    d.boss.phase = 2;
    d.boss.hp = 1;
    d.inner.co = d.inner.patterns().find((x) => x.id === 'eclipse')!.run();
    d.step(1 / 60);
    const dark = d.g.telegraphs.find((z) => z.kind === 'dark')!;
    const walk = Math.min(...dark.safe!.map((s) => Math.hypot(s.x - d.player.x, s.y - d.player.y) - s.r)) / PLAYER.speed;
    assert.ok(walk < dark.max * 0.7, `${walk.toFixed(2)} s of walk for ${dark.max.toFixed(2)} s`);
    assert.equal(dark.safe!.length, E.lights[1]);
  });
});

console.log('Manette');
/** The input with a pretend gamepad: `frame` shows one displayed frame of this state. */
function pretendPad() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
  const axes = [0, 0, 0, 0];
  const G = globalThis as unknown as Record<string, unknown>;
  const before = G.window;
  G.window = { addEventListener() { /* no page */ } };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [{ connected: true, buttons, axes }], configurable: true });
  const inp = new Input({ addEventListener() { /* no page */ } } as unknown as HTMLElement);
  G.window = before;
  const frame = (menu: boolean, dt = 1 / 60) => {
    inp.endFrame();
    inp.pollGamepad(dt, menu);
    return [inp.padNav.x, inp.padNav.y];
  };
  return { inp, buttons, axes, frame };
}
test('a gamepad button counts once in a menu, and not at all if it was already held', () => {
  const { inp, buttons, frame } = pretendPad();
  buttons[1].pressed = true;
  frame(false);
  assert.ok(inp.padPressed(1), 'pressed in the game');
  frame(true);
  assert.ok(!inp.padPressed(1), 'still held when the menu opens: B must not close the shop it has just opened');
  buttons[1].pressed = false;
  frame(true);
  buttons[1].pressed = true;
  frame(true);
  assert.ok(inp.padPressed(1), 'pressed again');
});
test('the stick moves the focus once, then repeats while it is held', () => {
  const { axes, frame } = pretendPad();
  axes[0] = 1;
  frame(false);
  for (let i = 0; i < 120; i++) assert.deepEqual(frame(true), [0, 0], 'a stick held since the game does nothing');
  axes[0] = 0;
  frame(true);
  axes[1] = 0.9;
  assert.deepEqual(frame(true), [0, 1]);
  let moves = 0;
  for (let i = 0; i < 60; i++) moves += frame(true)[1];
  assert.ok(moves >= 3 && moves <= 6, `${moves} moves in one second`);
});

console.log('Wiki');
test('the wiki builds every page from the data, with no holes', () => {
  const pages = renderWiki();
  assert.equal(pages.length, 12);
  for (const pg of pages) {
    assert.ok(pg.html.length > 200, `${pg.id} is empty`);
    for (const bad of ['undefined', 'NaN', '[object Object]']) assert.ok(!pg.html.includes(bad), `${pg.id} contains "${bad}"`);
  }
  const all = pages.map((x) => x.html).join('');
  assert.ok(all.includes(BOSS.hp[4].toLocaleString('fr-FR')), 'last guardian HP');
  assert.ok(all.includes(`${ICE.shatterDmg} dégâts`), 'Éclat damage');
  for (const c of [PROC.rapid, PROC.tripleSide, PROC.axeOut, PROC.axeBack]) assert.ok(all.includes(`×${c.toLocaleString('fr-FR')}`), `trigger coefficient ${c}`);
  for (const c of CURSES) assert.ok(all.includes(c.name), c.name);
});

console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
if (failed) process.exit(1);
