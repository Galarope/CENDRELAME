import { audio } from './audio';
import { sprites } from './sprites';
import { ACHIEVEMENTS, CODEX_IDS, type AchievementDef } from './achievements';
import { BOONS, ELEMENT_INFO, GODS, RARITY, SECOND_EFF, SLOT_MAX, SLOT_NAMES, boonValue, effectiveValue, isSecondary, type BoonDef, type Offer, type OwnedBoon, type Rarity, type Slot } from './boons';
import { BIOMES, FORGE, META_UPGRADES, WEAPONS, metaLvl, type MetaSave, type WeaponId } from './data';

export interface ChoiceOption { name: string; desc: string; color: string; tag?: string; tag2?: string; tag2Color?: string; foot?: string; disabled?: boolean; price?: number }

export interface PauseData { weapon: WeaponId; boons: OwnedBoon[]; forge: { name: string; desc: string }[]; stats: [string, string][]; info: string }

/** Training mode set-up (boons are kept in pick order: the first of a slot is the main one). */
export interface TrainingConfig { weapon: WeaponId; boss: number; boons: string[]; rarity: Rarity; level: number; forge: string[]; altar: boolean; phase2: boolean }

export interface RunStats { depth: number; kills: number; time: number; ash: number; biome: number; weapon: WeaponId; boons: OwnedBoon[]; cause?: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class UI {
  private root: HTMLElement;
  private focus = 0;
  /** settings screen: left/right on a focused slider changes its value */
  private adjust: ((el: HTMLElement, dir: number) => void) | null = null;
  private onBack: (() => void) | null = null;
  visible = false;

  constructor() {
    this.root = document.getElementById('overlay')!;
  }

  private show(html: string, cls = '') {
    this.root.className = 'overlay show ' + cls;
    this.root.innerHTML = html;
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
    const items = this.items();
    if (!items.length) return;
    if (dx !== 0 && this.adjust && items[this.focus]?.dataset.slider) { this.adjust(items[this.focus], dx); return; }
    const step = dx !== 0 ? dx : dy;
    this.focus = (this.focus + step + items.length) % items.length;
    this.paintFocus();
    audio.play('select', 0.5);
  }

  activate() {
    const el = this.items()[this.focus];
    if (el) el.click();
  }

  back() {
    if (this.onBack) this.onBack();
  }

  pickIndex(i: number) {
    const cards = Array.from(this.root.querySelectorAll<HTMLElement>('.card[data-nav]'));
    if (cards[i]) cards[i].click();
  }

  private bind(sel: string, fn: (el: HTMLElement, i: number) => void) {
    this.root.querySelectorAll<HTMLElement>(sel).forEach((el, i) => el.addEventListener('click', () => fn(el, i)));
  }

  // -------------------------------------------------------------------
  title(meta: MetaSave, h: { play: () => void; altar: () => void; controls: () => void; training: () => void; progress: () => void; settings: () => void }) {
    this.show(`
      <div class="title-wrap">
        <div class="logo">CENDRELAME</div>
        <div class="tagline">Fuir les Profondeurs</div>
        <div class="menu">
          <button class="btn big" data-nav id="b-play">Commencer une aventure</button>
          <button class="btn" data-nav id="b-train">Entraînement</button>
          <button class="btn" data-nav id="b-altar">Autel des Cendres <span class="ash">✦ ${meta.ash}</span></button>
          <button class="btn" data-nav id="b-prog">Succès &amp; Codex <span class="ash">${meta.ach.length} / ${ACHIEVEMENTS.length}</span></button>
          <button class="btn" data-nav id="b-set">Paramètres</button>
          <button class="btn" data-nav id="b-ctrl">Commandes</button>
        </div>
        <div class="stats">Tentatives : ${meta.runs} · Évasions : ${meta.wins} · Ennemis vaincus : ${meta.totalKills}</div>
        <div class="hint">Manette supportée · M : couper le son</div>
      </div>`, 'title');
    this.bind('#b-play', h.play);
    this.bind('#b-train', h.training);
    this.bind('#b-altar', h.altar);
    this.bind('#b-ctrl', h.controls);
    this.bind('#b-prog', h.progress);
    this.bind('#b-set', h.settings);
  }

  // -------------------------------------------------------------------
  // Achievements & codex
  /** Achievements and the codex of boons / forge upgrades already picked. */
  progress(meta: MetaSave, onBack: () => void, tab: 'ach' | 'codex' = 'ach') {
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
        group('Collection', ['codex_all'], () => glyph('❖'));
    } else {
      const slotOrder: Slot[] = ['attack', 'special', 'cast', 'dash', 'passive'];
      const entry = (id: string, slot: string, name: string, desc: string) => {
        const ok = seen.has(id);
        return `<div class="cx ${ok ? 'on' : 'todo'}" title="${esc(strip(desc))}">
          <span class="cxslot">${slot}</span><span class="cxname">${name}</span><span class="cxmark">${ok ? '✔' : ''}</span></div>`;
      };
      const gods = Object.values(GODS).map((g) => {
        const list = BOONS.filter((b) => b.god === g.id).sort((x, y) => slotOrder.indexOf(x.slot) - slotOrder.indexOf(y.slot));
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
      body = `
        <div class="chint">Chaque bienfait ou amélioration choisi au moins une fois en aventure est inscrit ici. Survolez une ligne pour lire son effet.</div>
        <div class="cgrid five">${gods}</div>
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
        </div>
        <div class="cbody">${body}</div>
      </div>
      <div class="menu row"><button class="btn" data-nav id="b-back">Retour</button></div>`, 'progress');
    this.bind('#b-tab-ach', () => { audio.play('select', 0.6); this.progress(meta, onBack, 'ach'); });
    this.bind('#b-tab-codex', () => { audio.play('select', 0.6); this.progress(meta, onBack, 'codex'); this.focus = 1; this.paintFocus(); });
    this.bind('#b-back', onBack);
    this.onBack = onBack;
  }

  // -------------------------------------------------------------------
  // Settings
  settings(onBack: () => void) {
    // let the player hear the music while setting its volume
    const preview = !audio.musicPlaying;
    if (preview) { audio.ensure(); audio.startMusic(0); }
    const leave = () => { if (preview) audio.stopMusic(); onBack(); };
    const row = (id: 'music' | 'sfx', icon: string, label: string, help: string, v: number) => `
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
      btn.querySelector('.sicon')!.textContent = audio.muted ? '✕' : '♪';
      btn.querySelector('.sval')!.textContent = audio.muted ? 'Coupé' : 'Activé';
      if (!audio.muted) audio.play('select');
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
        <tr><td>Se déplacer</td><td>ZQSD / WASD / Flèches</td><td>Stick gauche</td></tr>
        <tr><td>Viser</td><td>Souris</td><td>Stick droit</td></tr>
        <tr><td>Attaque</td><td>Clic gauche / J</td><td>X / RT</td></tr>
        <tr><td>Attaque puissante</td><td>Clic droit / K</td><td>Y</td></tr>
        <tr><td>Sort (orbe de magie)</td><td>E / L</td><td>RB / LB</td></tr>
        <tr><td>Ruée</td><td>Espace / Maj</td><td>A / LT</td></tr>
        <tr><td>Interagir</td><td>F / Entrée</td><td>B</td></tr>
        <tr><td>Arsenal / Pause</td><td>Tab / Échap / P</td><td>Start</td></tr>
      </table>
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

  boonChoice(offers: Offer[], owned: OwnedBoon[], onPick: (o: Offer) => void, title?: string) {
    const god = GODS[offers[0].def.god];
    const head = title ?? `${god.name}, ${god.title}`;
    this.show(`
      <h1 style="color:${offers[0].upgrade ? '#9cff5a' : god.color}">${head}</h1>
      <div class="sub">${offers[0].upgrade ? 'Choisissez un bienfait à renforcer.' : '« Accepte mon présent, fugitif. »'}</div>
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
      </div>`);
    this.bind('.card.boon', (_el, i) => onPick(offers[i]));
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

  shop(gold: number, items: ChoiceOption[], onBuy: (i: number) => void, onClose: () => void) {
    this.show(`
      <h1 style="color:#ffd27a">Le Marchand Sans Visage</h1>
      <div class="sub">« Tout a un prix, même l'espoir. »</div>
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

  pause(d: PauseData, onResume: () => void, onQuit: () => void, onRestart?: () => void, onSettings?: () => void) {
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
            <div class="wicon w-${w.id}"><img src="${sprites.weaponIcon(w.id)}" alt=""></div>
            <div><div class="wn">${w.name}</div>
            <div class="line"><span class="tag">Attaque</span> ${w.attack}</div>
            <div class="line"><span class="tag">Attaque puissante</span> ${w.special}</div></div>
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
        ${onSettings ? '<button class="btn" data-nav id="b-settings">Paramètres</button>' : ''}
        <button class="btn" data-nav id="b-quit">${onRestart ? 'Quitter l’entraînement' : 'Abandonner l’aventure'}</button>
      </div>`, 'pause');
    this.bind('#b-resume', onResume);
    if (onSettings) this.bind('#b-settings', onSettings);
    if (onRestart) {
      this.bind('#b-restart', onRestart);
      this.bind('#b-quit', onQuit);
    } else this.bind('#b-quit', () => this.confirmQuit(() => this.pause(d, onResume, onQuit), onQuit));
    this.onBack = onResume;
    this.focusLast(2);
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
    this.show(`
      <h1 class="${win ? 'win' : 'lose'}">${win ? 'Évasion réussie !' : 'Vous êtes tombé…'}</h1>
      <div class="sub">${win ? 'La lumière du jour vous accueille enfin. Mais les Profondeurs vous rappelleront…' : (s.cause ? `Vaincu par : ${esc(s.cause)}. ` : '') + 'Les cendres de votre échec nourriront votre prochaine tentative.'}</div>
      <div class="endstats">
        <div><b>${s.depth}</b><span>salles traversées</span></div>
        <div><b>${s.kills}</b><span>ennemis vaincus</span></div>
        <div><b>${mm}:${ss}</b><span>durée</span></div>
        <div><b>✦ ${s.ash}</b><span>cendres récoltées</span></div>
      </div>
      <div class="boonrow">${s.boons.map((b) => `<span class="chip" style="--c:${GODS[b.def.god].color}">${GODS[b.def.god].symbol} ${b.def.name}</span>`).join('')}</div>
      <button class="btn big" data-nav id="b-cont">Continuer</button>`, win ? 'end win' : 'end');
    this.bind('#b-cont', onContinue);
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
            <div class="tgrid three">${Object.values(WEAPONS).map((w) => `
              <button class="tchip ${cfg.weapon === w.id ? 'on' : ''}" data-nav data-weapon="${w.id}" style="--c:${w.color}">${w.name}</button>`).join('')}</div>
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
        cfg.forge = cfg.forge.filter((id) => FORGE.find((f) => f.id === id)?.weapon === cfg.weapon);
        again(el);
      });
      this.bind('[data-forge]', (el) => {
        const id = el.dataset.forge!;
        cfg.forge = cfg.forge.includes(id) ? cfg.forge.filter((x) => x !== id) : [...cfg.forge, id];
        again(el);
      });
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

  trainingResult(win: boolean, r: { boss: string; time: number; bossHp: number; cause?: string }, onRetry: () => void, onEdit: () => void, onMenu: () => void) {
    const mm = Math.floor(r.time / 60);
    const ss = Math.floor(r.time % 60).toString().padStart(2, '0');
    this.show(`
      <h1 class="${win ? 'win' : 'lose'}">${win ? `${esc(r.boss)} est vaincu !` : 'Entraînement terminé'}</h1>
      <div class="sub">${win ? 'Belle maîtrise.' : r.cause ? `Vaincu par : ${esc(r.cause)}.` : ''} Mode entraînement : aucune récompense.</div>
      <div class="endstats">
        <div><b>${mm}:${ss}</b><span>durée du combat</span></div>
        ${win ? '' : `<div><b>${Math.round(r.bossHp * 100)} %</b><span>PV restants du gardien</span></div>`}
      </div>
      <div class="menu row">
        <button class="btn big" data-nav id="b-retry">Recommencer</button>
        <button class="btn" data-nav id="b-edit">Modifier</button>
        <button class="btn" data-nav id="b-menu">Menu principal</button>
      </div>`, win ? 'end win' : 'end');
    this.bind('#b-retry', onRetry);
    this.bind('#b-edit', onEdit);
    this.bind('#b-menu', onMenu);
    this.onBack = onEdit;
  }
}
