import { audio } from './audio';
import { checkDerived, record, unlock, type AchievementDef } from './achievements';
import {
  BOONS, DOOM_CAP, DOOM_SPLASH, DOOM_SPLASH_R, DOOM_STACK, ELEMENTS, GODS, OFF_BALANCE_DMG, OFF_BALANCE_HEAVY, OFF_BALANCE_TIME,
  deName, makeOffer, makeUpgradeOffer, windImpact, type Element, type Offer, type OwnedBoon, type Slot,
} from './boons';
import { Boss, createBoss } from './boss';
import { BIOMES, COMBAT_ROOMS_PER_BIOME, FORGE, META_UPGRADES, WEAPONS, loadMeta, metaLvl, saveMeta, type EnemyKind, type MetaSave, type WeaponId } from './data';
import { DOOM_TIME, Enemy, createEnemy } from './enemies';
import { Fx } from './fx';
import { Input } from './input';
import { TAU, angleDiff, angleTo, chance, clamp, dist, distToSegment, lerp, pick, rand, randInt, resolveCircleRect, segmentHitsRect, shuffle, weightedPick } from './math';
import { Player, SLOT_CAP } from './player';
import { INK, glow, glowTexture, magicOrb, rgba, shade, softShadow } from './art';
import { sprites } from './sprites';
import { FACE, Room, WALL, drawRewardIcon, rewardColor, rewardName } from './room';
import type { Bullet, BulletOpts, Hitbox, Interactable, Lob, Pickup, PlayerProj, Pool, Reward, Telegraph } from './types';
import { UI, type ChoiceOption, type TrainingConfig } from './ui';

// ---- balance knobs
/** Every gold / ash gain is scaled by this. */
const RESOURCE_MULT = 0.8;
/** Chance of a health potion dropping from kills and urns, relative to the base rates. */
const HEAL_DROP_MULT = 0.8;
/** Enemies of ordinary rooms (not boss summons): extra HP and damage. */
const MOB_HP_MULT = 1.21;
const MOB_DMG_MULT = 1.18;
/** Gel stacks needed for an Éclat (was 5: it procced too often). */
const SHATTER_STACKS = 6;
/** Fountain of the antechamber, before each boss: share of max HP restored. */
const FOUNTAIN_HEAL = 0.35;

const TRAIN_KEY = 'cendrelame.training';
function loadTraining(): TrainingConfig {
  const def: TrainingConfig = { weapon: 'sword', boss: 0, boons: [], rarity: 0, level: 1, forge: [], altar: true, phase2: false };
  try {
    const raw = localStorage.getItem(TRAIN_KEY);
    if (!raw) return def;
    const c = { ...def, ...JSON.parse(raw) } as TrainingConfig;
    if (!(c.weapon in WEAPONS)) c.weapon = 'sword';
    c.boss = clamp(Math.floor(Number(c.boss) || 0), 0, BIOMES.length - 1);
    c.boons = (Array.isArray(c.boons) ? c.boons : []).filter((id) => BOONS.some((b) => b.id === id));
    c.forge = (Array.isArray(c.forge) ? c.forge : []).filter((id) => FORGE.some((f) => f.id === id && f.weapon === c.weapon));
    c.rarity = clamp(Math.floor(Number(c.rarity) || 0), 0, 3) as TrainingConfig['rarity'];
    c.level = clamp(Math.floor(Number(c.level) || 1), 1, 5);
    return c;
  } catch { return def; }
}
function saveTraining(c: TrainingConfig) {
  try { localStorage.setItem(TRAIN_KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

type GState = 'title' | 'play' | 'modal' | 'paused' | 'dead' | 'end';

interface RunState {
  biome: number;
  roomInBiome: number;
  depth: number;
  kills: number;
  time: number;
  ash: number;
  forgeTaken: boolean;
  shopSeen: boolean;
  weapon: WeaponId;
}

interface ShopItem { opt: ChoiceOption; buy: () => void; sold: boolean }

const VIEW_H = 800;
/** Duration of the full-screen effect when a Sursis (death defiance) is used. */
const REVIVE_FX_TIME = 2.4;
const rgbHex = (c: string) => '#' + c.split(',').slice(0, 3).map((v) => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0')).join('');

export class Game {
  ctx: CanvasRenderingContext2D;
  input: Input;
  ui = new UI();
  fx = new Fx();
  meta: MetaSave = loadMeta();
  state: GState = 'title';
  player!: Player;
  room: Room | null = null;
  enemies: Enemy[] = [];
  hitboxes: Hitbox[] = [];
  projs: PlayerProj[] = [];
  bullets: Bullet[] = [];
  telegraphs: Telegraph[] = [];
  pickups: Pickup[] = [];
  interactables: Interactable[] = [];
  pools: Pool[] = [];
  lobs: Lob[] = [];
  private motes: { x: number; y: number; vx: number; vy: number; life: number; max: number; s: number }[] = [];
  run!: RunState;
  time = 0;
  aimAngle = 0;
  cam = { x: 0, y: 0 };
  private shakeAmt = 0;
  private shakeT = 0;
  private hitstopT = 0;
  private hurtVig = 0;
  private dpr = 1;
  /** lowered automatically when frames take too long (weak GPUs, very high resolutions) */
  private renderScale = 1;
  private perfAcc = 0;
  private perfN = 0;
  private slowStreak = 0;
  private fps = 0;
  private showFps = false;
  private scale = 1;
  private vw = 1;
  private vh = 1;
  private roomReward: Reward | null = null;
  private cleared = false;
  private waves: { kind: EnemyKind; elite: boolean }[][] = [];
  private waveIdx = 0;
  private waveDelay = 0;
  private fade = 0;
  private fadeDir = 0;
  private pendingReward: Reward | null = null;
  private banner = { title: '', sub: '', t: 0, color: '#fff' };
  boss: Boss | null = null;
  private deathT = 0;
  private lastHitBy = '';
  /** damage multiplier for hazards created right now (bosses hit 15% harder) */
  private dmgMult = 1;
  private bulletSerial = 0;
  private shop: ShopItem[] = [];
  private victoryT = 0;
  /** training mode: the chosen set-up (null during a normal run) */
  private training: TrainingConfig | null = null;
  private trainCfg = loadTraining();
  private trainEndT = 0;
  /** fight duration frozen when the boss falls */
  private trainTime = 0;
  private hintT = 0;
  private prompt = '';
  private titleEmbers: { x: number; y: number; v: number; s: number }[] = [];
  /** text layer (HUD, damage numbers): never downscaled, so text stays sharp */
  private hud: HTMLCanvasElement;
  private hctx: CanvasRenderingContext2D;
  private hdpr = 1;
  /** Sursis (death defiance) just used: time left on its screen effect */
  private reviveT = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.hud = document.createElement('canvas');
    this.hud.id = 'hud';
    canvas.insertAdjacentElement('afterend', this.hud);
    this.hctx = this.hud.getContext('2d')!;
    this.input = new Input(canvas);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    for (let i = 0; i < 90; i++) this.titleEmbers.push({ x: Math.random(), y: Math.random(), v: rand(0.02, 0.08), s: rand(1, 3) });
    // saves from before achievements existed: unlock what they already earned
    this.grant(checkDerived(this.meta));
    this.goTitle();
  }

  /** Measures the frame rate; if it stays low during play, renders at a lower resolution. */
  private trackPerf(ms: number) {
    if (ms <= 0 || ms > 250) return; // tab switches, hitches
    this.perfAcc += ms;
    this.perfN++;
    if (this.perfN < 60) return;
    const avg = this.perfAcc / this.perfN;
    this.fps = 1000 / avg;
    this.perfAcc = 0;
    this.perfN = 0;
    if (this.state !== 'play' || this.ui.visible) { this.slowStreak = 0; return; }
    this.slowStreak = avg > 21 ? this.slowStreak + 1 : 0;
    // two slow seconds in a row: drop the resolution a notch (down to half)
    if (this.slowStreak >= 2 && this.renderScale > 0.55) {
      this.slowStreak = 0;
      this.renderScale = Math.max(0.5, this.renderScale - 0.15);
      this.resize();
    }
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5) * this.renderScale;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.canvas.width = Math.floor(this.vw * this.dpr);
    this.canvas.height = Math.floor(this.vh * this.dpr);
    // the text layer ignores the performance downscale and the 1.5 cap
    this.hdpr = Math.min(window.devicePixelRatio || 1, 2);
    this.hud.width = Math.floor(this.vw * this.hdpr);
    this.hud.height = Math.floor(this.vh * this.hdpr);
    this.scale = Math.min(this.vh / VIEW_H, this.vw / 1100);
  }

  // =====================================================================
  // Menus / flow
  // =====================================================================
  goTitle() {
    this.state = 'title';
    this.room = null;
    audio.intensity = 0;
    this.ui.title(this.meta, {
      play: () => { audio.ensure(); audio.play('select'); this.ui.weaponSelect((w) => this.startRun(w), () => this.goTitle()); },
      altar: () => { audio.ensure(); this.showAltar(); },
      controls: () => { audio.ensure(); this.ui.controls(() => this.goTitle()); },
      training: () => { audio.ensure(); audio.play('select'); this.showTraining(); },
      progress: () => { audio.ensure(); audio.play('select'); this.ui.progress(this.meta, () => this.goTitle()); },
      settings: () => { audio.ensure(); audio.play('select'); this.ui.settings(() => this.goTitle()); },
    });
  }

  /** Saves and announces newly unlocked achievements (also those that follow from them). */
  private grant(list: (AchievementDef | null)[]) {
    const got = list.filter((a): a is AchievementDef => !!a);
    if (got.length) got.push(...checkDerived(this.meta));
    if (!got.length) return;
    saveMeta(this.meta);
    got.forEach((a, i) => setTimeout(() => this.ui.toast(a), i * 700));
  }

  /** Records a boon / forge upgrade picked during an adventure (not in training). */
  private discover(id: string) {
    if (this.training || !record(this.meta, id)) return;
    saveMeta(this.meta);
    this.grant(checkDerived(this.meta));
  }

  // ---- training mode: any boss, any build, no rewards
  private showTraining() {
    this.state = 'title';
    this.room = null;
    this.training = null;
    audio.stopMusic();
    audio.intensity = 0;
    const cfg = this.trainCfg;
    this.ui.training(cfg, () => { saveTraining(cfg); this.startTraining(cfg); }, () => { saveTraining(cfg); this.goTitle(); });
  }

  private startTraining(cfg: TrainingConfig) {
    audio.ensure();
    this.ui.hide();
    this.training = { ...cfg, boons: [...cfg.boons], forge: [...cfg.forge] };
    // without the altar: a blank save, so no permanent bonus applies
    const meta: MetaSave = cfg.altar ? this.meta : { ...this.meta, up: {} };
    const p = new Player(cfg.weapon, meta);
    for (const id of cfg.forge) p.forge.add(id);
    for (const id of cfg.boons) {
      const def = BOONS.find((b) => b.id === id);
      if (def) p.addBoon({ def, level: cfg.level, rarity: cfg.rarity });
    }
    p.recompute();
    p.hp = p.maxHp;
    p.dashCharges = p.stats.dashMax;
    p.castAmmo = p.stats.castMax;
    p.gold = 0;
    this.player = p;
    this.run = { biome: cfg.boss, roomInBiome: 0, depth: 0, kills: 0, time: 0, ash: 0, forgeTaken: true, shopSeen: true, weapon: cfg.weapon };
    this.state = 'play';
    this.deathT = 0;
    this.lastHitBy = '';
    this.victoryT = 0;
    this.trainEndT = 0;
    this.hintT = 0;
    this.fade = 0;
    this.fadeDir = 0;
    audio.stopMusic();
    audio.startMusic(cfg.boss);
    this.enterRoom({ kind: 'boss' });
    if (cfg.phase2 && this.boss) this.boss.hp = this.boss.maxHp * 0.5 - 1;
  }

  private endTraining(win: boolean, cause?: string) {
    this.state = 'end';
    audio.intensity = 0;
    const b = this.boss;
    const cfg = this.training!;
    this.ui.trainingResult(win, {
      boss: BIOMES[cfg.boss].bossName,
      time: win ? this.trainTime : this.run.time,
      bossHp: b && !win ? Math.max(0, b.hp) / b.maxHp : 0,
      cause,
    }, () => this.startTraining(cfg), () => this.showTraining(), () => { this.training = null; audio.stopMusic(); this.goTitle(); });
  }

  private showAltar() {
    this.ui.altar(this.meta, (id) => {
      const u = META_UPGRADES.find((m) => m.id === id)!;
      const l = metaLvl(this.meta, id);
      const cost = u.cost(l);
      if (l < u.max && this.meta.ash >= cost) {
        this.meta.ash -= cost;
        this.meta.up[id] = l + 1;
        saveMeta(this.meta);
        audio.play('buy');
        this.grant(checkDerived(this.meta));
      } else audio.play('deny');
      this.showAltar();
    }, () => this.goTitle(), () => {
      this.meta.ash = 0;
      this.meta.up = {};
      saveMeta(this.meta);
      audio.play('deny');
      this.showAltar();
    });
  }

  startRun(weapon: WeaponId) {
    audio.ensure();
    this.ui.hide();
    this.training = null;
    this.trainEndT = 0;
    this.player = new Player(weapon, this.meta);
    this.run = { biome: 0, roomInBiome: 0, depth: 0, kills: 0, time: 0, ash: 0, forgeTaken: false, shopSeen: false, weapon };
    this.state = 'play';
    this.hintT = 14;
    audio.startMusic(0);
    this.enterRoom(null);
    this.showBanner(BIOMES[0].name, BIOMES[0].subtitle, '#e8d8b8');
  }

  private showBanner(title: string, sub: string, color: string) {
    this.banner = { title, sub, t: 3.4, color };
  }

  private openModal() { this.state = 'modal'; }
  private closeModal() { this.ui.hide(); if (this.state === 'modal') this.state = 'play'; }

  private openPause() {
    this.state = 'paused';
    const B = BIOMES[this.run.biome];
    const p = this.player;
    const s = p.stats;
    const pct = (v: number) => `${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%`;
    const stats: [string, string][] = [
      ['PV', `${Math.ceil(p.hp)} / ${p.maxHp}`],
      ['Dégâts', pct(s.dmg)],
      ['Attaque', pct(s.atkMult)],
      ['Attaque puissante', pct(s.spcMult)],
      ['Sort', pct(s.castMult)],
      ['Critique', `${Math.round(s.crit * 100)}%`],
      ['Vitesse', pct(s.speed)],
      ['Dégâts subis', pct(s.dmgTaken)],
      ['Ruées', `${s.dashMax}`],
      ['Sursis', `${p.deathDefiance}`],
    ];
    this.ui.pause({
      weapon: this.run.weapon,
      boons: p.boons,
      forge: [...p.forge].map((id) => FORGE.find((f) => f.id === id)).filter((x) => !!x).map((x) => ({ name: x!.name, desc: x!.desc })),
      stats,
      info: this.training ? `Entraînement — ${B.bossName} · aucune récompense` : `${B.name} — ${this.roomLabel()} · ¤ ${p.gold} · ✦ ${this.run.ash}`,
    }, () => {
      this.ui.hide();
      this.state = 'play';
    }, () => {
      this.ui.hide();
      if (this.training) { this.training = null; this.showTraining(); } else this.endRun(false, 'Abandon');
    }, this.training ? () => this.startTraining(this.training!) : undefined, () => this.ui.settings(() => this.openPause()));
  }

  private endRun(win: boolean, cause?: string) {
    this.state = 'end';
    const m = this.meta;
    m.runs++;
    if (win) {
      m.wins++;
      this.grant([unlock(m, `win_${this.run.weapon}`)]);
    }
    m.best = Math.max(m.best, this.run.depth);
    m.totalKills += this.run.kills;
    saveMeta(m);
    audio.intensity = 0;
    this.ui.endScreen(win, {
      depth: this.run.depth, kills: this.run.kills, time: this.run.time, ash: this.run.ash, biome: this.run.biome,
      weapon: this.run.weapon, boons: this.player.boons, cause,
    }, () => this.goTitle());
  }

  private roomLabel(): string {
    if (!this.room) return '';
    if (this.room.kind === 'boss') return 'Gardien';
    if (this.room.kind === 'rest') return 'Antichambre';
    return `Salle ${this.run.roomInBiome} / ${COMBAT_ROOMS_PER_BIOME}`;
  }

  // =====================================================================
  // Rooms
  // =====================================================================
  private enterRoom(reward: Reward | null) {
    this.enemies = [];
    this.hitboxes = [];
    this.projs = [];
    this.bullets = [];
    this.telegraphs = [];
    this.pickups = [];
    this.interactables = [];
    this.pools = [];
    this.lobs = [];
    this.motes = [];
    this.fx.clear();
    this.boss = null;
    this.shop = [];
    const run = this.run;
    if (reward?.kind === 'nextBiome') {
      run.biome++;
      run.roomInBiome = 0;
      run.forgeTaken = false;
      run.shopSeen = false;
      audio.stopMusic();
      audio.startMusic(run.biome);
      const B = BIOMES[run.biome];
      this.showBanner(B.name, B.subtitle, '#e8d8b8');
    }
    const kind = reward?.kind === 'shop' ? 'shop' : reward?.kind === 'rest' ? 'rest' : reward?.kind === 'boss' ? 'boss' : 'combat';
    if (kind === 'combat' || kind === 'shop') run.roomInBiome++;
    run.depth++;
    const room = new Room(kind, run.biome, run.roomInBiome);
    room.render();
    this.room = room;
    const p = this.player;
    p.x = room.entrance.x;
    p.y = room.entrance.y;
    p.vx = p.vy = 0;
    p.castAmmo = p.stats.castMax;
    p.atk = null;
    p.dashing = 0;
    this.cam.x = p.x;
    this.cam.y = p.y - 150;
    this.cleared = false;
    this.roomReward = null;
    this.waves = [];
    this.waveIdx = 0;
    this.waveDelay = 1.0;

    if (kind === 'combat') {
      if (!reward || reward.kind === 'nextBiome') this.roomReward = { kind: 'boon', god: pick(ELEMENTS) };
      else this.roomReward = reward;
      this.setupWaves();
    } else if (kind === 'shop') {
      run.shopSeen = true;
      this.interactables.push({ kind: 'merchant', x: room.w / 2, y: room.h * 0.42, r: 30, used: false });
      this.buildShop();
      this.cleared = true;
    } else if (kind === 'rest') {
      this.interactables.push({ kind: 'fountain', x: room.w * 0.33, y: room.h * 0.45, r: 42, used: false });
      this.interactables.push({ kind: 'merchant', x: room.w * 0.68, y: room.h * 0.42, r: 30, used: false });
      this.buildShop();
      this.cleared = true;
      this.showBanner('Antichambre', 'Reprenez votre souffle…', '#7ad7ff');
    } else if (kind === 'boss') {
      const hpScale = this.training && !this.training.altar ? 1 : 1 + metaLvl(this.meta, 'might') * 0.03;
      const b = createBoss(run.biome, room.w / 2, room.h * 0.36, hpScale);
      this.boss = b;
      this.enemies.push(b);
      audio.play('roar');
      audio.intensity = 2;
      const B = BIOMES[run.biome];
      this.showBanner(B.bossName, this.training ? 'Entraînement — aucune récompense' : B.bossTitle, '#ff6a5a');
    }
    this.genDoors();
    if (this.cleared) for (const d of room.doors) d.open = true;
    saveMeta(this.meta);
  }

  private setupWaves() {
    const run = this.run;
    const B = BIOMES[run.biome];
    const r = run.roomInBiome;
    const nWaves = run.biome === 0 && r <= 1 ? 1 : r >= 5 ? 3 : 2;
    const base = 3 + r * 0.9 + run.biome * 1.7;
    const eliteP = run.biome === 0 ? (r >= 4 ? 0.07 : 0) : 0.07 + run.biome * 0.035;
    const pool = B.pool.filter((p) => p.minDepth <= r);
    for (let w = 0; w < nWaves; w++) {
      let budget = base * rand(0.85, 1.15) + w * 0.6;
      const list: { kind: EnemyKind; elite: boolean }[] = [];
      while (budget > 0.5 && list.length < 12) {
        const def = weightedPick(pool.map((p) => ({ item: p, w: p.w })));
        const elite = chance(eliteP) && def.kind !== 'bomber';
        list.push({ kind: def.kind, elite });
        budget -= def.cost * (elite ? 2 : 1);
      }
      this.waves.push(list);
    }
  }

  private spawnWave(list: { kind: EnemyKind; elite: boolean }[]) {
    const room = this.room!;
    const p = this.player;
    const hpScale = this.mobHpScale();
    for (const s of list) {
      let x = room.w / 2;
      let y = room.h / 2;
      for (let i = 0; i < 50; i++) {
        const tx = rand(80, room.w - 80);
        const ty = rand(110, room.h - 110);
        const minD = ['archer', 'seraph', 'prism', 'siren', 'wisp', 'sentinel'].includes(s.kind) ? 340 : 280;
        if (dist(tx, ty, p.x, p.y) < minD) continue;
        if (!room.isFree(tx, ty, 30)) continue;
        if (this.enemies.some((e) => dist(e.x, e.y, tx, ty) < 60)) continue;
        x = tx;
        y = ty;
        break;
      }
      const e = createEnemy(s.kind, x, y, hpScale, this.run.biome);
      if (s.elite) e.makeElite();
      this.enemies.push(e);
    }
    audio.play('spawn');
  }

  private genDoors() {
    const room = this.room!;
    const run = this.run;
    const doors: Reward[] = [];
    if (room.kind === 'boss') {
      // added on victory
    } else if (room.kind === 'rest') {
      doors.push({ kind: 'boss' });
    } else if (run.roomInBiome >= COMBAT_ROOMS_PER_BIOME) {
      doors.push({ kind: 'rest' });
    } else {
      const n = weightedPick([{ item: 1, w: 12 }, { item: 2, w: 55 }, { item: 3, w: 33 }]);
      const gods = shuffle([...ELEMENTS]);
      const used = new Set<string>();
      for (let i = 0; i < n; i++) {
        const opts: { item: Reward['kind']; w: number }[] = [
          { item: 'boon', w: 50 },
          { item: 'maxhp', w: used.has('maxhp') ? 0 : 9 },
          { item: 'gold', w: used.has('gold') ? 0 : 11 },
          { item: 'ash', w: used.has('ash') ? 0 : 10 },
          { item: 'forge', w: !run.forgeTaken && !used.has('forge') && run.roomInBiome >= 2 ? 9 : 0 },
          { item: 'fruit', w: this.player.boons.some((b) => !b.def.unique) && !used.has('fruit') ? 8 : 0 },
          { item: 'shop', w: !run.shopSeen && !used.has('shop') && run.roomInBiome >= 2 && run.roomInBiome <= 4 ? 10 : 0 },
        ];
        const k = weightedPick(opts);
        used.add(k);
        if (k === 'boon') doors.push({ kind: 'boon', god: gods.pop() ?? 'fire' });
        else doors.push({ kind: k } as Reward);
      }
      if (n >= 2 && !doors.some((d) => d.kind === 'boon')) doors[0] = { kind: 'boon', god: gods.pop() ?? 'ice' };
    }
    room.doors = doors.map((r, i) => ({ x: (room.w * (i + 1)) / (doors.length + 1), reward: r, open: false }));
  }

  private roomClear() {
    this.cleared = true;
    const room = this.room!;
    audio.play('clear');
    this.bullets = [];
    this.telegraphs = [];
    for (const pl of this.pools) pl.life = Math.min(pl.life, 0.4);
    if (this.roomReward) {
      // the doors stay sealed until the reward is picked up
      const { x, y } = this.freeSpot(room.w / 2, room.h / 2, 30);
      this.pickups.push({ kind: 'reward', x, y, vx: 0, vy: 0, value: 0, t: 0, reward: this.roomReward, dead: false });
      this.fx.ring(x, y, 10, 90, rewardColor(this.roomReward), 0.6, 6);
    } else this.openDoors();
    this.fx.text(this.player.x, this.player.y - 70, 'Salle purifiée', '#e8d8b8', 22, 1.4);
    saveMeta(this.meta);
  }

  private openDoors() {
    const room = this.room!;
    if (room.doors.every((d) => d.open)) return;
    for (const d of room.doors) d.open = true;
    audio.play('door', 0.7);
  }

  /** True while the room is cleared but its reward still lies on the floor. */
  private rewardPending() {
    return this.pickups.some((k) => k.kind === 'reward' && !k.dead);
  }

  /** Nearest walkable spot around (x, y), spiralling outward. */
  private freeSpot(x: number, y: number, r: number) {
    const room = this.room!;
    if (room.isFree(x, y, r)) return { x, y };
    for (let d = 40; d < 600; d += 40) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const tx = clamp(x + Math.cos(a) * d, 80, room.w - 80);
        const ty = clamp(y + Math.sin(a) * d, 110, room.h - 110);
        if (room.isFree(tx, ty, r)) return { x: tx, y: ty };
      }
    }
    return { x: this.player.x, y: this.player.y };
  }

  private bossDefeated(b: Boss) {
    const room = this.room!;
    for (const e of this.enemies) if (e !== b && e.alive) { e.alive = false; this.fx.burst(e.x, e.y, 14, '#c080ff', 200, 3, 0.5); }
    this.bullets = [];
    this.telegraphs = [];
    this.lobs = [];
    for (const pl of this.pools) pl.life = Math.min(pl.life, 0.4);
    this.cleared = true;
    audio.play('roar', 0.6);
    audio.intensity = 0;
    this.shake(16, 1.0);
    this.hitstopT = 0.25;
    for (let i = 0; i < 6; i++) this.fx.ring(b.x, b.y, 10, 120 + i * 60, i % 2 ? '#ffffff' : '#ffcf6a', 0.6 + i * 0.15, 8);
    this.fx.burst(b.x, b.y, 120, '#ffcf6a', 700, 4, 1.2);
    if (this.training) {
      const t = this.run.time;
      this.trainTime = t;
      this.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, `Entraînement · ${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`, '#ffcf6a');
      this.trainEndT = 2.6;
      return;
    }
    this.player.heal(this.player.maxHp * 0.3, this);
    this.addAsh(b.ash, b.x, b.y - 80);
    this.grant([unlock(this.meta, `boss_${b.biome}`)]);
    this.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, b.biome >= BIOMES.length - 1 ? 'La surface vous attend…' : 'Le passage vers le cercle suivant s’ouvre.', '#ffcf6a');
    if (this.run.biome >= BIOMES.length - 1) {
      this.victoryT = 3.2;
    } else {
      room.doors = [{ x: room.w / 2, reward: { kind: 'nextBiome' }, open: true }];
      audio.play('door');
    }
  }

  // =====================================================================
  // Rewards
  // =====================================================================
  private greed() { return 1 + metaLvl(this.meta, 'greed') * 0.25; }

  /** Scales a resource gain by RESOURCE_MULT; random rounding keeps a single coin worth 0.8 on average. */
  private scaleGain(n: number) {
    return Math.floor(n * RESOURCE_MULT + Math.random());
  }

  addGold(n: number) {
    if (this.training) return 0;
    const v = this.scaleGain(n * this.greed());
    this.player.gold += v;
    return v;
  }

  addAsh(n: number, x?: number, y?: number) {
    if (this.training) return;
    const v = this.scaleGain(n);
    if (v <= 0) return;
    this.meta.ash += v;
    this.run.ash += v;
    if (x !== undefined && y !== undefined) this.fx.text(x, y, `+${v} ✦`, '#ff9a6a', 20, 1.2);
  }

  private claimReward(r: Reward) {
    const p = this.player;
    switch (r.kind) {
      case 'boon': this.offerBoon(r.god); break;
      case 'maxhp':
        p.baseMaxHp += 25;
        p.recompute(); // recompute already raises hp by the max-HP gain
        this.fx.text(p.x, p.y - 60, '+25 PV max', '#ff6a7a', 24, 1.4);
        audio.play('heal');
        break;
      case 'gold': {
        const v = this.addGold(randInt(45, 75) + this.run.depth * 2);
        this.fx.text(p.x, p.y - 60, `+${v} ¤`, '#ffcf3a', 24, 1.4);
        audio.play('coin');
        break;
      }
      case 'ash':
        this.addAsh(6 + this.run.depth, p.x, p.y - 60);
        audio.play('boon');
        break;
      case 'forge': this.offerForge(); break;
      case 'fruit': this.offerFruit(); break;
      default: break;
    }
  }

  offerBoon(god: Element, after?: () => void) {
    const offers = makeOffer(god, this.player.boons, metaLvl(this.meta, 'favor'));
    if (offers.length === 0) {
      const v = this.addGold(60);
      this.fx.text(this.player.x, this.player.y - 60, `${GODS[god].name} n'a plus rien à offrir : +${v} ¤`, '#ffcf3a', 18, 2);
      after?.();
      return;
    }
    audio.play('boon');
    this.openModal();
    this.showBoonChoice(offers, after);
  }

  private showBoonChoice(offers: Offer[], after?: () => void, title?: string) {
    this.ui.boonChoice(offers, this.player.boons, (o) => this.pickOffer(o, offers, after, title), title);
  }

  /** A third boon in a full slot asks which one to replace. */
  private pickOffer(o: Offer, offers: Offer[], after?: () => void, title?: string) {
    const existing: OwnedBoon[] = this.player.inSlot(o.def.slot);
    if (o.def.slot !== 'passive' && !o.upgrade && existing.length >= SLOT_CAP) {
      audio.play('deny', 0.6);
      this.ui.replacePrompt(o, existing, (i) => this.takeBoon(o, after, existing[i].def.id), () => this.showBoonChoice(offers, after, title));
      return;
    }
    this.takeBoon(o, after);
  }

  private takeBoon(o: Offer, after?: () => void, replaceId?: string) {
    const p = this.player;
    p.addBoon({ def: o.def, level: o.level, rarity: o.rarity }, replaceId);
    this.discover(o.def.id);
    const g = GODS[o.def.god];
    this.fx.burst(p.x, p.y, 40, g.color, 400, 3, 0.8);
    this.fx.ring(p.x, p.y, 10, 120, g.color, 0.6, 6);
    audio.play('heal');
    this.closeModal();
    after?.();
  }

  private offerFruit() {
    const offers = makeUpgradeOffer(this.player.boons);
    if (offers.length === 0) { this.addGold(50); return; }
    this.openModal();
    this.showBoonChoice(offers, undefined, 'Fruit d’Éther');
  }

  private offerForge() {
    const p = this.player;
    this.run.forgeTaken = true;
    const opts = shuffle(FORGE.filter((f) => f.weapon === p.weapon && !p.forge.has(f.id))).slice(0, 3);
    if (opts.length === 0) { this.addGold(80); return; }
    this.openModal();
    this.ui.choice('Marteau de la Forge', `Modifiez durablement votre ${WEAPONS[p.weapon].name}.`, '#c8d0e0',
      opts.map((f) => ({ name: f.name, desc: f.desc, color: '#c8d0e0', tag: 'Arme' })),
      (i) => {
        p.forge.add(opts[i].id);
        this.discover(opts[i].id);
        p.recompute();
        audio.play('buy');
        this.fx.burst(p.x, p.y, 30, '#e0e8ff', 300, 3, 0.6);
        this.closeModal();
      });
  }

  private buildShop() {
    const p = this.player;
    const gods = shuffle([...ELEMENTS]);
    const items: ShopItem[] = [];
    const heal: ShopItem = {
      opt: { name: 'Potion de Sang', desc: 'Restaure <b>35%</b> de vos PV.', color: '#ff5a6a', tag: 'Soin', price: 30 },
      buy: () => { p.heal(p.maxHp * 0.35, this); audio.play('heal'); }, sold: false,
    };
    items.push(heal);
    const extras: ShopItem[] = [];
    for (let i = 0; i < 2; i++) {
      const god = gods[i];
      extras.push({
        opt: { name: `Bienfait ${deName(GODS[god].name)}`, desc: `Choisissez parmi 3 bienfaits ${deName(GODS[god].name)}, ${GODS[god].title}.`, color: GODS[god].color, tag: 'Bienfait', price: 110 },
        buy: () => this.offerBoon(god, () => this.reopenShop()), sold: false,
      });
    }
    extras.push({
      opt: { name: 'Cœur de Titan', desc: '<b>+25</b> PV max.', color: '#ff4a5a', tag: 'Vitalité', price: 75 },
      buy: () => { p.baseMaxHp += 25; p.recompute(); audio.play('heal'); }, sold: false,
    });
    if (p.boons.some((b) => !b.def.unique)) {
      extras.push({
        opt: { name: 'Fruit d’Éther', desc: 'Renforcez un de vos bienfaits d’un niveau.', color: '#9cff5a', tag: 'Amélioration', price: 95 },
        buy: () => {
          const offers = makeUpgradeOffer(p.boons);
          if (offers.length) { this.openModal(); this.showBoonChoice(offers, () => this.reopenShop(), 'Fruit d’Éther'); }
        }, sold: false,
      });
    }
    items.push(...shuffle(extras).slice(0, 3));
    this.shop = items;
  }

  private reopenShop() {
    this.openModal();
    this.showShop();
  }

  private showShop() {
    this.ui.shop(this.player.gold, this.shop.map((s) => ({ ...s.opt, disabled: s.sold })), (i) => {
      const it = this.shop[i];
      if (!it || it.sold) { audio.play('deny'); return; }
      if (this.player.gold < (it.opt.price ?? 0)) { audio.play('deny'); return; }
      this.player.gold -= it.opt.price ?? 0;
      it.sold = true;
      audio.play('buy');
      const isModalChoice = it.opt.tag === 'Bienfait' || it.opt.tag === 'Amélioration';
      if (isModalChoice) { it.buy(); return; }
      it.buy();
      this.showShop();
    }, () => this.closeModal());
  }

  // =====================================================================
  // Spawning helpers used by entities
  // =====================================================================
  addHitbox(h: Hitbox) { this.hitboxes.push(h); }

  addBullet(x: number, y: number, ang: number, speed: number, dmg: number, color: string, r = 7, o: BulletOpts = {}) {
    const m = this.dmgMult;
    this.bullets.push({
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r, dmg: dmg * m, life: o.life ?? 6, color, dead: false,
      turn: o.turn, delay: o.delay, launch: o.launch, lead: o.lead, ang, shape: o.shape, age: 0,
      // half of all enemy bullets are reinforced and shrug off melee swings
      hard: o.hard ?? (this.bulletSerial++ % 2 === 1),
      burst: o.burst ? { ...o.burst, dmg: o.burst.dmg * m } : undefined,
    });
  }

  /** A bursting bullet scatters into smaller ones. */
  private burstBullet(b: Bullet) {
    const s = b.burst!;
    b.burst = undefined;
    const dir = Math.atan2(b.vy, b.vx);
    const m = this.dmgMult;
    this.dmgMult = 1; // already scaled
    for (let i = 0; i < s.n; i++) {
      const a = s.fan !== undefined ? dir + (s.n === 1 ? 0 : (i / (s.n - 1) - 0.5) * s.fan) : (i / s.n) * TAU + rand(0, 0.2);
      this.addBullet(b.x - Math.cos(dir) * 4, b.y - Math.sin(dir) * 4, a, s.speed, s.dmg, s.color, s.r, { life: 3, shape: s.fan !== undefined ? 'shard' : 'orb' });
    }
    this.dmgMult = m;
    this.fx.ring(b.x, b.y, 4, b.r * 3, s.color, 0.25, 4);
    this.fx.burst(b.x, b.y, 10, s.color, 200, 3, 0.35);
    audio.play('pop', 0.4);
  }

  /**
   * Telegraphed area attack: shows the warning for `delay` seconds, then hits the player if
   * still inside. dmg <= 0 makes it a pure warning (the caller handles the attack itself).
   */
  zone(kind: Telegraph['kind'], x: number, y: number, r: number, o: {
    ang?: number; w?: number; delay: number; dmg: number; color?: string;
    follow?: Telegraph['follow']; by?: string; onBoom?: () => void;
  }): Telegraph {
    const t: Telegraph = { kind, x, y, r, ang: o.ang ?? 0, w: o.w ?? 0, t: 0, max: Math.max(0.05, o.delay), color: o.color ?? '255,70,50', follow: o.follow };
    const dmg = o.dmg * this.dmgMult;
    t.onDone = () => {
      if (dmg > 0) {
        const hex = rgbHex(t.color);
        const p = this.player;
        let hit = false;
        if (p.alive) {
          const d = dist(t.x, t.y, p.x, p.y);
          if (kind === 'circle' || kind === 'ring') hit = d < t.r + p.r * 0.5;
          else if (kind === 'line') hit = distToSegment(p.x, p.y, t.x, t.y, t.x + Math.cos(t.ang) * t.r, t.y + Math.sin(t.ang) * t.r) < t.w + p.r * 0.6;
          else hit = d < t.r + p.r * 0.4 && (d < p.r + 10 || Math.abs(angleDiff(t.ang, angleTo(t.x, t.y, p.x, p.y))) < t.w + Math.asin(Math.min(1, p.r / Math.max(d, 1))) * 0.6);
        }
        if (kind === 'circle' || kind === 'ring') {
          this.fx.ring(t.x, t.y, t.r * 0.3, t.r, hex, 0.35, 6);
          this.fx.flash(t.x, t.y, t.r * 1.15, rgba(hex, 0.55), 0.22);
          this.fx.burst(t.x, t.y, Math.min(26, 8 + t.r / 8), hex, t.r * 3, 3, 0.4);
        } else if (kind === 'line') {
          this.fx.beam(t.x, t.y, t.ang, t.r, t.w, hex, 0.3);
        } else {
          this.fx.slash(t.x, t.y, t.ang, t.r, t.w, rgba(hex, 0.7), 0.2, 0.2);
        }
        if (hit) this.damagePlayer(dmg, t.x, t.y, o.by);
      }
      o.onBoom?.();
    };
    this.telegraphs.push(t);
    return t;
  }

  /** Lingering hazard on the floor. */
  addPool(x: number, y: number, r: number, life: number, dmg: number, color: string, name?: string) {
    this.pools.push({ x, y, r, life, max: life, dmg: dmg * this.dmgMult, color, name });
  }

  /** Visual arcing projectile (the damage is a separate zone). h = 0 → straight fall (meteor). */
  lob(x0: number, y0: number, x1: number, y1: number, dur: number, color: string, h: number, size: number) {
    this.lobs.push({ x0, y0, x1, y1, t: 0, dur, h, color, size });
  }

  /** Spawns an enemy mid-fight (summons, splits). */
  spawnEnemy(kind: EnemyKind, x: number, y: number, minion = false): Enemy {
    const room = this.room!;
    if (!room.isFree(x, y, 22)) {
      let ok = false;
      for (let i = 0; i < 20 && !ok; i++) {
        const a = rand(0, TAU);
        const d = rand(30, 140);
        const tx = clamp(x + Math.cos(a) * d, 60, room.w - 60);
        const ty = clamp(y + Math.sin(a) * d, 80, room.h - 60);
        if (room.isFree(tx, ty, 22)) { x = tx; y = ty; ok = true; }
      }
      if (!ok) { x = room.w / 2; y = room.h / 2; }
    }
    const e = createEnemy(kind, x, y, this.mobHpScale(), this.run.biome);
    if (minion) { e.minion = true; e.ash = 0; e.gold = 0; }
    this.enemies.push(e);
    return e;
  }

  /** Room enemies: +10% base HP, then a gentle per-room growth; outside boss fights, MOB_HP_MULT on top. */
  private mobHpScale() {
    const roomMul = this.room?.kind === 'boss' ? 1 : MOB_HP_MULT;
    return 1.1 * roomMul * (1 + Math.max(0, this.run.depth - 1) * 0.04);
  }

  /**
   * Melee swings and heavy projectiles cut through enemy bullets, except reinforced (red-ringed)
   * ones and bullets fired less than 0.35 s ago: point-blank spam no longer erases a pattern
   * at its source.
   */
  private deflect(test: (b: Bullet) => boolean) {
    for (const b of this.bullets) {
      if (b.dead || b.hard || (b.delay ?? 0) > 0 || (b.age ?? 0) < 0.35 || !test(b)) continue;
      b.dead = true;
      this.fx.burst(b.x, b.y, 7, '#fff2c0', 260, 2, 0.25);
      this.fx.flash(b.x, b.y, 26, 'rgba(255,240,200,0.8)', 0.12);
      audio.play('armor', 0.35);
    }
  }

  addTelegraph(t: Telegraph) { this.telegraphs.push(t); }

  private castColor() {
    const se = this.player.slotElements('cast')[0];
    return se ? GODS[se.el].color : '#ff4a8a';
  }

  throwCast(x: number, y: number, ang: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    this.projs.push({ kind: 'cast', x: x + c * 20, y: y - 6 + s * 20, vx: c * 950, vy: s * 950, r: 10, dmg: 40, slot: 'cast', pierce: 0, life: 0.5, knock: 220, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: this.castColor() });
    audio.play('shoot');
    audio.play('arrow', 0.6);
  }

  shootArrow(x: number, y: number, ang: number, dmg: number, slot: Slot, pierce: number, perfect: boolean, speed: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const pr = this.player.forge.has('bow_pierce') ? Infinity : pierce;
    this.projs.push({ kind: 'arrow', x: x + c * 16, y: y - 8 + s * 16, vx: c * speed, vy: s * speed, r: 9, dmg, slot, pierce: pr, life: 1.1, knock: 90, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: perfect ? '#ffffff' : '#d6b4ff', perfect });
  }

  shootWave(x: number, y: number, ang: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    this.projs.push({ kind: 'wave', x: x + c * 40, y: y + s * 40, vx: c * 900, vy: s * 900, r: 34, dmg: 30, slot: 'attack', pierce: Infinity, life: 0.45, knock: 160, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: '#ffb070' });
  }

  dashBlast(x: number, y: number, el: Element, value: number) {
    const col = GODS[el].color;
    const R = 135;
    this.fx.ring(x, y, 10, R, col, 0.35, 6);
    this.fx.flash(x, y, R, col + '88', 0.2);
    this.fx.burst(x, y, 18, col, 350, 3, 0.45);
    audio.play(el === 'fire' ? 'burn' : el === 'ice' ? 'freeze' : el === 'lightning' ? 'zap' : el === 'wind' ? 'wind' : 'doom', 0.7);
    for (const e of this.enemies) {
      if (!this.targetable(e) || dist(x, y, e.x, e.y) > R + e.r) continue;
      const a = angleTo(x, y, e.x, e.y);
      if (el === 'lightning') this.fx.bolt(x, y - 10, e.x, e.y - 10, col, 3, 0.2);
      if (el !== 'shadow') this.damageEnemy(e, value, { slot: null, elem: el, knock: el === 'wind' ? 650 : 80, kx: Math.cos(a), ky: Math.sin(a) });
      if (!e.alive) continue;
      if (el === 'fire') this.applyElement(e, 'fire', value * 0.5, Math.cos(a), Math.sin(a));
      else if (el === 'ice') this.applyElement(e, 'ice', 0, 0, 0);
      else if (el === 'wind') this.windHit(e, value);
      else if (el === 'shadow') this.applyElement(e, 'shadow', value, 0, 0);
    }
  }

  explodeBomber(e: Enemy) {
    if (!e.alive) return;
    e.alive = false;
    const R = 100;
    this.fx.flash(e.x, e.y, R * 1.3, 'rgba(255,160,60,0.9)', 0.3);
    this.fx.ring(e.x, e.y, 10, R, '#ffb050', 0.35, 8);
    this.fx.burst(e.x, e.y, 30, '#ffa040', 400, 4, 0.6);
    this.fx.burst(e.x, e.y, 10, 'rgba(80,60,50,0.8)', 150, 10, 0.8, 'smoke', false);
    audio.play('explode');
    this.shake(7, 0.2);
    const p = this.player;
    if (dist(e.x, e.y, p.x, p.y) < R + p.r * 0.5) this.damagePlayer(16 + e.tier * 4, e.x, e.y, e.name);
    for (const o of this.enemies) if (o !== e && this.targetable(o) && dist(e.x, e.y, o.x, o.y) < R + o.r) this.damageEnemy(o, 30, { slot: null, raw: true, color: '#ffb050' });
  }

  // =====================================================================
  // Queries
  // =====================================================================
  targetable(e: Enemy): boolean {
    if (!e.active) return false;
    if (e.untargetable) return false;
    return true;
  }

  nearestEnemy(x: number, y: number, maxD: number, exclude?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bd = maxD;
    for (const e of this.enemies) {
      if (!this.targetable(e) || exclude?.has(e)) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  lineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const o of this.room!.obstacles) if (segmentHitsRect(x1, y1, x2, y2, o)) return false;
    return true;
  }

  shake(amt: number, t: number) {
    this.shakeAmt = Math.max(this.shakeAmt, amt);
    this.shakeT = Math.max(this.shakeT, t);
  }

  // =====================================================================
  // Damage
  // =====================================================================
  damageEnemy(e: Enemy, base: number, o: { slot: Slot | null; raw?: boolean; elem?: Element; procOnce?: Set<Enemy>; knock?: number; kx?: number; ky?: number; color?: string; small?: boolean; noFlash?: boolean; heavy?: boolean; noProc?: boolean; fromX?: number; fromY?: number }) {
    if (!this.targetable(e)) return;
    const s = this.player.stats;
    let dmg = base;
    let crit = false;
    let blocked = false;
    // elemental damage (boon procs) is reduced by the target's resistance
    if (o.elem) dmg *= 1 - e.resistTo(o.elem);
    if (e.offBalance > 0) dmg *= 1 + OFF_BALANCE_DMG;
    if (!o.raw) {
      const bf = e.blockFactor(o.fromX ?? this.player.x, o.fromY ?? this.player.y);
      if (bf < 1) { dmg *= bf; blocked = true; }
      dmg *= s.dmg;
      if (o.slot === 'attack') dmg *= s.atkMult;
      else if (o.slot === 'special') dmg *= s.spcMult;
      else if (o.slot === 'cast') dmg *= s.castMult;
      if (e.burnT > 0 && s.ferveur > 0) dmg *= 1 + s.ferveur * (1 - e.resistTo('fire'));
      // the % bonus of Glacies / Zéphyra slot boons is elemental too: shrink it by the resistance
      if (o.slot && o.slot !== 'dash' && o.slot !== 'passive') {
        for (const se of this.player.slotElements(o.slot)) {
          if (se.el !== 'ice' && se.el !== 'wind') continue;
          const res = e.resistTo(se.el);
          if (res > 0) dmg *= (1 + (se.value / 100) * (1 - res)) / (1 + se.value / 100);
        }
      }
      if (Math.random() < s.crit) { dmg *= 2.5; crit = true; }
    }
    dmg = Math.max(1, Math.round(dmg));
    let toHp = dmg;
    if (e.armor > 0) {
      const absorb = Math.min(e.armor, dmg);
      e.armor -= absorb;
      toHp -= absorb;
      if (e.armor <= 0) {
        this.fx.text(e.x, e.y - e.r * 2 - 20, 'Armure brisée !', '#e0e0f0', 16, 1);
        this.fx.burst(e.x, e.y - e.r, 20, '#d0d0e0', 300, 3, 0.5, 'shard');
        audio.play('armor');
      }
    }
    e.hp -= toHp;
    if (!o.noFlash) e.flash = 0.1;
    if (blocked) {
      this.fx.text(e.x, e.y - e.r * 2 - 22, 'Bloqué', '#c8d0e0', 15, 0.6);
      this.fx.burst(e.x + (o.kx ?? 0) * -e.r, e.y - e.r * 0.6 + (o.ky ?? 0) * -e.r, 10, '#e8f0ff', 280, 2, 0.25);
      audio.play('armor', 0.7);
    }
    const col = crit ? '#ffe14a' : o.color ?? (e.armor > 0 ? '#d0d0e0' : '#ffffff');
    this.fx.text(e.x, e.y - e.r * 2 - 4, crit ? `${dmg}!` : `${dmg}`, col, o.small ? 14 : crit ? 26 : 18, o.small ? 0.6 : 0.8);
    if (o.knock && (o.kx || o.ky)) {
      const k = o.knock * (1 - e.heavy) * (blocked ? 0.3 : 1);
      e.kvx += (o.kx ?? 0) * k;
      e.kvy += (o.ky ?? 0) * k;
    }
    if (!o.small) {
      this.fx.burst(e.x, e.y - e.r * 0.6, crit ? 14 : 7, crit ? '#ffe14a' : '#ffd0b0', 260, 2.5, 0.3);
      if (!blocked) audio.play(crit ? 'crit' : e.armor > 0 ? 'armor' : 'hit', 0.8);
      if (o.heavy) { this.hitstopT = Math.max(this.hitstopT, 0.055); this.shake(4, 0.1); }
    }
    // element from the slot boon
    if (o.slot && o.slot !== 'dash' && o.slot !== 'passive' && e.alive && !blocked) {
      const proc = !o.noProc && !o.procOnce?.has(e);
      if (proc) {
        o.procOnce?.add(e);
        for (const se of this.player.slotElements(o.slot)) this.applyElement(e, se.el, se.value, o.kx ?? 0, o.ky ?? 0);
      } else if (e.doomT > 0) {
        // multi-hit attacks proc once, but every hit still feeds a Fatalité mark
        for (const se of this.player.slotElements(o.slot)) if (se.el === 'shadow') this.applyElement(e, 'shadow', se.value, 0, 0);
      }
    }
    if (e.hp <= 0 && e.alive) this.killEnemy(e);
  }

  applyElement(e: Enemy, el: Element, power: number, kx: number, ky: number) {
    if (!e.alive) return;
    switch (el) {
      case 'fire':
        e.burnDps = Math.min(e.burnDps + power, Math.max(power * 3, e.burnDps));
        e.burnT = 3;
        break;
      case 'ice':
        e.chill = Math.min(SHATTER_STACKS, e.chill + 1);
        e.chillT = 3;
        if (e.chill >= SHATTER_STACKS) this.shatter(e);
        break;
      case 'lightning':
        this.chainLightning(e, power);
        break;
      case 'wind':
        if (kx || ky) { e.kvx += kx * 380 * (1 - e.heavy); e.kvy += ky * 380 * (1 - e.heavy); }
        this.windHit(e, power);
        break;
      case 'shadow':
        if (e.doomT <= 0) {
          e.doomT = DOOM_TIME;
          e.doomDmg = power;
          e.doomCap = power * DOOM_CAP;
        } else {
          // hits on a marked enemy feed the explosion (the timer is not reset)
          e.doomCap = Math.max(e.doomCap, power * DOOM_CAP);
          e.doomDmg = Math.min(e.doomCap, e.doomDmg + power * DOOM_STACK);
        }
        break;
    }
  }

  /** Rafale: opens the impact window; heavy enemies are knocked off balance instead. */
  private windHit(e: Enemy, power: number) {
    const prev = e.windSlam > 0 ? e.windSlamDmg : 0;
    e.windSlam = 0.5;
    e.windSlamDmg = Math.max(prev, windImpact(power));
    if (e.heavy >= OFF_BALANCE_HEAVY) {
      if (e.offBalance <= 0) {
        this.fx.text(e.x, e.y - e.r * 2 - 26, 'Déséquilibre !', '#8dffb0', 16, 0.9);
        this.fx.ring(e.x, e.y, 6, e.r * 2, '#8dffb0', 0.3, 4);
      }
      e.offBalance = OFF_BALANCE_TIME;
    }
  }

  /** A flung enemy (Rafale) slams into a wall or another enemy. */
  private windSlamHit(e: Enemy, x: number, y: number, other?: Enemy) {
    const dmg = e.windSlamDmg;
    e.windSlam = 0;
    this.fx.burst(x, y, 16, '#8dffb0', 300, 3, 0.4);
    this.fx.text(e.x, e.y - e.r * 2 - 20, 'Impact !', '#8dffb0', 16, 0.8);
    audio.play('slam', 0.5);
    this.damageEnemy(e, dmg, { slot: null, raw: true, elem: 'wind', color: '#8dffb0' });
    if (other) {
      this.damageEnemy(other, dmg, { slot: null, raw: true, elem: 'wind', color: '#8dffb0' });
      // pass part of the momentum on: bowling
      const sp = Math.hypot(e.kvx, e.kvy);
      if (sp > 1) {
        const k = 0.6 * (1 - other.heavy);
        other.kvx += e.kvx * k;
        other.kvy += e.kvy * k;
        e.kvx *= 0.4;
        e.kvy *= 0.4;
        // the struck enemy can carry on into a third one, for less
        if (other.alive && other.windSlam <= 0) { other.windSlam = 0.35; other.windSlamDmg = dmg * 0.6; }
      }
    }
  }

  private shatter(e: Enemy) {
    e.chill = 0;
    e.chillT = 0;
    const R = 120;
    const dmg = 30 + this.player.stats.shatterBonus;
    this.fx.burst(e.x, e.y - e.r, 30, '#bff2ff', 380, 4, 0.6, 'shard');
    this.fx.ring(e.x, e.y, 10, R, '#9fe9ff', 0.35, 6);
    this.fx.text(e.x, e.y - e.r * 2 - 24, 'Éclat !', '#9fe9ff', 18, 0.9);
    audio.play('shatter');
    for (const o of this.enemies) if (this.targetable(o) && dist(e.x, e.y, o.x, o.y) < R + o.r) this.damageEnemy(o, dmg, { slot: null, raw: true, elem: 'ice', color: '#9fe9ff' });
  }

  private chainLightning(first: Enemy, dmg: number) {
    const hit = new Set<Enemy>();
    let cur: Enemy | null = first;
    let px = first.x;
    let py = first.y - 300;
    audio.play('zap', 0.7);
    for (let i = 0; i < 3 && cur; i++) {
      hit.add(cur);
      this.fx.bolt(px, py, cur.x, cur.y - cur.r * 0.6, '#ffe14a', i === 0 ? 3 : 2.5, 0.2);
      this.fx.flash(cur.x, cur.y - cur.r * 0.6, 50, 'rgba(255,240,120,0.7)');
      const target: Enemy = cur;
      px = target.x;
      py = target.y - target.r * 0.6;
      this.damageEnemy(target, dmg, { slot: null, raw: true, elem: 'lightning', color: '#ffe14a', small: false, noFlash: false });
      cur = this.nearestEnemy(px, py, 280, hit);
    }
  }

  /** Fatalité explodes: full damage on the marked enemy (if still alive), a splash around it. */
  detonateDoom(e: Enemy) {
    const dmg = e.doomDmg * this.player.stats.doomMult;
    e.doomDmg = 0;
    e.doomT = 0;
    e.doomCap = 0;
    this.fx.flash(e.x, e.y - e.r, 90, 'rgba(180,100,255,0.9)', 0.3);
    this.fx.ring(e.x, e.y - e.r, 5, DOOM_SPLASH_R, '#c07bff', 0.35, 6);
    this.fx.burst(e.x, e.y - e.r, 20, '#b56cff', 300, 3, 0.5);
    audio.play('doom', 0.8);
    if (e.alive) this.damageEnemy(e, dmg, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff' });
    for (const o of this.enemies) {
      if (o === e || !o.alive || !this.targetable(o) || dist(e.x, e.y, o.x, o.y) > DOOM_SPLASH_R + o.r) continue;
      this.damageEnemy(o, dmg * DOOM_SPLASH, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff', small: true });
    }
  }

  private killEnemy(e: Enemy) {
    e.alive = false;
    // a mark is never wasted: it goes off on the corpse
    if (e.doomDmg > 0) this.detonateDoom(e);
    this.run.kills++;
    const p = this.player;
    this.fx.burst(e.x, e.y - e.r * 0.5, 22, e.isBoss ? '#ffcf6a' : '#ff8a6a', 320, 3, 0.6);
    this.fx.burst(e.x, e.y, 8, 'rgba(60,40,70,0.8)', 120, 10, 0.8, 'smoke', false);
    audio.play('kill', 0.8);
    if (e.ash > 0 && !e.isBoss) {
      const a = Math.floor(e.ash * 0.5 + Math.random());
      if (a > 0) this.addAsh(a);
    }
    if (p.stats.healOnKill > 0) p.heal(p.stats.healOnKill, this);
    if (this.training) { e.onDeath(this); if (e instanceof Boss) this.bossDefeated(e); return; }
    const coins = e.gold + (chance(0.4) ? randInt(1, 2) : 0);
    for (let i = 0; i < coins; i++) {
      const a = rand(0, TAU);
      this.pickups.push({ kind: 'gold', x: e.x, y: e.y, vx: Math.cos(a) * rand(80, 220), vy: Math.sin(a) * rand(80, 220), value: randInt(1, 3), t: 0, dead: false });
    }
    if (chance((e.minion ? 0.015 : 0.045) * HEAL_DROP_MULT)) this.pickups.push({ kind: 'heal', x: e.x, y: e.y, vx: 0, vy: 0, value: 10, t: 0, dead: false });
    e.onDeath(this);
    if (e instanceof Boss) this.bossDefeated(e);
  }

  damagePlayer(dmg: number, sx: number, sy: number, by?: string) {
    const p = this.player;
    if (this.state !== 'play' || !p.alive || p.invuln > 0 || p.dashing > 0) return;
    if (by) this.lastHitBy = by;
    const d = Math.max(1, Math.round(dmg * this.dmgMult * p.stats.dmgTaken));
    p.hp -= d;
    p.invuln = 0.75;
    p.hurtFlash = 0.15;
    this.hurtVig = 1;
    const a = angleTo(sx, sy, p.x, p.y);
    p.lungeDir = { x: Math.cos(a) * 0.6, y: Math.sin(a) * 0.6 };
    p.lunge = 0.08;
    this.fx.text(p.x, p.y - 50, `-${d}`, '#ff4040', 22, 0.9);
    this.fx.burst(p.x, p.y - 10, 16, '#ff3030', 300, 3, 0.5);
    this.shake(9, 0.25);
    this.hitstopT = Math.max(this.hitstopT, 0.08);
    audio.play('hurt');
    if (p.hp <= 0) {
      if (p.deathDefiance > 0) {
        p.deathDefiance--;
        p.hp = Math.round(p.maxHp * 0.5);
        p.invuln = 2.2;
        const left = p.deathDefiance;
        this.showBanner('Sursis !', left > 0 ? `Vous vous relevez — encore ${left} sursis` : 'Vous vous relevez — c’était votre dernier sursis', '#ffe080');
        this.reviveT = REVIVE_FX_TIME;
        this.hitstopT = Math.max(this.hitstopT, 0.35);
        this.shake(16, 0.6);
        this.fx.ring(p.x, p.y, 10, 260, '#ffe080', 0.8, 10);
        this.fx.ring(p.x, p.y, 10, 420, '#ffffff', 1.1, 6);
        this.fx.burst(p.x, p.y, 90, '#ffe080', 600, 3, 1.2);
        audio.play('revive');
        for (const e of this.enemies) {
          if (!this.targetable(e)) continue;
          const ea = angleTo(p.x, p.y, e.x, e.y);
          if (dist(p.x, p.y, e.x, e.y) < 300) { e.kvx += Math.cos(ea) * 600 * (1 - e.heavy); e.kvy += Math.sin(ea) * 600 * (1 - e.heavy); }
        }
        this.bullets = [];
      } else {
        p.hp = 0;
        p.alive = false;
        this.state = 'dead';
        this.deathT = 0;
        audio.play('death');
        audio.intensity = 0;
        this.fx.burst(p.x, p.y, 60, '#ff3030', 400, 4, 1.2);
      }
    }
  }

  // =====================================================================
  // Main loop
  // =====================================================================
  frame(dt: number, rawMs = dt * 1000) {
    const inp = this.input;
    inp.pollGamepad();
    this.trackPerf(rawMs);
    if (inp.keyPressed('F3')) this.showFps = !this.showFps;
    if (inp.keyPressed('KeyM')) {
      const m = audio.toggleMute();
      if (this.state === 'play') this.fx.text(this.player.x, this.player.y - 60, m ? 'Son coupé' : 'Son activé', '#fff', 16);
    }
    const uiWasVisible = this.ui.visible;
    if (uiWasVisible) this.menuInput();
    switch (this.state) {
      case 'play':
        if (uiWasVisible) break; // the key that closed a menu must not also act in-game
        if (inp.pressed('pause')) { this.openPause(); break; }
        this.update(dt);
        break;
      case 'dead':
        this.deathT += dt;
        this.time += dt * 0.3;
        this.fx.update(dt * 0.3);
        this.updateCamera(dt);
        if (this.deathT > 2 && !this.ui.visible) {
          if (this.training) this.endTraining(false, this.lastHitBy || undefined);
          else this.endRun(false, this.lastHitBy || undefined);
        }
        break;
      case 'title':
        this.time += dt;
        break;
      default:
        break;
    }
    this.draw();
    inp.endFrame();
  }

  private menuInput() {
    const inp = this.input;
    if (inp.keyPressed('ArrowLeft') || this.padEdge(14)) this.ui.navigate(-1, 0);
    if (inp.keyPressed('ArrowUp') || this.padEdge(12)) this.ui.navigate(0, -1);
    if (inp.keyPressed('ArrowRight') || this.padEdge(15)) this.ui.navigate(1, 0);
    if (inp.keyPressed('ArrowDown') || this.padEdge(13)) this.ui.navigate(0, 1);
    if (inp.keyPressed('Enter') || inp.keyPressed('Space') || this.padEdge(0)) { this.ui.activate(); return; }
    if (inp.keyPressed('Escape') || inp.keyPressed('Tab') || this.padEdge(1)) { this.ui.back(); return; }
    for (let i = 0; i < 4; i++) if (inp.keyPressed('Digit' + (i + 1)) || inp.keyPressed('Numpad' + (i + 1))) { this.ui.pickIndex(i); return; }
  }

  private padPrev: boolean[] = [];
  private padEdge(i: number): boolean {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((p) => p && p.connected);
    const now = !!pad?.buttons[i]?.pressed;
    const was = !!this.padPrev[i];
    this.padPrev[i] = now;
    return now && !was;
  }

  private computeAim() {
    const p = this.player;
    const inp = this.input;
    if (inp.usingPad) {
      const ax = inp.padAim.x;
      const ay = inp.padAim.y;
      if (Math.hypot(ax, ay) > 0.3) this.aimAngle = Math.atan2(ay, ax);
      else if (Math.hypot(inp.padMove.x, inp.padMove.y) > 0.3) this.aimAngle = Math.atan2(inp.padMove.y, inp.padMove.x);
      // light aim assist
      const t = this.nearestEnemy(p.x, p.y, 420);
      if (t) {
        const ta = angleTo(p.x, p.y, t.x, t.y);
        if (Math.abs(angleDiff(this.aimAngle, ta)) < 0.35) this.aimAngle = ta;
      }
    } else {
      const w = this.screenToWorld(inp.mouseX, inp.mouseY);
      this.aimAngle = Math.atan2(w.y - (p.y - 8), w.x - p.x);
    }
  }

  screenToWorld(sx: number, sy: number) {
    return { x: this.cam.x + (sx - this.vw / 2) / this.scale, y: this.cam.y + (sy - this.vh / 2) / this.scale };
  }

  private update(dt: number) {
    const room = this.room!;
    const p = this.player;
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.shakeT <= 0) this.shakeAmt = 0;
    this.hurtVig = Math.max(0, this.hurtVig - dt * 2);
    this.banner.t = Math.max(0, this.banner.t - dt);
    this.reviveT = Math.max(0, this.reviveT - dt);
    this.hintT = Math.max(0, this.hintT - dt);

    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      return;
    }

    // room transition fade
    if (this.fadeDir !== 0) {
      this.fade += this.fadeDir * dt * 3.2;
      if (this.fadeDir > 0 && this.fade >= 1) {
        this.fade = 1;
        this.fadeDir = -1;
        this.enterRoom(this.pendingReward);
      } else if (this.fadeDir < 0 && this.fade <= 0) {
        this.fade = 0;
        this.fadeDir = 0;
      }
      if (this.fadeDir > 0) { this.fx.update(dt); return; }
    }

    this.time += dt;
    this.run.time += dt;

    if (this.victoryT > 0) {
      this.victoryT -= dt;
      if (this.victoryT <= 0) { this.endRun(true); return; }
    }
    if (this.trainEndT > 0) {
      this.trainEndT -= dt;
      if (this.trainEndT <= 0) { this.endTraining(true); return; }
    }

    this.computeAim();
    p.update(dt, this);
    this.collideCircle(p, true);

    // waves
    if (!this.cleared && room.kind === 'combat') {
      const alive = this.enemies.filter((e) => e.alive).length;
      if (this.waveIdx < this.waves.length) {
        if (alive <= (this.waveIdx === 0 ? 0 : 1)) {
          this.waveDelay -= dt;
          if (this.waveDelay <= 0) {
            this.spawnWave(this.waves[this.waveIdx++]);
            this.waveDelay = 0.8;
          }
        }
      } else if (alive === 0) this.roomClear();
    }

    // enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.dmgMult = e.isBoss ? 1.75 : room.kind === 'boss' ? 1 : MOB_DMG_MULT;
      e.update(dt, this);
      if (e.alive && e.spawnT <= 0 && !(e instanceof Boss && e.airborne > 0)) this.collideEnemy(e);
      this.dmgMult = 1;
    }
    this.separate();
    this.enemies = this.enemies.filter((e) => e.alive);

    this.updateHitboxes(dt);
    this.updateProjectiles(dt);
    this.updateBullets(dt);
    this.updateTelegraphs(dt);
    this.updatePools(dt);
    this.updateLobs(dt);
    this.updateMotes(dt);
    this.updateTraps(dt);
    this.updatePickups(dt);
    this.updateInteract();

    // doors
    if (this.cleared && this.fadeDir === 0 && this.victoryT <= 0) {
      for (const d of room.doors) {
        if (Math.abs(p.x - d.x) >= 52) continue;
        if (d.open && p.y < p.r + 16) {
          this.pendingReward = d.reward;
          this.fadeDir = 1;
          audio.play('door');
          break;
        }
        if (!d.open && p.y < 140 && this.rewardPending()) this.prompt = 'Récupérez la récompense de la salle pour ouvrir les portes';
      }
    }

    this.updateCamera(dt);
    this.fx.update(dt);
    if (room.kind === 'boss') audio.intensity = this.cleared ? 0 : 2;
    else audio.intensity = !this.cleared && this.enemies.length > 0 ? 1 : 0;
  }

  private updateCamera(dt: number) {
    const room = this.room;
    if (!room) return;
    const p = this.player;
    let tx = p.x;
    let ty = p.y - 20;
    if (this.state === 'play') {
      if (this.input.usingPad) { tx += Math.cos(this.aimAngle) * 60; ty += Math.sin(this.aimAngle) * 60; }
      else {
        const w = this.screenToWorld(this.input.mouseX, this.input.mouseY);
        tx += clamp((w.x - p.x) * 0.2, -110, 110);
        ty += clamp((w.y - p.y) * 0.2, -90, 90);
      }
    }
    const k = 1 - Math.exp(-7 * dt);
    this.cam.x = lerp(this.cam.x, tx, k);
    this.cam.y = lerp(this.cam.y, ty, k);
    const hw = this.vw / 2 / this.scale;
    const hh = this.vh / 2 / this.scale;
    const minX = -WALL * 0.6;
    const maxX = room.w + WALL * 0.6;
    const minY = -WALL - 40;
    const maxY = room.h + WALL * 0.5;
    this.cam.x = maxX - minX < hw * 2 ? room.w / 2 : clamp(this.cam.x, minX + hw, maxX - hw);
    this.cam.y = maxY - minY < hh * 2 ? (minY + maxY) / 2 : clamp(this.cam.y, minY + hh, maxY - hh);
  }

  // ---------------------------------------------------------------------
  private collideCircle(c: { x: number; y: number; r: number }, isPlayer: boolean) {
    const room = this.room!;
    for (const s of room.walls) resolveCircleRect(c, s);
    for (const s of room.obstacles) resolveCircleRect(c, s);
    for (const u of room.urns) if (u.alive) this.pushCircle(c, u.x, u.y, u.r);
    for (const it of this.interactables) this.pushCircle(c, it.x, it.y, it.r);
    this.keepInside(c);
    void isPlayer;
  }

  /**
   * Clamps a circle to the room's floor. The four wall rects meet at the corners:
   * a deep enough step into a corner (a diagonal dash on a lag spike, dt 0.05)
   * gets pushed out of one wall into the other, then out the back of it.
   * Returns the inward normal when it had to clamp.
   */
  private keepInside(c: { x: number; y: number; r: number }): { x: number; y: number } | null {
    const room = this.room!;
    const x = clamp(c.x, c.r, room.w - c.r);
    const y = clamp(c.y, c.r, room.h - c.r);
    if (x === c.x && y === c.y) return null;
    const nx = Math.sign(x - c.x);
    const ny = Math.sign(y - c.y);
    const l = Math.hypot(nx, ny);
    c.x = x;
    c.y = y;
    return { x: nx / l, y: ny / l };
  }

  private pushCircle(c: { x: number; y: number; r: number }, ox: number, oy: number, or: number) {
    const dx = c.x - ox;
    const dy = c.y - oy;
    const d = Math.hypot(dx, dy);
    const min = c.r + or;
    if (d < min && d > 0.001) {
      c.x = ox + (dx / d) * min;
      c.y = oy + (dy / d) * min;
    }
  }

  private collideEnemy(e: Enemy) {
    const room = this.room!;
    let hit = false;
    let nx = 0;
    let ny = 0;
    for (const s of room.walls) { const n = resolveCircleRect(e, s); if (n) { hit = true; nx = n.x; ny = n.y; } }
    for (const s of room.obstacles) { const n = resolveCircleRect(e, s); if (n) { hit = true; nx = n.x; ny = n.y; } }
    for (const u of room.urns) if (u.alive) this.pushCircle(e, u.x, u.y, u.r);
    for (const it of this.interactables) this.pushCircle(e, it.x, it.y, it.r);
    const inside = this.keepInside(e);
    if (inside) { hit = true; nx = inside.x; ny = inside.y; }
    if (hit) {
      e.hitWall = true;
      const sp = Math.hypot(e.kvx, e.kvy);
      if (e.windSlam > 0 && sp > 180) this.windSlamHit(e, e.x - nx * e.r, e.y - ny * e.r);
      // cancel the velocity component going into the wall
      const dot = e.kvx * nx + e.kvy * ny;
      if (dot < 0) { e.kvx -= dot * nx; e.kvy -= dot * ny; }
    }
  }

  private separate() {
    const es = this.enemies;
    const p = this.player;
    for (let i = 0; i < es.length; i++) {
      const a = es[i];
      if (!a.alive || a.spawnT > 0) continue;
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j];
        if (!b.alive || b.spawnT > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d < min && d > 0.01) {
          // Rafale: a flung enemy bowls into the other one
          for (const [m, o] of [[a, b], [b, a]] as const) {
            if (m.windSlam > 0 && m.alive && o.alive && Math.hypot(m.kvx, m.kvy) > 180 && this.targetable(o)) {
              this.windSlamHit(m, (a.x + b.x) / 2, (a.y + b.y) / 2, o);
              break;
            }
          }
          const push = (min - d) / 2;
          const wa = a.heavy >= 1 ? 0 : b.heavy >= 1 ? 2 : 1;
          const wb = b.heavy >= 1 ? 0 : a.heavy >= 1 ? 2 : 1;
          a.x -= (dx / d) * push * wa;
          a.y -= (dy / d) * push * wa;
          b.x += (dx / d) * push * wb;
          b.y += (dy / d) * push * wb;
        }
      }
      // with player
      if (p.dashing > 0) continue;
      if (a instanceof Boss && (a.airborne > 0 || a.hidden > 0.5)) continue;
      const dx = p.x - a.x;
      const dy = p.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = a.r + p.r - 4;
      if (d < min && d > 0.01) {
        const push = min - d;
        const pw = a.isBoss || a.heavy >= 0.9 ? 1 : 0.5;
        p.x += (dx / d) * push * pw;
        p.y += (dy / d) * push * pw;
        if (pw < 1) { a.x -= (dx / d) * push * 0.5; a.y -= (dy / d) * push * 0.5; }
      }
    }
    this.collideCircle(p, true);
  }

  private hitTest(hb: Hitbox, x: number, y: number, r: number): boolean {
    const dx = x - hb.x;
    const dy = y - hb.y;
    switch (hb.shape) {
      case 'circle': return dx * dx + dy * dy < (hb.r + r) ** 2;
      case 'arc': {
        const d = Math.hypot(dx, dy);
        if (d > hb.r + r) return false;
        if (d < r + 22) return true;
        return Math.abs(angleDiff(hb.ang, Math.atan2(dy, dx))) <= hb.half + Math.asin(Math.min(1, r / d));
      }
      case 'rect': {
        const c = Math.cos(hb.ang);
        const s = Math.sin(hb.ang);
        const lx = dx * c + dy * s;
        const ly = -dx * s + dy * c;
        return lx > -r && lx < hb.r + r && Math.abs(ly) < hb.half + r;
      }
    }
  }

  private updateHitboxes(dt: number) {
    for (const hb of this.hitboxes) {
      for (const e of this.enemies) {
        if (!this.targetable(e) || hb.hit.has(e)) continue;
        if (!this.hitTest(hb, e.x, e.y - e.r * 0.4, e.r)) continue;
        hb.hit.add(e);
        let kx: number;
        let ky: number;
        if (hb.shape === 'rect') { kx = Math.cos(hb.ang); ky = Math.sin(hb.ang); }
        else { const a = angleTo(hb.x, hb.y, e.x, e.y); kx = Math.cos(a); ky = Math.sin(a); }
        this.damageEnemy(e, hb.dmg, { slot: hb.slot, knock: hb.knock, kx, ky, heavy: hb.heavy, noProc: hb.noProc, procOnce: hb.procOnce, fromX: this.player.x, fromY: this.player.y });
      }
      this.deflect((b) => this.hitTest(hb, b.x, b.y, b.r));
      for (const u of this.room!.urns) if (u.alive && this.hitTest(hb, u.x, u.y, u.r)) this.breakUrn(u);
      hb.life -= dt;
    }
    this.hitboxes = this.hitboxes.filter((h) => h.life > 0);
  }

  private breakUrn(u: { x: number; y: number; alive: boolean }) {
    u.alive = false;
    audio.play('break', 0.7);
    this.fx.burst(u.x, u.y - 8, 14, ({ crypt: '#8a7060', forge: '#8a7060', abyss: '#4a8078', frost: '#b8d0e0', citadel: '#c8a070' } as const)[BIOMES[this.run.biome].theme], 220, 4, 0.5, 'shard', false);
    if (this.training) return;
    if (chance(0.35)) {
      const n = randInt(2, 4);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        this.pickups.push({ kind: 'gold', x: u.x, y: u.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, value: 1, t: 0, dead: false });
      }
    } else if (chance(0.06 * HEAL_DROP_MULT)) this.pickups.push({ kind: 'heal', x: u.x, y: u.y, vx: 0, vy: 0, value: 10, t: 0, dead: false });
  }

  private updateProjectiles(dt: number) {
    const room = this.room!;
    for (const pr of this.projs) {
      if (pr.dead) continue;
      const px = pr.x;
      const py = pr.y;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.travelled += Math.hypot(pr.vx, pr.vy) * dt;
      pr.life -= dt;
      if (pr.kind === 'arrow' && Math.random() < 0.5) this.fx.particle({ x: pr.x, y: pr.y, color: pr.color, size: 1.5, life: 0.2 });
      if (pr.kind === 'cast' && Math.random() < 0.8) this.fx.particle({ x: pr.x + rand(-6, 6), y: pr.y + rand(-6, 6), vx: rand(-40, 40), vy: rand(-40, 40), color: pr.color, size: rand(1.5, 3), life: 0.35, kind: 'ember' });
      // walls
      {
        let blocked = false;
        for (const s of room.walls) if (this.circleInRect(pr.x, pr.y, pr.r * 0.4, s)) blocked = true;
        if (pr.kind !== 'wave') for (const s of room.obstacles) if (this.circleInRect(pr.x, pr.y, pr.r * 0.4, s)) blocked = true;
        if (blocked) {
          if (pr.kind === 'cast') { pr.x = px; pr.y = py; this.castImpact(pr, null); continue; }
          pr.dead = true; this.fx.burst(px, py, 5, pr.color, 150, 2, 0.25); continue;
        }
      }
      // enemies
      for (const e of this.enemies) {
        if (!this.targetable(e) || pr.hit.has(e)) continue;
        if (dist(pr.x, pr.y, e.x, e.y - e.r * 0.4) > e.r + pr.r) continue;
        if (pr.kind === 'cast') { this.castImpact(pr, e); break; }
        pr.hit.add(e);
        const l = Math.hypot(pr.vx, pr.vy) || 1;
        this.damageEnemy(e, pr.dmg, { slot: pr.slot, knock: pr.knock, kx: pr.vx / l, ky: pr.vy / l, heavy: pr.perfect, fromX: pr.x - pr.vx * 0.05, fromY: pr.y - pr.vy * 0.05 });
        if (pr.pierce !== Infinity) {
          pr.pierce--;
          if (pr.pierce < 0) { pr.dead = true; break; }
        }
      }
      if (pr.dead) continue;
      if (pr.kind === 'wave') this.deflect((b) => dist(b.x, b.y, pr.x, pr.y) < b.r + pr.r);
      for (const u of room.urns) if (u.alive && dist(pr.x, pr.y, u.x, u.y) < u.r + pr.r) { this.breakUrn(u); if (pr.kind === 'arrow' && pr.pierce !== Infinity) pr.dead = true; }
      if (pr.life <= 0) {
        if (pr.kind === 'cast') this.castImpact(pr, null);
        else pr.dead = true;
      }
    }
    this.projs = this.projs.filter((q) => !q.dead);
  }

  private circleInRect(x: number, y: number, r: number, rc: { x: number; y: number; w: number; h: number }) {
    return x + r > rc.x && x - r < rc.x + rc.w && y + r > rc.y && y - r < rc.y + rc.h;
  }

  private castImpact(pr: PlayerProj, target: Enemy | null) {
    pr.dead = true;
    const se = this.player.slotElements('cast')[0];
    const x = target ? target.x : pr.x;
    const y = target ? target.y : pr.y;
    if (se) {
      const R = 120;
      const col = GODS[se.el].color;
      this.fx.ring(x, y, 10, R, col, 0.4, 8);
      this.fx.flash(x, y, R * 1.2, col + 'aa', 0.3);
      this.fx.burst(x, y, 30, col, 400, 3, 0.6);
      audio.play('explode', 0.6);
      this.shake(5, 0.15);
      for (const e of this.enemies) {
        if (!this.targetable(e) || dist(x, y, e.x, e.y) > R + e.r) continue;
        const a = angleTo(x, y, e.x, e.y);
        this.damageEnemy(e, pr.dmg, { slot: 'cast', knock: pr.knock, kx: Math.cos(a), ky: Math.sin(a), heavy: true, fromX: x - Math.cos(a) * 20, fromY: y - Math.sin(a) * 20 });
      }
    } else {
      this.fx.burst(x, y, 16, pr.color, 260, 3, 0.4);
      if (target) {
        const l = Math.hypot(pr.vx, pr.vy) || 1;
        this.damageEnemy(target, pr.dmg, { slot: 'cast', knock: pr.knock, kx: pr.vx / l, ky: pr.vy / l, heavy: true, fromX: pr.x - pr.vx * 0.05, fromY: pr.y - pr.vy * 0.05 });
      }
    }
    this.dropCrystal(x, y);
  }

  private dropCrystal(x: number, y: number) {
    const room = this.room!;
    let cx = clamp(x, 30, room.w - 30);
    let cy = clamp(y, 30, room.h - 30);
    if (!room.isFree(cx, cy, 8)) { cx = this.player.x; cy = this.player.y; }
    this.pickups.push({ kind: 'crystal', x: cx, y: cy, vx: 0, vy: 0, value: 1, t: 0, dead: false });
  }

  private updateBullets(dt: number) {
    const room = this.room!;
    const p = this.player;
    for (const b of this.bullets) {
      if (b.dead) continue;
      if (b.delay !== undefined && b.delay > 0) {
        // hovering blade: aim at the player, then launch
        b.delay -= dt;
        const sp = b.launch ?? 500;
        let tx = p.x;
        let ty = p.y - 8;
        if (b.lead && p.dashing <= 0) {
          const t = (dist(b.x, b.y, tx, ty) / sp) * b.lead;
          tx += clamp(p.vx, -360, 360) * t;
          ty += clamp(p.vy, -360, 360) * t;
        }
        b.ang = angleTo(b.x, b.y, tx, ty);
        if (b.delay <= 0) {
          b.vx = Math.cos(b.ang) * sp;
          b.vy = Math.sin(b.ang) * sp;
          this.fx.burst(b.x, b.y, 5, b.color, 160, 2, 0.2);
        }
        continue;
      }
      if (b.turn && p.alive) {
        const sp = Math.hypot(b.vx, b.vy);
        const cur = Math.atan2(b.vy, b.vx);
        const want = angleTo(b.x, b.y, p.x, p.y - 8);
        const na = cur + clamp(angleDiff(cur, want), -b.turn * dt, b.turn * dt);
        b.vx = Math.cos(na) * sp;
        b.vy = Math.sin(na) * sp;
      }
      if (b.accel) {
        const sp = Math.hypot(b.vx, b.vy) || 1;
        const k = (sp + b.accel * dt) / sp;
        b.vx *= k;
        b.vy *= k;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      b.age = (b.age ?? 0) + dt;
      if (b.life <= 0) {
        b.dead = true;
        if (b.burst) this.burstBullet(b);
        else this.fx.burst(b.x, b.y, 3, b.color, 60, 2, 0.2);
        continue;
      }
      if (b.shape === 'bubble' && Math.random() < 0.15) this.fx.particle({ x: b.x + rand(-b.r, b.r), y: b.y + rand(-b.r, b.r), vy: -30, color: '#c8fff0', size: 1.5, life: 0.4, kind: 'ember' });
      if (b.shape === 'fire' && Math.random() < 0.3) this.fx.particle({ x: b.x, y: b.y, vx: -b.vx * 0.1, vy: -b.vy * 0.1 - 20, color: b.color, size: 2, life: 0.35, kind: 'ember' });
      for (const s of room.walls) if (this.circleInRect(b.x, b.y, b.r * 0.5, s)) b.dead = true;
      for (const s of room.obstacles) if (this.circleInRect(b.x, b.y - 10, b.r * 0.5, s)) b.dead = true;
      if (b.dead) {
        if (b.burst) { b.x -= b.vx * dt * 2; b.y -= b.vy * dt * 2; this.burstBullet(b); }
        else this.fx.burst(b.x, b.y, 4, b.color, 100, 2, 0.2);
        continue;
      }
      if (p.alive && dist(b.x, b.y, p.x, p.y - 8) < b.r + p.r * 0.75) {
        if (p.invuln <= 0 && p.dashing <= 0) {
          b.dead = true;
          this.damagePlayer(b.dmg, b.x, b.y, 'un projectile');
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  private updateTelegraphs(dt: number) {
    for (const t of this.telegraphs) {
      t.t += dt;
      if (t.follow) {
        t.x = t.follow.x;
        t.y = t.follow.y;
        if (t.follow.face !== undefined) t.ang = t.follow.face;
      }
    }
    const done = this.telegraphs.filter((t) => t.t >= t.max || (t.follow && !t.follow.alive));
    this.telegraphs = this.telegraphs.filter((t) => !(t.t >= t.max || (t.follow && !t.follow.alive)));
    for (const t of done) if (t.t >= t.max) t.onDone?.();
  }

  private updatePools(dt: number) {
    const p = this.player;
    for (const pl of this.pools) {
      pl.life -= dt;
      const age = pl.max - pl.life;
      if (age > 0.25 && pl.life > 0.2 && p.alive && dist(pl.x, pl.y, p.x, p.y) < pl.r * 0.85 + p.r * 0.3) {
        this.damagePlayer(pl.dmg, pl.x, pl.y, pl.name ?? 'une flaque de lave');
      }
      if (Math.random() < dt * pl.r * 0.06) {
        const a = rand(0, TAU);
        const d = Math.sqrt(Math.random()) * pl.r * 0.8;
        this.fx.particle({ x: pl.x + Math.cos(a) * d, y: pl.y + Math.sin(a) * d * 0.6, vy: rand(-60, -25), vx: rand(-10, 10), color: shade(pl.color, 0.3), size: rand(1.2, 2.5), life: rand(0.4, 0.8), kind: 'ember', drag: 0.5 });
      }
    }
    this.pools = this.pools.filter((pl) => pl.life > 0);
  }

  private updateLobs(dt: number) {
    for (const l of this.lobs) {
      l.t += dt;
      const u = clamp(l.t / l.dur, 0, 1);
      const x = lerp(l.x0, l.x1, u);
      const y = lerp(l.y0, l.y1, u) - l.h * 4 * u * (1 - u);
      if (Math.random() < 0.7) this.fx.particle({ x: x + rand(-3, 3), y: y + rand(-3, 3), vy: -20, color: l.color, size: l.size * 0.35, life: 0.35, kind: 'ember' });
    }
    this.lobs = this.lobs.filter((l) => l.t < l.dur);
  }

  /** Ambient floating motes (dust, embers, light specks) per biome. */
  private updateMotes(dt: number) {
    const B = BIOMES[this.run.biome];
    const hw = this.vw / 2 / this.scale + 40;
    const hh = this.vh / 2 / this.scale + 40;
    while (this.motes.length < 46) {
      const life = rand(3, 7);
      const up = B.mote === 'ember' ? rand(-40, -15) : B.mote === 'light' ? rand(-14, -4) : B.mote === 'bubble' ? rand(-26, -10) : B.mote === 'snow' ? rand(14, 34) : rand(-4, 4);
      const vx = B.mote === 'snow' ? rand(4, 22) : rand(-8, 8);
      this.motes.push({ x: this.cam.x + rand(-hw, hw), y: this.cam.y + rand(-hh, hh), vx, vy: up, life, max: life, s: B.mote === 'snow' ? rand(1, 2.8) : rand(0.8, 2.4) });
    }
    for (const m of this.motes) {
      m.life -= dt;
      m.x += (m.vx + Math.sin(this.time * 0.7 + m.max * 9) * 6) * dt;
      m.y += m.vy * dt;
    }
    this.motes = this.motes.filter((m) => m.life > 0);
  }

  private updateTraps(dt: number) {
    const room = this.room!;
    const p = this.player;
    for (const t of room.traps) {
      const on = (x: number, y: number) => x > t.x && x < t.x + t.s && y > t.y && y < t.y + t.s;
      switch (t.state) {
        case 'idle':
          if ((p.alive && on(p.x, p.y) && p.dashing <= 0) || this.enemies.some((e) => e.active && !e.isBoss && e.kind !== 'bomber' && on(e.x, e.y))) {
            t.state = 'warn';
            t.t = 0.5;
            audio.play('trap', 0.6);
          }
          break;
        case 'warn':
          t.t -= dt;
          if (t.t <= 0) { t.state = 'up'; t.t = 0.45; t.hit.clear(); audio.play('trap'); }
          break;
        case 'up':
          t.t -= dt;
          if (p.alive && on(p.x, p.y) && !t.hit.has(p)) { t.hit.add(p); this.lastHitBy = 'un piège à pointes'; this.damagePlayer(8 + Math.round(this.run.biome * 2.5), t.x + 32, t.y + 32); }
          for (const e of this.enemies) if (this.targetable(e) && !e.isBoss && on(e.x, e.y) && !t.hit.has(e)) { t.hit.add(e); this.damageEnemy(e, 45, { slot: null, raw: true, color: '#ff8080' }); }
          if (t.t <= 0) { t.state = 'cool'; t.t = 1.0; }
          break;
        case 'cool':
          t.t -= dt;
          if (t.t <= 0) t.state = 'idle';
          break;
      }
    }
  }

  private updatePickups(dt: number) {
    const p = this.player;
    for (const k of this.pickups) {
      k.t += dt;
      const d = dist(k.x, k.y, p.x, p.y);
      if (k.kind === 'reward') {
        if (d < 46 && this.state === 'play') {
          k.dead = true;
          this.openDoors();
          this.claimReward(k.reward!);
        }
        continue;
      }
      // physics
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.vx *= Math.exp(-5 * dt);
      k.vy *= Math.exp(-5 * dt);
      const magnet = k.kind === 'gold' ? (k.t > 0.4 && d < 170) : k.kind === 'crystal' ? (k.t > 0.5 && d < 90) || k.t > 2.5 : d < 80;
      if (magnet) {
        const a = angleTo(k.x, k.y, p.x, p.y);
        const sp = k.kind === 'crystal' && k.t > 2.5 ? 900 : 650;
        k.x += Math.cos(a) * sp * dt;
        k.y += Math.sin(a) * sp * dt;
      }
      if (d < p.r + 14 && k.t > 0.25) {
        k.dead = true;
        if (k.kind === 'gold') { const v = this.addGold(k.value); audio.play('coin', 0.6); if (v > 0) this.fx.text(p.x, p.y - 40, `+${v} ¤`, '#ffcf3a', 14, 0.6); }
        else if (k.kind === 'heal') { p.heal(k.value, this); audio.play('heal', 0.6); }
        else if (k.kind === 'crystal') { p.castAmmo = Math.min(p.stats.castMax, p.castAmmo + 1); audio.play('select'); }
      }
    }
    this.pickups = this.pickups.filter((k) => !k.dead);
  }

  private updateInteract() {
    const p = this.player;
    this.prompt = '';
    for (const it of this.interactables) {
      if (dist(p.x, p.y, it.x, it.y) > it.r + 60) continue;
      if (it.kind === 'fountain') {
        if (it.used) { this.prompt = 'La fontaine est tarie.'; continue; }
        this.prompt = `[F] Boire à la Fontaine de Léthé (+${Math.round(FOUNTAIN_HEAL * 100)}% PV)`;
        if (this.input.pressed('interact')) {
          it.used = true;
          p.heal(p.maxHp * FOUNTAIN_HEAL, this);
          audio.play('heal');
          this.fx.burst(it.x, it.y - 20, 30, '#7ad7ff', 250, 3, 0.8);
        }
      } else {
        this.prompt = '[F] Commercer avec le Marchand';
        if (this.input.pressed('interact')) { this.openModal(); this.showShop(); }
      }
    }
    const rw = this.pickups.find((k) => k.kind === 'reward' && dist(p.x, p.y, k.x, k.y) < 160);
    if (rw && !this.prompt) this.prompt = rewardName(rw.reward!);
  }

  // =====================================================================
  // Rendering
  // =====================================================================
  private draw() {
    const ctx = this.ctx;
    const hctx = this.hctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07050a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    hctx.setTransform(1, 0, 0, 1, 0, 0);
    hctx.clearRect(0, 0, this.hud.width, this.hud.height);
    if (this.state === 'title' || !this.room) { this.drawTitleBg(); return; }
    const room = this.room;
    const B = room.B;
    const s = this.scale * this.dpr;
    let sx = 0;
    let sy = 0;
    if (this.shakeAmt > 0) { sx = rand(-1, 1) * this.shakeAmt; sy = rand(-1, 1) * this.shakeAmt; }
    ctx.setTransform(s, 0, 0, s, (this.vw / 2 + sx) * this.dpr - this.cam.x * s, (this.vh / 2 + sy) * this.dpr - this.cam.y * s);
    ctx.imageSmoothingEnabled = true;

    room.drawBase(ctx);
    this.drawTraps(ctx);
    room.drawDoors(ctx, this.time);
    this.drawTorches(ctx);
    this.drawPools(ctx);
    this.drawTelegraphs(ctx);
    this.drawLobShadows(ctx);

    // y-sorted drawables
    const list: { y: number; d: () => void }[] = [];
    if (this.player.alive || this.state !== 'dead') list.push({ y: this.player.y, d: () => sprites.drawPlayer(ctx, this.player, this) });
    for (const e of this.enemies) list.push({ y: e.y, d: () => e.draw(ctx, this) });
    for (const o of room.obstacles) list.push({ y: o.y + o.h, d: () => room.drawPillar(ctx, o) });
    for (const u of room.urns) if (u.alive) list.push({ y: u.y, d: () => room.drawUrn(ctx, u) });
    for (const k of this.pickups) list.push({ y: k.y, d: () => this.drawPickup(ctx, k) });
    for (const it of this.interactables) list.push({ y: it.y, d: () => this.drawInteractable(ctx, it) });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.d();

    this.drawProjectiles(ctx);
    this.drawBullets(ctx);
    this.drawLobs(ctx);
    this.fx.draw(ctx);
    this.drawMotes(ctx);
    room.drawOverlay(ctx);
    this.drawLights(ctx);

    // floating texts: same world transform, on the full-resolution text layer
    const hs = this.scale * this.hdpr;
    hctx.setTransform(hs, 0, 0, hs, (this.vw / 2 + sx) * this.hdpr - this.cam.x * hs, (this.vh / 2 + sy) * this.hdpr - this.cam.y * hs);
    this.fx.drawTexts(hctx);

    // ---------- screen space ----------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const pp = this.worldToScreen(this.player.x, this.player.y);
    const vg = ctx.createRadialGradient(pp.x, pp.y, 140 * this.scale, pp.x, pp.y, Math.max(this.vw, this.vh) * 0.78);
    vg.addColorStop(0, B.ambient + '0)');
    vg.addColorStop(1, B.ambient + '0.7)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (this.hurtVig > 0 || (this.player.hp / this.player.maxHp < 0.25 && this.player.alive)) {
      const low = this.player.hp / this.player.maxHp < 0.25 ? 0.25 + Math.sin(this.time * 5) * 0.1 : 0;
      const a = Math.max(this.hurtVig * 0.55, low);
      const rg = ctx.createRadialGradient(this.vw / 2, this.vh / 2, Math.min(this.vw, this.vh) * 0.35, this.vw / 2, this.vh / 2, Math.max(this.vw, this.vh) * 0.7);
      rg.addColorStop(0, 'rgba(180,0,0,0)');
      rg.addColorStop(1, `rgba(180,0,0,${a})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, this.vw, this.vh);
    }
    // everything below sits on the text layer, above the floating texts
    hctx.setTransform(this.hdpr, 0, 0, this.hdpr, 0, 0);
    this.drawReviveFx(hctx);
    this.drawHUD(hctx);
    if (this.state === 'dead') {
      hctx.fillStyle = `rgba(20,0,0,${Math.min(0.75, this.deathT * 0.5)})`;
      hctx.fillRect(0, 0, this.vw, this.vh);
    }
    if (this.fade > 0) {
      hctx.fillStyle = `rgba(0,0,0,${this.fade})`;
      hctx.fillRect(0, 0, this.vw, this.vh);
    }
    if (this.state === 'play' && !this.input.usingPad) this.drawCrosshair(hctx);
    if (this.showFps) {
      hctx.font = 'bold 13px monospace';
      hctx.textAlign = 'left';
      hctx.fillStyle = 'rgba(0,0,0,0.7)';
      hctx.fillRect(this.vw / 2 - 90, 4, 180, 20);
      hctx.fillStyle = this.fps < 45 ? '#ff7a6a' : '#9cff5a';
      hctx.fillText(`${Math.round(this.fps)} FPS · rendu ${Math.round(this.dpr * 100)} %`, this.vw / 2 - 82, 18);
    }
  }

  /** Sursis used: golden flash, glowing edges and the lost ✚ shattering big in the middle of the screen. */
  private drawReviveFx(ctx: CanvasRenderingContext2D) {
    if (this.reviveT <= 0) return;
    const t = REVIVE_FX_TIME - this.reviveT; // time since the revive
    const w = this.vw;
    const h = this.vh;
    ctx.save();
    // white-gold flash
    const flash = Math.max(0, 1 - t / 0.45);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,236,170,${0.7 * flash})`;
      ctx.fillRect(0, 0, w, h);
    }
    // pulsing golden edges for the whole effect
    const edge = Math.min(1, this.reviveT / 0.6) * (0.55 + Math.sin(t * 9) * 0.15);
    const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
    rg.addColorStop(0, 'rgba(255,200,80,0)');
    rg.addColorStop(1, `rgba(255,200,80,${edge})`);
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
    // the lost ✚: pops in, then cracks and fades
    const cx = w / 2;
    const cy = h * 0.42;
    const pop = Math.min(1, t / 0.18);
    const fade = Math.min(1, this.reviveT / 0.5);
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

  private worldToScreen(x: number, y: number) {
    return { x: (x - this.cam.x) * this.scale + this.vw / 2, y: (y - this.cam.y) * this.scale + this.vh / 2 };
  }

  private drawTitleBg() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const w = this.vw;
    const h = this.vh;
    const g = ctx.createRadialGradient(w / 2, h * 1.1, 50, w / 2, h * 0.9, Math.max(w, h));
    g.addColorStop(0, '#5a1a0a');
    g.addColorStop(0.35, '#1e0a10');
    g.addColorStop(1, '#050308');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.titleEmbers) {
      e.y -= e.v * 0.016;
      e.x += Math.sin(this.time + e.v * 100) * 0.0004;
      if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
      const a = 0.4 + Math.sin(this.time * 3 + e.v * 50) * 0.3;
      ctx.fillStyle = `rgba(255,${120 + Math.floor(e.v * 1000) % 80},40,${a})`;
      ctx.beginPath();
      ctx.arc(e.x * w, e.y * h, e.s, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawTorches(ctx: CanvasRenderingContext2D) {
    const room = this.room!;
    for (const t of room.torches) {
      if (room.doors.some((d) => Math.abs(d.x - t.x) < 80)) continue;
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(t.x - 4, t.y, 8, 18);
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(t.x - 9, t.y - 2, 18, 5);
      const f = Math.sin(this.time * 13 + t.x) * 2 + Math.sin(this.time * 7.3 + t.x * 0.3) * 1.5;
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
      if (Math.random() < 0.05) this.fx.particle({ x: t.x + rand(-3, 3), y: t.y - 18, vy: -50, vx: rand(-15, 15), color: '#ffb050', size: 1.5, life: 0.8, kind: 'ember', drag: 0.5 });
    }
  }

  private drawLights(ctx: CanvasRenderingContext2D) {
    const room = this.room!;
    const B = room.B;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const t of room.torches) {
      if (room.doors.some((d) => Math.abs(d.x - t.x) < 80)) continue;
      const fl = 0.9 + Math.sin(this.time * 9 + t.x) * 0.05 + Math.sin(this.time * 23 + t.x) * 0.04;
      const R = 230 * fl;
      ctx.globalAlpha = 0.28;
      ctx.drawImage(glowTexture(B.light), t.x - R, t.y - R, R * 2, R * 2);
    }
    // player light
    const p = this.player;
    ctx.globalAlpha = 0.1;
    ctx.drawImage(glowTexture('rgba(255,200,150,'), p.x - 200, p.y - 210, 400, 400);
    ctx.restore();
  }

  private drawTraps(ctx: CanvasRenderingContext2D) {
    for (const t of this.room!.traps) sprites.drawTrap(ctx, t, this.time);
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D) {
    ctx.save();
    for (const t of this.telegraphs) {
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

  private drawProjectiles(ctx: CanvasRenderingContext2D) {
    for (const pr of this.projs) {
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
        magicOrb(ctx, 0, 0, 11, pr.color, this.time, pr.vx * 0.02, pr.vy * 0.02);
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

  private drawBullets(ctx: CanvasRenderingContext2D) {
    ctx.save();
    // dark rims first so bullets stay readable on light floors
    ctx.fillStyle = 'rgba(20,0,10,0.6)';
    for (const b of this.bullets) {
      if (b.shape === 'blade' || b.shape === 'shard') continue;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 3, 0, TAU);
      ctx.fill();
    }
    // ice shards: inked diamonds pointing where they fly
    for (const b of this.bullets) {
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
    for (const b of this.bullets) {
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
        glow(ctx, b.x, b.y, b.r * 2.6, hex, b.delay && b.delay > 0 ? 0.35 + Math.sin(this.time * 30) * 0.15 : 0.45);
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
          ctx.fillStyle = rgba('#ffffff', 0.35 + Math.sin(this.time * 18) * 0.2);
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
    for (const b of this.bullets) {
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

  private drawPools(ctx: CanvasRenderingContext2D) {
    for (const pl of this.pools) {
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
      const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      g.addColorStop(0, shade(pl.color, 0.55));
      g.addColorStop(0.55, pl.color);
      g.addColorStop(1, shade(pl.color, -0.5));
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const t = (i / 14) * TAU;
        const rr = r * (0.92 + Math.sin(t * 3 + pl.x) * 0.06 + Math.sin(this.time * 3 + t * 5) * 0.025);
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

  private drawLobShadows(ctx: CanvasRenderingContext2D) {
    for (const l of this.lobs) {
      const u = clamp(l.t / l.dur, 0, 1);
      const gx = l.h === 0 ? l.x1 : lerp(l.x0, l.x1, u);
      const gy = l.h === 0 ? l.y1 : lerp(l.y0, l.y1, u);
      softShadow(ctx, gx, gy, l.size * (0.8 + u * 1.2), l.size * (0.4 + u * 0.5), 0.25 + u * 0.35);
    }
  }

  private drawLobs(ctx: CanvasRenderingContext2D) {
    for (const l of this.lobs) {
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

  private drawMotes(ctx: CanvasRenderingContext2D) {
    const kind = BIOMES[this.run.biome].mote;
    const col = kind === 'ember' ? '#ff9a3a' : kind === 'light' ? '#fff0b0' : kind === 'bubble' ? '#8affe0' : kind === 'snow' ? '#ffffff' : '#c8b8a0';
    ctx.save();
    ctx.globalCompositeOperation = kind === 'dust' || kind === 'snow' ? 'source-over' : 'lighter';
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    for (const m of this.motes) {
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

  private drawPickup(ctx: CanvasRenderingContext2D, k: Pickup) {
    const bob = Math.sin(this.time * 4 + k.x) * 3;
    if (k.kind === 'reward') {
      const r = k.reward!;
      const col = rewardColor(r);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const a = this.time * 0.8 + (i / 6) * TAU;
        ctx.fillStyle = col + '22';
        ctx.beginPath();
        ctx.moveTo(k.x, k.y - 30 + bob);
        ctx.lineTo(k.x + Math.cos(a) * 70, k.y - 30 + bob + Math.sin(a) * 70);
        ctx.lineTo(k.x + Math.cos(a + 0.25) * 70, k.y - 30 + bob + Math.sin(a + 0.25) * 70);
        ctx.fill();
      }
      const g = ctx.createRadialGradient(k.x, k.y - 30 + bob, 0, k.x, k.y - 30 + bob, 50);
      g.addColorStop(0, col + '88');
      g.addColorStop(1, col + '00');
      ctx.fillStyle = g;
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
      sprites.drawCoin(ctx, k.x, k.y + bob * 0.5, this.time);
    } else if (k.kind === 'heal') {
      sprites.drawFlask(ctx, k.x, k.y + bob);
    } else if (k.kind === 'crystal') {
      magicOrb(ctx, k.x, k.y - 14 + bob, 9, this.castColor(), this.time);
    }
  }

  private drawInteractable(ctx: CanvasRenderingContext2D, it: Interactable) {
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
          const rr = ((this.time * 0.6 + i * 0.5) % 1) * it.r * 0.8;
          ctx.beginPath();
          ctx.ellipse(x, y - 6, rr, rr * 0.45, 0, 0, TAU);
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(x, y - 10, 0, x, y - 10, 110);
        g.addColorStop(0, 'rgba(90,200,255,0.25)');
        g.addColorStop(1, 'rgba(90,200,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 110, y - 120, 220, 220);
        ctx.restore();
      }
      ctx.fillStyle = '#7a7488';
      ctx.fillRect(x - 6, y - 46, 12, 40);
      ctx.beginPath();
      ctx.ellipse(x, y - 46, 14, 6, 0, 0, TAU);
      ctx.fill();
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
      const g = ctx.createRadialGradient(x + 34, y - 40, 0, x + 34, y - 40, 90);
      g.addColorStop(0, 'rgba(255,200,100,0.35)');
      g.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 60, y - 130, 190, 190);
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(x + 30, y - 46, 8, 10);
      ctx.restore();
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D) {
    const x = this.input.mouseX;
    const y = this.input.mouseY;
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

  /** HUD text with a cheap hard drop shadow (shadowBlur is very slow on many GPUs). */
  private hudText(ctx: CanvasRenderingContext2D, txt: string, x: number, y: number) {
    const f = ctx.fillStyle;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(txt, x + 1, y + 1.5);
    ctx.fillStyle = f;
    ctx.fillText(txt, x, y);
  }

  private drawHUD(ctx: CanvasRenderingContext2D) {
    const p = this.player;
    const font = 'Georgia, "Palatino Linotype", serif';
    ctx.save();
    // ---- health
    const x = 24;
    const y = 22;
    const w = 290;
    const h = 20;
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
    this.hudText(ctx, `${Math.ceil(p.hp)} / ${p.maxHp}`, x + 8, y + h / 2 + 1);
    // death defiance
    for (let i = 0; i < p.deathDefiance; i++) {
      ctx.fillStyle = '#ffe080';
      ctx.font = `bold 18px ${font}`;
      this.hudText(ctx, '✚', x + w + 12 + i * 20, y + h / 2 + 1);
    }
    // the one just used blinks out
    if (this.reviveT > 0) {
      ctx.globalAlpha = Math.min(1, this.reviveT) * (0.5 + 0.5 * Math.sin(this.time * 18));
      ctx.fillStyle = '#ff6a4a';
      ctx.font = `bold ${Math.round(18 + (REVIVE_FX_TIME - this.reviveT) * 8)}px ${font}`;
      this.hudText(ctx, '✚', x + w + 12 + p.deathDefiance * 20, y + h / 2 + 1);
      ctx.globalAlpha = 1;
    }
    // ---- dash pips
    let yy = y + h + 14;
    ctx.font = `12px ${font}`;
    ctx.fillStyle = '#c8c0d8';
    this.hudText(ctx, 'Ruée', x, yy + 5);
    for (let i = 0; i < p.stats.dashMax; i++) {
      ctx.fillStyle = i < p.dashCharges ? '#9fb0ff' : 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 42 + i * 22, yy, 18, 10);
    }
    // ---- cast ammo
    ctx.fillStyle = '#c8c0d8';
    this.hudText(ctx, 'Sort', x + 130, yy + 5);
    const cc = this.castColor();
    for (let i = 0; i < p.stats.castMax; i++) {
      const cx = x + 172 + i * 20;
      if (i < p.castAmmo) magicOrb(ctx, cx, yy + 5, 6.5, cc, this.time);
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
      this.hudText(ctx, 'Puiss.', cx - 4, yy + 5);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(cx + 40, yy, 40, 10);
      ctx.fillStyle = k >= 1 ? '#ffb070' : 'rgba(255,176,112,0.45)';
      ctx.fillRect(cx + 40, yy, 40 * k, 10);
    }
    // ---- currencies
    yy += 28;
    ctx.font = `bold 16px ${font}`;
    ctx.fillStyle = '#ffcf3a';
    if (this.training) {
      ctx.font = `bold 14px ${font}`;
      ctx.fillStyle = '#9ad0ff';
      this.hudText(ctx, 'Entraînement — aucune récompense', x, yy);
    } else {
      this.hudText(ctx, `¤ ${p.gold}`, x, yy);
      ctx.fillStyle = '#ff9a6a';
      this.hudText(ctx, `✦ ${this.run.ash}`, x + 90, yy);
    }

    // ---- location (top right)
    const B = BIOMES[this.run.biome];
    {
      const lg = ctx.createLinearGradient(this.vw - 380, 0, this.vw, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.45, 'rgba(0,0,0,0.5)');
      lg.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = lg;
      ctx.fillRect(this.vw - 380, 8, 380, this.roomReward && !this.cleared ? 100 : 58);
    }
    ctx.textAlign = 'right';
    ctx.font = `bold 16px ${font}`;
    ctx.fillStyle = '#e8d8b8';
    this.hudText(ctx, B.name, this.vw - 24, 30);
    ctx.font = `14px ${font}`;
    ctx.fillStyle = '#a89888';
    this.hudText(ctx, this.training ? `Entraînement · ${B.bossName}` : `${this.roomLabel()} · Profondeur ${this.run.depth}`, this.vw - 24, 52);
    if (this.roomReward && !this.cleared) {
      drawRewardIcon(ctx, this.roomReward, this.vw - 40, 86, 15);
      ctx.fillStyle = '#c8c0d8';
      ctx.font = `13px ${font}`;
      this.hudText(ctx, rewardName(this.roomReward), this.vw - 62, 87);
    }

    // ---- boons (bottom left): one pill per slot, up to SLOT_CAP icons each
    const slots: Slot[] = ['attack', 'special', 'cast', 'dash'];
    const labels: Record<string, string> = { attack: 'Att', special: 'Puiss', cast: 'Sort', dash: 'Ruée' };
    let bx = 24;
    const by = this.vh - 34;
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
      this.hudText(ctx, labels[sl], bx + 16, by + 1);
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
          ctx.font = `bold 13px "Segoe UI Symbol", ${font}`;
          this.hudText(ctx, GODS[b.def.god].symbol, cx, by + 1);
          if (b.level > 1) { ctx.font = `bold 10px ${font}`; ctx.fillStyle = '#fff'; this.hudText(ctx, `${b.level}`, cx + 10, by + 11); }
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
      ctx.fillStyle = GODS[b.def.god].color;
      ctx.font = `bold 11px "Segoe UI Symbol", ${font}`;
      this.hudText(ctx, GODS[b.def.god].symbol, bx + 12, by + 1);
      bx += 28;
    }
    if (p.boons.length) {
      ctx.textAlign = 'left';
      ctx.font = `12px ${font}`;
      ctx.fillStyle = 'rgba(216,203,184,0.55)';
      this.hudText(ctx, 'Tab : détails', 24, by - 30);
    }

    // ---- boss bar
    if (this.boss && this.boss.alive && this.boss.spawnT <= 0) {
      const bw = Math.min(620, this.vw * 0.6);
      const bxx = this.vw / 2 - bw / 2;
      const byy = this.vh - 58;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(bxx - 3, byy - 3, bw + 6, 20);
      ctx.fillStyle = '#4a0a10';
      ctx.fillRect(bxx, byy, bw, 14);
      ctx.fillStyle = this.boss.phase === 2 ? '#ff4040' : '#d02a3a';
      ctx.fillRect(bxx, byy, bw * clamp(this.boss.hp / this.boss.maxHp, 0, 1), 14);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(bxx + bw * 0.5 - 1, byy, 2, 14);
      ctx.strokeStyle = '#c9a36a';
      ctx.strokeRect(bxx - 3, byy - 3, bw + 6, 20);
      ctx.textAlign = 'center';
      ctx.font = `bold 17px ${font}`;
      ctx.fillStyle = '#ffd0c0';
      this.hudText(ctx, `${this.boss.name}, ${this.boss.title}`, this.vw / 2, byy - 16);
    }

    // ---- prompt
    if (this.prompt && this.state === 'play') {
      ctx.textAlign = 'center';
      ctx.font = `bold 17px ${font}`;
      const tw = ctx.measureText(this.prompt).width;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(this.vw / 2 - tw / 2 - 14, this.vh * 0.72 - 16, tw + 28, 32);
      ctx.fillStyle = '#ffe8c0';
      this.hudText(ctx, this.prompt, this.vw / 2, this.vh * 0.72);
    }

    // ---- controls hint
    if (this.hintT > 0 && this.run.depth === 1) {
      ctx.globalAlpha = Math.min(1, this.hintT);
      ctx.textAlign = 'center';
      ctx.font = `14px ${font}`;
      ctx.fillStyle = '#d8cbb8';
      const t1 = 'ZQSD/WASD : bouger · Clic gauche : Attaque · Clic droit : Attaque puissante · Espace : Ruée · E : Sort · Tab/Échap : Arsenal';
      const tw = ctx.measureText(t1).width;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(this.vw / 2 - tw / 2 - 12, this.vh - 112, tw + 24, 28);
      ctx.fillStyle = '#e8dcc8';
      this.hudText(ctx, t1, this.vw / 2, this.vh - 97);
      ctx.globalAlpha = 1;
    }

    // ---- banner
    if (this.banner.t > 0) {
      const t = this.banner.t;
      const a = Math.min(1, t * 1.5, (3.4 - t) * 2);
      ctx.globalAlpha = Math.max(0, a);
      ctx.textAlign = 'center';
      const cy = this.vh * 0.24;
      const lg = ctx.createLinearGradient(this.vw / 2 - 360, 0, this.vw / 2 + 360, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.5, 'rgba(0,0,0,0.7)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(this.vw / 2 - 360, cy - 44, 720, 84);
      ctx.font = `bold 38px ${font}`;
      ctx.fillStyle = this.banner.color;
      this.hudText(ctx, this.banner.title, this.vw / 2, cy - 8);
      ctx.font = `italic 17px ${font}`;
      ctx.fillStyle = '#c8b8a8';
      this.hudText(ctx, this.banner.sub, this.vw / 2, cy + 24);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    void FACE;
    void distToSegment;
  }
}
