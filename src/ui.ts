import type { PerkDef } from './perks';
import { audio } from './audio';
import { iconize } from './icons';
import { sprites } from './sprites';
import { ACHIEVEMENTS, CODEX_IDS, type AchievementDef } from './achievements';
import { BOONS, ELEMENT_INFO, GODS, RARITY, SECOND_EFF, SLOT_MAX, SLOT_NAMES, boonValue, effectiveValue, isSecondary, type BoonDef, type Offer, type OwnedBoon, type Rarity, type Slot } from './boons';
import { BIOMES, FORGE, HISTORY_MAX, META_UPGRADES, WEAPONS, metaLvl, type MetaSave, type RunRecord, type WeaponId } from './data';
import { CURSES, MAX_HEAT, curseRank, heat, heatAshMult, type CurseRanks } from './curses';
import { STYLES, styleById } from './styles';
import { ACTIONS, keyLabel, moveKeysLabel, type Action } from './input';
import { options } from './options';
import { historyStats, type GroupStat, type LogSummary } from './runlog';

/** Weapon, style and curses chosen before an adventure. */
export interface PrepConfig { weapon: WeaponId; style: string; curses: CurseRanks }

/** One page of the wiki. */
export interface WikiSection { id: string; title: string; html: string }

export interface ChoiceOption { name: string; desc: string; color: string; tag?: string; tag2?: string; tag2Color?: string; foot?: string; disabled?: boolean; price?: number }

export interface PauseData { weapon: WeaponId; style?: { id: string; name: string; desc: string }; boons: OwnedBoon[]; forge: { name: string; desc: string }[]; stats: [string, string][]; curses: { name: string; icon: string; desc: string }[]; info: string }

/** Training mode set-up (boons are kept in pick order: the first of a slot is the main one). */
export interface TrainingConfig { weapon: WeaponId; style: string; boss: number; boons: string[]; rarity: Rarity; level: number; forge: string[]; altar: boolean; phase2: boolean }

export interface RunStats {
  depth: number; kills: number; time: number; ash: number; biome: number; weapon: WeaponId; boons: OwnedBoon[]; cause?: string;
  heat: number;
  daily?: { score: number; best: number; rank: number };
  log: LogSummary;
  /** the guardian who won has the last word */
  quote?: { name: string; text: string; color: string };
  /** mode sans fin: the circle reached (1-based) */
  endless?: number;
  /** mode survie: level reached, best time, new record, guardians beaten */
  survivor?: { level: number; best: number; record: boolean; bosses: number };
}

const fmtTime = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;
const fmtNum = (n: number) => Math.round(n).toLocaleString('fr-FR');

/** Horizontal bars: damage per source. */
function logBars(rows: [string, number][], total: number, color: string, max = 8) {
  if (!rows.length) return '<div class="dim">Rien à signaler.</div>';
  const top = rows[0][1] || 1;
  return `<div class="lbars">${rows.slice(0, max).map(([k, v]) => `
    <div class="lbar"><span class="lk">${esc(k)}</span><span class="lt"><i style="width:${Math.max(2, (v / top) * 100)}%;background:${color}"></i></span><span class="lv">${fmtNum(v)} <small>${total ? Math.round((v / total) * 100) : 0} %</small></span></div>`).join('')}</div>`;
}

/** Damage dealt / taken / guardian times, used by the recap, end and training screens. */
function logPanel(s: LogSummary, time: number) {
  const dps = time > 0 ? s.totalDealt / time : 0;
  return `<div class="logpanel">
    <div class="lcol">
      <div class="sect">Dégâts infligés <span class="dim">— ${fmtNum(s.totalDealt)} · ${fmtNum(dps)} /s en moyenne</span></div>
      ${logBars(s.dealt, s.totalDealt, '#ffb347')}
      ${s.biggest.value > 0 ? `<div class="lnote">Plus gros coup : <b>${fmtNum(s.biggest.value)}</b> (${esc(s.biggest.source)})</div>` : ''}
    </div>
    <div class="lcol">
      <div class="sect">Dégâts subis <span class="dim">— ${fmtNum(s.totalTaken)} en ${s.hitsTaken} coup${s.hitsTaken > 1 ? 's' : ''} · ${fmtNum(s.healed)} PV soignés</span></div>
      ${logBars(s.taken, s.totalTaken, '#ff5a6a', 6)}
      ${s.bosses.length ? `<div class="sect">Gardiens</div><table class="ltimes">${s.bosses.map((b) => `<tr><td>${esc(b.name)}</td><td>${fmtTime(b.time)}</td></tr>`).join('')}</table>` : ''}
      ${s.champions ? `<div class="lnote">Champions vaincus : <b>${s.champions}</b></div>` : ''}
    </div>
  </div>`;
}

/** History tab, « Ce qui marche »: damage sources, boons and styles over the last adventures. */
function trendsBlock(H: RunRecord[]): string {
  const S = historyStats(H);
  if (S.runs < 3) return '';
  const delta = (d: number) => {
    const x = Math.round(d - S.depth);
    return x ? ` <small style="color:${x > 0 ? '#7dff8a' : '#ff8a8a'}">${x > 0 ? '+' : ''}${x}</small>` : '';
  };
  const row = (label: string, g: GroupStat) => `<tr><td>${label}</td><td>${g.runs}</td><td>${g.wins}</td><td>${fmtNum(g.depth)}${delta(g.depth)}</td></tr>`;
  const head = '<tr><td></td><td>aventures</td><td>évasions</td><td>profondeur moy.</td></tr>';
  const boons = S.boons.slice(0, 10).map((g) => {
    const def = BOONS.find((b) => b.id === g.key);
    return def ? row(`<span style="color:${GODS[def.god].color}">${GODS[def.god].symbol} ${def.name}</span>`, g) : '';
  }).join('');
  const styles = S.styles.map((g) => {
    const st = STYLES.find((s) => s.id === g.key);
    return st ? row(`${WEAPONS[st.weapon].name}${st.cost ? ` · ${st.name}` : ''}`, g) : '';
  }).join('');
  return `<details class="hrun trends">
    <summary><span class="hres">Ce qui marche</span><span class="dim">sur ${S.runs} aventure${S.runs > 1 ? 's' : ''} (abandons exclus) · profondeur moyenne ${fmtNum(S.depth)}${S.runs < 10 ? ' · encore peu d’aventures : à prendre avec prudence' : ''}</span></summary>
    <div class="hbody">
      <div class="sect">Sources de dégâts <span class="dim">— part de tous les dégâts infligés</span></div>
      ${logBars(S.dealt, S.totalDealt, '#ffb066', 8)}
      <div class="sect">Bienfaits les plus pris</div>
      <table class="ltimes">${head}${boons}</table>
      <div class="sect">Styles d’arme</div>
      <table class="ltimes">${head}${styles}</table>
    </div>
  </details>`;
}

/** History tab: summary of the last adventures, then one folding card per adventure. */
function historyBody(meta: MetaSave): string {
  const H = meta.history;
  if (!H.length) return '<div class="chint">Aucune aventure terminée pour l’instant. Chaque aventure (évasion, mort ou abandon) sera inscrite ici, avec son build et ses chiffres.</div>';
  const wins = H.filter((r) => r.win);
  const bestWin = wins.length ? Math.min(...wins.map((r) => r.time)) : 0;
  const avg = (list: RunRecord[]) => (list.length ? Math.round(list.reduce((s, r) => s + r.ash, 0) / list.length) : 0);
  // who killed you the most (whole save, not only these adventures)
  const killers = BIOMES.map((B, i) => ({ name: B.bossName, n: meta.talk.counts[`death:boss${i}`] ?? 0 })).sort((a, b) => b.n - a.n);
  const causes = new Map<string, number>();
  for (const r of H) if (!r.win && r.cause && r.cause !== 'Abandon') causes.set(r.cause, (causes.get(r.cause) ?? 0) + 1);
  const topCause = [...causes.entries()].sort((a, b) => b[1] - a[1])[0];
  const perWeapon = (Object.keys(WEAPONS) as WeaponId[]).map((w) => {
    const list = H.filter((r) => r.weapon === w);
    return `<div><b>${list.filter((r) => r.win).length} / ${list.length}</b><span>${WEAPONS[w].name}</span></div>`;
  }).join('');
  const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const card = (r: RunRecord) => {
    const B = BIOMES[Math.min(r.biome, BIOMES.length - 1)];
    const st = styleById(r.style, r.weapon);
    const boons = r.boons.map((o) => {
      const def = BOONS.find((b) => b.id === o.id);
      if (!def) return '';
      const g = GODS[def.god];
      const rr = RARITY[o.rarity as Rarity] ?? RARITY[0];
      return `<span class="chip" style="--c:${g.color}">${g.symbol} ${def.name} <small style="color:${rr.color}">niv. ${o.level}</small></span>`;
    }).join('');
    const forge = r.forge.map((id) => FORGE.find((f) => f.id === id)?.name).filter(Boolean).map((n) => `<span class="chip" style="--c:#c8d0e0">⚒ ${n}</span>`).join('');
    return `<details class="hrun ${r.win ? 'win' : ''}">
      <summary>
        <span class="hres">${r.endless ? `∞ ${esc(r.cause ?? 'Sans fin')}` : r.win ? '☀ Évasion' : r.cause === 'Abandon' ? '⚑ Abandon' : `✝ ${esc(r.cause ?? 'Mort')}`}</span>
        <span class="hw"><img src="${sprites.weaponIcon(r.weapon, st.id)}" alt="">${WEAPONS[r.weapon].name}${st.cost ? ` <small>· ${st.name}</small>` : ''}</span>
        <span class="hwhere">${r.win && !r.endless ? 'Surface' : B.name}<small>${r.circle !== undefined ? `cercle ${r.circle + 1} · ` : ''}profondeur ${r.depth}</small></span>
        <span class="htime">${fmtTime(r.time)}</span>
        <span class="htags">${r.endless ? '<span class="htag">∞ Sans fin</span>' : ''}${r.heat ? `<span class="htag heat">⚖ ${r.heat}</span>` : ''}${r.daily ? '<span class="htag">☼ Défi</span>' : ''}</span>
        <span class="hdate">${when(r.date)}</span>
      </summary>
      <div class="hbody">
        <div class="hline"><b>${r.kills}</b> ennemis · <b>✦ ${r.ash}</b> cendres · <b>${fmtNum(r.totalDealt)}</b> dégâts infligés (${fmtNum(r.time > 0 ? r.totalDealt / r.time : 0)}/s) · <b>${fmtNum(r.totalTaken)}</b> subis</div>
        ${r.bosses.length ? `<div class="hline">Gardiens : ${r.bosses.map((b) => `${esc(b.name)} <b>${fmtTime(b.time)}</b>`).join(' · ')}</div>` : ''}
        ${r.dealt.length ? `<div class="hline">Sources : ${r.dealt.map(([k, v]) => `${esc(k)} <b>${fmtNum(v)}</b>`).join(' · ')}</div>` : ''}
        <div class="boonrow">${boons || '<span class="dim">Aucun bienfait</span>'}${forge}</div>
      </div>
    </details>`;
  };
  return `
    <div class="endstats hsum">
      <div><b>${meta.runs}</b><span>aventures</span></div>
      <div><b>${meta.wins}</b><span>évasions (${meta.runs ? Math.round((meta.wins / meta.runs) * 100) : 0} %)</span></div>
      <div><b>✦ ${avg(H)}</b><span>cendres par aventure*${wins.length ? ` (✦ ${avg(wins)} par évasion)` : ''}</span></div>
      ${bestWin ? `<div><b>${fmtTime(bestWin)}</b><span>évasion la plus rapide*</span></div>` : ''}
      ${meta.bestHeat ? `<div><b>⚖ ${meta.bestHeat}</b><span>Fardeau record</span></div>` : ''}
      ${killers[0].n ? `<div><b>${killers[0].name}</b><span>votre pire ennemi (${killers[0].n} mort${killers[0].n > 1 ? 's' : ''})</span></div>` : ''}
      ${topCause ? `<div><b>${esc(topCause[0])}</b><span>cause de mort fréquente*</span></div>` : ''}
    </div>
    <div class="endstats hsum small">${perWeapon}</div>
    <div class="chint">* sur les ${H.length} dernières aventures. Évasions / aventures par arme, sur les mêmes. Cliquez une ligne pour le détail.</div>
    ${trendsBlock(H)}
    <div class="hlist">${H.map(card).join('')}</div>`;
}

/** Readable label of a key from a keydown event. */
function keyName(code: string, key: string) {
  const named: Record<string, string> = { Space: 'Espace', Escape: 'Échap', Enter: 'Entrée', Tab: 'Tab', ShiftLeft: 'Maj G', ShiftRight: 'Maj D', ControlLeft: 'Ctrl G', ControlRight: 'Ctrl D', AltLeft: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backspace: 'Retour arr.', CapsLock: 'Verr. Maj' };
  if (named[code]) return named[code];
  if (key && key.length === 1 && key !== ' ') return key.toUpperCase();
  return code.replace(/^Key|^Digit/, '');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Settings that are simply on or off. */
type Toggle = 'reducedFx' | 'lighting' | 'colorblind' | 'dpsMeter';

export class UI {
  private root: HTMLElement;
  private focus = 0;
  /** settings screen: left/right on a focused slider changes its value */
  private adjust: ((el: HTMLElement, dir: number) => void) | null = null;
  private onBack: (() => void) | null = null;
  /** waiting for a key to rebind: menu navigation is suspended */
  private capturing = false;
  visible = false;

  constructor() {
    this.root = document.getElementById('overlay')!;
  }

  private show(html: string, cls = '') {
    this.root.className = 'overlay show ' + cls;
    this.root.innerHTML = html;
    iconize(this.root);
    this.visible = true;
    this.focus = 0;
    this.onBack = null;
    this.adjust = null;
    const items = this.items();
    items.forEach((el, i) => {
      el.addEventListener('mouseenter', () => { this.focus = i; this.paintFocus(); });
    });
    this.paintFocus();
  }

  hide() {
    this.root.className = 'overlay';
    this.root.innerHTML = '';
    this.visible = false;
    this.onBack = null;
  }

  private items(): HTMLElement[] {
    return Array.from(this.root.querySelectorAll<HTMLElement>('[data-nav]'));
  }

  private paintFocus() {
    this.items().forEach((el, i) => el.classList.toggle('focus', i === this.focus));
  }

  navigate(dx: number, dy: number) {
    if (this.capturing) return;
    const items = this.items();
    if (!items.length) return;
    if (dx !== 0 && this.adjust && items[this.focus]?.dataset.slider) { this.adjust(items[this.focus], dx); return; }
    // grouped menus (title screen): left / right goes to the next group, at the same row
    const cur = items[this.focus];
    const group = cur?.closest('.tgroup');
    if (dx !== 0 && group) {
      const groups = Array.from(this.root.querySelectorAll<HTMLElement>('.tgroup'));
      const row = Array.from(group.querySelectorAll<HTMLElement>('[data-nav]')).indexOf(cur);
      const next = groups[(groups.indexOf(group as HTMLElement) + dx + groups.length) % groups.length];
      const list = Array.from(next.querySelectorAll<HTMLElement>('[data-nav]'));
      this.focus = items.indexOf(list[Math.min(row, list.length - 1)]);
      this.paintFocus();
      audio.play('select', 0.5);
      return;
    }
    const step = dx !== 0 ? dx : dy;
    this.focus = (this.focus + step + items.length) % items.length;
    this.paintFocus();
    items[this.focus].scrollIntoView({ block: 'nearest' });
    audio.play('select', 0.5);
  }

  activate() {
    if (this.capturing) return;
    const el = this.items()[this.focus];
    if (el) el.click();
  }

  back() {
    if (this.capturing) return;
    if (this.onBack) this.onBack();
  }

  pickIndex(i: number) {
    const cards = Array.from(this.root.querySelectorAll<HTMLElement>('.card[data-nav]'));
    if (cards[i]) cards[i].click();
  }

  /** Until then (performance.now(), ms), every button of the screen ignores clicks and keys. */
  private lockedUntil = 0;

  /** Ignores every pick for `s` seconds, with a bar that fills meanwhile (a choice that pops up mid-fight). */
  lockInput(s: number) {
    if (s <= 0) return;
    const until = performance.now() + s * 1000;
    this.lockedUntil = until;
    const root = this.root;
    root.classList.add('ilock');
    const bar = document.createElement('div');
    bar.className = 'lockbar';
    bar.style.setProperty('--t', `${s}s`);
    bar.innerHTML = '<i></i>';
    root.prepend(bar);
    setTimeout(() => {
      bar.remove();
      if (this.lockedUntil === until) root.classList.remove('ilock');
    }, s * 1000);
  }

  private bind(sel: string, fn: (el: HTMLElement, i: number) => void) {
    this.root.querySelectorAll<HTMLElement>(sel).forEach((el, i) => el.addEventListener('click', () => {
      if (performance.now() < this.lockedUntil) return;
      fn(el, i);
    }));
  }

  // -------------------------------------------------------------------
  title(meta: MetaSave, h: { play: () => void; daily: () => void; altar: () => void; controls: () => void; training: () => void; survivor: () => void; progress: () => void; settings: () => void; wiki: () => void }) {
    this.show(`
      <div class="title-wrap">
        <h1 class="logo">CENDRELAME</h1>
        <p class="tagline">Fuir les Profondeurs</p>
        <div class="tmenu">
          <section class="tgroup play">
            <div class="tghead">Jouer</div>
            <button class="btn big" data-nav id="b-play">Commencer une aventure</button>
            <button class="btn" data-nav id="b-daily">Défi du jour</button>
            <button class="btn" data-nav id="b-surv">Mode Survie${meta.survivorBest > 0 ? ` <span class="ash">⧗ ${fmtTime(meta.survivorBest)}</span>` : ''}</button>
            <button class="btn" data-nav id="b-train">Entraînement</button>
          </section>
          <section class="tgroup">
            <div class="tghead">Progression</div>
            <button class="btn" data-nav id="b-altar">Autel des Cendres <span class="ash">✦ ${meta.ash}</span></button>
            <button class="btn" data-nav id="b-prog">Succès &amp; Codex <span class="ash">${meta.ach.length} / ${ACHIEVEMENTS.length}</span></button>
            <button class="btn" data-nav id="b-wiki">Wiki</button>
          </section>
          <section class="tgroup">
            <div class="tghead">Options</div>
            <button class="btn" data-nav id="b-set">Paramètres</button>
            <button class="btn" data-nav id="b-ctrl">Commandes</button>
            <a class="btn kofi" data-nav href="https://ko-fi.com/galarope" target="_blank" rel="noopener noreferrer">☕ Soutenir sur Ko-fi</a>
          </section>
        </div>
        <div class="stats">Tentatives : ${meta.runs} · Évasions : ${meta.wins} · Ennemis vaincus : ${meta.totalKills}${meta.bestHeat > 0 ? ` · Fardeau record : ${meta.bestHeat}` : ''}</div>
        <div class="hint">Manette supportée · M : couper le son</div>
      </div>`, 'title');
    this.bind('#b-play', h.play);
    this.bind('#b-daily', h.daily);
    this.bind('#b-surv', h.survivor);
    this.bind('#b-wiki', h.wiki);
    this.bind('#b-train', h.training);
    this.bind('#b-altar', h.altar);
    this.bind('#b-ctrl', h.controls);
    this.bind('#b-prog', h.progress);
    this.bind('#b-set', h.settings);
  }

  // -------------------------------------------------------------------
  // Achievements & codex
  /** Achievements and the codex of boons / forge upgrades already picked. */
  progress(meta: MetaSave, onBack: () => void, tab: 'ach' | 'codex' | 'history' = 'ach', switching = false) {
    const strip = (h: string) => h.replace(/<[^>]+>/g, '');
    const seen = new Set(meta.codex);
    const has = (id: string) => meta.ach.includes(id);
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
    const nAch = ACHIEVEMENTS.filter((a) => has(a.id)).length;
    const nSeen = CODEX_IDS.filter((id) => seen.has(id)).length;
    const overall = pct(nAch + nSeen, ACHIEVEMENTS.length + CODEX_IDS.length);
    const bar = (p: number) => `<div class="pbar"><i style="width:${p}%"></i></div>`;
    const px = (url: string) => (url ? `<img class="px" src="${url}" alt="">` : '');
    const glyph = (g: string) => `<span class="glyph">${g}</span>`;
    const A = (id: string) => ACHIEVEMENTS.find((x) => x.id === id)!;
    const weapons = Object.values(WEAPONS);
    let body: string;
    if (tab === 'ach') {
      const card = (id: string, medal: string) => {
        const a = A(id);
        const ok = has(id);
        return `<div class="ach ${ok ? 'ok' : 'locked'}">
          <div class="medal">${medal}</div>
          <div class="ach-txt"><div class="aname">${a.name}</div><div class="adesc">${a.desc}</div></div>
          <div class="astate">${ok ? '<span class="pill">Débloqué</span>' : '<span class="lock" title="Verrouillé"></span>'}</div>
        </div>`;
      };
      const group = (title: string, ids: string[], medal: (id: string) => string) => {
        const n = ids.filter(has).length;
        return `<section class="agroup">
          <div class="ghead"><span class="gt">${title}</span><span class="gcount">${n} / ${ids.length}</span>${bar(pct(n, ids.length))}</div>
          <div class="agrid">${ids.map((id) => card(id, medal(id))).join('')}</div>
        </section>`;
      };
      const ids = (p: string) => ACHIEVEMENTS.filter((x) => x.id.startsWith(p)).map((x) => x.id);
      body =
        group('Gardiens', ids('boss_'), (id) => px(sprites.bossIcon(Number(id.slice(5))))) +
        group('Armes', ids('win_'), (id) => (id === 'win_all'
          ? `<span class="trio">${weapons.map((w) => px(sprites.weaponIcon(w.id))).join('')}</span>`
          : `<span class="wpn">${px(sprites.weaponIcon(id.slice(4)))}</span>`)) +
        group('Autel des Cendres', ids('altar_'), (id) => glyph(A(id).icon)) +
        group('Défis', ['heat_5', 'heat_12', 'heat_max', 'daily_play', 'daily_win', 'champion'], (id) => glyph(A(id).icon)) +
        group('Mode Survie', ids('surv_'), (id) => glyph(A(id).icon)) +
        group('Collection', ['codex_all'], () => glyph('❖'));
    } else if (tab === 'history') {
      body = historyBody(meta);
    } else {
      const slotOrder: Slot[] = ['attack', 'special', 'cast', 'dash', 'passive'];
      const entry = (id: string, slot: string, name: string, desc: string) => {
        const ok = seen.has(id);
        return `<div class="cx ${ok ? 'on' : 'todo'}" title="${esc(strip(desc))}">
          <span class="cxslot">${slot}</span><span class="cxname">${name}</span><span class="cxmark">${ok ? '✔' : ''}</span></div>`;
      };
      const gods = Object.values(GODS).map((g) => {
        const list = BOONS.filter((b) => b.god === g.id && !b.duo).sort((x, y) => slotOrder.indexOf(x.slot) - slotOrder.indexOf(y.slot));
        const n = list.filter((b) => seen.has(b.id)).length;
        return `<section class="ccol" style="--c:${g.color};--d:${g.dark}">
          <div class="chd"><span class="csym">${g.symbol}</span><div class="cname"><b>${g.name}</b><small>${g.title}</small></div><span class="ccount">${n}/${list.length}</span></div>
          ${bar(pct(n, list.length))}
          ${list.map((b) => entry(b.id, b.slot === 'passive' ? 'Passif' : SLOT_NAMES[b.slot], b.name, b.desc(Math.round(boonValue(b, 1, 0))))).join('')}
        </section>`;
      }).join('');
      const forges = weapons.map((w) => {
        const list = FORGE.filter((x) => x.weapon === w.id);
        const n = list.filter((x) => seen.has(x.id)).length;
        return `<section class="ccol" style="--c:${w.color};--d:#1a1418">
          <div class="chd"><span class="cwpn">${px(sprites.weaponIcon(w.id))}</span><div class="cname"><b>${w.name}</b><small>Marteau de la Forge</small></div><span class="ccount">${n}/${list.length}</span></div>
          ${bar(pct(n, list.length))}
          ${list.map((x) => entry(x.id, 'Forge', x.name, x.desc)).join('')}
        </section>`;
      }).join('');
      const duos = BOONS.filter((b) => b.duo);
      const nDuo = duos.filter((b) => seen.has(b.id)).length;
      const duoCol = `<section class="ccol" style="--c:#e8d27a;--d:#2a2418">
          <div class="chd"><span class="csym">⚭</span><div class="cname"><b>Alliances</b><small>Offertes quand vous possédez les deux éléments</small></div><span class="ccount">${nDuo}/${duos.length}</span></div>
          ${bar(pct(nDuo, duos.length))}
          <div class="cduo">${duos.map((b) => entry(b.id, `${GODS[b.god].symbol}${GODS[b.duo!].symbol}`, b.name, b.desc(Math.round(boonValue(b, 1, 0))))).join('')}</div>
        </section>`;
      body = `
        <div class="chint">Chaque bienfait ou amélioration choisi au moins une fois en aventure est inscrit ici. Survolez une ligne pour lire son effet.</div>
        <div class="cgrid five">${gods}</div>
        <div class="csep"><span>Alliances</span></div>
        <div class="cgrid one">${duoCol}</div>
        <div class="csep"><span>Forge</span></div>
        <div class="cgrid three">${forges}</div>`;
    }
    this.show(`
      <div class="cpanel">
        <div class="chead">
          <div class="ring" style="--p:${overall}"><span>${overall}<small>%</small></span></div>
          <div class="ctitle"><h1>Succès &amp; Codex</h1><div class="csub">Progression totale de votre légende</div></div>
        </div>
        <div class="ctabs">
          <button class="ctab ${tab === 'ach' ? 'sel' : ''}" data-nav id="b-tab-ach"><b>Succès</b><span>${nAch} / ${ACHIEVEMENTS.length}</span>${bar(pct(nAch, ACHIEVEMENTS.length))}</button>
          <button class="ctab ${tab === 'codex' ? 'sel' : ''}" data-nav id="b-tab-codex"><b>Codex</b><span>${nSeen} / ${CODEX_IDS.length}</span>${bar(pct(nSeen, CODEX_IDS.length))}</button>
          <button class="ctab ${tab === 'history' ? 'sel' : ''}" data-nav id="b-tab-hist"><b>Historique</b><span>${meta.history.length} aventure${meta.history.length > 1 ? 's' : ''}</span>${bar(pct(meta.history.length, HISTORY_MAX))}</button>
        </div>
        <div class="cbody">${body}</div>
      </div>
      <div class="menu row"><button class="btn" data-nav id="b-back">Retour</button></div>`, switching ? 'progress noanim' : 'progress');
    this.bind('#b-tab-ach', () => { audio.play('select', 0.6); this.progress(meta, onBack, 'ach', true); });
    this.bind('#b-tab-codex', () => { audio.play('select', 0.6); this.progress(meta, onBack, 'codex', true); this.focus = 1; this.paintFocus(); });
    this.bind('#b-tab-hist', () => { audio.play('select', 0.6); this.progress(meta, onBack, 'history', true); this.focus = 2; this.paintFocus(); });
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  // -------------------------------------------------------------------
  // Settings
  settings(onBack: () => void, capture: (cb: (code: string, key: string) => void) => void, onChange: () => void) {
    // let the player hear the music while setting its volume
    const preview = !audio.musicPlaying;
    const toggle = (id: Toggle, icon: string, label: string, help: string) => `
      <button class="srow stoggle ${options[id] ? 'on' : ''}" data-nav data-opt="${id}">
        <div class="sicon">${icon}</div>
        <div class="slab"><b>${label}</b><small>${help}</small></div>
        <span class="switch"><i></i></span>
        <span class="sval">${options[id] ? 'Activé' : 'Désactivé'}</span>
      </button>`;
    if (preview) { audio.ensure(); audio.startMusic(0); }
    const leave = () => { if (preview) audio.stopMusic(); onBack(); };
    const row = (id: 'music' | 'sfx' | 'shake', icon: string, label: string, help: string, v: number) => `
      <div class="srow" data-nav data-slider="${id}">
        <div class="sicon">${icon}</div>
        <div class="slab"><b>${label}</b><small>${help}</small></div>
        <button class="sstep" data-step="-1" aria-label="Moins">−</button>
        <input class="srange" type="range" min="0" max="100" step="5" value="${Math.round(v * 100)}" style="--v:${Math.round(v * 100)}%">
        <button class="sstep" data-step="1" aria-label="Plus">+</button>
        <span class="sval">${Math.round(v * 100)} %</span>
      </div>`;
    this.show(`
      <div class="cpanel spanel">
        <div class="chead"><div class="ctitle"><h1>Paramètres</h1><div class="csub">Réglages enregistrés automatiquement</div></div></div>
        <div class="sbody">
          <div class="ssect">Audio</div>
          ${row('music', '♫', 'Musique', 'Volume de la musique', audio.musicVol)}
          ${row('sfx', '✦', 'Effets sonores', 'Coups, sorts, interface…', audio.sfxVol)}
          <button class="srow stoggle ${audio.muted ? '' : 'on'}" data-nav id="b-mute">
            <div class="sicon">${audio.muted ? '✕' : '♪'}</div>
            <div class="slab"><b>Son</b><small>Raccourci en jeu : touche M</small></div>
            <span class="switch"><i></i></span>
            <span class="sval">${audio.muted ? 'Coupé' : 'Activé'}</span>
          </button>
          <div class="ssect">Confort &amp; accessibilité</div>
          ${row('shake', '≋', 'Tremblements de l’écran', '0 % : aucun tremblement', options.shake)}
          ${toggle('reducedFx', '✧', 'Effets réduits', 'Moins de particules, aucun flash plein écran')}
          ${toggle('lighting', '☀', 'Éclairage dynamique', 'Salles éclairées par les torches, le feu et la magie ; désactivé : lumière égale partout')}
          ${toggle('colorblind', '◐', 'Mode daltonien', 'Symboles sur les altérations (brûlure, gel…) et les variantes d’élite')}
          ${toggle('dpsMeter', '⌁', 'Compteur de DPS', 'Dégâts par seconde en aventure (toujours affiché à l’entraînement)')}
          <div class="ssect">Clavier <span class="dim">— cliquez puis appuyez sur une touche (Échap : annuler). La souris et la manette ne changent pas.</span></div>
          ${ACTIONS.map((a) => `
          <button class="srow skey" data-nav data-key="${a.id}">
            <div class="sicon">⌨</div>
            <div class="slab"><b>${a.name}</b><small>Par défaut : ${a.def}</small></div>
            <span class="sval kcap">${esc(keyLabel(a.id))}</span>
          </button>`).join('')}
          <button class="srow" data-nav id="b-keyreset"><div class="sicon">↺</div><div class="slab"><b>Touches par défaut</b><small>Annule toutes les modifications du clavier</small></div></button>
        </div>
      </div>
      <div class="menu row"><button class="btn" data-nav id="b-back">Retour</button></div>`, 'progress settings');
    const get = (id: string) => this.root.querySelector<HTMLInputElement>(`[data-slider="${id}"] input`)!;
    const apply = (rowEl: HTMLElement, value: number, sound: boolean) => {
      const input = rowEl.querySelector('input')!;
      const v = Math.max(0, Math.min(100, Math.round(value / 5) * 5));
      input.value = String(v);
      input.style.setProperty('--v', v + '%');
      rowEl.querySelector('.sval')!.textContent = v + ' %';
      if (rowEl.dataset.slider === 'shake') { options.shake = v / 100; onChange(); return; }
      audio.setVolumes(Number(get('music').value) / 100, Number(get('sfx').value) / 100);
      if (sound && rowEl.dataset.slider === 'sfx') audio.play('coin', 0.8);
    };
    this.root.querySelectorAll<HTMLElement>('[data-slider]').forEach((rowEl) => {
      const input = rowEl.querySelector('input')!;
      input.addEventListener('input', () => apply(rowEl, Number(input.value), false));
      input.addEventListener('change', () => apply(rowEl, Number(input.value), true));
      rowEl.querySelectorAll<HTMLElement>('[data-step]').forEach((btn) =>
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); apply(rowEl, Number(input.value) + Number(btn.dataset.step) * 10, true); }));
    });
    // keyboard / gamepad: left-right moves the focused slider
    this.adjust = (el, dir) => { apply(el, Number(el.querySelector('input')!.value) + dir * 5, true); };
    this.bind('#b-mute', () => {
      audio.setMuted(!audio.muted);
      const btn = this.root.querySelector('#b-mute')!;
      btn.classList.toggle('on', !audio.muted);
      const icon = btn.querySelector<HTMLElement>('.sicon')!;
      icon.textContent = audio.muted ? '✕' : '♪';
      iconize(icon);
      btn.querySelector('.sval')!.textContent = audio.muted ? 'Coupé' : 'Activé';
      if (!audio.muted) audio.play('select');
    });
    this.bind('[data-opt]', (el) => {
      const k = el.dataset.opt as Toggle;
      options[k] = !options[k];
      el.classList.toggle('on', options[k]);
      el.querySelector('.sval')!.textContent = options[k] ? 'Activé' : 'Désactivé';
      onChange();
      audio.play('select', 0.6);
    });
    const paintKeys = () => this.root.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => {
      el.classList.remove('wait');
      el.querySelector('.sval')!.textContent = keyLabel(el.dataset.key as Action);
    });
    this.bind('[data-key]', (el) => {
      const a = el.dataset.key as Action;
      el.classList.add('wait');
      el.querySelector('.sval')!.textContent = 'Appuyez sur une touche…';
      this.capturing = true;
      capture((code, key) => {
        // the key also reaches the menu on the next frame: keep the menu deaf a little longer
        setTimeout(() => { this.capturing = false; }, 120);
        if (code === 'Escape' && a !== 'pause') { paintKeys(); return; }
        for (const other of ACTIONS) if (other.id !== a && options.keys[other.id]?.code === code) delete options.keys[other.id];
        options.keys[a] = { code, label: keyName(code, key) };
        onChange();
        audio.play('select');
        paintKeys();
      });
    });
    this.bind('#b-keyreset', () => {
      for (const a of ACTIONS) delete options.keys[a.id];
      onChange();
      audio.play('select');
      paintKeys();
    });
    this.bind('#b-back', leave);
    this.onBack = leave;
  }

  /** Small notification in a corner, above everything (also during play). */
  toast(a: AchievementDef) {
    let box = document.getElementById('toasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toasts';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<div class="aicon">${a.icon}</div><div><div class="tsmall">Succès débloqué</div><div class="aname">${esc(a.name)}</div></div>`;
    iconize(el);
    box.appendChild(el);
    audio.play('buy', 0.7);
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4800);
  }

  weaponSelect(onPick: (w: WeaponId) => void, onBack: () => void) {
    const ws = Object.values(WEAPONS);
    this.show(`
      <h1>Choisissez votre arme</h1>
      <div class="cards">
        ${ws.map((w, i) => `
          <div class="card weapon" data-nav data-w="${w.id}" style="--c:${w.color}">
            <div class="key">${i + 1}</div>
            <div class="wicon w-${w.id}"><img src="${sprites.weaponIcon(w.id)}" alt=""></div>
            <div class="name">${w.name}</div>
            <div class="desc">${w.desc}</div>
            <div class="line"><span class="tag">Attaque</span> ${w.attack}</div>
            <div class="line"><span class="tag">Attaque puissante</span> ${w.special}</div>
          </div>`).join('')}
      </div>
      <button class="btn small" data-nav id="b-back">Retour</button>`);
    this.bind('.card.weapon', (el) => { audio.play('select'); onPick(el.dataset.w as WeaponId); });
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  altar(meta: MetaSave, onBuy: (id: string) => void, onBack: () => void, onReset: () => void) {
    this.show(`
      <h1>Autel des Cendres</h1>
      <div class="sub">Les cendres récoltées pendant vos aventures renforcent vos prochaines tentatives.</div>
      <div class="ash-big">✦ ${meta.ash} cendres</div>
      <div class="altar">
        ${META_UPGRADES.map((u) => {
          const l = metaLvl(meta, u.id);
          const maxed = l >= u.max;
          const cost = u.cost(l);
          const can = !maxed && meta.ash >= cost;
          return `<div class="upg ${maxed ? 'maxed' : ''} ${can ? 'can' : ''}" data-nav data-id="${u.id}">
            <div class="uicon">${u.icon}</div>
            <div class="ubody"><div class="uname">${u.name} <span class="pips">${'◆'.repeat(l)}${'◇'.repeat(u.max - l)}</span></div>
            <div class="udesc">${u.desc(l)}</div></div>
            <div class="ucost">${maxed ? 'MAX' : `✦ ${cost}`}</div>
          </div>`;
        }).join('')}
      </div>
      <div class="menu row">
        <button class="btn small" data-nav id="b-back">Retour</button>
        <button class="btn small danger" data-nav id="b-reset">Réinitialiser la progression</button>
      </div>`);
    this.bind('.upg', (el) => onBuy(el.dataset.id!));
    this.bind('#b-reset', () => this.confirm('Réinitialiser la progression ?', 'Toutes les améliorations de l’Autel et les cendres seront perdues. Les statistiques (tentatives, évasions) sont conservées.', 'Réinitialiser', onReset, () => this.altar(meta, onBuy, onBack, onReset)));
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  controls(onBack: () => void) {
    this.show(`
      <h1>Commandes</h1>
      <table class="ctrl">
        <tr><th></th><th>Clavier / Souris</th><th>Manette</th></tr>
        <tr><td>Se déplacer</td><td>${esc(moveKeysLabel())} / Flèches</td><td>Stick gauche</td></tr>
        <tr><td>Viser</td><td>Souris</td><td>Stick droit</td></tr>
        <tr><td>Attaque</td><td>Clic gauche / ${esc(keyLabel('attack'))}</td><td>X / RT</td></tr>
        <tr><td>Attaque puissante</td><td>Clic droit / ${esc(keyLabel('special'))}</td><td>Y</td></tr>
        <tr><td>Sort (orbe de magie)</td><td>${esc(keyLabel('cast'))} / L</td><td>RB / LB</td></tr>
        <tr><td>Ruée</td><td>${esc(keyLabel('dash'))} / Maj</td><td>A / LT</td></tr>
        <tr><td>Interagir</td><td>${esc(keyLabel('interact'))} / Entrée</td><td>B</td></tr>
        <tr><td>Arsenal / Pause</td><td>${esc(keyLabel('pause'))} / P / Tab</td><td>Start</td></tr>
        <tr><td>Dans les menus</td><td>Flèches, Entrée, Échap</td><td>Stick gauche ou croix, A, B</td></tr>
      </table>
      <div class="sub tips">Les touches se modifient dans les <b>Paramètres</b>. Le jeu se met en pause si vous changez de fenêtre.</div>
      <div class="sub tips">
        La Ruée rend invulnérable. Attaquer juste après une Ruée déclenche une <b>Frappe éclair</b>.<br>
        Le Sort lance un orbe de magie : ramassez-le (ou attendez qu'il revienne) pour le relancer.<br>
        Les projectiles cerclés de <span style="color:#ff3550">rouge</span> sont renforcés : vos coups ne peuvent pas les détruire.<br>
        Les zones <span style="color:#ff6060">rouges</span> annoncent une attaque ennemie : esquivez !
      </div>
      <button class="btn small" data-nav id="b-back">Retour</button>`);
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  /** `perks`: mode survie aptitudes shown after the boons (with their current rank). */
  boonChoice(offers: Offer[], owned: OwnedBoon[], onPick: (o: Offer) => void, title?: string, quote?: string | null, reroll?: { left: number; go: () => void },
    perks: { def: PerkDef; rank: number; max: number }[] = [], onPerk?: (i: number) => void) {
    const first = offers[0];
    const god = first ? GODS[first.def.god] : null;
    const head = title ?? (god ? `${god.name}, ${god.title}` : '');
    const color = !first ? '#6affc8' : first.upgrade ? '#9cff5a' : god!.color;
    const sub = quote ? `« ${esc(quote)} »` : perks.length || (offers.some((o) => o.upgrade) && offers.some((o) => !o.upgrade)) ? 'Choisissez un bienfait, une amélioration ou une aptitude.' : first?.upgrade ? 'Choisissez un bienfait à renforcer.' : '« Accepte mon présent, fugitif. »';
    this.show(`
      <h1 style="color:${color}">${head}</h1>
      <div class="sub">${sub}</div>
      <div class="cards">
        ${offers.map((o, i) => {
          const g = GODS[o.def.god];
          const r = RARITY[o.rarity];
          const stacks = owned.filter((b) => b.def.slot === o.def.slot && b.def.id !== o.def.id);
          const mine = owned.find((b) => b.def.id === o.def.id);
          // a newcomer always lands second in its slot when another boon is there
          const second = o.def.slot !== 'passive' && (mine ? isSecondary(mine, owned) : stacks.length > 0);
          const eff = (lvl: number) => { const x = boonValue(o.def, lvl, o.rarity); return second ? Math.round(x * SECOND_EFF) : x; };
          const v = eff(o.level);
          const cur = o.upgrade ? eff(o.level - 1) : null;
          const effNote = second ? ` <span class="eff">(2e de l’emplacement : ${Math.round(SECOND_EFF * 100)} %)</span>` : '';
          let foot = '';
          if (o.def.slot !== 'passive' && !o.upgrade) {
            if (stacks.length >= SLOT_MAX) {
              foot = `<div class="foot warn">⚠ Emplacement plein (${stacks.length}/${SLOT_MAX}) : il faudra remplacer ${stacks.map((b) => `<b>${b.def.name}</b>`).join(' ou ')}</div>`;
            } else if (stacks.length > 0) {
              foot = `<div class="foot stack">✚ Se cumule avec ${stacks.map((b) => `<b style="color:${GODS[b.def.god].color}">${b.def.name}</b>`).join(', ')} (${stacks.length + 1}/${SLOT_MAX}) — en second, il agit à <b>${Math.round(SECOND_EFF * 100)} %</b></div>`;
            } else {
              foot = `<div class="foot free">Emplacement ${SLOT_NAMES[o.def.slot]} libre (1/${SLOT_MAX})</div>`;
            }
          }
          return `<div class="card boon" data-nav style="--c:${g.color};--d:${g.dark}">
            <div class="key">${i + 1}</div>
            <div class="tags"><span class="tag slot">${SLOT_NAMES[o.def.slot]}</span><span class="tag" style="color:${r.color};border-color:${r.color}">${r.name}</span>${o.upgrade ? `<span class="tag lvl">Niv. ${o.level - 1} → ${o.level}</span>` : ''}</div>
            <div class="gsym">${g.symbol}</div>
            <div class="name">${o.def.name}</div>
            <div class="desc">${o.def.desc(v)}${cur !== null ? ` <span class="was">(actuel : ${cur})</span>` : ''}${effNote}</div>
            ${o.def.slot !== 'passive' && !o.upgrade ? `<div class="foot">${ELEMENT_INFO[o.def.god]}</div>` : ''}
            ${foot}
          </div>`;
        }).join('')}
        ${perks.map((p, i) => `<div class="card perk" data-nav style="--c:#6affc8;--d:#0c2a22">
            <div class="key">${offers.length + i + 1}</div>
            <div class="tags"><span class="tag slot">Aptitude</span><span class="tag lvl">Rang ${p.rank} → ${p.rank + 1} / ${p.max}</span></div>
            <div class="gsym">${p.def.icon}</div>
            <div class="name">${p.def.name}</div>
            <div class="desc">${p.def.desc}</div>
            <div class="foot">Mode Survie : pour cette partie seulement.</div>
          </div>`).join('')}
      </div>
      ${reroll ? `<button class="btn reroll" data-nav id="b-reroll">↻ Relancer l’offre <span class="dim">(${reroll.left} restante${reroll.left > 1 ? 's' : ''})</span></button>` : ''}`);
    this.bind('.card.boon', (_el, i) => onPick(offers[i]));
    if (onPerk) this.bind('.card.perk', (_el, i) => onPerk(i));
    if (reroll) this.bind('#b-reroll', () => reroll.go());
  }

  /** Warning popup: a third boon in a full slot must replace one of the two. */
  replacePrompt(o: Offer, existing: OwnedBoon[], onReplace: (i: number) => void, onCancel: () => void) {
    const g = GODS[o.def.god];
    const v = Math.round(boonValue(o.def, o.level, o.rarity) * SECOND_EFF);
    this.show(`
      <div class="replace-modal">
        <h1 class="warn-title">⚠ Emplacement ${SLOT_NAMES[o.def.slot]} plein</h1>
        <div class="sub">Vous ne pouvez cumuler que <b>${SLOT_MAX}</b> bienfaits par emplacement.<br>Choisissez celui que <b style="color:${g.color}">${o.def.name}</b> remplacera — il sera <b>perdu</b>.<br><small>Le bienfait restant devient le principal (100 %) ; le nouveau agit en second (${Math.round(SECOND_EFF * 100)} %).</small></div>
        <div class="replace-row">
          <div class="card boon newboon" style="--c:${g.color};--d:${g.dark}">
            <div class="tags"><span class="tag slot">Nouveau</span><span class="tag" style="color:${RARITY[o.rarity].color};border-color:${RARITY[o.rarity].color}">${RARITY[o.rarity].name}</span></div>
            <div class="gsym">${g.symbol}</div>
            <div class="name">${o.def.name}</div>
            <div class="desc">${o.def.desc(v)} <span class="eff">(${Math.round(SECOND_EFF * 100)} %)</span></div>
          </div>
          <div class="swap">⇄</div>
          ${existing.map((b, i) => {
            const eg = GODS[b.def.god];
            return `<div class="card boon old" data-nav style="--c:${eg.color};--d:${eg.dark}">
              <div class="key">${i + 1}</div>
              <div class="tags"><span class="tag slot">Niv. ${b.level}</span><span class="tag" style="color:${RARITY[b.rarity].color};border-color:${RARITY[b.rarity].color}">${RARITY[b.rarity].name}</span></div>
              <div class="gsym">${eg.symbol}</div>
              <div class="name">${b.def.name}</div>
              <div class="desc">${b.def.desc(effectiveValue(b, existing))}${i > 0 ? ` <span class="eff">(${Math.round(SECOND_EFF * 100)} %)</span>` : ''}</div>
              <div class="foot warn replace-btn">Remplacer celui-ci</div>
            </div>`;
          }).join('')}
        </div>
        <button class="btn small" data-nav id="b-cancel">Annuler (Échap)</button>
      </div>`, 'replace');
    this.bind('.card.old', (_el, i) => { audio.play('select'); onReplace(i); });
    this.bind('#b-cancel', onCancel);
    this.onBack = onCancel;
    this.focusLast(1);
  }

  choice(title: string, sub: string, color: string, opts: ChoiceOption[], onPick: (i: number) => void) {
    this.show(`
      <h1 style="color:${color}">${title}</h1>
      <div class="sub">${sub}</div>
      <div class="cards">
        ${opts.map((o, i) => `
          <div class="card" data-nav style="--c:${o.color}">
            <div class="key">${i + 1}</div>
            ${o.tag ? `<div class="tags"><span class="tag slot">${o.tag}</span></div>` : ''}
            <div class="name">${esc(o.name)}</div>
            <div class="desc">${o.desc}</div>
          </div>`).join('')}
      </div>`);
    this.bind('.card', (_el, i) => onPick(i));
  }

  shop(quote: string | null | undefined, gold: number, items: ChoiceOption[], onBuy: (i: number) => void, onClose: () => void) {
    this.show(`
      <h1 style="color:#ffd27a">Le Marchand Sans Visage</h1>
      <div class="sub">« ${esc(quote ?? 'Tout a un prix, même l’espoir.')} »</div>
      <div class="gold-big">¤ ${gold} or</div>
      <div class="cards shop">
        ${items.map((o, i) => `
          <div class="card ${o.disabled ? 'disabled' : ''}" data-nav style="--c:${o.color}">
            <div class="key">${i + 1}</div>
            ${o.tag ? `<div class="tags"><span class="tag slot">${o.tag}</span></div>` : ''}
            <div class="name">${esc(o.name)}</div>
            <div class="desc">${o.desc}</div>
            <div class="price ${o.price !== undefined && o.price > gold ? 'nope' : ''}">${o.disabled ? 'Vendu' : `¤ ${o.price}`}</div>
          </div>`).join('')}
      </div>
      <button class="btn small" data-nav id="b-close">Partir (Échap)</button>`);
    this.bind('.card', (_el, i) => onBuy(i));
    this.bind('#b-close', onClose);
    this.onBack = onClose;
  }

  pause(d: PauseData, onResume: () => void, onQuit: () => void, onRestart?: () => void, onSettings?: () => void, onRecap?: () => void) {
    const w = WEAPONS[d.weapon];
    const tip = (b: OwnedBoon) => {
      const g = GODS[b.def.god];
      const r = RARITY[b.rarity];
      const mates = d.boons.filter((o) => o !== b && o.def.slot === b.def.slot && b.def.slot !== 'passive');
      return `<div class="tip" style="--c:${g.color}">
        <div class="tip-h"><span class="gs">${g.symbol}</span> ${b.def.name}</div>
        <div class="tip-m">${g.name} · ${SLOT_NAMES[b.def.slot]} · Niv. ${b.level} · <span style="color:${r.color}">${r.name}</span></div>
        <div class="tip-d">${b.def.desc(effectiveValue(b, d.boons))}</div>
        ${b.def.slot !== 'passive' ? `<div class="tip-e">${isSecondary(b, d.boons) ? `Second de l’emplacement : efficacité <b>${Math.round(SECOND_EFF * 100)} %</b> (${boonValue(b.def, b.level, b.rarity)} à 100 %)` : 'Principal de l’emplacement : efficacité <b>100 %</b>'}</div>` : ''}
        ${b.def.slot !== 'passive' ? `<div class="tip-f">${ELEMENT_INFO[b.def.god]}</div>` : ''}
        ${mates.length ? `<div class="tip-s">✚ Cumulé avec ${mates.map((m) => m.def.name).join(', ')}</div>` : ''}
      </div>`;
    };
    const box = (b: OwnedBoon | undefined) => {
      if (!b) return `<div class="sbox empty"><span>Libre</span></div>`;
      const g = GODS[b.def.god];
      return `<div class="sbox" data-nav style="--c:${g.color};--d:${g.dark}">
        <span class="gs">${g.symbol}</span>
        <div><div class="sn">${b.def.name}</div><div class="sl">Niv. ${b.level} · <span style="color:${RARITY[b.rarity].color}">${RARITY[b.rarity].name}</span>${isSecondary(b, d.boons) ? ` · <span class="eff">${Math.round(SECOND_EFF * 100)} %</span>` : ''}</div></div>
        ${tip(b)}
      </div>`;
    };
    const slots: Slot[] = ['attack', 'special', 'cast', 'dash'];
    const passives = d.boons.filter((b) => b.def.slot === 'passive');
    this.show(`
      <h1>Arsenal</h1>
      <div class="sub">${d.info}</div>
      <div class="arsenal">
        <div class="ars-main">
          <div class="weap" style="--c:${w.color}">
            <div class="wicon w-${w.id}"><img src="${sprites.weaponIcon(w.id, d.style?.id)}" alt=""></div>
            <div><div class="wn">${w.name}</div>
            <div class="line"><span class="tag">Attaque</span> ${w.attack}</div>
            <div class="line"><span class="tag">Attaque puissante</span> ${w.special}</div>
            ${d.style ? `<div class="line"><span class="tag style">Style · ${esc(d.style.name)}</span> ${d.style.desc}</div>` : ''}</div>
          </div>
          <div class="slots">
            ${slots.map((sl) => {
              const own = d.boons.filter((b) => b.def.slot === sl);
              return `<div class="arow"><div class="slabel">${SLOT_NAMES[sl]}<small>${own.length}/${SLOT_MAX}</small></div>
                ${Array.from({ length: SLOT_MAX }, (_, i) => box(own[i])).join('')}</div>`;
            }).join('')}
          </div>
          <div class="sect">Passifs</div>
          <div class="chips">
            ${passives.length ? passives.map((b) => box(b)).join('') : '<div class="empty">Aucun</div>'}
          </div>
          ${d.forge.length ? `<div class="sect">Forge</div><div class="chips">${d.forge.map((f) => `
            <div class="sbox forge" data-nav style="--c:#c8d0e0;--d:#2a3040"><span class="gs">⚒</span><div><div class="sn">${esc(f.name)}</div></div>
              <div class="tip" style="--c:#c8d0e0"><div class="tip-h">⚒ ${esc(f.name)}</div><div class="tip-d">${f.desc}</div></div>
            </div>`).join('')}</div>` : ''}
          ${d.curses.length ? `<div class="sect">Malédictions</div><div class="chips">${d.curses.map((c) => `
            <div class="sbox curse" data-nav style="--c:#c07bff;--d:#2a1a34"><span class="gs">${c.icon}</span><div><div class="sn">${esc(c.name)}</div></div>
              <div class="tip" style="--c:#c07bff"><div class="tip-h">${c.icon} ${esc(c.name)}</div><div class="tip-d">${c.desc}</div></div>
            </div>`).join('')}</div>` : ''}
        </div>
        <div class="ars-stats">
          <div class="sect">Statistiques</div>
          <table>${d.stats.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
          <div class="ars-help">Survolez un bienfait pour voir son effet.<br>Chaque emplacement peut cumuler <b>${SLOT_MAX}</b> bienfaits : le premier agit à 100 %, le second à <b>${Math.round(SECOND_EFF * 100)} %</b>.</div>
        </div>
      </div>
      <div class="menu row">
        <button class="btn" data-nav id="b-resume">Reprendre (Échap)</button>
        ${onRestart ? '<button class="btn" data-nav id="b-restart">Recommencer</button>' : ''}
        ${onRecap ? '<button class="btn" data-nav id="b-recap">Récapitulatif</button>' : ''}
        ${onSettings ? '<button class="btn" data-nav id="b-settings">Paramètres</button>' : ''}
        <button class="btn" data-nav id="b-quit">${onRestart ? 'Quitter l’entraînement' : 'Abandonner l’aventure'}</button>
      </div>`, 'pause');
    this.bind('#b-resume', onResume);
    if (onSettings) this.bind('#b-settings', onSettings);
    if (onRecap) this.bind('#b-recap', onRecap);
    if (onRestart) {
      this.bind('#b-restart', onRestart);
      this.bind('#b-quit', onQuit);
    } else this.bind('#b-quit', () => this.confirmQuit(() => this.pause(d, onResume, onQuit, onRestart, onSettings, onRecap), onQuit));
    this.onBack = onResume;
    this.focus = Math.max(0, this.items().findIndex((el) => el.id === 'b-resume'));
    this.paintFocus();
  }

  private confirmQuit(onNo: () => void, onYes: () => void) {
    this.confirm('Abandonner l’aventure ?', 'Vous conserverez les cendres déjà récoltées, mais tous vos bienfaits seront perdus.', 'Abandonner', onYes, onNo, 'Continuer l’aventure');
  }

  confirm(title: string, sub: string, yes: string, onYes: () => void, onNo: () => void, no = 'Annuler') {
    this.show(`
      <div class="replace-modal">
        <h1 class="warn-title">${title}</h1>
        <div class="sub">${sub}</div>
        <div class="menu row">
          <button class="btn" data-nav id="b-no">${no}</button>
          <button class="btn danger" data-nav id="b-yes">${yes}</button>
        </div>
      </div>`, 'replace');
    this.bind('#b-no', onNo);
    this.bind('#b-yes', onYes);
    this.onBack = onNo;
  }

  /** Puts the keyboard focus on the n-th item from the end (e.g. a safe "Resume" button). */
  private focusLast(n: number) {
    const items = this.items();
    this.focus = Math.max(0, items.length - n);
    this.paintFocus();
  }

  endScreen(win: boolean, s: RunStats, onContinue: () => void) {
    const mm = Math.floor(s.time / 60);
    const ss = Math.floor(s.time % 60).toString().padStart(2, '0');
    if (s.survivor) {
      const v = s.survivor;
      this.show(`
        <h1 class="lose">La horde vous a submergé…</h1>
        <div class="sub">${s.cause ? `Vaincu par : ${esc(s.cause)}. ` : ''}${v.record ? '<span class="pill">Nouveau record</span>' : `Record : ${fmtTime(v.best)}`}</div>
        <div class="endstats">
          <div><b>${mm}:${ss}</b><span>survécu</span></div>
          <div><b>${v.level}</b><span>niveau atteint</span></div>
          <div><b>${s.kills}</b><span>ennemis vaincus</span></div>
          <div><b>${v.bosses}</b><span>gardien${v.bosses > 1 ? 's' : ''} vaincu${v.bosses > 1 ? 's' : ''}</span></div>
        </div>
        <div class="boonrow">${s.boons.map((b) => `<span class="chip" style="--c:${GODS[b.def.god].color}">${GODS[b.def.god].symbol} ${b.def.name} <small>niv. ${b.level}</small></span>`).join('')}</div>
        ${logPanel(s.log, s.time)}
        <button class="btn big" data-nav id="b-cont">Continuer</button>`, 'end wide');
      this.bind('#b-cont', onContinue);
      return;
    }
    const endless = s.endless !== undefined;
    const daily = s.daily ? `<div class="dailyres">Défi du jour : <b>${fmtNum(s.daily.score)}</b> points · ${s.daily.rank === 1 ? '<span class="pill">Nouveau record du jour</span>' : `${s.daily.rank}e meilleur essai (record : ${fmtNum(s.daily.best)})`}</div>` : '';
    this.show(`
      <h1 class="${win ? 'win' : 'lose'}">${endless ? 'Fin de la descente sans fin' : win ? 'Évasion réussie !' : 'Vous êtes tombé…'}</h1>
      <div class="sub">${endless ? `Votre évasion reste acquise. ${s.cause ? `Vaincu par : ${esc(s.cause)}, ` : 'Tombé '}au cercle ${s.endless}.` : win ? 'La lumière du jour vous accueille enfin. Mais les Profondeurs vous rappelleront…' : (s.cause ? `Vaincu par : ${esc(s.cause)}. ` : '') + 'Les cendres de votre échec nourriront votre prochaine tentative.'}</div>
      <div class="endstats">
        <div><b>${s.depth}</b><span>salles traversées</span></div>
        ${endless ? `<div><b>∞ ${s.endless}</b><span>cercle atteint</span></div>` : ''}
        <div><b>${s.kills}</b><span>ennemis vaincus</span></div>
        <div><b>${mm}:${ss}</b><span>durée</span></div>
        <div><b>✦ ${s.ash}</b><span>cendres récoltées</span></div>
        ${s.heat > 0 ? `<div><b>⚖ ${s.heat}</b><span>Fardeau</span></div>` : ''}
      </div>
      ${s.quote ? `<div class="lastword" style="--c:${s.quote.color}"><b>${esc(s.quote.name)}</b> « ${esc(s.quote.text)} »</div>` : ''}
      ${daily}
      <div class="boonrow">${s.boons.map((b) => `<span class="chip" style="--c:${GODS[b.def.god].color}">${GODS[b.def.god].symbol} ${b.def.name}</span>`).join('')}</div>
      ${logPanel(s.log, s.time)}
      <button class="btn big" data-nav id="b-cont">Continuer</button>`, win && !endless ? 'end win wide' : 'end wide');
    this.bind('#b-cont', onContinue);
  }

  // -------------------------------------------------------------------
  // Adventure preparation: weapon, style, curses
  prep(meta: MetaSave, cfg: PrepConfig, onStart: () => void, onBack: () => void, onBuyStyle: (id: string) => void, onWeapon: (w: WeaponId) => void, mode: 'run' | 'survivor' = 'run') {
    const surv = mode === 'survivor';
    const render = (keepFocus: number) => {
      // a curse that needs an Autel upgrade you do not have is off the table (and dropped if it was kept from last time)
      const lockedBy = (c: (typeof CURSES)[number]) => (c.needsAltar && !metaLvl(meta, c.needsAltar) ? META_UPGRADES.find((u) => u.id === c.needsAltar)?.name ?? c.needsAltar : null);
      for (const c of CURSES) if (lockedBy(c)) delete cfg.curses[c.id];
      const h = heat(cfg.curses);
      const styles = STYLES.filter((s) => s.weapon === cfg.weapon);
      const curseRow = (id: string) => {
        const c = CURSES.find((x) => x.id === id)!;
        const r = curseRank(cfg.curses, c.id);
        const lock = lockedBy(c);
        return `<div class="crow ${r > 0 ? 'on' : ''}">
          <span class="cicon">${c.icon}</span>
          <div class="ctxt"><b>${c.name}</b> <span class="pips">${'◆'.repeat(r)}${'◇'.repeat(c.max - r)}</span><small>${c.desc(Math.max(1, r))}${lock ? ` <span class="dim">Demande au moins un niveau de ${lock} à l’Autel.</span>` : ''}</small></div>
          <span class="cpts">${c.points} pt${c.points > 1 ? 's' : ''} / rang</span>
          <button class="tchip small" data-nav data-curse="${c.id}" data-d="-1" ${r === 0 ? 'disabled' : ''}>−</button>
          <button class="tchip small" data-nav data-curse="${c.id}" data-d="1" ${r >= c.max || lock ? 'disabled' : ''}>+</button>
        </div>`;
      };
      this.show(`
        <h1>${surv ? 'Mode Survie' : 'Préparer l’aventure'}</h1>
        <div class="sub">${surv ? `Des vagues sans fin, de plus en plus nombreuses et coriaces, des élites et des gardiens. Ramassez les éclats d’âme pour monter de niveau et choisir un bienfait ou une amélioration.<br><b>Aucune récompense</b> : le seul but est de tenir le plus longtemps possible.${meta.survivorBest > 0 ? ` Record : <b>${fmtTime(meta.survivorBest)}</b> (niveau ${meta.survivorLevel}).` : ''}` : 'Choisissez votre arme, son style, et — si vous l’osez — des malédictions qui augmentent les cendres récoltées.'}</div>
        <div class="prep">
          <div class="tcol">
            <div class="sect">Arme</div>
            <div class="tgrid two">${Object.values(WEAPONS).map((w) => `
              <button class="tchip pw ${cfg.weapon === w.id ? 'on' : ''}" data-nav data-weapon="${w.id}" style="--c:${w.color}"><img src="${sprites.weaponIcon(w.id, cfg.weapon === w.id ? cfg.style : undefined)}" alt=""><b>${w.name}</b></button>`).join('')}</div>
            <div class="pdesc">${WEAPONS[cfg.weapon].desc}</div>
            <div class="sect">Style <span class="dim">— achetés avec des cendres (✦ ${meta.ash})</span></div>
            <div class="pstyles">${styles.map((s) => {
              const own = s.cost === 0 || meta.styles.includes(s.id);
              const sel = cfg.style === s.id;
              return `<button class="pstyle ${sel ? 'on' : ''} ${own ? '' : 'locked'} ${!own && meta.ash < s.cost ? 'poor' : ''}" data-nav data-style="${s.id}">
                <div class="pst"><span class="psi"><img src="${sprites.weaponIcon(s.weapon, s.id)}" alt=""></span><b>${s.name}</b>${sel ? '<span class="pill">Équipé</span>' : own ? '' : `<span class="pcost">✦ ${s.cost}</span>`}</div>
                <div class="psd">${s.desc}</div>
              </button>`;
            }).join('')}</div>
          </div>
          <div class="tcol wide">${surv ? `
            <div class="menu row tactions">
              <button class="btn big" data-nav id="b-go">Entrer dans l’arène</button>
              <button class="btn small" data-nav id="b-back">Retour</button>
            </div>` : `
            <div class="sect">Malédictions <span class="dim">— chaque point de Fardeau : +${Math.round((heatAshMult({ hp: 1 }) - 1) * 100)} % de cendres</span></div>
            <div class="heatbar"><span>Fardeau <b>${h}</b> / ${MAX_HEAT}</span><div class="pbar"><i style="width:${(h / MAX_HEAT) * 100}%"></i></div><span>Cendres ×${heatAshMult(cfg.curses).toFixed(2).replace('.', ',')}</span>${meta.bestHeat > 0 ? `<span class="dim">Record : ${meta.bestHeat}</span>` : ''}</div>
            <div class="curses">${CURSES.map((c) => curseRow(c.id)).join('')}</div>
            <div class="menu row tactions">
              <button class="btn big" data-nav id="b-go">Partir</button>
              <button class="btn small" data-nav id="b-nocurse">Aucune malédiction</button>
              <button class="btn small" data-nav id="b-back">Retour</button>
            </div>`}
          </div>
        </div>`, 'training prep-screen');
      this.focus = Math.min(keepFocus, this.items().length - 1);
      this.paintFocus();
      const again = (el: HTMLElement) => { audio.play('select', 0.6); render(Math.max(0, this.items().indexOf(el))); };
      this.bind('[data-weapon]', (el) => { onWeapon(el.dataset.weapon as WeaponId); again(el); });
      this.bind('[data-style]', (el) => {
        const id = el.dataset.style!;
        const s = STYLES.find((x) => x.id === id)!;
        if (s.cost === 0 || meta.styles.includes(id)) { cfg.style = id; again(el); return; }
        if (meta.ash < s.cost) { audio.play('deny'); return; }
        this.confirm(`Acheter « ${s.name} » ?`, `${s.desc}<br><br>Coût : <b>✦ ${s.cost}</b> cendres (vous en avez ${meta.ash}).`, 'Acheter', () => onBuyStyle(id), () => render(0), 'Annuler');
      });
      this.bind('[data-curse]', (el) => {
        const c = CURSES.find((x) => x.id === el.dataset.curse)!;
        if (lockedBy(c)) { audio.play('deny'); return; }
        const r = Math.max(0, Math.min(c.max, curseRank(cfg.curses, c.id) + Number(el.dataset.d)));
        if (r > 0) cfg.curses[c.id] = r; else delete cfg.curses[c.id];
        again(el);
      });
      this.bind('#b-nocurse', (el) => { for (const k of Object.keys(cfg.curses)) delete cfg.curses[k as keyof CurseRanks]; again(el); });
      this.bind('#b-go', () => { audio.play('select'); onStart(); });
      this.bind('#b-back', onBack);
      this.onBack = onBack;
    };
    render(0);
  }

  // -------------------------------------------------------------------
  // Défi du jour
  daily(meta: MetaSave, date: string, cfg: PrepConfig, onStart: () => void, onBack: () => void) {
    const st = styleById(cfg.style, cfg.weapon);
    const w = WEAPONS[cfg.weapon];
    const today = meta.daily[date] ?? [];
    const past = Object.keys(meta.daily).filter((d) => d !== date).sort().reverse().slice(0, 7);
    const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const curses = CURSES.filter((c) => curseRank(cfg.curses, c.id) > 0);
    this.show(`
      <h1>Défi du jour</h1>
      <div class="sub">${nice(date)} — la même aventure pour tout le monde : mêmes salles, mêmes récompenses, même équipement imposé.<br>L’Autel des Cendres s’applique. Score : salles, ennemis, gardiens, et un bonus d’évasion selon le temps.</div>
      <div class="daily">
        <div class="tcol">
          <div class="sect">Équipement imposé</div>
          <div class="weap" style="--c:${w.color}">
            <div class="wicon w-${w.id}"><img src="${sprites.weaponIcon(w.id, st.id)}" alt=""></div>
            <div><div class="wn">${w.name}</div><div class="line"><span class="tag style">Style · ${st.name}</span> ${st.desc}</div></div>
          </div>
          <div class="sect">Malédictions <span class="dim">— Fardeau ${heat(cfg.curses)}</span></div>
          ${curses.map((c) => `<div class="crow on"><span class="cicon">${c.icon}</span><div class="ctxt"><b>${c.name}</b> <span class="pips">${'◆'.repeat(curseRank(cfg.curses, c.id))}</span><small>${c.desc(curseRank(cfg.curses, c.id))}</small></div></div>`).join('')}
        </div>
        <div class="tcol">
          <div class="sect">Vos essais du jour</div>
          ${today.length ? `<table class="board"><tr><th>#</th><th>Score</th><th>Salles</th><th>Temps</th><th></th></tr>${today.map((r, i) => `<tr class="${r.win ? 'win' : ''}"><td>${i + 1}</td><td><b>${fmtNum(r.score)}</b></td><td>${r.depth}</td><td>${fmtTime(r.time)}</td><td>${r.win ? '☀ Évasion' : ''}</td></tr>`).join('')}</table>` : '<div class="dim">Aucun essai pour l’instant.</div>'}
          ${past.length ? `<div class="sect">Jours précédents</div><table class="board">${past.map((d) => { const b = meta.daily[d][0]; return `<tr class="${b.win ? 'win' : ''}"><td>${nice(d)}</td><td><b>${fmtNum(b.score)}</b></td><td>${b.win ? '☀' : `${b.depth} salles`}</td></tr>`; }).join('')}</table>` : ''}
        </div>
      </div>
      <div class="menu row">
        <button class="btn big" data-nav id="b-go">Relever le défi</button>
        <button class="btn small" data-nav id="b-back">Retour</button>
      </div>`, 'training');
    this.bind('#b-go', () => { audio.play('select'); onStart(); });
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  // -------------------------------------------------------------------
  // Wiki: generated from the game data (see wiki.ts)
  wiki(sections: WikiSection[], onBack: () => void, tab = 0) {
    const cur = sections[Math.max(0, Math.min(sections.length - 1, tab))];
    this.show(`
      <div class="cpanel wpanel">
        <div class="chead"><div class="ctitle"><h1>Wiki</h1><div class="csub">Toutes les mécaniques et les chiffres exacts, lus directement dans le code du jeu</div></div></div>
        <div class="wbody">
          <nav class="wnav">${sections.map((s, i) => `<button class="wtab ${s === cur ? 'sel' : ''}" data-nav data-tab="${i}">${s.title}</button>`).join('')}
            <button class="wtab back" data-nav id="b-back">← Retour</button></nav>
          <article class="wart" id="wart"><h2>${cur.title}</h2>${cur.html}</article>
        </div>
      </div>`, 'progress wiki');
    this.focus = sections.indexOf(cur);
    this.paintFocus();
    this.bind('[data-tab]', (el) => { audio.play('select', 0.5); this.wiki(sections, onBack, Number(el.dataset.tab)); });
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  /** Damage dealt / taken during the current adventure (from the pause menu). */
  recap(s: LogSummary, time: number, title: string, onBack: () => void) {
    this.show(`
      <h1>${esc(title)}</h1>
      <div class="sub">Durée : ${fmtTime(time)}</div>
      ${logPanel(s, time)}
      <button class="btn" data-nav id="b-back">Retour</button>`, 'end wide');
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  // -------------------------------------------------------------------
  // Training mode
  /** Boss fight set-up: boss, weapon, boons, forge and options. Edits `cfg` in place. */
  training(cfg: TrainingConfig, onStart: () => void, onBack: () => void) {
    const render = (keepFocus: number) => {
      const slots: Slot[] = ['attack', 'special', 'cast', 'dash', 'passive'];
      const gods = Object.values(GODS);
      const picked = (id: string) => cfg.boons.indexOf(id);
      const strip = (h: string) => h.replace(/<[^>]+>/g, '');
      const chip = (b: BoonDef) => {
        const i = picked(b.id);
        const g = GODS[b.god];
        const rank = i < 0 || b.slot === 'passive' ? 0 : cfg.boons.filter((id) => BOONS.find((x) => x.id === id)?.slot === b.slot).indexOf(b.id) + 1;
        const v = Math.round(boonValue(b, cfg.level, cfg.rarity) * (rank === 2 ? SECOND_EFF : 1));
        return `<button class="tchip boon ${i >= 0 ? 'on' : ''}" data-nav data-boon="${b.id}" style="--c:${g.color};--d:${g.dark}" title="${esc(strip(b.desc(v)))}">
          ${rank ? `<span class="rank">${rank === 1 ? '1' : `2 · ${Math.round(SECOND_EFF * 100)} %`}</span>` : ''}${b.name}</button>`;
      };
      const forge = FORGE.filter((f) => f.weapon === cfg.weapon);
      this.show(`
        <h1>Entraînement</h1>
        <div class="sub">Affrontez le gardien de votre choix avec l’équipement de votre choix.<br><b>Aucune récompense</b> : ni cendres, ni or, et vos statistiques ne changent pas.</div>
        <div class="train">
          <div class="tcol">
            <div class="sect">Gardien</div>
            <div class="tgrid">${BIOMES.map((B, i) => `
              <button class="tchip boss ${cfg.boss === i ? 'on' : ''}" data-nav data-boss="${i}">
                <b>${B.bossName}</b><small>${B.bossTitle}</small><small class="dim">${B.name}</small></button>`).join('')}</div>
            <div class="sect">Arme</div>
            <div class="tgrid two">${Object.values(WEAPONS).map((w) => `
              <button class="tchip ${cfg.weapon === w.id ? 'on' : ''}" data-nav data-weapon="${w.id}" style="--c:${w.color}">${w.name}</button>`).join('')}</div>
            <div class="sect">Style <span class="dim">— tous disponibles ici, même ceux pas encore achetés</span></div>
            <div class="tgrid two">${STYLES.filter((s) => s.weapon === cfg.weapon).map((s) => `
              <button class="tchip ${cfg.style === s.id ? 'on' : ''}" data-nav data-style="${s.id}" style="--c:#e8d27a" title="${esc(strip(s.desc))}">${s.name}</button>`).join('')}</div>
            <div class="sect">Forge</div>
            <div class="tgrid two">${forge.map((f) => `
              <button class="tchip ${cfg.forge.includes(f.id) ? 'on' : ''}" data-nav data-forge="${f.id}" style="--c:#c8d0e0" title="${esc(strip(f.desc))}">⚒ ${f.name}</button>`).join('')}</div>
            <div class="sect">Puissance des bienfaits</div>
            <div class="tgrid four">${RARITY.map((r, i) => `
              <button class="tchip ${cfg.rarity === i ? 'on' : ''}" data-nav data-rarity="${i}" style="--c:${r.color}">${r.name}</button>`).join('')}</div>
            <div class="tline">Niveau
              <button class="tchip small" data-nav data-lvl="-1">−</button><b class="lvl">${cfg.level}</b><button class="tchip small" data-nav data-lvl="1">+</button>
            </div>
            <div class="sect">Options</div>
            <button class="tchip wide ${cfg.altar ? 'on' : ''}" data-nav data-opt="altar">Améliorations de l’Autel : <b>${cfg.altar ? 'actives' : 'ignorées'}</b></button>
            <button class="tchip wide ${cfg.phase2 ? 'on' : ''}" data-nav data-opt="phase2">Commencer en phase 2 : <b>${cfg.phase2 ? 'oui' : 'non'}</b></button>
          </div>
          <div class="tcol wide">
            <div class="sect">Bienfaits <span class="dim">— ${SLOT_MAX} max par emplacement : le 1er agit à 100 %, le 2e à ${Math.round(SECOND_EFF * 100)} %. Survolez pour l’effet.</span></div>
            <table class="tboons">
              <tr><th></th>${gods.map((g) => `<th style="color:${g.color}">${g.symbol} ${g.name}</th>`).join('')}</tr>
              ${slots.map((sl) => `<tr><td class="slabel">${sl === 'passive' ? 'Passifs' : SLOT_NAMES[sl]}</td>${gods.map((g) => `<td>${BOONS.filter((b) => b.god === g.id && b.slot === sl).map(chip).join('')}</td>`).join('')}</tr>`).join('')}
            </table>
            <div class="menu row tactions">
              <button class="btn big" data-nav id="b-fight">Combattre</button>
              <button class="btn small" data-nav id="b-clear">Retirer les bienfaits</button>
              <button class="btn small" data-nav id="b-back">Retour</button>
            </div>
          </div>
        </div>`, 'training');
      this.focus = keepFocus;
      this.paintFocus();
      const again = (el: HTMLElement) => { audio.play('select', 0.6); render(this.items().indexOf(el)); };
      this.bind('[data-boss]', (el) => { cfg.boss = Number(el.dataset.boss); again(el); });
      this.bind('[data-weapon]', (el) => {
        cfg.weapon = el.dataset.weapon as WeaponId;
        cfg.style = styleById(cfg.style, cfg.weapon).id;
        cfg.forge = cfg.forge.filter((id) => FORGE.find((f) => f.id === id)?.weapon === cfg.weapon);
        again(el);
      });
      this.bind('[data-forge]', (el) => {
        const id = el.dataset.forge!;
        cfg.forge = cfg.forge.includes(id) ? cfg.forge.filter((x) => x !== id) : [...cfg.forge, id];
        again(el);
      });
      this.bind('[data-style]', (el) => { cfg.style = el.dataset.style!; again(el); });
      this.bind('[data-rarity]', (el) => { cfg.rarity = Number(el.dataset.rarity) as Rarity; again(el); });
      this.bind('[data-lvl]', (el) => { cfg.level = Math.max(1, Math.min(5, cfg.level + Number(el.dataset.lvl))); again(el); });
      this.bind('[data-opt]', (el) => {
        if (el.dataset.opt === 'altar') cfg.altar = !cfg.altar;
        else cfg.phase2 = !cfg.phase2;
        again(el);
      });
      this.bind('[data-boon]', (el) => {
        const id = el.dataset.boon!;
        const def = BOONS.find((b) => b.id === id)!;
        if (cfg.boons.includes(id)) cfg.boons = cfg.boons.filter((x) => x !== id);
        else {
          const same = cfg.boons.filter((x) => BOONS.find((b) => b.id === x)?.slot === def.slot);
          // a full slot: the newcomer replaces the second boon
          if (def.slot !== 'passive' && same.length >= SLOT_MAX) cfg.boons = cfg.boons.filter((x) => x !== same[same.length - 1]);
          cfg.boons = [...cfg.boons, id];
        }
        again(el);
      });
      this.bind('#b-clear', (el) => { cfg.boons = []; again(el); });
      this.bind('#b-fight', () => { audio.play('select'); onStart(); });
      this.bind('#b-back', onBack);
      this.onBack = onBack;
    };
    render(0);
  }

  trainingResult(win: boolean, r: { boss: string; time: number; bossHp: number; cause?: string; log: LogSummary }, onRetry: () => void, onEdit: () => void, onMenu: () => void) {
    const mm = Math.floor(r.time / 60);
    const ss = Math.floor(r.time % 60).toString().padStart(2, '0');
    this.show(`
      <h1 class="${win ? 'win' : 'lose'}">${win ? `${esc(r.boss)} est vaincu !` : 'Entraînement terminé'}</h1>
      <div class="sub">${win ? 'Belle maîtrise.' : r.cause ? `Vaincu par : ${esc(r.cause)}.` : ''} Mode entraînement : aucune récompense.</div>
      <div class="endstats">
        <div><b>${mm}:${ss}</b><span>durée du combat</span></div>
        ${win ? '' : `<div><b>${Math.round(r.bossHp * 100)} %</b><span>PV restants du gardien</span></div>`}
        <div><b>${fmtNum(r.time > 0 ? r.log.totalDealt / r.time : 0)}</b><span>dégâts par seconde</span></div>
      </div>
      ${logPanel(r.log, r.time)}
      <div class="menu row">
        <button class="btn big" data-nav id="b-retry">Recommencer</button>
        <button class="btn" data-nav id="b-edit">Modifier</button>
        <button class="btn" data-nav id="b-menu">Menu principal</button>
      </div>`, win ? 'end win wide' : 'end wide');
    this.bind('#b-retry', onRetry);
    this.bind('#b-edit', onEdit);
    this.bind('#b-menu', onMenu);
    this.onBack = onEdit;
  }
}
