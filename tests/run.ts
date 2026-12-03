// Unit tests: `npm test` (built with Vite in SSR mode, then run with Node).
// The game modules are pure data + logic at import time; only drawing touches the DOM.
import assert from 'node:assert/strict';
import { BOSS, CYCLONE_WINDOW, ICE, MOB_ATK, PLAYER, ROOMS, STYLE_DPS_RANGE, SURVIVOR } from '../src/balance';
import { ACHIEVEMENTS } from '../src/achievements';
import { BOONS, SLOT_MAX, boonValue, makeOffer, rarityChances, type OwnedBoon } from '../src/boons';
import { CURSES, HEAT_ASH, MAX_HEAT, cleanCurses, heat, heatAshMult } from '../src/curses';
import { BIOMES, CIRCLES, META_UPGRADES, WEAPONS, biomesOfCircle, type RunRecord, type WeaponId } from '../src/data';
import { createBoss } from '../src/boss';
import { createEnemy } from '../src/enemies';
import { GUARDIAN, NO_BOONS, TYPICAL_BOONS, dpsTable, vsBase } from '../src/dps';
import { historyStats } from '../src/runlog';
import { hashString, random, resolveCircleRect, seededRandom, withRandom } from '../src/math';
import { Room, keepInRoom } from '../src/room';
import { STYLES, styleById } from '../src/styles';
import { renderWiki } from '../src/wiki';
import { lineCount, recall, remember, say, type TalkCtx, type TalkKey } from '../src/dialogue';
import { loadMeta } from '../src/data';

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
  for (const c of CURSES) assert.ok(all.includes(c.name), c.name);
});

console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
if (failed) process.exit(1);
