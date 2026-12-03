import { audio } from './audio';
import { checkDerived, hasAch, record, unlock, type AchievementDef } from './achievements';
import { perkRank, randomPerk, type PerkDef } from './perks';
import { AFFIX, AXE, BOSS, BOSS_AI, BOW, BULLETS, BURN, CAST, CHAIN, CHAMPION, COMBUSTION_RADIUS, DAILY, DASH_BLAST, ELITE, ELITE_ROOM, ENDLESS, SURVIVOR, FIRESTORM_BURN, FIRESTORM_RADIUS, FORGE_VALUES, HIT_GRACE, ICE, META, MOBS, PACT, PLAYER, REAPER_THRESHOLD, ROOMS, RUN, SHOP, TRIAL } from './balance';
import { CURSES, CURSE_PHASE2, TIMER_DPS, TIMER_LIMITS, curseRank, curseValue, heat, heatAshMult, type CurseRanks } from './curses';
import { RunLog } from './runlog';
import { options, saveOptions } from './options';
import { STYLES, styleById } from './styles';
import { REVIVE_FX_TIME as HUD_REVIVE_FX_TIME, drawHUD } from './hud';
import { renderWiki } from './wiki';
import { recall, remember, say, type TalkCtx, type TalkKey } from './dialogue';
import {
  BOONS, DOOM_CAP, DOOM_SPLASH, FEAST_SURVIVOR_EVERY, DOOM_SPLASH_R, DOOM_STACK, ELEMENTS, GODS, OFF_BALANCE_DMG, OFF_BALANCE_HEAVY, OFF_BALANCE_TIME,
  RARITY, deName, makeOffer, makeUpgradeOffer, windImpact, WIND_CARRY, WIND_CHAIN_DMG, WIND_CHAIN_WINDOW, WIND_KEEP, WIND_KNOCK, WIND_WINDOW, type Element, type Offer, type OwnedBoon, type Rarity, type Slot,
} from './boons';
import { Boss, createBoss } from './boss';
import { BIOMES, CIRCLES, biomesOfCircle, SUPPORT_KINDS, COMBAT_ROOMS_PER_BIOME, FORGE, HISTORY_MAX, META_UPGRADES, WEAPONS, loadMeta, metaLvl, saveMeta, type EnemyKind, type MetaSave, type WeaponId } from './data';
import { AFFIXES, DOOM_TIME, Enemy, createEnemy, type Affix } from './enemies';
import { Fx } from './fx';
import { Input, keyLabel } from './input';
import { TAU, angleDiff, angleTo, chance, clamp, dist, distToSegment, hashString, lerp, pick, rand, randInt, resolveCircleRect, seededRandom, segmentHitsRect, shuffle, weightedPick, withRandom } from './math';
import { Player, SLOT_CAP } from './player';
import { INK, glow, glowTexture, magicOrb, rgba, shade, softShadow } from './art';
import { sprites } from './sprites';
import { FACE, Room, WALL, drawRewardIcon, keepInRoom, rewardColor, rewardName } from './room';
import type { Bullet, BulletOpts, Hitbox, Interactable, Lob, Pickup, PlayerProj, Pool, Reward, Telegraph } from './types';
import { UI, type ChoiceOption, type TrainingConfig } from './ui';

// balance knobs: see balance.ts (also read by the in-game wiki)
const RESOURCE_MULT = RUN.resourceMult;
const HEAL_DROP_MULT = RUN.healDropMult;
const MOB_HP_MULT = MOBS.roomHp;
const MOB_DMG_MULT = MOBS.roomDmg;
const SHATTER_STACKS = ICE.stacks;
const FOUNTAIN_HEAL = RUN.fountainHeal;
/** Damage log labels. */
/** Enemies that keep their distance: a wave places them farther from the player. */
const RANGED_KINDS: EnemyKind[] = ['archer', 'seraph', 'prism', 'siren', 'wisp', 'sentinel', 'gardener', 'sapper', 'crossbow', 'plaguedoc', 'witch', 'ranger', 'dryad', 'astromancer'];
const SLOT_LABEL: Record<Exclude<Slot, 'passive'>, string> = { attack: 'Attaque', special: 'Attaque puissante', cast: 'Sort', dash: 'Ruée' };
const ELEM_LABEL: Record<Element, string> = { fire: 'Brûlure', ice: 'Éclat de Gel', lightning: 'Éclair', wind: 'Rafale (impacts)', shadow: 'Fatalité' };

const TRAIN_KEY = 'cendrelame.training';
function loadTraining(): TrainingConfig {
  const def: TrainingConfig = { weapon: 'sword', style: 'sword_base', boss: 0, boons: [], rarity: 0, level: 1, forge: [], altar: true, phase2: false };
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
    c.style = styleById(c.style, c.weapon).id;
    return c;
  } catch { return def; }
}
function saveTraining(c: TrainingConfig) {
  try { localStorage.setItem(TRAIN_KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

type GState = 'title' | 'play' | 'modal' | 'paused' | 'dead' | 'end';

/** Mode survie: time, level and experience, what comes next. */
interface SurvivorState {
  level: number;
  xp: number;
  /** level-ups waiting for their choice */
  pending: number;
  spawnT: number;
  bossT: number;
  bosses: number;
  /** kills toward the next heal of Festin des Ombres */
  feast: number;
}

interface RunState {
  /** BIOMES index of the current biome */
  biome: number;
  /** circle reached (0 = first): sets the difficulty; past the last one in the mode sans fin */
  circle: number;
  /** mode sans fin: chosen after the last guardian (the escape is already counted) */
  endless: boolean;
  /** rooms entered in the mode sans fin */
  endlessRooms: number;
  /** the escape is already counted (once per adventure) */
  escaped?: boolean;
  /** mode survie */
  surv: SurvivorState | null;
  roomInBiome: number;
  depth: number;
  kills: number;
  time: number;
  ash: number;
  forgeTaken: boolean;
  shopSeen: boolean;
  weapon: WeaponId;
  style: string;
  curses: CurseRanks;
  /** Défi du jour: its date (YYYY-MM-DD), null for a normal adventure */
  daily: string | null;
  guardians: number;
  /** special rooms already met in this biome */
  specialSeen: string[];
  /** Fil du Destin: boon offers that can still be redrawn */
  rerolls: number;
}

/** What a combat room is about. */
type RoomMode = 'normal' | 'trial' | 'elite' | 'champion';

/** Prep screen choices. */
export interface PrepConfig { weapon: WeaponId; style: string; curses: CurseRanks }

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

interface ShopItem { opt: ChoiceOption; buy: () => void; sold: boolean }

const VIEW_H = 800;
/** Duration of the full-screen effect when a Sursis (death defiance) is used. */
const REVIVE_FX_TIME = HUD_REVIVE_FX_TIME;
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
  vw = 1;
  vh = 1;
  roomReward: Reward | null = null;
  cleared = false;
  /** what happened this run (damage per source…) */
  log = new RunLog();
  roomMode: RoomMode = 'normal';
  /** Épreuve: time left */
  trialT = 0;
  /** time spent in the current combat room (Sablier curse) */
  roomTime = 0;
  private timerTick = 0;
  /** the champion of the current room, for its health bar */
  champion: Enemy | null = null;
  /** name of the enemy acting right now: its bullets and zones carry it to the damage log */
  private curBy = '';
  /** seeded stream for level generation (Défi du jour); Math.random otherwise */
  private genRng: () => number = Math.random;
  private waves: { kind: EnemyKind; elite: boolean; champion?: boolean }[][] = [];
  /** Autel du Pacte: the trades on offer in this room */
  private pact: { name: string; desc: string; can: () => boolean; apply: () => void }[] = [];
  private waveIdx = 0;
  private waveDelay = 0;
  private fade = 0;
  private fadeDir = 0;
  private pendingReward: Reward | null = null;
  banner = { title: '', sub: '', t: 0, color: '#fff' };
  /** a character's line, shown in a box at the bottom of the screen */
  speech: { name: string; text: string; color: string; t: number; max: number } | null = null;
  /** what the god says on the current boon offer */
  private boonQuote: string | null = null;
  /** merchant / Pact altar line, said once per room */
  private roomQuote: string | null | undefined;
  boss: Boss | null = null;
  private deathT = 0;
  private lastHitBy = '';
  /** damage multiplier for hazards created right now (bosses hit 15% harder) */
  private dmgMult = 1;
  private bulletSerial = 0;
  private shop: ShopItem[] = [];
  private victoryT = 0;
  /** training mode: the chosen set-up (null during a normal run) */
  training: TrainingConfig | null = null;
  private trainCfg = loadTraining();
  private trainEndT = 0;
  /** fight duration frozen when the boss falls */
  private trainTime = 0;
  hintT = 0;
  prompt = '';
  private titleEmbers: { x: number; y: number; v: number; s: number }[] = [];
  /** text layer (HUD, damage numbers): never downscaled, so text stays sharp */
  private hud: HTMLCanvasElement;
  private hctx: CanvasRenderingContext2D;
  private hdpr = 1;
  /** Sursis (death defiance) just used: time left on its screen effect */
  reviveT = 0;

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
      play: () => { audio.ensure(); audio.play('select'); this.showPrep(); },
      daily: () => { audio.ensure(); audio.play('select'); this.showDaily(); },
      altar: () => { audio.ensure(); this.showAltar(); },
      controls: () => { audio.ensure(); this.ui.controls(() => this.goTitle()); },
      training: () => { audio.ensure(); audio.play('select'); this.showTraining(); },
      survivor: () => { audio.ensure(); audio.play('select'); this.showSurvivorPrep(); },
      progress: () => { audio.ensure(); audio.play('select'); this.ui.progress(this.meta, () => this.goTitle()); },
      settings: () => { audio.ensure(); audio.play('select'); this.showSettings(() => this.goTitle()); },
      wiki: () => { audio.ensure(); audio.play('select'); this.ui.wiki(renderWiki(), () => this.goTitle()); },
    });
  }

  private showSurvivorPrep(cfg = this.prepCfg()) {
    this.ui.prep(this.meta, cfg, () => {
      const m = this.meta;
      m.lastStyle._weapon = cfg.weapon;
      m.lastStyle[cfg.weapon] = cfg.style;
      saveMeta(m);
      this.startSurvivor(cfg.weapon, cfg.style);
    }, () => this.goTitle(), (id) => {
      const s = STYLES.find((x) => x.id === id);
      if (!s || this.meta.styles.includes(id)) return;
      if (this.meta.ash < s.cost) { audio.play('deny'); return; }
      this.meta.ash -= s.cost;
      this.meta.styles.push(id);
      cfg.style = id;
      saveMeta(this.meta);
      audio.play('buy');
      this.showSurvivorPrep(cfg);
    }, (w) => { cfg.weapon = w; cfg.style = this.ownedStyle(this.meta.lastStyle[w], w); }, 'survivor');
  }

  private showSettings(onBack: () => void) {
    this.ui.settings(onBack, (cb) => { this.input.onAnyKey = (code, key) => { this.input.onAnyKey = null; cb(code, key); }; }, () => saveOptions());
  }

  // ---- prep screen: weapon, style, curses
  private prepCfg(): PrepConfig {
    const m = this.meta;
    const weapon = (Object.keys(WEAPONS) as WeaponId[]).find((w) => w === m.lastStyle._weapon) ?? 'sword';
    return { weapon, style: this.ownedStyle(m.lastStyle[weapon], weapon), curses: { ...m.curses } };
  }

  /** A style the player owns (base styles are free), else the base one. */
  private ownedStyle(id: string | undefined, w: WeaponId) {
    const s = styleById(id, w);
    return s.cost === 0 || this.meta.styles.includes(s.id) ? s.id : styleById(undefined, w).id;
  }

  private showPrep(cfg = this.prepCfg()) {
    this.ui.prep(this.meta, cfg, () => {
      const m = this.meta;
      m.lastStyle._weapon = cfg.weapon;
      m.lastStyle[cfg.weapon] = cfg.style;
      m.curses = { ...cfg.curses };
      saveMeta(m);
      this.startRun(cfg.weapon, cfg.style, cfg.curses, null);
    }, () => this.goTitle(), (id) => {
      const s = STYLES.find((x) => x.id === id);
      if (!s || this.meta.styles.includes(id)) return;
      if (this.meta.ash < s.cost) { audio.play('deny'); return; }
      this.meta.ash -= s.cost;
      this.meta.styles.push(id);
      cfg.style = id;
      saveMeta(this.meta);
      audio.play('buy');
      this.showPrep(cfg);
    }, (w) => { cfg.weapon = w; cfg.style = this.ownedStyle(this.meta.lastStyle[w], w); });
  }

  // ---- Défi du jour: same seed for everyone on a given date
  private dailySetup(date: string): PrepConfig {
    const r = seededRandom(hashString('daily:' + date));
    const weapons = Object.keys(WEAPONS) as WeaponId[];
    const weapon = weapons[Math.floor(r() * weapons.length)];
    const styles = STYLES.filter((s) => s.weapon === weapon);
    const style = styles[Math.floor(r() * styles.length)].id;
    const curses: CurseRanks = {};
    let left = DAILY.heat;
    for (let guard = 0; left > 0 && guard < 50; guard++) {
      const c = CURSES[Math.floor(r() * CURSES.length)];
      const rank = curseRank(curses, c.id);
      if (rank >= c.max || c.points > left) continue;
      curses[c.id] = rank + 1;
      left -= c.points;
    }
    return { weapon, style, curses };
  }

  private showDaily() {
    const date = today();
    const cfg = this.dailySetup(date);
    this.ui.daily(this.meta, date, cfg, () => this.startRun(cfg.weapon, cfg.style, cfg.curses, date), () => this.goTitle());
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
    const p = new Player(cfg.weapon, meta, cfg.style);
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
    this.log = new RunLog();
    this.genRng = Math.random;
    this.run = { biome: cfg.boss, circle: BIOMES[cfg.boss].circle, endless: false, endlessRooms: 0, surv: null, roomInBiome: 0, depth: 0, kills: 0, time: 0, ash: 0, forgeTaken: true, shopSeen: true, weapon: cfg.weapon, style: cfg.style, curses: {}, daily: null, guardians: 0, specialSeen: [], rerolls: metaLvl(meta, 'reroll') * META.rerollsPerLevel };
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
    if (cfg.phase2 && this.boss) this.boss.hp = this.boss.maxHp * this.boss.phase2At - 1;
  }

  private endTraining(win: boolean, cause?: string) {
    this.state = 'end';
    audio.intensity = 0;
    const b = this.boss;
    const cfg = this.training!;
    const time = win ? this.trainTime : this.run.time;
    this.ui.trainingResult(win, {
      boss: BIOMES[cfg.boss].bossName,
      time,
      bossHp: b && !win ? Math.max(0, b.hp) / b.maxHp : 0,
      cause,
      log: this.log.summary(),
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

  startRun(weapon: WeaponId, style: string, curses: CurseRanks, daily: string | null) {
    audio.ensure();
    this.ui.hide();
    this.training = null;
    this.trainEndT = 0;
    this.player = new Player(weapon, this.meta, style, curses);
    // the daily run starts like a fresh save: no gold from Avarice
    if (daily) this.player.gold = 0;
    this.log = new RunLog();
    this.genRng = daily ? seededRandom(hashString('gen:' + daily)) : Math.random;
    // the first circle's biome is drawn at random (from the date for the Défi du jour)
    const biome = this.gen(() => pick(biomesOfCircle(0)));
    this.run = { biome, circle: 0, endless: false, endlessRooms: 0, surv: null, roomInBiome: 0, depth: 0, kills: 0, time: 0, ash: 0, forgeTaken: false, shopSeen: false, weapon, style, curses: { ...curses }, daily, guardians: 0, specialSeen: [], rerolls: metaLvl(this.meta, 'reroll') * META.rerollsPerLevel };
    this.state = 'play';
    this.deathT = 0;
    this.lastHitBy = '';
    this.victoryT = 0;
    this.hintT = 14;
    this.fade = 0;
    this.fadeDir = 0;
    audio.startMusic(biome);
    this.enterRoom(null);
    this.showBanner(BIOMES[biome].name, daily ? `Défi du jour — ${daily}` : BIOMES[biome].subtitle, '#e8d8b8');
  }

  /** Mode survie: an open arena, endless waves, a level-up choice of boons. No reward. */
  startSurvivor(weapon: WeaponId, style: string) {
    audio.ensure();
    this.ui.hide();
    this.training = null;
    this.trainEndT = 0;
    this.player = new Player(weapon, this.meta, style, {});
    this.player.gold = 0;
    this.log = new RunLog();
    this.genRng = Math.random;
    const biome = randInt(0, BIOMES.length - 1);
    const S = SURVIVOR;
    this.run = {
      biome, circle: 0, endless: false, endlessRooms: 0, roomInBiome: 0, depth: 0, kills: 0, time: 0, ash: 0, forgeTaken: true, shopSeen: true,
      weapon, style, curses: {}, daily: null, guardians: 0, specialSeen: [], rerolls: metaLvl(this.meta, 'reroll') * META.rerollsPerLevel,
      surv: { level: 1, xp: 0, pending: 0, spawnT: S.spawnEvery[0], bossT: S.bossEvery, bosses: 0, feast: 0 },
    };
    this.state = 'play';
    this.deathT = 0;
    this.lastHitBy = '';
    this.victoryT = 0;
    this.hintT = 0;
    this.fade = 0;
    this.fadeDir = 0;
    audio.stopMusic();
    audio.startMusic(biome);
    this.enterRoom({ kind: 'arena' });
    this.showBanner('Mode Survie', 'Tenez le plus longtemps possible', '#ffcf6a');
  }

  /** Runs level generation on the run's seeded stream (Défi du jour), so a given date always builds the same rooms. */
  private gen<T>(fn: () => T): T {
    return this.genRng === Math.random ? fn() : withRandom(this.genRng, fn);
  }

  private showBanner(title: string, sub: string, color: string) {
    this.banner = { title, sub, t: 3.4, color };
  }

  // ---- dialogue
  /** What the characters know about this moment of the adventure. */
  private talkCtx(): Omit<TalkCtx, 'met'> {
    const m = this.meta;
    const p = this.player;
    const r = this.run;
    const last = m.history[0];
    return {
      runs: m.runs, wins: m.wins,
      kills: recall(m, `kill:boss${r.biome}`), deaths: recall(m, `death:boss${r.biome}`),
      heat: heat(r.curses), daily: !!r.daily, weapon: r.weapon,
      gods: [...new Set(p.boons.filter((b) => b.def.slot !== 'passive').map((b) => b.def.god))],
      lastDeath: last && !last.win ? last.cause ?? '' : '',
      hpRatio: p.hp / p.maxHp, gold: p.gold, biome: r.circle,
    };
  }

  /** A line for this moment (none in training: the characters only remember real adventures). */
  private line(key: TalkKey): string | null {
    if (this.training) return null;
    return say(this.meta, key, this.talkCtx());
  }

  private speak(name: string, text: string | null, color: string) {
    if (!text) return;
    const max = Math.min(8, 3.2 + text.length * 0.045);
    this.speech = { name, text, color, t: max, max };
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
      ['Soins reçus', pct(s.healMult)],
      ['Ruées', `${s.dashMax}`],
      ['Sursis', `${p.deathDefiance}`],
    ];
    const h = heat(this.run.curses);
    if (h > 0) stats.push(['Fardeau', `${h} (cendres ×${heatAshMult(this.run.curses).toFixed(2).replace('.', ',')})`]);
    const style = styleById(this.run.style, this.run.weapon);
    this.ui.pause({
      weapon: this.run.weapon,
      style: style.cost > 0 ? { name: style.name, desc: style.desc } : undefined,
      boons: p.boons,
      forge: [...p.forge].map((id) => FORGE.find((f) => f.id === id)).filter((x) => !!x).map((x) => ({ name: x!.name, desc: x!.desc })),
      stats,
      curses: CURSES.filter((c) => curseRank(this.run.curses, c.id) > 0).map((c) => ({ name: c.name, icon: c.icon, desc: c.desc(curseRank(this.run.curses, c.id)) })),
      info: this.training ? `Entraînement — ${B.bossName} · aucune récompense` : `${B.name} — ${this.roomLabel()} · ¤ ${p.gold} · ✦ ${this.run.ash}${this.run.daily ? ' · Défi du jour' : ''}`,
    }, () => {
      this.ui.hide();
      this.state = 'play';
    }, () => {
      this.ui.hide();
      if (this.training) { this.training = null; this.showTraining(); } else this.endRun(false, 'Abandon');
    }, this.training ? () => this.startTraining(this.training!) : undefined, () => this.showSettings(() => this.openPause()),
    () => this.ui.recap(this.log.summary(), this.run.time, 'Récapitulatif de l’aventure', () => this.openPause()));
  }

  /** Défi du jour score. */
  private dailyScore(win: boolean) {
    const r = this.run;
    return r.depth * DAILY.perRoom + r.kills * DAILY.perKill + r.guardians * DAILY.perGuardian + (win ? DAILY.win + Math.max(0, Math.round(DAILY.timeRef - r.time)) : 0);
  }

  /** An escape: counted once, when the last guardian falls (even if the mode sans fin follows). */
  private recordWin() {
    const m = this.meta;
    const r = this.run;
    if (r.escaped) return;
    r.escaped = true;
    const h = heat(r.curses);
    m.wins++;
    m.bestHeat = Math.max(m.bestHeat, h);
    this.grant([
      unlock(m, `win_${r.weapon}`),
      h >= 5 ? unlock(m, 'heat_5') : null,
      h >= 12 ? unlock(m, 'heat_12') : null,
      CURSES.every((c) => curseRank(r.curses, c.id) >= c.max) ? unlock(m, 'heat_max') : null,
      r.daily ? unlock(m, 'daily_win') : null,
    ]);
    saveMeta(m);
  }

  /** The last guardian is down: back to the surface, or on into the mode sans fin. */
  private askEndless() {
    this.openModal();
    this.recordWin();
    this.ui.confirm('Évasion réussie !', `La surface est à portée de main… mais les Profondeurs n’ont pas de fond.<br><br><b>Mode sans fin</b> : les cercles s’enchaînent, de plus en plus durs, jusqu’à votre mort. Plus aucun bienfait : seulement un Fruit d’Éther (une amélioration) après chaque gardien, celui-ci compris.`,
      'Continuer sans fin', () => {
        const r = this.run;
        r.endless = true;
        this.closeModal();
        this.openNextCircle(this.boss);
        this.showBanner('Mode sans fin', 'Choisissez le cercle suivant', '#ffcf6a');
      }, () => { this.ui.hide(); this.endRun(true); }, 'Remonter à la surface');
  }

  /** Doors to the biomes of the next circle (wrapping around in the mode sans fin).
   *  In the mode sans fin, the guardian leaves a Fruit d'Éther where it fell: the doors open once it is picked up. */
  private openNextCircle(fallen?: Boss | null) {
    const room = this.room!;
    const next = biomesOfCircle(this.run.circle + 1);
    const fruit = this.run.endless && !!fallen;
    room.doors = next.map((b, i) => ({ x: (room.w * (i + 1)) / (next.length + 1), reward: { kind: 'nextBiome', biome: b }, open: !fruit }));
    if (fruit) {
      const reward: Reward = { kind: 'fruit' };
      const { x, y } = this.freeSpot(fallen!.x, fallen!.y, 30);
      this.pickups.push({ kind: 'reward', x, y, vx: 0, vy: 0, value: 0, t: 0, reward, dead: false });
      this.fx.ring(x, y, 10, 90, rewardColor(reward), 0.6, 6);
    } else audio.play('door');
  }

  private endRun(win: boolean, cause?: string) {
    this.state = 'end';
    const m = this.meta;
    const r = this.run;
    if (r.surv) { this.endSurvivor(cause); return; }
    m.runs++;
    const h = heat(r.curses);
    // a death in the mode sans fin still ends an escape
    const escaped = win || r.endless;
    if (win) this.recordWin();
    win = escaped;
    let daily: { score: number; best: number; rank: number } | undefined;
    if (r.daily) {
      const score = this.dailyScore(win);
      const list = [...(m.daily[r.daily] ?? []), { score, depth: r.depth, time: Math.round(r.time), win, kills: r.kills }].sort((a, b) => b.score - a.score);
      m.daily[r.daily] = list.slice(0, 10);
      // keep the last 30 days only
      const dates = Object.keys(m.daily).sort();
      for (const d of dates.slice(0, Math.max(0, dates.length - 30))) delete m.daily[d];
      daily = { score, best: list[0].score, rank: list.findIndex((x) => x.score === score) + 1 };
      this.grant([unlock(m, 'daily_play')]);
    }
    // a guardian who wins has the last word
    let quote: { name: string; text: string; color: string } | undefined;
    if (cause && cause !== 'Abandon' && this.room?.kind === 'boss' && this.boss) {
      remember(m, `death:boss${r.biome}`);
      const text = this.line(`boss${r.biome}:victory`);
      if (text) quote = { name: BIOMES[r.biome].bossName, text, color: '#ff8a7a' };
    }
    const log = this.log.summary();
    m.history.unshift({
      date: new Date().toISOString(), win, weapon: r.weapon, style: r.style, heat: h, daily: r.daily,
      depth: r.depth, biome: r.biome, circle: r.circle, endless: r.endless, kills: r.kills, time: Math.round(r.time), ash: r.ash, cause,
      boons: this.player.boons.map((b) => ({ id: b.def.id, level: b.level, rarity: b.rarity })),
      forge: [...this.player.forge], bosses: log.bosses.map((b) => ({ name: b.name, time: Math.round(b.time) })),
      dealt: log.dealt.slice(0, 5), totalDealt: log.totalDealt, totalTaken: log.totalTaken,
    });
    m.history.length = Math.min(m.history.length, HISTORY_MAX);
    m.best = Math.max(m.best, r.depth);
    m.totalKills += r.kills;
    saveMeta(m);
    audio.intensity = 0;
    this.ui.endScreen(win, {
      depth: r.depth, kills: r.kills, time: r.time, ash: r.ash, biome: r.biome, endless: r.endless ? r.circle + 1 : undefined,
      weapon: r.weapon, boons: this.player.boons, cause, heat: h, daily, log, quote,
    }, () => this.goTitle());
  }

  /** Mode survie over: the best time is kept, nothing else. */
  private endSurvivor(cause?: string) {
    const m = this.meta;
    const r = this.run;
    const sv = r.surv!;
    const record = r.time > m.survivorBest;
    if (record) m.survivorBest = Math.round(r.time);
    m.survivorLevel = Math.max(m.survivorLevel, sv.level);
    m.totalKills += r.kills;
    saveMeta(m);
    audio.intensity = 0;
    this.ui.endScreen(false, {
      depth: r.depth, kills: r.kills, time: r.time, ash: 0, biome: r.biome, weapon: r.weapon, boons: this.player.boons, cause, heat: 0,
      log: this.log.summary(), survivor: { level: sv.level, best: m.survivorBest, record, bosses: sv.bosses },
    }, () => this.goTitle());
  }

  roomLabel(): string {
    if (!this.room) return '';
    if (this.run.surv) return `Survie · ${Math.floor(this.run.time / 60)}:${Math.floor(this.run.time % 60).toString().padStart(2, '0')} · Niveau ${this.run.surv.level}`;
    if (this.room.kind === 'boss') return 'Gardien';
    if (this.room.kind === 'rest') return 'Antichambre';
    if (this.room.kind === 'shop' && this.interactables.some((i) => i.kind === 'shrine')) return 'Autel du Pacte';
    const mode = this.roomMode === 'trial' ? ' · Épreuve' : this.roomMode === 'elite' ? ' · Élites' : this.roomMode === 'champion' ? ' · Champion' : '';
    const circle = this.run.endless ? ` · Cercle ${this.run.circle + 1}` : '';
    return `Salle ${this.run.roomInBiome} / ${COMBAT_ROOMS_PER_BIOME}${mode}${circle}`;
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
    this.champion = null;
    this.shop = [];
    this.pact = [];
    this.roomQuote = undefined;
    this.speech = null;
    this.roomMode = 'normal';
    this.trialT = 0;
    this.roomTime = 0;
    this.timerTick = 0;
    const run = this.run;
    if (reward?.kind === 'nextBiome') {
      run.circle++;
      run.biome = reward.biome;
      run.roomInBiome = 0;
      run.forgeTaken = false;
      run.shopSeen = false;
      run.specialSeen = [];
      audio.stopMusic();
      audio.startMusic(run.biome);
      const B = BIOMES[run.biome];
      this.showBanner(B.name, run.endless ? `Mode sans fin — cercle ${run.circle + 1}` : B.subtitle, '#e8d8b8');
    }
    const kind = reward?.kind === 'shop' || reward?.kind === 'event' ? 'shop' : reward?.kind === 'rest' ? 'rest' : reward?.kind === 'boss' ? 'boss' : reward?.kind === 'arena' ? 'arena' : 'combat';
    if (kind === 'combat' || kind === 'shop') run.roomInBiome++;
    if (kind === 'combat' && run.endless) run.endlessRooms++;
    run.depth++;
    const room = this.gen(() => { const r = new Room(kind, run.biome, run.roomInBiome, run.circle); r.render(); return r; });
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
    this.waveDelay = ROOMS.firstWaveDelay;

    if (kind === 'combat') {
      if (reward?.kind === 'trial' || reward?.kind === 'elite') {
        run.specialSeen.push(reward.kind);
        this.roomMode = reward.kind;
        this.roomReward = { kind: 'boon', god: reward.god, minRarity: (reward.kind === 'trial' ? TRIAL.minRarity : ELITE_ROOM.minRarity) as Rarity };
        if (reward.kind === 'trial') {
          this.trialT = TRIAL.duration;
          this.showBanner('Épreuve', `Survivez ${TRIAL.duration} secondes`, '#ffb347');
        } else this.showBanner('Salle d’élite', 'Les meilleurs combattants des Profondeurs', '#ffd84a');
      } else {
        // mode sans fin: no boon (the guardians leave an upgrade)
        if (run.endless) this.roomReward = null;
        else if (!reward || reward.kind === 'nextBiome') this.roomReward = this.gen(() => ({ kind: 'boon', god: pick(ELEMENTS) }));
        else this.roomReward = reward;
        if (!this.training && run.roomInBiome >= CHAMPION.room && !run.specialSeen.includes('champion')) {
          run.specialSeen.push('champion');
          this.roomMode = 'champion';
        }
      }
      this.gen(() => this.setupWaves());
    } else if (kind === 'shop') {
      if (reward?.kind === 'event') {
        run.specialSeen.push('event');
        this.interactables.push({ kind: 'shrine', x: room.w / 2, y: room.h * 0.42, r: 34, used: false });
        this.gen(() => this.buildPact());
        this.showBanner('Autel du Pacte', 'Tout pouvoir a un prix…', '#c07bff');
      } else {
        run.shopSeen = true;
        this.interactables.push({ kind: 'merchant', x: room.w / 2, y: room.h * 0.42, r: 30, used: false });
        this.gen(() => this.buildShop());
      }
      this.cleared = true;
    } else if (kind === 'rest') {
      this.interactables.push({ kind: 'fountain', x: room.w * 0.33, y: room.h * 0.45, r: 42, used: false });
      this.interactables.push({ kind: 'merchant', x: room.w * 0.68, y: room.h * 0.42, r: 30, used: false });
      this.gen(() => this.buildShop());
      this.cleared = true;
      this.showBanner('Antichambre', 'Reprenez votre souffle…', '#7ad7ff');
    } else if (kind === 'boss') {
      const c = run.curses;
      // past the last circle (mode sans fin), every guardian is tougher
      const deeper = 1 + Math.max(0, run.circle - (CIRCLES - 1)) * ENDLESS.bossHpPerCircle;
      const hpScale = (1 + curseValue(c, 'hp')) * (1 + curseValue(c, 'boss')) * deeper;
      const b = createBoss(run.biome, room.w / 2, room.h * 0.36, hpScale, run.circle);
      if (curseRank(c, 'boss') > 0) b.phase2At = CURSE_PHASE2;
      b.haste *= 1 + curseValue(c, 'haste');
      this.boss = b;
      this.enemies.push(b);
      this.log.bossStart = run.time;
      audio.play('roar');
      audio.intensity = 2;
      const B = BIOMES[run.biome];
      this.showBanner(B.bossName, this.training ? 'Entraînement — aucune récompense' : B.bossTitle, '#ff6a5a');
      this.speak(B.bossName, this.line(`boss${run.biome}:intro`), '#ff8a7a');
    } else if (kind === 'arena') {
      this.cleared = true;
    }
    this.gen(() => this.genDoors());
    if (this.cleared) for (const d of room.doors) d.open = true;
    saveMeta(this.meta);
  }

  /** Chance of an elite in the current room. */
  private eliteChance() {
    const run = this.run;
    const r = run.roomInBiome;
    if (run.circle < ELITE.fromBiome) return 0;
    if (this.roomMode === 'elite') return ELITE_ROOM.eliteChance;
    const base = ELITE.chanceBase + run.circle * ELITE.chancePerBiome;
    return base + curseValue(run.curses, 'elite');
  }

  private setupWaves() {
    const run = this.run;
    const B = BIOMES[run.biome];
    const r = run.roomInBiome;
    let nWaves = run.circle === 0 && r <= ROOMS.earlyUpTo ? ROOMS.wavesEarly : r >= ROOMS.lateFrom ? ROOMS.wavesLate : ROOMS.waves;
    if (this.roomMode === 'trial') nWaves = TRIAL.waves;
    const base = ROOMS.waveBase + r * ROOMS.wavePerRoom + run.circle * ROOMS.wavePerBiome;
    const eliteP = this.eliteChance();
    if (this.roomMode === 'champion') {
      // the champion comes alone; one ordinary wave follows
      this.waves.push([{ kind: B.champion, elite: true, champion: true }]);
      nWaves = 1;
    }
    for (let w = 0; w < nWaves; w++) this.waves.push(this.makeWave(B.pool.filter((p) => p.minDepth <= r), base * rand(1 - ROOMS.waveSpread, 1 + ROOMS.waveSpread) + w * ROOMS.wavePerIndex, eliteP));
  }

  private makeWave(pool: { kind: EnemyKind; w: number; cost: number }[], budget: number, eliteP: number) {
    const list: { kind: EnemyKind; elite: boolean; champion?: boolean }[] = [];
    while (budget > 0.5 && list.length < ROOMS.waveMaxEnemies) {
      const supports = list.filter((s) => SUPPORT_KINDS.includes(s.kind)).length;
      const allowed = supports >= ROOMS.maxSupports ? pool.filter((p) => !SUPPORT_KINDS.includes(p.kind)) : pool;
      const def = weightedPick(allowed.map((p) => ({ item: p, w: p.w })));
      const elite = chance(eliteP) && def.kind !== 'bomber';
      list.push({ kind: def.kind, elite });
      budget -= def.cost * (elite ? ROOMS.eliteCost : 1);
    }
    return list;
  }

  private spawnWave(list: { kind: EnemyKind; elite: boolean; champion?: boolean }[]) {
    const room = this.room!;
    const p = this.player;
    const hpScale = this.mobHpScale();
    const c = this.run.curses;
    for (const s of list) {
      let x = room.w / 2;
      let y = room.h / 2;
      for (let i = 0; i < 50; i++) {
        const tx = rand(80, room.w - 80);
        const ty = rand(110, room.h - 110);
        const minD = s.champion ? MOBS.spawnDistChampion : RANGED_KINDS.includes(s.kind) ? MOBS.spawnDistRanged : MOBS.spawnDist;
        if (dist(tx, ty, p.x, p.y) < minD) continue;
        if (!room.isFree(tx, ty, s.champion ? 50 : 30)) continue;
        if (this.enemies.some((e) => dist(e.x, e.y, tx, ty) < MOBS.spawnSpacing)) continue;
        x = tx;
        y = ty;
        break;
      }
      const e = createEnemy(s.kind, x, y, hpScale, this.run.circle);
      const affixes = shuffle(AFFIXES.map((a) => a.id)) as Affix[];
      if (s.champion) {
        e.makeChampion(affixes.slice(0, 2));
        this.champion = e;
        this.showBanner(`Champion : ${e.name}`, e.affixes.map((a) => AFFIXES.find((x) => x.id === a)!.name).join(' · '), '#ffd84a');
      } else if (s.elite) e.makeElite(affixes.slice(0, 1));
      else if (curseValue(c, 'armor') > 0) { e.maxArmor = Math.round(e.maxHp * curseValue(c, 'armor')); e.armor = e.maxArmor; }
      e.haste *= 1 + curseValue(c, 'haste');
      this.enemies.push(e);
    }
    audio.play('spawn');
  }

  private genDoors() {
    const room = this.room!;
    const run = this.run;
    const doors: Reward[] = [];
    if (room.kind === 'boss' || room.kind === 'arena') {
      // added on victory
    } else if (run.endless) {
      // mode sans fin: straight on to the guardian
      doors.push(run.roomInBiome >= COMBAT_ROOMS_PER_BIOME ? { kind: 'boss' } : { kind: 'onward' });
    } else if (room.kind === 'rest') {
      doors.push({ kind: 'boss' });
    } else if (run.roomInBiome >= COMBAT_ROOMS_PER_BIOME) {
      doors.push({ kind: 'rest' });
    } else {
      const n = weightedPick(ROOMS.doorCount.map(([item, w]) => ({ item, w })));
      const W = ROOMS.doorWeight;
      const gods = shuffle([...ELEMENTS]);
      const used = new Set<string>();
      const seen = (k: string) => used.has(k) || run.specialSeen.includes(k);
      const r = run.roomInBiome;
      for (let i = 0; i < n; i++) {
        const opts: { item: Reward['kind']; w: number }[] = [
          { item: 'boon', w: W.boon },
          { item: 'maxhp', w: used.has('maxhp') ? 0 : W.maxhp },
          { item: 'gold', w: used.has('gold') ? 0 : W.gold },
          { item: 'ash', w: used.has('ash') ? 0 : W.ash },
          { item: 'forge', w: !run.forgeTaken && !used.has('forge') && r >= 2 ? W.forge : 0 },
          { item: 'fruit', w: this.player.boons.some((b) => !b.def.unique) && !used.has('fruit') ? W.fruit : 0 },
          { item: 'shop', w: !run.shopSeen && !used.has('shop') && r >= 2 && r <= 4 ? W.shop : 0 },
          { item: 'trial', w: !seen('trial') && r >= 2 && r <= COMBAT_ROOMS_PER_BIOME - 2 ? W.trial : 0 },
          { item: 'elite', w: !seen('elite') && r >= 2 && run.circle >= ELITE.fromBiome ? W.elite : 0 },
          { item: 'event', w: !seen('event') && r >= 1 && r <= 4 ? W.event : 0 },
        ];
        const k = weightedPick(opts);
        used.add(k);
        if (k === 'boon' || k === 'trial' || k === 'elite') doors.push({ kind: k, god: gods.pop() ?? 'fire' });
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
    if (this.roomMode === 'trial') {
      const v = this.addGold(TRIAL.gold);
      this.fx.text(this.player.x, this.player.y - 96, `Épreuve réussie : +${v} ¤`, '#ffb347', 20, 1.6);
    }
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
      this.log.bosses.push({ name: b.name, time: t });
      this.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, `Entraînement · ${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`, '#ffcf6a');
      this.trainEndT = 2.6;
      return;
    }
    if (this.run.surv) { this.survivorBossDown(b); return; }
    this.log.bosses.push({ name: b.name, time: this.run.time - this.log.bossStart });
    this.run.guardians++;
    this.speak(b.name, this.line(`boss${b.biome}:defeat`), '#ffcf6a');
    remember(this.meta, `kill:boss${b.biome}`);
    this.player.heal(this.player.maxHp * BOSS.victoryHeal, this);
    this.addAsh(b.ash, b.x, b.y - 80);
    this.grant([unlock(this.meta, `boss_${b.biome}`)]);
    const last = !this.run.endless && this.run.circle >= CIRCLES - 1;
    this.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, last ? 'La surface vous attend…' : 'Choisissez le cercle suivant.', '#ffcf6a');
    if (last) this.victoryT = 3.2;
    else this.openNextCircle(b);
  }

  // =====================================================================
  // Rewards
  // =====================================================================
  private greed() { return 1 + metaLvl(this.meta, 'greed') * META.greedGold; }

  /** Scales a resource gain by RESOURCE_MULT; random rounding keeps a single coin worth 0.8 on average. */
  private scaleGain(n: number) {
    return Math.floor(n * RESOURCE_MULT + Math.random());
  }

  addGold(n: number) {
    if (this.training || this.run.surv) return 0;
    const v = this.scaleGain(n * this.greed());
    this.player.gold += v;
    return v;
  }

  addAsh(n: number, x?: number, y?: number) {
    if (this.training || this.run.surv) return;
    // Fardeau: every point of curses raises the ash earned
    const v = this.scaleGain(n * heatAshMult(this.run.curses) * RUN.ashMult);
    if (v <= 0) return;
    this.meta.ash += v;
    this.run.ash += v;
    if (x !== undefined && y !== undefined) this.fx.text(x, y, `+${v} ✦`, '#ff9a6a', 20, 1.2);
  }

  private claimReward(r: Reward) {
    const p = this.player;
    switch (r.kind) {
      case 'boon': this.offerBoon(r.god, undefined, r.minRarity ?? 0); break;
      case 'maxhp':
        p.baseMaxHp += RUN.maxHpGain;
        p.recompute(); // recompute already raises hp by the max-HP gain
        this.fx.text(p.x, p.y - 60, `+${RUN.maxHpGain} PV max`, '#ff6a7a', 24, 1.4);
        audio.play('heal');
        break;
      case 'gold': {
        const v = this.addGold(randInt(RUN.goldRewardMin, RUN.goldRewardMax) + this.run.depth * RUN.goldRewardPerRoom);
        this.fx.text(p.x, p.y - 60, `+${v} ¤`, '#ffcf3a', 24, 1.4);
        audio.play('coin');
        break;
      }
      case 'ash':
        this.addAsh(RUN.ashRewardBase + this.run.depth * RUN.ashRewardPerRoom, p.x, p.y - 60);
        audio.play('boon');
        break;
      case 'forge': this.offerForge(); break;
      case 'fruit': this.offerFruit(); break;
      default: break;
    }
  }

  offerBoon(god: Element, after?: () => void, minRarity: Rarity = 0) {
    const offers = this.gen(() => makeOffer(god, this.player.boons, metaLvl(this.meta, 'favor'), minRarity));
    if (offers.length === 0) {
      const v = this.addGold(RUN.noBoonGold);
      this.fx.text(this.player.x, this.player.y - 60, `${GODS[god].name} n'a plus rien à offrir : +${v} ¤`, '#ffcf3a', 18, 2);
      after?.();
      return;
    }
    audio.play('boon');
    this.boonQuote = this.line(`${god}:offer`);
    this.openModal();
    this.showBoonChoice(offers, () => makeOffer(god, this.player.boons, metaLvl(this.meta, 'favor'), minRarity), after);
  }

  /** remake draws a new offer of the same kind (Fil du Destin) */
  /** `perks` (mode survie): aptitudes shown with the boons; a reroll takes the new ones from this.levelPerks. */
  private showBoonChoice(offers: Offer[], remake: () => Offer[], after?: () => void, title?: string, perks?: PerkDef[]) {
    const reroll = this.run.rerolls > 0 ? {
      left: this.run.rerolls,
      go: () => {
        const next = this.gen(remake);
        if (next.length === 0) return;
        this.run.rerolls--;
        audio.play('boon');
        this.showBoonChoice(next, remake, after, title, perks ? this.levelPerks : undefined);
      },
    } : undefined;
    const pk = perks ?? [];
    const ranks = this.player.perks;
    this.ui.boonChoice(offers, this.player.boons, (o) => this.pickOffer(o, offers, remake, after, title, perks), title, title ? null : this.boonQuote, reroll,
      pk.map((def) => ({ def, rank: perkRank(ranks, def.id), max: SURVIVOR.perks[def.id].max })), (i) => this.takePerk(pk[i], after));
  }

  /** A third boon in a full slot asks which one to replace. */
  private pickOffer(o: Offer, offers: Offer[], remake: () => Offer[], after?: () => void, title?: string, perks?: PerkDef[]) {
    const existing: OwnedBoon[] = this.player.inSlot(o.def.slot);
    if (o.def.slot !== 'passive' && !o.upgrade && existing.length >= SLOT_CAP) {
      audio.play('deny', 0.6);
      this.ui.replacePrompt(o, existing, (i) => this.takeBoon(o, after, existing[i].def.id), () => this.showBoonChoice(offers, remake, after, title, perks));
      return;
    }
    this.takeBoon(o, after);
  }

  /** Mode survie: one rank of an aptitude, for this run. */
  private takePerk(def: PerkDef, after?: () => void) {
    const p = this.player;
    p.perks[def.id] = perkRank(p.perks, def.id) + 1;
    if (def.id === 'vigor') p.baseMaxHp += SURVIVOR.perks.vigor.hp;
    p.recompute();
    if (def.id === 'dash') p.dashCharges = p.stats.dashMax;
    if (def.id === 'cast') p.castAmmo = p.stats.castMax;
    this.fx.burst(p.x, p.y, 40, '#6affc8', 400, 3, 0.8);
    this.fx.ring(p.x, p.y, 10, 120, '#6affc8', 0.6, 6);
    audio.play('heal');
    this.closeModal();
    after?.();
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

  private offerFruit(after?: () => void) {
    const offers = this.gen(() => makeUpgradeOffer(this.player.boons));
    if (offers.length === 0) { this.addGold(50); return; }
    this.openModal();
    this.showBoonChoice(offers, () => makeUpgradeOffer(this.player.boons), after, 'Fruit d’Éther');
  }

  /** Three upgrades of your weapon; false when none is left. */
  private offerForge(title = 'Marteau de la Forge') {
    const p = this.player;
    this.run.forgeTaken = true;
    const opts = this.gen(() => shuffle(FORGE.filter((f) => f.weapon === p.weapon && !p.forge.has(f.id))).slice(0, 3));
    if (opts.length === 0) { this.addGold(80); return false; }
    this.openModal();
    this.ui.choice(title, `Modifiez durablement votre ${WEAPONS[p.weapon].name}.`, '#c8d0e0',
      opts.map((f) => ({ name: f.name, desc: f.desc, color: '#c8d0e0', tag: 'Arme' })),
      (i) => {
        p.forge.add(opts[i].id);
        this.discover(opts[i].id);
        p.recompute();
        audio.play('buy');
        this.fx.burst(p.x, p.y, 30, '#e0e8ff', 300, 3, 0.6);
        this.closeModal();
      });
    return true;
  }

  private buildShop() {
    const p = this.player;
    const gods = shuffle([...ELEMENTS]);
    const items: ShopItem[] = [];
    const price = (n: number) => this.goldPrice(n); // Usure
    const heal: ShopItem = {
      opt: { name: 'Potion de Sang', desc: `Restaure <b>${Math.round(SHOP.potionHeal * 100)}%</b> de vos PV.`, color: '#ff5a6a', tag: 'Soin', price: price(SHOP.potion) },
      buy: () => { p.heal(p.maxHp * SHOP.potionHeal, this); audio.play('heal'); }, sold: false,
    };
    items.push(heal);
    const extras: ShopItem[] = [];
    for (let i = 0; i < 2; i++) {
      const god = gods[i];
      extras.push({
        opt: { name: `Bienfait ${deName(GODS[god].name)}`, desc: `Choisissez parmi 3 bienfaits ${deName(GODS[god].name)}, ${GODS[god].title}.`, color: GODS[god].color, tag: 'Bienfait', price: price(SHOP.boon) },
        buy: () => this.offerBoon(god, () => this.reopenShop()), sold: false,
      });
    }
    extras.push({
      opt: { name: 'Cœur de Titan', desc: `<b>+${RUN.maxHpGain}</b> PV max.`, color: '#ff4a5a', tag: 'Vitalité', price: price(SHOP.heart) },
      buy: () => { p.baseMaxHp += RUN.maxHpGain; p.recompute(); audio.play('heal'); }, sold: false,
    });
    if (p.boons.some((b) => !b.def.unique)) {
      extras.push({
        opt: { name: 'Fruit d’Éther', desc: 'Renforcez un de vos bienfaits d’un niveau.', color: '#9cff5a', tag: 'Amélioration', price: price(SHOP.fruit) },
        buy: () => {
          const offers = this.gen(() => makeUpgradeOffer(p.boons));
          if (offers.length) { this.openModal(); this.showBoonChoice(offers, () => makeUpgradeOffer(p.boons), () => this.reopenShop(), 'Fruit d’Éther'); }
        }, sold: false,
      });
    }
    items.push(...shuffle(extras).slice(0, 3));
    this.shop = items;
  }

  /** A price in gold, raised by Usure (Marchand and Autel du Pacte). */
  private goldPrice(n: number) {
    return Math.round(n * (1 + curseValue(this.run.curses, 'price')));
  }

  /** Autel du Pacte: three trade-offs drawn from the list (PACT in balance.ts). */
  private buildPact() {
    const p = this.player;
    const tribute = this.goldPrice(PACT.goldForLevel);
    const rite = this.goldPrice(PACT.healCost);
    const all = [
      { name: 'Pacte de Sang', desc: `Perdez <b>${PACT.bloodMaxHp}</b> PV max. Recevez un bienfait <b>${RARITY[PACT.bloodMinRarity].name}</b> ou mieux d’un dieu au hasard.`,
        can: () => p.maxHp > PACT.bloodMaxHp + PACT.minMaxHpLeft,
        apply: () => { p.baseMaxHp -= PACT.bloodMaxHp; p.recompute(); this.offerBoon(pick(ELEMENTS), undefined, PACT.bloodMinRarity as Rarity); } },
      { name: 'Tribut d’Or', desc: `Payez <b>${tribute}</b> ¤. Renforcez un de vos bienfaits d’un niveau.`,
        can: () => p.gold >= tribute && p.boons.some((b) => !b.def.unique),
        apply: () => { p.gold -= tribute; this.offerFruit(); } },
      { name: 'Chair pour l’Or', desc: `Perdez <b>${Math.round(PACT.fleshHpShare * 100)} %</b> de vos PV actuels. Recevez <b>${PACT.fleshGold}</b> ¤.`,
        can: () => p.hp > PACT.fleshMinHp,
        apply: () => { p.hp = Math.max(1, Math.round(p.hp * (1 - PACT.fleshHpShare))); const v = this.addGold(PACT.fleshGold); this.fx.text(p.x, p.y - 60, `+${v} ¤`, '#ffcf3a', 22, 1.4); this.closeModal(); } },
      { name: 'Offrande de Cendres', desc: `Perdez <b>${PACT.ashMaxHp}</b> PV max. Recevez <b>${PACT.ashGain}</b> cendres.`,
        can: () => p.maxHp > PACT.ashMaxHp + PACT.minMaxHpLeft && !this.training,
        apply: () => { p.baseMaxHp -= PACT.ashMaxHp; p.recompute(); this.addAsh(PACT.ashGain, p.x, p.y - 60); this.closeModal(); } },
      { name: 'Rite de Guérison', desc: `Payez <b>${rite}</b> ¤. Restaurez <b>${Math.round(PACT.healShare * 100)} %</b> de vos PV.`,
        can: () => p.gold >= rite && p.hp < p.maxHp,
        apply: () => { p.gold -= rite; p.heal(p.maxHp * PACT.healShare, this); audio.play('heal'); this.closeModal(); } },
    ];
    this.pact = shuffle(all).slice(0, PACT.offers);
  }

  private showPact(it: Interactable) {
    this.openModal();
    const opts: ChoiceOption[] = this.pact.map((o) => ({ name: o.name, desc: o.desc + (o.can() ? '' : '<br><i>Impossible pour le moment.</i>'), color: o.can() ? '#c07bff' : '#5a4a60', tag: 'Pacte' }));
    opts.push({ name: 'Refuser', desc: 'Partir sans rien sceller. L’autel restera disponible.', color: '#8a7a6a' });
    if (this.roomQuote === undefined) this.roomQuote = this.line('pact:offer');
    this.ui.choice('Autel du Pacte', `${this.roomQuote ? `« ${this.roomQuote} »<br>` : ''}Un seul pacte peut être scellé.`, '#c07bff', opts, (i) => {
      const o = this.pact[i];
      if (!o) { this.closeModal(); return; }
      if (!o.can()) { audio.play('deny'); return; }
      it.used = true;
      audio.play('doom', 0.7);
      this.fx.burst(it.x, it.y - 30, 40, '#c07bff', 300, 3, 0.8);
      this.ui.hide();
      this.state = 'play';
      o.apply();
    });
  }

  private reopenShop() {
    this.openModal();
    this.showShop();
  }

  private showShop() {
    if (this.roomQuote === undefined) this.roomQuote = this.line('merchant:shop');
    this.ui.shop(this.roomQuote, this.player.gold, this.shop.map((s) => ({ ...s.opt, disabled: s.sold })), (i) => {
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
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r, dmg: dmg * m, life: o.life ?? BULLETS.life, color, dead: false,
      turn: o.turn, delay: o.delay, launch: o.launch, lead: o.lead, ang, shape: o.shape, age: 0,
      // half of all enemy bullets are reinforced and shrug off melee swings
      hard: o.hard ?? (this.bulletSerial++ % 2 === 1),
      burst: o.burst ? { ...o.burst, dmg: o.burst.dmg * m } : undefined,
      by: this.curBy || undefined,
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
    const by = o.by ?? (this.curBy || undefined);
    t.onDone = () => {
      if (dmg > 0) {
        const hex = rgbHex(t.color);
        const p = this.player;
        let hit = false;
        if (p.alive) {
          const d = dist(t.x, t.y, p.x, p.y);
          if (kind === 'circle' || kind === 'ring') hit = d < t.r + p.r * HIT_GRACE.circle;
          else if (kind === 'line') hit = distToSegment(p.x, p.y, t.x, t.y, t.x + Math.cos(t.ang) * t.r, t.y + Math.sin(t.ang) * t.r) < t.w + p.r * HIT_GRACE.line;
          else hit = d < t.r + p.r * HIT_GRACE.cone && (d < p.r + 10 || Math.abs(angleDiff(t.ang, angleTo(t.x, t.y, p.x, p.y))) < t.w + Math.asin(Math.min(1, p.r / Math.max(d, 1))) * 0.6);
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
        if (hit) this.damagePlayer(dmg, t.x, t.y, by);
      }
      o.onBoom?.();
    };
    this.telegraphs.push(t);
    return t;
  }

  /** Lingering hazard on the floor. */
  addPool(x: number, y: number, r: number, life: number, dmg: number, color: string, name?: string) {
    this.pools.push({ x, y, r, life, max: life, dmg: dmg * this.dmgMult, color, name: name ?? (this.curBy || undefined) });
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
    const e = createEnemy(kind, x, y, this.mobHpScale(), this.run.circle);
    e.haste *= 1 + curseValue(this.run.curses, 'haste');
    if (minion) { e.minion = true; e.ash = 0; e.gold = 0; }
    this.enemies.push(e);
    return e;
  }

  /** Room enemies: base HP bonus, then a gentle per-room growth; outside boss fights, MOB_HP_MULT on top; Chair de Pierre on everything. */
  private mobHpScale() {
    const roomMul = this.room?.kind === 'boss' ? 1 : MOB_HP_MULT;
    return MOBS.baseHp * roomMul * (1 + Math.max(0, this.run.depth - 1) * MOBS.hpPerRoom) * (1 + curseValue(this.run.curses, 'hp')) * this.dangerHp();
  }

  /** Mode sans fin (per room) and mode survie (per minute): enemies get tougher… */
  private dangerHp() {
    const r = this.run;
    if (r.surv) return 1 + (r.time / 60) * SURVIVOR.hpPerMinute;
    return r.endless ? 1 + r.endlessRooms * ENDLESS.hpPerRoom : 1;
  }

  /** …and hit harder. */
  private dangerDmg() {
    const r = this.run;
    if (r.surv) return SURVIVOR.dmgStart + (r.time / 60) * SURVIVOR.dmgPerMinute;
    return r.endless ? 1 + r.endlessRooms * ENDLESS.dmgPerRoom : 1;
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

  /** Warning of a burst of projectiles: the lane of each one, from (x, y), for `delay` seconds. */
  rays(x: number, y: number, angs: number[], o: { inner: number; len: number; w: number; delay: number; color: string }): Telegraph {
    const t: Telegraph = { kind: 'rays', x, y, r: o.len, ang: 0, w: o.w, angs, inner: o.inner, t: 0, max: Math.max(0.05, o.delay), color: o.color };
    this.telegraphs.push(t);
    return t;
  }

  castColor() {
    const se = this.player.slotElements('cast')[0];
    return se ? GODS[se.el].color : '#ff4a8a';
  }

  throwCast(x: number, y: number, ang: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    this.projs.push({ kind: 'cast', x: x + c * 20, y: y - 6 + s * 20, vx: c * CAST.speed, vy: s * CAST.speed, r: CAST.r, dmg: CAST.dmg, slot: 'cast', pierce: 0, life: CAST.life, knock: CAST.knock, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: this.castColor() });
    audio.play('shoot');
    audio.play('arrow', 0.6);
  }

  shootArrow(x: number, y: number, ang: number, dmg: number, slot: Slot, pierce: number, perfect: boolean, speed: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const pr = this.player.forge.has('bow_pierce') ? Infinity : pierce;
    this.projs.push({ kind: 'arrow', x: x + c * 16, y: y - 8 + s * 16, vx: c * speed, vy: s * speed, r: BOW.arrowRadius, dmg, slot, pierce: pr, life: BOW.arrowLife, knock: BOW.arrowKnock, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: perfect ? '#ffffff' : '#d6b4ff', perfect });
  }

  /** Hache du Ressac: flies out to AXE.range, then homes back to the player (see updateAxe). */
  throwAxe(x: number, y: number, ang: number, dmg: number, speedMult: number, bounces: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const spd = AXE.speed * speedMult;
    this.projs.push({ kind: 'axe', x: x + c * 20, y: y - 10 + s * 20, vx: c * spd, vy: s * spd, r: AXE.r, dmg, slot: 'attack', pierce: Infinity, life: Infinity, knock: AXE.knock, hit: new Set(), returning: false, travelled: 0, maxDist: AXE.range, dead: false, color: '#9fffe8', spd, bounce: bounces });
  }

  /** Axes still in flight (the player holds the others). */
  axesOut() {
    return this.projs.filter((q) => q.kind === 'axe' && !q.dead).length;
  }

  /** Attaque puissante with an axe in flight: every axe comes straight back, faster and harder (see updateAxe). */
  recallAxes() {
    for (const q of this.projs) {
      if (q.kind !== 'axe' || q.dead) continue;
      q.recalled = true;
      q.returning = true;
      q.hit = new Set();
      this.fx.ring(q.x, q.y, 6, 50, '#9fffe8', 0.25, 4);
    }
    audio.play('swingHeavy', 0.7);
  }

  private updateAxe(pr: PlayerProj, dt: number) {
    const p = this.player;
    const room = this.room!;
    const turn = () => { pr.returning = true; pr.hit = new Set(); };
    if (pr.returning) {
      const sp = pr.recalled ? AXE.recallSpeed : pr.spd ?? AXE.speed;
      const a = angleTo(pr.x, pr.y, p.x, p.y - 10);
      pr.vx = Math.cos(a) * sp;
      pr.vy = Math.sin(a) * sp;
      if (dist(pr.x, pr.y, p.x, p.y - 10) < AXE.catchR + sp * dt) { pr.dead = true; audio.play('pop', 0.5); return; }
    } else if (pr.travelled >= pr.maxDist) turn();
    const px = pr.x;
    const py = pr.y;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.travelled += Math.hypot(pr.vx, pr.vy) * dt;
    if (Math.random() < 0.6) this.fx.particle({ x: pr.x, y: pr.y, color: '#9fffe8', size: 2, life: 0.25 });
    // a wall sends it back; on its way back it flies over everything
    if (!pr.returning) {
      for (const s of [...room.walls, ...room.obstacles]) {
        if (this.circleInRect(pr.x, pr.y, pr.r * 0.4, s)) { pr.x = px; pr.y = py; turn(); this.fx.burst(px, py, 6, '#9fffe8', 160, 2, 0.25); break; }
      }
    }
    for (const e of this.enemies) {
      if (!this.targetable(e) || pr.hit.has(e)) continue;
      if (dist(pr.x, pr.y, e.x, e.y - e.r * 0.4) > e.r + pr.r) continue;
      pr.hit.add(e);
      const l = Math.hypot(pr.vx, pr.vy) || 1;
      // the way back hits softer, unless recalled
      const dmg = !pr.returning ? pr.dmg : pr.dmg * (pr.recalled ? AXE.recallMult : AXE.returnMult);
      this.damageEnemy(e, dmg, { slot: 'attack', knock: pr.knock, kx: pr.vx / l, ky: pr.vy / l, fromX: pr.x - pr.vx * 0.05, fromY: pr.y - pr.vy * 0.05 });
      // Hache Ricochet: on to the nearest enemy not hit yet on this way
      if (!pr.returning && (pr.bounce ?? 0) > 0) {
        const next = this.nearestEnemy(e.x, e.y, AXE.bounceRange, pr.hit);
        if (next) {
          pr.bounce!--;
          const a = angleTo(pr.x, pr.y, next.x, next.y - next.r * 0.4);
          const sp = Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(a) * sp;
          pr.vy = Math.sin(a) * sp;
          pr.travelled = 0;
          pr.maxDist = dist(pr.x, pr.y, next.x, next.y) + e.r + 40;
          this.fx.burst(pr.x, pr.y, 6, '#9fffe8', 200, 2, 0.2);
        }
      }
    }
    for (const u of room.urns) if (u.alive && dist(pr.x, pr.y, u.x, u.y) < u.r + pr.r) this.breakUrn(u);
  }

  shootWave(x: number, y: number, ang: number) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const F = FORGE_VALUES;
    this.projs.push({ kind: 'wave', x: x + c * 40, y: y + s * 40, vx: c * F.waveSpeed, vy: s * F.waveSpeed, r: F.waveR, dmg: F.waveDmg, slot: 'attack', pierce: Infinity, life: F.waveLife, knock: F.waveKnock, hit: new Set(), returning: false, travelled: 0, maxDist: 0, dead: false, color: '#ffb070' });
  }

  dashBlast(x: number, y: number, el: Element, value: number) {
    const col = GODS[el].color;
    const R = DASH_BLAST.radius;
    this.fx.ring(x, y, 10, R, col, 0.35, 6);
    this.fx.flash(x, y, R, col + '88', 0.2);
    this.fx.burst(x, y, 18, col, 350, 3, 0.45);
    audio.play(el === 'fire' ? 'burn' : el === 'ice' ? 'freeze' : el === 'lightning' ? 'zap' : el === 'wind' ? 'wind' : 'doom', 0.7);
    for (const e of this.enemies) {
      if (!this.targetable(e) || dist(x, y, e.x, e.y) > R + e.r) continue;
      const a = angleTo(x, y, e.x, e.y);
      if (el === 'lightning') this.fx.bolt(x, y - 10, e.x, e.y - 10, col, 3, 0.2);
      if (el !== 'shadow') this.damageEnemy(e, value, { slot: null, elem: el, knock: el === 'wind' ? DASH_BLAST.windKnock : DASH_BLAST.knock, kx: Math.cos(a), ky: Math.sin(a), src: 'Ruée' });
      if (!e.alive) continue;
      if (el === 'fire') this.applyElement(e, 'fire', value * DASH_BLAST.fireBurn, Math.cos(a), Math.sin(a));
      else if (el === 'ice') this.applyElement(e, 'ice', 0, 0, 0);
      else if (el === 'wind') this.windHit(e, value);
      else if (el === 'shadow') this.applyElement(e, 'shadow', value, 0, 0);
    }
  }

  explodeBomber(e: Enemy) {
    if (!e.alive) return;
    e.alive = false;
    const R = MOBS.bomberRadius;
    this.fx.flash(e.x, e.y, R * 1.3, 'rgba(255,160,60,0.9)', 0.3);
    this.fx.ring(e.x, e.y, 10, R, '#ffb050', 0.35, 8);
    this.fx.burst(e.x, e.y, 30, '#ffa040', 400, 4, 0.6);
    this.fx.burst(e.x, e.y, 10, 'rgba(80,60,50,0.8)', 150, 10, 0.8, 'smoke', false);
    audio.play('explode');
    this.shake(7, 0.2);
    const p = this.player;
    if (dist(e.x, e.y, p.x, p.y) < R + p.r * 0.5) this.damagePlayer(MOBS.bomberDmg + e.tier * MOBS.bomberDmgPerBiome, e.x, e.y, e.name);
    for (const o of this.enemies) if (o !== e && this.targetable(o) && dist(e.x, e.y, o.x, o.y) < R + o.r) this.damageEnemy(o, MOBS.bomberDmgToEnemies, { slot: null, raw: true, color: '#ffb050', src: 'Explosions ennemies' });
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
    amt *= options.shake;
    if (amt <= 0) return;
    this.shakeAmt = Math.max(this.shakeAmt, amt);
    this.shakeT = Math.max(this.shakeT, t);
  }

  // =====================================================================
  // Damage
  // =====================================================================
  damageEnemy(e: Enemy, base: number, o: { slot: Slot | null; raw?: boolean; elem?: Element; procOnce?: Set<Enemy>; knock?: number; kx?: number; ky?: number; color?: string; small?: boolean; noFlash?: boolean; heavy?: boolean; noProc?: boolean; fromX?: number; fromY?: number; src?: string }) {
    if (!this.targetable(e)) return;
    const s = this.player.stats;
    const p = this.player;
    let dmg = base;
    let crit = false;
    let blocked = false;
    // elemental damage (boon procs) is reduced by the target's resistance
    if (o.elem) dmg *= 1 - e.resistTo(o.elem);
    if (e.offBalance > 0) dmg *= 1 + OFF_BALANCE_DMG;
    // Faucheuse and Choc Thermique: on every damage you deal
    if (s.reaper > 0 && e.hp < e.maxHp * REAPER_THRESHOLD) dmg *= 1 + s.reaper;
    const thermal = p.passive('duo_fire_ice');
    if (thermal > 0 && e.burnT > 0 && e.chillT > 0) dmg *= 1 + thermal / 100;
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
      // Œil du Cyclone: right after a dash
      if (p.cycloneT > 0) dmg *= 1 + s.cyclone;
      if (Math.random() < s.crit) { dmg *= PLAYER.critMult; crit = true; }
    }
    dmg = Math.max(1, Math.round(dmg));
    e.sinceHit = 0;
    this.log.deal(o.src ?? this.sourceName(o.slot, o.elem), Math.min(dmg, Math.max(0, e.hp) + e.armor), this.run.time);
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
      const k = o.knock * (1 - e.heavy) * (blocked ? MOBS.knightBlockKnock : 1);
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

  /** Damage log label of a hit. */
  private sourceName(slot: Slot | null, elem?: Element): string {
    if (slot && slot !== 'passive') return SLOT_LABEL[slot];
    if (elem) return ELEM_LABEL[elem];
    return 'Autre';
  }

  applyElement(e: Enemy, el: Element, power: number, kx: number, ky: number, stacks = 1) {
    if (!e.alive) return;
    switch (el) {
      case 'fire':
        e.burnDps = Math.min(e.burnDps + power, Math.max(power * BURN.maxStacks, e.burnDps));
        e.burnT = BURN.duration;
        break;
      case 'ice':
        e.chill = Math.min(SHATTER_STACKS, e.chill + stacks);
        e.chillT = ICE.duration;
        if (e.chill >= SHATTER_STACKS) this.shatter(e);
        break;
      case 'lightning':
        this.chainLightning(e, power);
        break;
      case 'wind':
        if (kx || ky) { e.kvx += kx * WIND_KNOCK * (1 - e.heavy); e.kvy += ky * WIND_KNOCK * (1 - e.heavy); }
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
    e.windSlam = WIND_WINDOW;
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
    const p = this.player;
    const dmg = e.windSlamDmg + p.passive('duo_ice_wind');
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
        const k = WIND_CARRY * (1 - other.heavy);
        other.kvx += e.kvx * k;
        other.kvy += e.kvy * k;
        e.kvx *= WIND_KEEP;
        e.kvy *= WIND_KEEP;
        // the struck enemy can carry on into a third one, for less
        if (other.alive && other.windSlam <= 0) { other.windSlam = WIND_CHAIN_WINDOW; other.windSlamDmg = dmg * WIND_CHAIN_DMG; }
      }
    }
    // ---- Alliances triggered by an impact
    const struck = other ? [e, other] : [e];
    if (p.passive('duo_ice_wind') > 0) for (const t of struck) this.applyElement(t, 'ice', 0, 0, 0, ICE.blizzardStacks);
    const doom = p.passive('duo_wind_shadow');
    if (doom > 0) for (const t of struck) this.applyElement(t, 'shadow', doom, 0, 0);
    const storm = p.passive('duo_light_wind');
    if (storm > 0 && e.alive) this.chainLightning(e, storm, 'Alliances');
    const fire = p.passive('duo_fire_wind');
    if (fire > 0) {
      this.fx.flash(x, y, FIRESTORM_RADIUS, 'rgba(255,140,60,0.8)', 0.25);
      this.fx.ring(x, y, 8, FIRESTORM_RADIUS, '#ff8a3a', 0.3, 5);
      for (const o of this.enemies) {
        if (!this.targetable(o) || dist(x, y, o.x, o.y) > FIRESTORM_RADIUS + o.r) continue;
        this.damageEnemy(o, fire, { slot: null, raw: true, elem: 'fire', color: '#ff9a4a', src: 'Alliances' });
        this.applyElement(o, 'fire', fire * FIRESTORM_BURN, 0, 0);
      }
    }
  }

  private shatter(e: Enemy) {
    e.chill = 0;
    e.chillT = 0;
    const p = this.player;
    const R = ICE.shatterRadius + p.stats.shatterRadius;
    const dmg = ICE.shatterDmg + p.stats.shatterBonus;
    const doom = p.passive('duo_ice_shadow');
    this.fx.burst(e.x, e.y - e.r, 30, '#bff2ff', 380, 4, 0.6, 'shard');
    this.fx.ring(e.x, e.y, 10, R, '#9fe9ff', 0.35, 6);
    this.fx.text(e.x, e.y - e.r * 2 - 24, 'Éclat !', '#9fe9ff', 18, 0.9);
    audio.play('shatter');
    for (const o of this.enemies) {
      if (!this.targetable(o) || dist(e.x, e.y, o.x, o.y) >= R + o.r) continue;
      this.damageEnemy(o, dmg, { slot: null, raw: true, elem: 'ice', color: '#9fe9ff' });
      if (doom > 0) this.applyElement(o, 'shadow', doom, 0, 0);
    }
  }

  chainLightning(first: Enemy, dmg: number, src = 'Éclair') {
    const p = this.player;
    const hit = new Set<Enemy>();
    let cur: Enemy | null = first;
    let px = first.x;
    let py = first.y - 300;
    const plasma = p.passive('duo_fire_light');
    const supra = p.passive('duo_ice_light');
    const judge = p.passive('duo_light_shadow');
    audio.play('zap', 0.7);
    for (let i = 0; i < CHAIN.bounces + p.stats.chainExtra && cur; i++) {
      hit.add(cur);
      this.fx.bolt(px, py, cur.x, cur.y - cur.r * 0.6, '#ffe14a', i === 0 ? 3 : 2.5, 0.2);
      this.fx.flash(cur.x, cur.y - cur.r * 0.6, 50, 'rgba(255,240,120,0.7)');
      const target: Enemy = cur;
      px = target.x;
      py = target.y - target.r * 0.6;
      const frozen = target.chillT > 0;
      this.damageEnemy(target, dmg * (supra > 0 && frozen ? 1 + supra / 100 : 1), { slot: null, raw: true, elem: 'lightning', color: '#ffe14a', small: false, noFlash: false, src });
      if (target.alive) {
        if (plasma > 0) this.applyElement(target, 'fire', plasma, 0, 0);
        if (supra > 0) this.applyElement(target, 'ice', 0, 0, 0, ICE.supraStacks);
        if (judge > 0 && target.doomT > 0) { target.doomCap += judge; target.doomDmg = Math.min(target.doomCap, target.doomDmg + judge); }
      }
      cur = this.nearestEnemy(px, py, CHAIN.range, hit);
    }
  }

  /** Fatalité explodes: full damage on the marked enemy (if still alive), a splash around it. */
  detonateDoom(e: Enemy) {
    const dmg = e.doomDmg * this.player.stats.doomMult;
    const pyre = this.player.passive('duo_fire_shadow');
    e.doomDmg = 0;
    e.doomT = 0;
    e.doomCap = 0;
    this.fx.flash(e.x, e.y - e.r, 90, 'rgba(180,100,255,0.9)', 0.3);
    this.fx.ring(e.x, e.y - e.r, 5, DOOM_SPLASH_R, '#c07bff', 0.35, 6);
    this.fx.burst(e.x, e.y - e.r, 20, '#b56cff', 300, 3, 0.5);
    audio.play('doom', 0.8);
    if (e.alive) {
      this.damageEnemy(e, dmg, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff' });
      if (pyre > 0) this.applyElement(e, 'fire', pyre, 0, 0);
    }
    for (const o of this.enemies) {
      if (o === e || !o.alive || !this.targetable(o) || dist(e.x, e.y, o.x, o.y) > DOOM_SPLASH_R + o.r) continue;
      this.damageEnemy(o, dmg * DOOM_SPLASH, { slot: null, raw: true, elem: 'shadow', color: '#d0a0ff', small: true });
      if (pyre > 0) this.applyElement(o, 'fire', pyre, 0, 0);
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
    // Combustion: a burning enemy explodes
    if (p.stats.combustion > 0 && e.burnT > 0) {
      this.fx.flash(e.x, e.y, COMBUSTION_RADIUS, 'rgba(255,120,40,0.8)', 0.25);
      this.fx.ring(e.x, e.y, 8, COMBUSTION_RADIUS, '#ff7a2e', 0.3, 5);
      for (const o of this.enemies) {
        if (o === e || !this.targetable(o) || dist(e.x, e.y, o.x, o.y) > COMBUSTION_RADIUS + o.r) continue;
        this.damageEnemy(o, p.stats.combustion, { slot: null, raw: true, elem: 'fire', color: '#ff9a4a', src: 'Combustion' });
      }
    }
    // Volatile elite: a ring of bullets on death
    if (e.affixes.includes('volatile')) {
      const prevM = this.dmgMult;
      const prevBy = this.curBy;
      this.dmgMult = MOB_DMG_MULT * this.dangerDmg();
      this.curBy = e.fullName;
      for (let i = 0; i < AFFIX.volatileCount; i++) this.addBullet(e.x, e.y - 10, (i / AFFIX.volatileCount) * TAU, 200, AFFIX.volatileDmg + e.tier * AFFIX.volatileDmgPerBiome, '#ff5aa0', 8, { hard: true });
      this.dmgMult = prevM;
      this.curBy = prevBy;
      audio.play('pop', 0.6);
    }
    if (e.champion) {
      this.log.champions++;
      if (this.champion === e) this.champion = null;
      this.showBanner('Champion vaincu', `${e.name} tombe`, '#ffd84a');
      if (!this.training) {
        this.addAsh(e.ash, e.x, e.y - 60);
        const n = Math.round((CHAMPION.gold + CHAMPION.goldPerBiome * this.run.circle) / 2);
        for (let i = 0; i < n; i++) {
          const a = rand(0, TAU);
          this.pickups.push({ kind: 'gold', x: e.x, y: e.y, vx: Math.cos(a) * rand(80, 260), vy: Math.sin(a) * rand(80, 260), value: 2, t: 0, dead: false });
        }
        this.grant([unlock(this.meta, 'champion')]);
      }
    } else if (e.ash > 0 && !e.isBoss) {
      const a = Math.floor(e.ash * MOBS.ashDrop + Math.random());
      if (a > 0) this.addAsh(a);
    }
    if (p.stats.healOnKill > 0) {
      // Festin des Ombres: in the mode survie, only one kill in FEAST_SURVIVOR_EVERY heals
      const sv = this.run.surv;
      if (!sv || ++sv.feast % FEAST_SURVIVOR_EVERY === 0) p.heal(p.stats.healOnKill, this);
    }
    if (this.training) { e.onDeath(this); if (e instanceof Boss) this.bossDefeated(e); return; }
    if (this.run.surv) {
      const S = SURVIVOR;
      const xp = e.isBoss ? S.xpBoss : Math.max(1, e.ash) * S.xpPerAsh * (e.elite ? S.xpElite : 1);
      this.pickups.push({ kind: 'xp', x: e.x, y: e.y, vx: rand(-60, 60), vy: rand(-60, 60), value: xp, t: 0, dead: false });
      if (chance(S.healDrop)) this.pickups.push({ kind: 'heal', x: e.x, y: e.y, vx: 0, vy: 0, value: RUN.potionHeal, t: 0, dead: false });
      e.onDeath(this);
      if (e instanceof Boss) this.bossDefeated(e);
      return;
    }
    const coins = e.gold + (chance(MOBS.bonusCoinChance) ? randInt(...MOBS.bonusCoins) : 0);
    for (let i = 0; i < coins; i++) {
      const a = rand(0, TAU);
      this.pickups.push({ kind: 'gold', x: e.x, y: e.y, vx: Math.cos(a) * rand(80, 220), vy: Math.sin(a) * rand(80, 220), value: randInt(...MOBS.coinValue), t: 0, dead: false });
    }
    if (chance((e.minion ? RUN.healDropMinion : RUN.healDropKill) * HEAL_DROP_MULT)) this.pickups.push({ kind: 'heal', x: e.x, y: e.y, vx: 0, vy: 0, value: RUN.potionHeal, t: 0, dead: false });
    e.onDeath(this);
    if (e instanceof Boss) this.bossDefeated(e);
  }

  // =====================================================================
  // Mode survie
  // =====================================================================
  /** A SURVIVOR ramp: from r[0] to r[1] over `over` seconds of survival. */
  private ramp(r: readonly [number, number], over: number) {
    return r[0] + (r[1] - r[0]) * Math.min(1, this.run.time / over);
  }

  /** Experience needed to go from `level` to the next. */
  xpNeed(level: number) {
    return Math.round(SURVIVOR.xpBase * Math.pow(SURVIVOR.xpGrowth, level - 1));
  }

  private updateSurvivor(dt: number) {
    const S = SURVIVOR;
    const sv = this.run.surv!;
    const room = this.room!;
    // a level-up pauses the game for its choice
    if (sv.pending > 0 && this.state === 'play' && !this.ui.visible) { sv.pending--; this.offerLevel(); return; }
    // the enemies come from the circles reached so far, and hit as hard as there
    for (const t of S.achieveAt) if (this.run.time >= t && !hasAch(this.meta, `surv_${t}`)) this.grant([unlock(this.meta, `surv_${t}`)]);
    const tier = Math.min(CIRCLES - 1, Math.floor(this.run.time / S.tierEvery));
    this.run.circle = tier;
    const bossAlive = !!this.boss && this.boss.alive;
    sv.spawnT -= dt * (bossAlive ? S.bossSpawnMult : 1);
    if (sv.spawnT <= 0) {
      sv.spawnT = this.ramp(S.spawnEvery, S.spawnRamp);
      const alive = this.enemies.filter((e) => e.alive && !e.isBoss).length;
      const n = Math.min(Math.round(this.ramp(S.maxAlive, S.maxRamp)) - alive, Math.round(this.ramp(S.spawnGroup, S.spawnRamp)));
      const pool = BIOMES.filter((b) => b.circle <= tier).flatMap((b) => b.pool);
      for (let i = 0; i < n; i++) {
        const def = weightedPick(pool.map((q) => ({ item: q, w: q.w })));
        const spot = this.survivorSpot();
        if (!spot) continue;
        const e = createEnemy(def.kind, spot.x, spot.y, this.mobHpScale(), tier);
        if (def.kind !== 'bomber' && chance(this.ramp(S.eliteChance, S.eliteRamp))) e.makeElite(shuffle(AFFIXES.map((a) => a.id)).slice(0, 1) as Affix[]);
        this.enemies.push(e);
      }
      if (n > 0) audio.play('spawn', 0.4);
    }
    sv.bossT -= dt;
    if (sv.bossT <= 0 && !bossAlive) {
      sv.bossT = S.bossEvery;
      const biome = pick(BIOMES.map((b, i) => ({ b, i })).filter(({ b }) => b.circle <= tier).map(({ i }) => i));
      const spot = this.survivorSpot() ?? { x: room.w / 2, y: room.h / 2 };
      const b = createBoss(biome, spot.x, spot.y, S.bossHp * this.dangerHp(), tier);
      this.boss = b;
      this.enemies.push(b);
      this.log.bossStart = this.run.time;
      audio.play('roar');
      audio.intensity = 2;
      this.showBanner(BIOMES[biome].bossName, BIOMES[biome].bossTitle, '#ff6a5a');
    }
  }

  /** A free spot off screen, around the player. */
  private survivorSpot() {
    const room = this.room!;
    const p = this.player;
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

  private survivorBossDown(b: Boss) {
    this.log.bosses.push({ name: b.name, time: this.run.time - this.log.bossStart });
    this.run.surv!.bosses++;
    this.run.guardians++;
    this.boss = null;
    this.player.heal(this.player.maxHp * BOSS.victoryHeal, this);
    this.showBanner(`${b.name} est vaincu${b.feminine ? 'e' : ''}`, 'La horde revient…', '#ffcf6a');
  }

  private gainXp(v: number) {
    const sv = this.run.surv;
    if (!sv) return;
    sv.xp += v;
    while (sv.xp >= this.xpNeed(sv.level)) {
      sv.xp -= this.xpNeed(sv.level);
      sv.level++;
      sv.pending++;
      this.fx.text(this.player.x, this.player.y - 80, `Niveau ${sv.level} !`, '#6affc8', 24, 1.4);
      this.fx.ring(this.player.x, this.player.y, 10, 120, '#6affc8', 0.6, 6);
      audio.play('boon');
    }
  }

  /** Level-up: a new boon or an upgrade of one you hold; every SURVIVOR.forgeEvery levels, a Forge upgrade. */
  private offerLevel() {
    const sv = this.run.surv!;
    const level = sv.level - sv.pending;
    // the choice ignores input for a moment: no pick by accident in the middle of a fight
    if (level % SURVIVOR.forgeEvery === 0 && this.offerForge(`Niveau ${level} — Marteau de la Forge`)) { this.ui.lockInput(SURVIVOR.choiceLock); return; }
    const offers = this.levelOffers();
    if (!offers.length && !this.levelPerks.length) { this.player.heal(this.player.maxHp * SHOP.potionHeal, this); return; }
    this.openModal();
    this.showBoonChoice(offers, () => this.levelOffers(), undefined, `Niveau ${level}`, this.levelPerks);
    this.ui.lockInput(SURVIVOR.choiceLock);
  }

  /** Aptitudes of the current level-up choice (set by levelOffers). */
  private levelPerks: PerkDef[] = [];

  /** Two new boons of different gods and one upgrade (three new boons when nothing can be upgraded);
   *  with SURVIVOR.perkChance, an aptitude takes the place of a new boon. */
  private levelOffers(): Offer[] {
    const owned = this.player.boons;
    const luck = metaLvl(this.meta, 'favor');
    const perk = chance(SURVIVOR.perkChance) ? randomPerk(this.player.perks) : null;
    this.levelPerks = perk ? [perk] : [];
    const cards = 3 - this.levelPerks.length;
    const ups = makeUpgradeOffer(owned);
    const fresh: Offer[] = [];
    for (const god of shuffle([...ELEMENTS])) {
      if (fresh.length >= (ups.length ? cards - 1 : cards)) break;
      const o = makeOffer(god, owned, luck).find((x) => !x.upgrade && !fresh.some((f) => f.def.id === x.def.id));
      if (o) fresh.push(o);
    }
    return shuffle([...fresh, ...ups.slice(0, cards - fresh.length)]);
  }

  /** `unparryable`: pools, traps (Contre-Lame cannot parry the ground). */
  damagePlayer(dmg: number, sx: number, sy: number, by?: string, unparryable = false) {
    const p = this.player;
    if (this.state !== 'play' || !p.alive || p.invuln > 0 || p.dashing > 0) return;
    if (!unparryable && p.tryParry(this, sx, sy)) return;
    if (by) this.lastHitBy = by;
    const d = Math.max(1, Math.round(dmg * this.dmgMult * p.stats.dmgTaken));
    this.log.take(by ?? 'Inconnu', Math.min(d, Math.max(0, p.hp)));
    p.hp -= d;
    p.invuln = PLAYER.hurtInvuln;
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
        p.hp = Math.round(p.maxHp * PLAYER.reviveHp);
        p.invuln = PLAYER.reviveInvuln;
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
          if (dist(p.x, p.y, e.x, e.y) < PLAYER.reviveRadius) { e.kvx += Math.cos(ea) * PLAYER.reviveKnock * (1 - e.heavy); e.kvy += Math.sin(ea) * PLAYER.reviveKnock * (1 - e.heavy); }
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
      const t = this.nearestEnemy(p.x, p.y, PLAYER.aimAssistRange);
      if (t) {
        const ta = angleTo(p.x, p.y, t.x, t.y);
        if (Math.abs(angleDiff(this.aimAngle, ta)) < PLAYER.aimAssistAngle) this.aimAngle = ta;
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
    if (this.speech) { this.speech.t -= dt; if (this.speech.t <= 0) this.speech = null; }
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
      if (this.victoryT <= 0) { this.askEndless(); return; }
    }
    if (this.trainEndT > 0) {
      this.trainEndT -= dt;
      if (this.trainEndT <= 0) { this.endTraining(true); return; }
    }

    this.computeAim();
    p.update(dt, this);
    this.collideCircle(p, true);

    if (this.run.surv) this.updateSurvivor(dt);

    // waves
    if (!this.cleared && room.kind === 'combat') {
      const alive = this.enemies.filter((e) => e.alive).length;
      this.roomTime += dt;
      this.updateSablier(dt);
      if (this.roomMode === 'trial') this.updateTrial(dt, alive);
      else if (this.waveIdx < this.waves.length) {
        if (alive <= (this.waveIdx === 0 ? 0 : 1)) {
          this.waveDelay -= dt;
          if (this.waveDelay <= 0) {
            this.spawnWave(this.waves[this.waveIdx++]);
            this.waveDelay = ROOMS.waveDelay;
          }
        }
      } else if (alive === 0) this.roomClear();
    }

    // enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.dmgMult = (e.isBoss ? BOSS.dmg * (this.run.surv ? SURVIVOR.bossDmg : 1) : room.kind === 'boss' ? 1 : MOB_DMG_MULT) * this.dangerDmg();
      this.curBy = e.fullName;
      e.update(dt, this);
      if (e.alive && e.spawnT <= 0 && !(e instanceof Boss && e.airborne > 0)) this.collideEnemy(e);
      this.dmgMult = 1;
      this.curBy = '';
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
    if (room.kind === 'arena') audio.intensity = this.boss?.alive ? 2 : 1;
    else if (room.kind === 'boss') audio.intensity = this.cleared ? 0 : 2;
    else audio.intensity = !this.cleared && this.enemies.length > 0 ? 1 : 0;
  }

  /** Sablier curse: once the room's time limit is over, the player bleeds. */
  private updateSablier(dt: number) {
    const rank = curseRank(this.run.curses, 'timer');
    if (!rank || this.training) return;
    if (this.roomTime <= TIMER_LIMITS[rank - 1]) return;
    this.timerTick -= dt;
    if (this.timerTick > 0) return;
    this.timerTick = 1;
    const p = this.player;
    if (!p.alive) return;
    // straight off the HP: no invulnerability window, no hit reaction
    const d = Math.min(TIMER_DPS, Math.max(0, p.hp - 1));
    if (d <= 0) return;
    p.hp -= d;
    this.log.take('le Sablier', d);
    this.fx.text(p.x, p.y - 50, `-${d} ⧗`, '#ffb347', 16, 0.7);
  }

  /** Épreuve: endless waves until the timer runs out, then the room is won. */
  private updateTrial(dt: number, alive: number) {
    this.trialT -= dt;
    if (this.trialT <= 0) {
      for (const e of this.enemies) if (e.alive) { e.alive = false; this.fx.burst(e.x, e.y, 14, '#ffb347', 200, 3, 0.5); }
      this.enemies = [];
      this.roomClear();
      return;
    }
    this.waveDelay -= dt;
    if (this.waveDelay > 0 || alive >= TRIAL.maxAlive) return;
    const r = this.run.roomInBiome;
    const wave = this.waveIdx < this.waves.length ? this.waves[this.waveIdx++]
      : this.makeWave(BIOMES[this.run.biome].pool.filter((p) => p.minDepth <= r), TRIAL.waveBase + r * TRIAL.wavePerRoom + this.run.circle * TRIAL.wavePerBiome, this.eliteChance());
    this.spawnWave(wave);
    this.waveDelay = TRIAL.waveEvery;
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
  /** Moves the player in small steps, resolving collisions after each: a fast dash on a lag spike can no longer go through a pillar. */
  movePlayer(dx: number, dy: number) {
    const p = this.player;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 12));
    for (let i = 0; i < n; i++) {
      p.x += dx / n;
      p.y += dy / n;
      if (this.room) this.collideCircle(p, true);
    }
  }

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
    return keepInRoom(c, this.room!.w, this.room!.h);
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
      e.wallN = { x: nx, y: ny };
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
    this.fx.burst(u.x, u.y - 8, 14, BIOMES[this.run.biome].rubble, 220, 4, 0.5, 'shard', false);
    if (this.training) return;
    if (chance(RUN.urnGoldChance)) {
      const n = randInt(...RUN.urnCoins);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        this.pickups.push({ kind: 'gold', x: u.x, y: u.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, value: 1, t: 0, dead: false });
      }
    } else if (chance(RUN.healDropUrn * HEAL_DROP_MULT)) this.pickups.push({ kind: 'heal', x: u.x, y: u.y, vx: 0, vy: 0, value: RUN.potionHeal, t: 0, dead: false });
  }

  private updateProjectiles(dt: number) {
    const room = this.room!;
    for (const pr of this.projs) {
      if (pr.dead) continue;
      if (pr.kind === 'axe') { this.updateAxe(pr, dt); continue; }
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
      const R = CAST.radius;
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
        const sp = b.launch ?? BULLETS.launch;
        let tx = p.x;
        let ty = p.y - 8;
        if (b.lead && p.dashing <= 0) {
          const t = (dist(b.x, b.y, tx, ty) / sp) * b.lead;
          tx += clamp(p.vx, -BOSS_AI.common.predictMaxSpeed, BOSS_AI.common.predictMaxSpeed) * t;
          ty += clamp(p.vy, -BOSS_AI.common.predictMaxSpeed, BOSS_AI.common.predictMaxSpeed) * t;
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
      if (p.alive && dist(b.x, b.y, p.x, p.y - 8) < b.r + p.r * HIT_GRACE.bullet) {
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
        this.damagePlayer(pl.dmg, pl.x, pl.y, pl.name ?? 'une flaque de lave', true);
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
      const up = B.mote === 'ember' ? rand(-40, -15) : B.mote === 'light' || B.mote === 'spore' ? rand(-14, -4) : B.mote === 'bubble' || B.mote === 'void' ? rand(-26, -10) : B.mote === 'snow' ? rand(14, 34) : B.mote === 'firefly' ? rand(-12, 12) : rand(-4, 4);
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
            t.t = RUN.trapWarn;
            audio.play('trap', 0.6);
          }
          break;
        case 'warn':
          t.t -= dt;
          if (t.t <= 0) { t.state = 'up'; t.t = RUN.trapUp; t.hit.clear(); audio.play('trap'); }
          break;
        case 'up':
          t.t -= dt;
          if (p.alive && on(p.x, p.y) && !t.hit.has(p)) { t.hit.add(p); this.damagePlayer(RUN.trapDmg + Math.round(this.run.circle * RUN.trapDmgPerBiome), t.x + 32, t.y + 32, 'un piège à pointes', true); }
          for (const e of this.enemies) if (this.targetable(e) && !e.isBoss && on(e.x, e.y) && !t.hit.has(e)) { t.hit.add(e); this.damageEnemy(e, RUN.trapDmgToEnemies, { slot: null, raw: true, color: '#ff8080', src: 'Pièges' }); }
          if (t.t <= 0) { t.state = 'cool'; t.t = RUN.trapCool; }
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
      const magnet = k.kind === 'gold' ? (k.t > 0.4 && d < 170) : k.kind === 'xp' ? k.t > 0.3 && d < SURVIVOR.magnet * (1 + perkRank(p.perks, 'magnet') * SURVIVOR.perks.magnet.value) : k.kind === 'crystal' ? (k.t > 0.5 && d < 90) || k.t > 2.5 : d < 80;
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
        else if (k.kind === 'xp') this.gainXp(k.value);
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
        this.prompt = `[${keyLabel('interact')}] Boire à la Fontaine de Léthé (+${Math.round(FOUNTAIN_HEAL * 100)}% PV)`;
        if (this.input.pressed('interact')) {
          it.used = true;
          p.heal(p.maxHp * FOUNTAIN_HEAL, this);
          audio.play('heal');
          this.fx.burst(it.x, it.y - 20, 30, '#7ad7ff', 250, 3, 0.8);
        }
      } else if (it.kind === 'shrine') {
        if (it.used) { this.prompt = 'Le pacte est scellé.'; continue; }
        this.prompt = `[${keyLabel('interact')}] Sceller un pacte à l’Autel`;
        if (this.input.pressed('interact')) this.showPact(it);
      } else {
        this.prompt = `[${keyLabel('interact')}] Commercer avec le Marchand`;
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
    drawHUD(this, hctx);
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
      } else if (pr.kind === 'axe') {
        sprites.drawAxe(ctx, 0, 0, this.time * 22);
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
    const col = ({ ember: '#ff9a3a', light: '#fff0b0', bubble: '#8affe0', snow: '#ffffff', dust: '#c8b8a0', spore: '#b8ff7a', firefly: '#e8ff8a', void: '#c890ff' } as const)[kind];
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
    } else if (k.kind === 'xp') {
      magicOrb(ctx, k.x, k.y - 8 + bob, k.value >= SURVIVOR.xpBoss ? 10 : k.value > 2 ? 6 : 4, '#6affc8', this.time);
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
        const fl = 1 + Math.sin(this.time * 7) * 0.12;
        const g = ctx.createRadialGradient(x, y - 58, 0, x, y - 58, 70 * fl);
        g.addColorStop(0, 'rgba(190,120,255,0.55)');
        g.addColorStop(1, 'rgba(190,120,255,0)');
        ctx.fillStyle = g;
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

}
