// In-game wiki: every page is generated from the game data (balance.ts, boons, curses,
// styles, enemies, guardians…). Nothing here holds a number of its own: change a value in
// balance.ts and the wiki follows. When you add a mechanic, describe it here.
import {
  AFFIX, AXE, BOSS, BOSS_AI, BOSS_ATK, BOW, BURN, CAST, CHAIN, CHAMPION, COMBUSTION_RADIUS, CYCLONE_WINDOW, DAILY, DASH_BLAST,
  ELITE, ELITE_ROOM, ENDLESS, FIRESTORM_BURN, FIRESTORM_RADIUS, FORGE_VALUES, HIT_GRACE, ICE, META, MOB_AI, MOB_ATK, MOBS, PACT, PLAYER, PROC, REAPER_THRESHOLD,
  ROOMS, RUN, SHOP, SPEAR, STORM, SURVIVOR, SWORD, TRIAL, mobDmg, type MobAttack,
} from './balance';
import {
  BOONS, DOOM_CAP, DOOM_SPLASH, DOOM_SPLASH_R, DOOM_STACK, DOOM_TIME, ELEMENT_INFO, FEAST_SURVIVOR_EVERY, GODS, JUDGE_MAX, OFF_BALANCE_DMG, OFF_BALANCE_HEAVY,
  OFF_BALANCE_TIME, RARITY, SECOND_EFF, SLOT_MAX, SLOT_NAMES, WIND_CARRY, WIND_CHAIN_DMG, WIND_CHAIN_WINDOW, WIND_IMPACT_BASE,
  WIND_IMPACT_MULT, WIND_KNOCK, WIND_WINDOW, boonValue, rarityChances,
  type BoonDef, type Slot,
} from './boons';
import { CURSES, HEAT_ASH, MAX_HEAT, TIMER_DPS, TIMER_LIMITS } from './curses';
import { BIOMES, CIRCLES, FORGE, META_UPGRADES, WEAPONS, biomesOfCircle, type EnemyKind, type WeaponId } from './data';
import { AFFIXES, createEnemy } from './enemies';
import { createBoss } from './boss';
import { STYLES } from './styles';
import { PERKS } from './perks';
import type { WikiSection } from './ui';

// ---------------------------------------------------------------- formatting
/** French number: 1,5 — thousands with a thin space. */
const n = (x: number, digits = 2) => {
  const r = Math.round(x * 10 ** digits) / 10 ** digits;
  return r.toLocaleString('fr-FR', { maximumFractionDigits: digits });
};
const pct = (x: number, digits = 0) => `${n(x * 100, digits)} %`;
/** A multiplier shown as a bonus: 1.35 → +35 %. */
const bonus = (m: number) => `${m >= 1 ? '+' : '−'}${n(Math.abs(m - 1) * 100, 1)} %`;
const s = (x: number) => `${n(x, 3)} s`;
const table = (head: string[], rows: (string | number)[][], cls = '') =>
  `<table class="wtable ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const dl = (rows: [string, string][]) => `<dl class="wdl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const h3 = (t: string) => `<h3>${t}</h3>`;
const p = (t: string) => `<p>${t}</p>`;
const note = (t: string) => `<p class="wnote">${t}</p>`;
const strip = (h: string) => h.replace(/<[^>]+>/g, '');

const SLOTS: Slot[] = ['attack', 'special', 'cast', 'dash', 'passive'];

// ---------------------------------------------------------------- pages
function basics(): string {
  return [
    p(`Cendrelame est un roguelike d’action : chaque aventure traverse ${CIRCLES} cercles, chacun gardé par un gardien. Chaque cercle offre le choix entre ${biomesOfCircle(0).length} régions, chacune avec ses ennemis et son gardien. À la mort, on recommence depuis le début, mais les <b>cendres</b> récoltées achètent des améliorations permanentes à l’Autel.`),
    h3('Le personnage'),
    dl([
      ['PV de départ', `${PLAYER.baseHp} (+${META.vigorHp} par niveau de Vigueur)`],
      ['Vitesse', `${PLAYER.speed} px/s (+${pct(META.strideSpeed)} par niveau de Foulée)`],
      ['Critique', `${pct(PLAYER.critBase)} de base (+${pct(META.keenCrit)} par niveau d’Œil Aiguisé), dégâts ×${n(PLAYER.critMult)}`],
      ['Invulnérabilité après un coup', s(PLAYER.hurtInvuln)],
      ['Ruée', `${PLAYER.dash.speed} px/s pendant ${s(PLAYER.dash.duration)}, invulnérable ${s(PLAYER.dash.invuln)}. Une charge revient en ${s(PLAYER.dash.regen)}. 1 charge (+1 par niveau de Célérité).`],
      ['Frappe éclair', `Une Attaque lancée moins de ${s(PLAYER.dash.strikeWindow)} après une Ruée inflige ${SWORD.dashStrike} dégâts à l’épée, ${SPEAR.dashStrike} à la lance, ${AXE.dashStrike} à la hache (pas à l’arc).`],
      ['Sursis', `Revient à ${pct(PLAYER.reviveHp)} des PV max, invulnérable ${s(PLAYER.reviveInvuln)}, repousse les ennemis à moins de ${PLAYER.reviveRadius} px et efface les projectiles.`],
    ]),
    h3('Calcul des dégâts infligés'),
    p('Dans l’ordre :'),
    `<ol class="wol">
      <li>Dégâts de base de l’attaque (arme, Sort, effet).</li>
      <li>Dégâts élémentaires (effets de bienfaits) : × (1 − résistance de la cible). Les gardiens résistent à <b>${pct(BOSS.elemResist)}</b> de chaque élément.</li>
      <li>Cible Déséquilibrée (Rafale) : <b>+${pct(OFF_BALANCE_DMG)}</b>. Faucheuse : bonus multiplicatif sur tous les dégâts. Choc Thermique : bonus multiplicatif sur la Brûlure et l’Éclat de Gel seulement.</li>
      <li>Coups directs seulement : blocage (bouclier du Chevalier : ${pct(MOBS.knightBlock)} des dégâts et ${pct(MOBS.knightBlockKnock)} du recul passent de face), × bonus de dégâts global (Puissance), × bonus de l’emplacement (Attaque, Attaque puissante, Sort), Ferveur, Œil du Cyclone, puis le critique.</li>
      <li>L’<b>armure</b> (barre grise) absorbe les dégâts avant les PV. Quand elle se brise, l’ennemi n’en regagne pas (sauf variante Régénérant).</li>
    </ol>`,
    note('Les bonus en % d’un bienfait de Glacies ou de Zéphyra comptent comme élémentaires : la résistance de la cible les réduit aussi.'),
    h3('Calcul des dégâts subis'),
    p(`Dégâts de l’attaque × multiplicateur de la source × vos dégâts subis. Multiplicateur : <b>×${n(MOBS.roomDmg)}</b> pour les ennemis des salles, <b>×${n(BOSS.dmg)}</b> pour les attaques propres d’un gardien, ×1 pour les créatures qu’il invoque. Ce que laisse une attaque ou une mort (flaque, nuage, bulles, éclats) suit le multiplicateur de sa source. Vos dégâts subis (Peau de Givre, styles, malédictions) ne descendent jamais sous <b>${pct(PLAYER.dmgTakenFloor)}</b>.`),
    h3('Emplacements de bienfaits'),
    p(`Attaque, Attaque puissante, Sort et Ruée accueillent chacun <b>${SLOT_MAX}</b> bienfaits. Le premier agit à 100 %, le second à <b>${pct(SECOND_EFF)}</b> de sa valeur (une charge de Gel reste entière). Un troisième doit en remplacer un. Les passifs n’ont pas de limite.`),
  ].join('');
}

function weapons(): string {
  const w = (id: WeaponId) => WEAPONS[id];
  const forge = (id: WeaponId) => table(['Amélioration', 'Effet'], FORGE.filter((f) => f.weapon === id).map((f) => [`⚒ ${f.name}`, f.desc]));
  const styles = (id: WeaponId) => table(['Style', 'Prix', 'Effet'], STYLES.filter((x) => x.weapon === id).map((x) => [x.name, x.cost ? `✦ ${x.cost}` : 'Offert', x.desc]));
  return [
    p('Chaque arme a une Attaque, une Attaque puissante et la même Ruée. Le <b>Sort</b> est commun à toutes : un orbe lancé qu’il faut ramasser (ou qui revient seul) pour le relancer.'),
    dl([['Sort', `${CAST.dmg} dégâts, vitesse ${CAST.speed} px/s, portée ${Math.round(CAST.speed * CAST.life)} px. Avec un bienfait de Sort, il explose dans un rayon de ${CAST.radius} px. 1 munition (+1 par niveau de Second Orbe).`]]),
    h3(w('sword').name),
    table(['Coup', 'Dégâts', 'Portée', 'Durée'], SWORD.combo.map((d, i) => [`Combo ${i + 1}`, d, `${SWORD.reach[i]} px`, s(SWORD.duration[i])])),
    dl([
      ['Lame tournoyante', `${SWORD.whirlDmg} dégâts par passage, portée ${SWORD.whirlReach} px, ${n(SWORD.whirlTurns)} tours/s pendant ${s(SWORD.whirlDuration)}. Recharge ${s(SWORD.whirlCooldown)}. La lame tourne seule : vous pouvez attaquer et vous ruer pendant ce temps, et la lancer au milieu d’un coup. Elle coupe les projectiles comme un coup d’épée. L’élément d’un bienfait ne s’applique qu’au premier tour.`],
      ['Frappe éclair', `${SWORD.dashStrike} dégâts`],
    ]),
    forge('sword'), styles('sword'),
    dl([['Contre-Lame (Parade)', `La Lame tournoyante est remplacée par une garde de ${s(SWORD.parryWindow)} (suivie de ${s(SWORD.parryRecover)} de garde basse). Un coup ennemi reçu pendant la garde (corps à corps, projectile, zone au sol) est annulé : vous ripostez vers l’attaquant (${SWORD.riposteDmg} dégâts, portée ${SWORD.riposteReach} px, compte comme Attaque puissante), devenez invulnérable ${s(SWORD.parryInvuln)} et la Parade se recharge en ${s(SWORD.parrySuccessCd)} au lieu de ${s(SWORD.parryCooldown)}. Les flaques et les pièges ne se parent pas.`]]),
    h3(w('spear').name),
    dl([
      ['Estoc', `${SPEAR.thrust} dégâts, portée ${SPEAR.thrustReach} px`],
      ['3e coup (tournoyant)', `${SPEAR.spin} dégâts, portée ${SPEAR.spinReach} px`],
      ['Rafale', `${SPEAR.flurryCount} estocs (${SPEAR.flurry} dégâts, le dernier ${SPEAR.flurryLast}), un toutes les ${s(SPEAR.flurryGap)}. Recharge ${s(SPEAR.flurryCooldown)}.`],
      ['Frappe éclair', `${SPEAR.dashStrike} dégâts`],
    ]),
    forge('spear'), styles('spear'),
    dl([['Lance de Charge (Charge)', `La Rafale est remplacée par une Charge : vous foncez de ${SPEAR.chargeDist} px en ${s(SPEAR.chargeTime)}, chaque ennemi traversé subit ${SPEAR.chargeDmg} dégâts (une fois), puis un dernier estoc (${SPEAR.chargeEndDmg} dégâts, portée ${SPEAR.chargeEndReach} px). Recharge ${s(SPEAR.chargeCooldown)}. Vous n’êtes pas invulnérable pendant la Charge.`]]),
    h3(w('bow').name),
    dl([
      ['Tir chargé', `${BOW.minDmg} → ${BOW.maxDmg} dégâts en ${s(BOW.chargeTime)} de charge.`],
      ['Tir parfait', `Relâché entre ${s(BOW.chargeTime)} et ${s(BOW.perfectEnd)} de charge : dégâts ×${n(BOW.perfectMult)}. Une flèche pleinement chargée traverse un ennemi.`],
      ['Volée', `${BOW.volleyCount} flèches de ${BOW.volleyDmg} dégâts en éventail. Recharge ${s(BOW.volleyCooldown)}. L’élément d’un bienfait ne s’applique qu’une fois par ennemi, quel que soit le nombre de flèches reçues.`],
      ['Frappe éclair', 'Aucune : l’arc n’en a pas.'],
    ]),
    forge('bow'), styles('bow'),
    dl([['Arc du Zéphyr (tir continu)', `Plus de charge : tant que l’Attaque est maintenue, une flèche de ${BOW.rapidDmg} dégâts part toutes les ${s(BOW.rapidEvery)} (dispersion ±${n(BOW.rapidJitter)} rad), et vous marchez comme en chargeant. Pas de Tir parfait, les flèches ne traversent pas (sauf Flèches Perforantes).`]]),
    h3(w('axe').name),
    dl([
      ['Lancer', `La hache part à ${AXE.speed} px/s jusqu’à ${AXE.range} px (ou jusqu’à un mur), puis revient vers vous ; elle traverse les ennemis et frappe chacun une fois à l’aller (${AXE.throwDmg} dégâts) et une fois au retour (×${n(AXE.returnMult)}). Tant qu’elle vole, vous n’avez rien à lancer : maintenir l’Attaque la relance dès que vous la rattrapez. La vitesse d’attaque accélère le lancer et le vol.`],
      ['Fracas', `Hache en main : un bond de ${AXE.slamLeap} px qui retombe après ${s(AXE.slamTime)} et frappe tout autour (${AXE.slamDmg} dégâts, ${AXE.slamR} px). Recharge ${s(AXE.slamCooldown)}.`],
      ['Rappel', `Hache en vol : l’Attaque puissante la fait revenir aussitôt, à ${AXE.recallSpeed} px/s, et son retour inflige ×${n(AXE.recallMult)} des dégâts de l’aller (au lieu de ×${n(AXE.returnMult)}). Même recharge que le Fracas.`],
      ['Frappe éclair', `${AXE.dashStrike} dégâts, même hache en vol (un coup d’épaule).`],
    ]),
    forge('axe'), styles('axe'),
    dl([['Hache Ricochet', `À l’aller, chaque ennemi touché renvoie la hache vers l’ennemi le plus proche pas encore touché (à moins de ${AXE.bounceRange} px), jusqu’à ${AXE.bounces} fois ; elle revient ensuite vers vous.`]]),
    note(`Le Marteau de la Forge apparaît une fois par cercle au plus (à partir de la 2e salle) et propose 3 améliorations de votre arme. Les bonus « Tranchant / Pointe / Fil du Ressac » valent ${bonus(FORGE_VALUES.edgeMult)}, « Frénésie / Lance Vive / Bras Vif » ${bonus(FORGE_VALUES.fastMult)} de vitesse d’attaque. Les troisièmes styles de chaque arme changent sa façon de jouer.`),
  ].join('');
}

function boonRows(list: BoonDef[]) {
  return list.map((b) => {
    const vals = RARITY.map((_, r) => boonValue(b, 1, r as 0 | 1 | 2 | 3));
    return [
      b.slot === 'passive' ? 'Passif' : SLOT_NAMES[b.slot],
      `<b>${b.name}</b>${b.unique ? ' <span class="dim">(unique)</span>' : ''}`,
      b.desc(boonValue(b, 1, 0)),
      vals.join(' / '),
      b.unique ? '—' : `+${b.perLevel}`,
    ];
  });
}

function gods(): string {
  const chances = [0, 1, 2, 3].map((l) => {
    const c = rarityChances(l);
    return [`Faveur ${l}`, ...c.map((x) => pct(x, 1))];
  });
  const elems = Object.values(GODS).map((g) => [`<span style="color:${g.color}">${g.symbol} ${g.name}</span>`, ELEMENT_INFO[g.id]]);
  const parts = [
    p('Cinq dieux offrent des bienfaits. Les bienfaits d’Attaque, d’Attaque puissante et de Sort ajoutent l’élément du dieu à cet emplacement ; ceux de Ruée déclenchent une explosion élémentaire autour de vous.'),
    h3('Rareté'),
    p(`Valeur = (base + par niveau × (niveau − 1)) × multiplicateur de rareté : ${RARITY.map((r) => `<span style="color:${r.color}">${r.name} ×${n(r.mult)}</span>`).join(', ')}. Les valeurs sont arrondies.`),
    table(['Faveur Divine', ...RARITY.map((r) => `<span style="color:${r.color}">${r.name}</span>`)], chances),
    h3('Éléments'),
    table(['Dieu', 'Effet'], elems),
    dl([
      ['Brûlure', `tick toutes les ${s(BURN.tick)}, durée ${s(BURN.duration)}, cumul jusqu’à ×${BURN.maxStacks} la valeur du bienfait.`],
      ['Gel', `${ICE.stacks} cumuls → Éclat : ${ICE.shatterDmg} dégâts dans ${ICE.shatterRadius} px (plus le bonus de Cœur d’Hiver). L’ennemi est ensuite insensible au Gel pendant ${s(ICE.immunity)}. Ralentissement : ${pct(ICE.slow)} de toutes les actions (${pct(BOSS.chillSlow)} pour un gardien), pendant ${s(ICE.duration)}.`],
      ['Éclair en chaîne', `${CHAIN.bounces} cibles, rebonds jusqu’à ${CHAIN.range} px.`],
      ['Rafale', `Impact = ${WIND_IMPACT_BASE} + ${n(WIND_IMPACT_MULT)} × valeur. Ennemis de poids ≥ ${n(OFF_BALANCE_HEAVY)} : Déséquilibrés (+${pct(OFF_BALANCE_DMG)} de dégâts subis pendant ${s(OFF_BALANCE_TIME)}). Recul ${WIND_KNOCK} (Ruée : ${DASH_BLAST.windKnock}). Un ennemi projeté qui heurte un mur ou un ennemi dans les ${s(WIND_WINDOW)} subit l’impact ; s’il heurte un ennemi, celui-ci subit aussi l’impact, reçoit ${pct(WIND_CARRY)} de son élan et peut à son tour en percuter un autre dans les ${s(WIND_CHAIN_WINDOW)}, pour ${pct(WIND_CHAIN_DMG)} de l’impact.`],
      ['Fatalité', `Explose après ${s(DOOM_TIME)}. Chaque coup sur la cible ajoute ${pct(DOOM_STACK)} de la valeur, jusqu’à ×${n(DOOM_CAP)}. Éclaboussure : ${pct(DOOM_SPLASH)} dans ${DOOM_SPLASH_R} px.`],
      ['Explosions de Ruée', `rayon ${DASH_BLAST.radius} px, recul ${DASH_BLAST.knock}. Celle d’Ignis enflamme en plus pour ${pct(DASH_BLAST.fireBurn)} de ses dégâts.`],
      ['Passifs', `Orage Errant : un éclair toutes les ${s(STORM.interval)} sur un ennemi à moins de ${STORM.range} px. Œil du Cyclone : fenêtre de ${s(CYCLONE_WINDOW)} après une Ruée. Faucheuse : sous ${pct(REAPER_THRESHOLD)} des PV. Combustion : rayon ${COMBUSTION_RADIUS} px.`],
    ]),
    h3('Coefficient de déclenchement'),
    p('Les armes qui touchent très souvent appliquent moins d’élément à chaque coup. Le coefficient multiplie les dégâts de l’Éclair, les charges de Gel, la Brûlure ajoutée et le renfort d’une Fatalité déjà posée, ainsi que ce que Plasma et Jugement ajoutent à ces éclairs. Il ne change ni la pose d’une Fatalité, ni la Rafale, ni les bonus de dégâts en %.'),
    table(['Attaque', 'Coefficient'], [
      ['Arc du Zéphyr : chaque flèche', `×${n(PROC.rapid)}`],
      ['Triple Tir : flèches des côtés', `×${n(PROC.tripleSide)} de la flèche centrale`],
      ['Hache du Ressac : à l’aller', `×${n(PROC.axeOut)}`],
      ['Hache du Ressac : au retour (Rappel compris)', `×${n(PROC.axeBack)}`],
      ['Haches Jumelles : chaque hache', `×${n(FORGE_VALUES.axeTwinMult)} en plus`],
      ['Toutes les autres', '×1'],
    ]),
  ];
  for (const g of Object.values(GODS)) {
    const list = BOONS.filter((b) => b.god === g.id && !b.duo).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
    parts.push(`<h3 style="color:${g.color}">${g.symbol} ${g.name}, ${g.title}</h3>`);
    parts.push(table(['Emplacement', 'Bienfait', 'Effet (Commun, niv. 1)', 'Valeur C / R / É / H', 'Par niveau'], boonRows(list)));
  }
  return parts.join('');
}

function alliances(): string {
  const duos = BOONS.filter((b) => b.duo);
  return [
    p(`Les <b>Alliances</b> sont des passifs qui unissent deux éléments. Un dieu peut en proposer une dès que vous possédez un bienfait actif (Attaque, Attaque puissante, Sort ou Ruée) de <b>chacun</b> des deux dieux. Elles apparaissent dans les offres de l’un comme de l’autre.`),
    table(['Dieux', 'Alliance', 'Effet (Commun, niv. 1)', 'Valeur C / R / É / H', 'Par niveau'],
      duos.map((b) => [`${GODS[b.god].symbol} ${GODS[b.god].name} + ${GODS[b.duo!].symbol} ${GODS[b.duo!].name}`, ...boonRows([b])[0].slice(1)])),
    note(`Tempête de Feu : rayon ${FIRESTORM_RADIUS} px, enflamme pour ${pct(FIRESTORM_BURN)} de ses dégâts. Jugement : chaque éclair renforce la marque au-delà de son plafond habituel, ${JUDGE_MAX} fois au plus.`),
  ].join('');
}

function atkList(atks: Record<string, MobAttack>, tier: number, mult: number) {
  return Object.values(atks).map((a) => `${a.name} <b>${Math.round(mobDmg(a, tier) * mult)}</b>`).join(', ');
}

function enemies(): string {
  const perBiome = ROOMS.combatPerBiome + 2;
  const parts = [
    p(`PV d’un ennemi = PV de base × ${n(MOBS.baseHp)} × ${n(MOBS.roomHp)} (salles ordinaires) × (1 + ${pct(MOBS.hpPerRoom)} par salle traversée). Les dégâts indiqués incluent le ×${n(MOBS.roomDmg)} des salles. Le <b>poids</b> réduit le recul subi (1 = inébranlable).`),
    p(`Une vague dispose d’un budget de ${n(ROOMS.waveBase)} + ${n(ROOMS.wavePerRoom)} par salle du cercle + ${n(ROOMS.wavePerBiome)} par cercle (±${pct(ROOMS.waveSpread)}, +${n(ROOMS.wavePerIndex)} par vague suivante), au plus ${ROOMS.waveMaxEnemies} ennemis. Une élite coûte ×${ROOMS.eliteCost}.`),
    p(`Une salle compte ${ROOMS.waves} vagues (${ROOMS.wavesEarly} jusqu’à la salle ${ROOMS.earlyUpTo} du premier cercle, ${ROOMS.wavesLate} à partir de la salle ${ROOMS.lateFrom} d’un cercle). La première arrive après ${s(ROOMS.firstWaveDelay)}, chaque suivante ${s(ROOMS.waveDelay)} après qu’il ne reste plus qu’un ennemi. Les ennemis apparaissent à au moins ${MOBS.spawnDist} px de vous (${MOBS.spawnDistRanged} px pour les tireurs, ${MOBS.spawnDistChampion} px pour un Champion) et mettent ${s(MOBS.spawnTime)} à surgir, sans pouvoir agir ni être touchés.`),
    p(`Une attaque au sol vous touche si ${pct(HIT_GRACE.circle)} de votre rayon entre dans un cercle (${pct(HIT_GRACE.line)} pour une ligne, ${pct(HIT_GRACE.cone)} pour un cône), un projectile si ${pct(HIT_GRACE.bullet)} de votre rayon le touche. L’alerte d’un bond ou d’une charge montre exactement jusqu’où l’ennemi ira ; celle du Prisme montre la trajectoire de chacun de ses projectiles.`),
  ];
  BIOMES.forEach((B) => {
    const tier = B.circle;
    const first = tier * perBiome + 1;
    const last = first + ROOMS.combatPerBiome - 1;
    const hpAt = (base: number, depth: number) => Math.round(base * (1 + Math.max(0, depth - 1) * MOBS.hpPerRoom));
    const kinds: EnemyKind[] = [...new Set([...B.pool.map((x) => x.kind), ...B.summons])];
    const rows = kinds.map((k) => {
      const e = createEnemy(k, 0, 0, MOBS.baseHp * MOBS.roomHp, tier);
      const pool = B.pool.find((x) => x.kind === k);
      const atks = (MOB_ATK as Record<string, Record<string, MobAttack>>)[k === 'pup' ? 'wolf' : k];
      const dmg = k === 'bomber'
        ? `Explosion <b>${Math.round((MOBS.bomberDmg + MOBS.bomberDmgPerBiome * tier) * MOBS.roomDmg)}</b> (${MOBS.bomberRadius} px, ${MOBS.bomberDmgToEnemies} aux ennemis)`
        : atks ? atkList(k === 'pup' ? { p: atks.pupPounce } : k === 'wolf' ? { p: atks.pounce } : atks, tier, MOBS.roomDmg) : '—';
      return [
        `<b>${e.name}</b>${pool ? '' : ' <span class="dim">(invoqué)</span>'}`,
        `${hpAt(e.maxHp, first)} → ${hpAt(e.maxHp, last)}`,
        Math.round(e.speed),
        n(e.heavy),
        dmg,
        pool ? `dès la salle ${Math.max(1, pool.minDepth)}` : '—',
      ];
    });
    parts.push(h3(`${B.name} <span class="dim">— cercle ${B.circle + 1} · ${B.subtitle}</span>`));
    parts.push(table(['Ennemi', `PV (1re → ${ROOMS.combatPerBiome}e salle)`, 'Vitesse', 'Poids', 'Attaques (dégâts)', 'Apparition'], rows));
  });
  const SH = MOB_AI.shaman;
  const HO = MOB_AI.horn;
  parts.push(h3('Soutiens'));
  parts.push(p(`Ils restent en retrait et rendent les autres dangereux : à abattre en priorité. Une vague en compte au plus ${ROOMS.maxSupports}.`));
  parts.push(dl([
    ['Chaman des Braises', `Toutes les ${s(SH.cd[0])} à ${s(SH.cd[1])}, s’il voit un allié blessé, il chante ${s(SH.chant)} (cercle vert de ${SH.healR} px) puis rend ${pct(SH.heal)} de leurs PV max aux alliés dans le cercle (jamais à lui-même ni à un gardien). <b>Le moindre coup pendant le chant l’interrompt</b> ; il réessaie ${s(SH.interruptedCd)} plus tard. Sinon, il lance des éclats de braise.`],
    ['Sonneur de Cor', `Toutes les ${s(HO.cd[0])} à ${s(HO.cd[1])}, s’il a un allié à portée, il souffle ${s(HO.windup)} (cercle doré de ${HO.rallyR} px, ininterrompable) : chaque ennemi dans le cercle, lui compris, agit <b>×${n(HO.rallyHaste)}</b> plus vite (déplacements, attaques, recharges) pendant ${s(HO.rallyTime)}. Il n’attaque pas.`],
  ]));
  parts.push(h3('Élites'));
  parts.push(dl([
    ['Statistiques', `PV ×${n(ELITE.hp)}, armure = ${pct(ELITE.armor)} de leurs PV, vitesse ×${n(ELITE.speed)}, ${ELITE.ash} cendres.`],
    ['Chance', `Aucune élite avant le cercle ${ELITE.fromBiome + 1}. Ensuite ${pct(ELITE.chanceBase)} + ${pct(ELITE.chancePerBiome, 1)} × n° du cercle (le premier compte 0), soit ${Array.from({ length: CIRCLES - ELITE.fromBiome }, (_, i) => pct(ELITE.chanceBase + (i + ELITE.fromBiome) * ELITE.chancePerBiome, 1)).join(' / ')}. Les Bombes ne sont jamais élites. Le Champion fait exception : il apparaît dans chaque cercle, le premier compris.`],
    ['Variante', 'Chaque élite porte une variante au hasard :'],
  ]));
  parts.push(table(['Variante', 'Effet'], AFFIXES.map((a) => [`<span style="color:${a.color}">${a.symbol} ${a.name}</span>`, a.desc])));
  parts.push(dl([
    ['Ardent', `une flaque toutes les ${s(AFFIX.ardentInterval)} (rayon ${AFFIX.ardentRadius} px, ${s(AFFIX.ardentLife)}, ${AFFIX.ardentDmg} dégâts +${pct(AFFIX.ardentPerBiome)} par cercle).`],
    ['Véloce', `agit ×${n(AFFIX.swiftMult)} plus vite.`],
    ['Volatile', `à sa mort : ${AFFIX.volatileCount} projectiles renforcés de ${AFFIX.volatileDmg} (+${AFFIX.volatileDmgPerBiome} par cercle).`],
    ['Régénérant', `après ${s(AFFIX.wardDelay)} sans être touché, regagne ${pct(AFFIX.wardRegen)} de son armure par seconde.`],
  ]));
  parts.push(h3('Champions'));
  parts.push(p(`Une fois par cercle, premier cercle compris, à partir de la salle ${CHAMPION.room}, un <b>Champion</b> arrive seul avant une vague ordinaire : une élite avec <b>deux</b> variantes, PV ×${n(CHAMPION.hp)} de plus, armure réduite de moitié, taille ×${n(CHAMPION.scale)}, poids ${n(CHAMPION.heavy)}. Récompense : ${CHAMPION.ash} cendres et environ ${CHAMPION.gold} + ${CHAMPION.goldPerBiome} par cercle pièces d’or.`));
  parts.push(table(['Région', 'Champion', 'PV (1re salle possible)'], BIOMES.map((B) => {
    const tier = B.circle;
    const e = createEnemy(B.champion, 0, 0, MOBS.baseHp * MOBS.roomHp, tier);
    e.makeChampion([]);
    return [B.name, e.name, Math.round(e.maxHp * (1 + (tier * perBiome + CHAMPION.room - 1) * MOBS.hpPerRoom))];
  })));
  return parts.join('');
}

/** What each attack of each guardian does, and how to get out of it (index = biome, key = id of the attack). */
export function guardianMoves(): Record<string, [name: string, how: string]>[] {
  const [MO, VU, NE, HR, AE, GO, GR, MA, LU, NY] = BOSS_AI.guardians;
  /** « une fois (2 en phase 2) » */
  const times = (r: readonly [number, number]) => `${r[0]} fois (${r[1]} en phase 2)`;
  const summon: [string, string] = ['Invocation', `Appelle ${BOSS_AI.common.summons[0]} créatures (${BOSS_AI.common.summons[1]} en phase 2), jamais tant que plus de ${BOSS_AI.common.summonCap} ennemis sont debout.`];
  return [
    {
      reap: ['Fauchage', `S’approche et fauche en large devant elle, ${times(MO.reap.reps)}. Passez dans son dos.`],
      blink: ['Pas de l’ombre', `Disparaît, réapparaît derrière vous et fauche, ${times(MO.blink.reps)}.`],
      souls: ['Âmes guidées', 'Un éventail de crânes qui tournent vers vous. Ils tournent lentement : changez de côté au dernier moment.'],
      graves: ['Tombes', 'Des tombes s’ouvrent sous vos pas et là où vous allez. Ne vous arrêtez pas, ne courez pas tout droit.'],
      summon,
      recall: ['Appel des âmes', `${MO.recall.rings} anneaux de crânes s’éloignent, restent en l’air ${s(MO.recall.hover)}, puis reviennent tous vers elle : chaque anneau se traverse deux fois. Le trajet du retour s’affiche avant leur départ.`],
    },
    {
      leap: ['Bond', 'Saute là où vous allez, projette des gerbes de feu et laisse de la lave.'],
      meteors: ['Météores', `Une pluie de météores ; un sur ${VU.meteors.aimedEvery} vise l’endroit où vous serez.`],
      wave: ['Vague de lave', 'Des anneaux de projectiles avec une seule brèche, jamais devant vous.'],
      breath: ['Souffle ardent', 'Un souffle qui vous suit : tournez autour de lui plus vite qu’il ne pivote.'],
      quake: ['Onde tellurique', `Le sol éclate en ${VU.quake.bands} couronnes, l’une après l’autre, en s’éloignant de lui, puis en revenant vers lui. Avancez sur la couronne qui vient d’éclater.`],
    },
    {
      tide: ['Marée', 'Un mur d’eau traverse l’arène, avec un passage loin de vous.'],
      whirl: ['Tourbillon', 'Une aspiration vous attire vers une spirale de bulles. La Ruée échappe au courant.'],
      tentacles: ['Tentacules', 'Des tentacules fouettent l’arène à travers votre position.'],
      bubbles: ['Grandes bulles', 'Des bulles renforcées qui éclatent en anneau : éloignez-vous avant.'],
      dive: ['Plongée', 'Disparaît sous l’eau ; son ombre vous suit, se fige, puis elle jaillit avec un anneau de bulles.'],
      surge: ['Flux et reflux', `Un courant vous entraîne (${NE.surge.push} px/s) vers un côté de l’arène, où la mer se brise, puis vers l’autre. Marchez à contre-courant, entre les bulles qu’il charrie ; la Ruée échappe au courant.`],
      summon,
    },
    {
      icicles: ['Stalactites', `${HR.icicles.count[0]} stalactites (${HR.icicles.count[1]} en phase 2) tombent et restent plantées, puis se brisent une par une, dans l’ordre de leur chute, le long des lignes affichées (${HR.icicles.shards[0]} éclats, ${HR.icicles.shards[1]} en phase 2). Repérez les premières tombées.`],
      breath: ['Souffle glacial', 'Un souffle qui balaie d’un côté à l’autre sans vous suivre : traversez-le ou contournez-le.'],
      prison: ['Prison', 'Quatre murs de glace se referment autour de vous, puis l’intérieur éclate. Sortez avant.'],
      spikes: ['Pics de glace', 'Des lignes de pics partent de lui, pas à pas. Placez-vous entre deux lignes.'],
      avalanche: ['Avalanche', 'De gros blocs dévalent l’arène et éclatent au bout ; un sur deux descend dans votre couloir.'],
    },
    {
      blades: ['Lames suspendues', 'Un cercle de lames vous entoure ; elles partent une par une, la moitié là où vous allez.'],
      beams: ['Rayons tournants', `${AE.beams.arms} rayons brûlent pendant ${s(AE.beams.time)} en tournant autour de lui, puis repartent dans l’autre sens. Marchez avec eux, près de lui : plus vous êtes loin, plus ils vont vite.`],
      judgment: ['Jugement', 'L’arène devient un damier : une couleur est frappée, puis l’autre.'],
      dash: ['Croisée d’éclairs', `Trace ${AE.dash.lanes[0]} lignes (${AE.dash.lanes[1]} en phase 2) qui se croisent sur vous, puis les parcourt toutes d’un trait, dans le même ordre. Trouvez une case vide.`],
      halo: ['Halo', 'Une spirale de projectiles ; une seconde tourne en sens inverse en phase 2.'],
      summon,
    },
    {
      vines: ['Ronces', 'Des lignes d’épines partent de lui en éventail.'],
      stomp: ['Piétinement', 'Frappe tout autour de lui ; un anneau d’épines s’ajoute en phase 2.'],
      balls: ['Boules de ronces', `${GO.balls.count[0]} boules (${GO.balls.count[1]} en phase 2) rebondissent ${GO.balls.bounces} fois sur les murs et les piliers en semant des ronces. Vos coups ne les arrêtent pas.`],
      charge: ['Charge', `Fonce droit devant, ${times(GO.charge.reps)}. S’il heurte un mur ou un pilier, il est <b>sonné ${s(GO.charge.daze)}</b> et s’arrête là : attirez-le contre un obstacle.`],
      spores: ['Spores', `${GO.spores.count} spores flottent ${s(GO.spores.life)} dans l’arène. À moins de ${GO.spores.trigger} px de vous, elles gonflent et explosent ${s(GO.spores.fuse)} plus tard. <b>Vos coups au corps à corps les crèvent</b> sans danger tant qu’elles n’ont pas gonflé.`],
    },
    {
      drill: ['Galerie', `S’enfouit et vous poursuit sous terre ; le sol s’effondre derrière lui, ${s(GR.drill.delay)} après son passage. Puis il surgit là où il s’arrête.`],
      dynamite: ['Mèche courte', `Une ligne de ${GR.dynamite.count[0]} bâtons (${GR.dynamite.count[1]} en phase 2) serpente jusqu’à vous et saute bâton après bâton en partant de lui — des deux bouts à la fois en phase 2. Allez là où ça vient de sauter.`],
      cavein: ['Éboulement', 'Des rangées de rochers tombent l’une après l’autre, chacune avec un passage.'],
      carts: ['Wagonnets', `${GR.carts.lines} rails s’allument, puis des trains de ${GR.carts.cars} wagonnets y passent, un rail sur deux en sens inverse : de haut en bas, puis de gauche à droite. Un pilier arrête un train.`],
      sweep: ['Moulinet', 'Tourne sur lui-même en avançant vers vous, chaque tour plus large que le précédent. Reculez, puis revenez.'],
      summon,
    },
    {
      flasks: ['Fioles', `Des fioles tombent en arc derrière vous et laissent des flaques pendant ${s(MA.flasks.poolLife)} : la retraite est coupée, le chemin vers lui reste libre.`],
      swarm: ['Nuée', `Des mouches naissent de ses flaques (jusqu’à ${MA.swarm.sources}) et vous poursuivent. Vos coups les écrasent.`],
      syringes: ['Seringues', 'Des éventails de seringues rapides, visés là où vous allez.'],
      retreat: ['Repli', 'Bondit loin de vous ; une flaque et un anneau de bulles restent à sa place.'],
      catalyst: ['Catalyse', `Toutes ses flaques bouillonnent, puis explosent l’une après l’autre sur ${n(MA.catalyst.grow)} fois leur taille, avec un anneau de bulles. S’il en reste moins de ${MA.catalyst.min}, il en jette d’abord de nouvelles.`],
    },
    {
      eclipse: ['Éclipse', `La nuit frappe toute l’arène, sauf ${LU.eclipse.lights[0]} cercles de lune (${LU.eclipse.lights[1]} en phase 2), ${times(LU.eclipse.reps)}. Le plus proche est toujours à votre portée.`],
      crescents: ['Croissants', 'Des lames partent de chaque côté d’elle, se croisent sur vous, puis reviennent vers elle. Leurs boucles s’affichent au sol.'],
      roots: ['Racines', 'Des racines avancent vers vous en tournant un peu à chaque pas.'],
      flit: ['Envol', 'Disparaît et reparaît loin de vous ; une gerbe d’étoiles éclate là où elle était.'],
      constellation: ['Constellation', 'Cinq étoiles apparaissent autour de vous, puis les lignes qui les relient s’embrasent l’une après l’autre. Restez dans une case de la figure.'],
    },
    {
      gaze: ['Regard du Néant', `Tout ce qu’il voit devant lui brûle après ${s(NY.gaze.windup * BOSS_AI.common.tempo)}, ${times(NY.gaze.reps)}. <b>Les piliers cachent</b> : mettez-en un entre lui et vous, ou sortez de son champ de vision.`],
      well: ['Puits', 'Un puits vous attire et dévie ses propres tirs, qui tournent autour, puis implose.'],
      echoes: ['Échos', `${NY.echoes.count[0]} doubles (${NY.echoes.count[1]} en phase 2) apparaissent autour de vous et tirent chacun une salve.`],
      crown: ['Couronne', `Tout éclate autour de lui, sauf à ses pieds (${NY.crown.inner} px) ; puis ses pieds éclatent. Entrez, puis sortez.`],
      split: ['Bascule', 'L’arène se déchire juste derrière vous : votre moitié éclate, puis l’autre. Franchissez la ligne, puis revenez.'],
    },
  ];
}

/** How a guardian moves between two attacks. */
function stance(m: { retreat: number; approach: number; orbit: number }): string {
  const dist = m.retreat === 0 ? `vient au contact (${m.approach} px)` : `se tient entre ${m.retreat} et ${m.approach} px de vous`;
  return m.orbit > 0 ? `${dist}, en tournant autour de vous` : dist;
}

function guardians(): string {
  const parts = [
    p(`Chaque région a son gardien ; ses PV et ses cendres dépendent du cercle qu’il garde (valeurs ci-dessous pour son cercle). Ses attaques infligent ×${n(BOSS.dmg)} les valeurs ci-dessous ; il résiste à ${pct(BOSS.elemResist)} des dégâts élémentaires. Sous <b>${pct(BOSS.phase2)}</b> de ses PV, il entre en <b>phase 2</b> : ses gestes sont ${pct(1 - BOSS.phase2Speed)} plus rapides et il débloque de nouvelles attaques. Le vaincre soigne <b>${pct(BOSS.victoryHeal)}</b> de vos PV max et rapporte ${BOSS.ash} + ${BOSS.ashPerBiome} par cercle cendres.`),
    p(`<b>Salve visée</b> : entre deux attaques, un gardien tire sur un joueur resté à plus de ${BOSS_AI.common.far} px une salve de ${BOSS_AI.snap.shots[0]} projectiles (${BOSS_AI.snap.shots[1]} en phase 2) qui visent où vous allez, ${BOSS_AI.snap.dmg} dégâts de base chacun (${Math.round(BOSS_AI.snap.dmg * BOSS.dmg)} subis). Garder ses distances accélère aussi son attaque suivante, et il favorise alors ses attaques à distance.`),
    p(`<b>Salves en anneau</b> : avant qu’un gardien lâche des projectiles tout autour de lui ou d’un point, la trajectoire de chacun s’affiche au sol (des rayons) ; les espaces entre les rayons sont sûrs. Appel des âmes : ${s(BOSS_AI.guardians[0].recall.warn * BOSS.phase2Speed * BOSS_AI.common.tempo)} avant le premier anneau, puis chaque anneau suivant s’affiche dès que le précédent part. Vague de lave : ${s(BOSS_AI.guardians[1].wave.windup)}, brèche comprise. Halo : ${s(BOSS_AI.guardians[4].halo.warn * BOSS_AI.common.tempo)}, au départ des bras (la spirale tourne ensuite à vitesse constante). Bond, Plongée et Prison (phase 2) : pendant toute leur alerte au sol. En phase 2, celles du Halo, du Bond, de la Plongée et de la Prison raccourcissent comme le reste des gestes du gardien.`),
  ];
  const moves = guardianMoves();
  BIOMES.forEach((B, i) => {
    const b = createBoss(i, 0, 0, 1, B.circle);
    const atks = BOSS_ATK[i] as Record<string, MobAttack>;
    parts.push(h3(`${B.bossName}, ${B.bossTitle} <span class="dim">— ${B.name}, cercle ${B.circle + 1}</span>`));
    parts.push(dl([
      ['PV', `${b.maxHp.toLocaleString('fr-FR')}`],
      ['Poids', n(b.heavy)],
      ['Entre deux attaques', stance(BOSS_AI.guardians[i].move)],
      ['Résistances', Object.entries(b.resist).map(([el, r]) => `${GODS[el as keyof typeof GODS].symbol} ${pct(r)}`).join(' · ')],
    ]));
    parts.push(table(['Attaque', 'Phase', 'Ce qu’elle fait'], b.moves.map((m) => [`<b>${moves[i][m.id][0]}</b>`, m.p2 ? '2' : '1 et 2', moves[i][m.id][1]])));
    parts.push(table(['Attaque', 'Dégâts de base', `Dégâts subis (×${n(BOSS.dmg)})`], Object.values(atks).map((a) => [a.name, a.dmg, Math.round(a.dmg * BOSS.dmg)])));
  });
  return parts.join('');
}

function run(): string {
  const W = ROOMS.doorWeight;
  const totalCount = ROOMS.doorCount.reduce((t, [, w]) => t + w, 0);
  return [
    p(`Un cercle compte <b>${ROOMS.combatPerBiome}</b> salles (combats et salles spéciales), puis l’<b>Antichambre</b> (fontaine : +${pct(RUN.fountainHeal)} des PV, et un marchand), puis le <b>gardien</b>.`),
    p(`L’aventure commence dans une région du premier cercle tirée au hasard. Après chaque gardien, ${biomesOfCircle(0).length} portes mènent aux régions du cercle suivant : à vous de choisir. Les ennemis, les élites, les pièges et le gardien dépendent du <b>cercle</b>, pas de la région choisie.`),
    table(['Cercle', 'Régions (gardien)'], Array.from({ length: CIRCLES }, (_, c) => [c + 1, biomesOfCircle(c).map((i) => `${BIOMES[i].name} (${BIOMES[i].bossName})`).join(' · ')])),
    h3('Portes'),
    p(`Après chaque salle : ${ROOMS.doorCount.map(([c, w]) => `${c} porte${c > 1 ? 's' : ''} (${pct(w / totalCount)})`).join(', ')}. Chaque porte annonce sa récompense ; avec 2 portes ou plus, au moins une offre un bienfait. Une même récompense n’apparaît qu’une fois par choix.`),
    table(['Récompense', 'Poids', 'Condition'], [
      ['Bienfait d’un dieu', W.boon, '—'],
      ['Cœur (+PV max)', W.maxhp, '—'],
      ['Or', W.gold, '—'],
      ['Cendres', W.ash, '—'],
      ['Marteau de la Forge', W.forge, 'une fois par cercle, dès la salle 2'],
      ['Fruit d’Éther (renforce un bienfait)', W.fruit, 'si un bienfait peut monter de niveau'],
      ['Marchand', W.shop, 'une fois par cercle, salles 2 à 4'],
      ['Épreuve', W.trial, `une fois par cercle, salles 2 à ${ROOMS.combatPerBiome - 2}`],
      ['Salle d’élite', W.elite, `une fois par cercle, dès la salle 2, à partir du cercle ${ELITE.fromBiome + 1}`],
      ['Autel du Pacte', W.event, 'une fois par cercle, salles 1 à 4'],
    ]),
    h3('Récompenses'),
    dl([
      ['Cœur', `+${RUN.maxHpGain} PV max (les PV actuels montent d’autant, sans autre soin).`],
      ['Or', `${RUN.goldRewardMin} à ${RUN.goldRewardMax} + ${RUN.goldRewardPerRoom} par salle traversée.`],
      ['Cendres', `${RUN.ashRewardBase} + ${RUN.ashRewardPerRoom} par salle traversée.`],
      ['Dieu sans rien à offrir', `${RUN.noBoonGold} pièces d’or à la place.`],
      ['Rien à améliorer', `Un Fruit d’Éther sans bienfait à renforcer donne ${RUN.noFruitGold} pièces d’or ; un Marteau de la Forge sans amélioration restante, ${RUN.noForgeGold}.`],
      ['Gains', `Tout l’or est multiplié par ${n(RUN.resourceMult)}, toutes les cendres par ${n(RUN.resourceMult * RUN.ashMult)} (arrondi aléatoire). Avarice : +${pct(META.greedGold)} d’or par niveau, et +${META.greedStart} or de départ.`],
      ['Ennemis', `Chaque ennemi lâche ses pièces (plus ${MOBS.bonusCoins[0]} à ${MOBS.bonusCoins[1]} avec ${pct(MOBS.bonusCoinChance)} de chances), chacune de ${MOBS.coinValue[0]} à ${MOBS.coinValue[1]} ¤, et ${pct(MOBS.ashDrop)} de ses cendres (en moyenne).`],
      ['Urnes', `${pct(RUN.urnGoldChance)} de chances de contenir ${RUN.urnCoins[0]} à ${RUN.urnCoins[1]} pièces ; sinon, peut-être une potion.`],
      ['Potions', `Un ennemi tué lâche une potion (+${RUN.potionHeal} PV) avec ${pct(RUN.healDropKill * RUN.healDropMult, 1)} de chances (${pct(RUN.healDropMinion * RUN.healDropMult, 1)} pour une créature invoquée), une urne ${pct(RUN.healDropUrn * RUN.healDropMult, 1)}.`],
      ['Pièges à pointes', `${RUN.trapDmg} dégâts + ${n(RUN.trapDmgPerBiome)} par cercle ; ils infligent ${RUN.trapDmgToEnemies} aux ennemis. Ils se dressent ${s(RUN.trapWarn)} après qu’on marche dessus, restent sortis ${s(RUN.trapUp)}, puis se réarment en ${s(RUN.trapCool)}. Une Ruée passe dessus sans les déclencher.`],
    ]),
    h3('Le Marchand Sans Visage'),
    table(['Article', 'Prix', 'Effet'], [
      ['Potion de Sang', SHOP.potion, `+${pct(SHOP.potionHeal)} des PV (toujours proposée)`],
      ['Bienfait d’un dieu', SHOP.boon, 'choix parmi 3 bienfaits'],
      ['Cœur de Titan', SHOP.heart, `+${RUN.maxHpGain} PV max`],
      ['Fruit d’Éther', SHOP.fruit, 'renforce un bienfait d’un niveau'],
    ]),
    note('Le marchand propose la potion et 3 des autres articles, au hasard. La malédiction Usure augmente ses prix.'),
  ].join('');
}

function specialRooms(): string {
  return [
    h3('Épreuve'),
    p(`Survivez <b>${TRIAL.duration} s</b> : une nouvelle vague arrive toutes les ${TRIAL.waveEvery} s tant qu’il reste moins de ${TRIAL.maxAlive} ennemis (budget des vagues supplémentaires : ${n(TRIAL.waveBase)} + ${n(TRIAL.wavePerRoom)} par salle du cercle + ${n(TRIAL.wavePerBiome)} par cercle). Les ennemis encore debout disparaissent à la fin. Récompense : un bienfait <b>${RARITY[TRIAL.minRarity].name}</b> ou mieux, et ${TRIAL.gold} pièces d’or.`),
    h3('Salle d’élite'),
    p(`À partir du cercle ${ELITE.fromBiome + 1}. Chaque ennemi a <b>${pct(ELITE_ROOM.eliteChance)}</b> de chances d’être une élite. Récompense : un bienfait <b>${RARITY[ELITE_ROOM.minRarity].name}</b> ou mieux.`),
    h3('Champion'),
    p(`Voir la page Ennemis. Il apparaît d’office, une fois par cercle, dans une salle de combat à partir de la salle ${CHAMPION.room}.`),
    h3('Autel du Pacte'),
    p(`Une salle sans combat. L’autel propose ${PACT.offers} pactes au hasard parmi les suivants ; un seul peut être scellé (refuser ne coûte rien). Un pacte de PV max doit vous en laisser plus de ${PACT.minMaxHpLeft} ; Chair pour l’Or demande plus de ${PACT.fleshMinHp} PV.`),
    table(['Pacte', 'Prix', 'Gain'], [
      ['Pacte de Sang', `${PACT.bloodMaxHp} PV max`, `un bienfait ${RARITY[PACT.bloodMinRarity].name} ou mieux d’un dieu au hasard`],
      ['Tribut d’Or', `${PACT.goldForLevel} ¤`, 'un bienfait gagne un niveau'],
      ['Chair pour l’Or', `${pct(PACT.fleshHpShare)} des PV actuels`, `${PACT.fleshGold} ¤`],
      ['Offrande de Cendres', `${PACT.ashMaxHp} PV max`, `${PACT.ashGain} cendres`],
      ['Rite de Guérison', `${PACT.healCost} ¤`, `+${pct(PACT.healShare)} des PV`],
    ]),
    note('Les prix en or du Pacte, comme ceux du Marchand, augmentent avec la malédiction Usure.'),
  ].join('');
}

function altar(): string {
  return [
    p('Les cendres achètent des améliorations permanentes. Le prix augmente à chaque niveau.'),
    table(['Amélioration', 'Effet', 'Niveaux', 'Prix par niveau'], META_UPGRADES.map((u) => [
      `${u.icon} <b>${u.name}</b>`, strip(u.desc(0)).replace(/\s*\(actuel.*\)$/, '').replace(/\s*\(niveau \d+\)$/, ''), u.max,
      Array.from({ length: u.max }, (_, l) => u.cost(l)).join(' · '),
    ])),
    note(`Faveur Divine : voir la table des raretés (page Dieux). Les styles d’arme s’achètent aussi avec des cendres, depuis l’écran de préparation.`),
  ].join('');
}

function curses(): string {
  return [
    p(`Avant une aventure, vous pouvez choisir des <b>malédictions</b>. Leur poids total est le <b>Fardeau</b> (maximum ${MAX_HEAT}) : chaque point augmente de <b>${pct(HEAT_ASH)}</b> les cendres récoltées pendant l’aventure.`),
    table(['Malédiction', 'Rangs', 'Fardeau / rang', 'Effet par rang'], CURSES.map((c) => [
      `${c.icon} <b>${c.name}</b>`, c.max, c.points,
      Array.from({ length: c.max }, (_, r) => `<div>${r + 1} : ${c.desc(r + 1)}</div>`).join(''),
    ])),
    note(`Sablier : ${TIMER_LIMITS.map((t, i) => `rang ${i + 1} : ${t} s`).join(', ')} ; ensuite ${TIMER_DPS} PV/s jusqu’à la fin de la salle.`),
    ...CURSES.filter((c) => c.needsAltar).map((c) => note(`${c.name} ne se choisit qu’avec au moins un niveau de ${META_UPGRADES.find((u) => u.id === c.needsAltar)?.name ?? c.needsAltar} à l’Autel (sans quoi elle ne coûterait rien). Le Défi du jour peut l’imposer quand même.`)),
    note('Succès : s’évader avec un Fardeau d’au moins 5, d’au moins 12, ou avec toutes les malédictions au maximum.'),
  ].join('');
}

function daily(): string {
  return [
    p('Le Défi du jour est la même aventure pour tout le monde à une date donnée : arme, style, malédictions, salles, portes, récompenses et offres de bienfaits viennent d’une graine tirée de la date. L’Autel des Cendres s’applique.'),
    dl([
      ['Malédictions', `tirées au hasard pour un Fardeau total de ${DAILY.heat}.`],
      ['Score', `${DAILY.perRoom} par salle traversée + ${DAILY.perKill} par ennemi vaincu + ${DAILY.perGuardian} par gardien vaincu.`],
      ['Évasion', `+${DAILY.win}, plus (${DAILY.timeRef} − durée en secondes), jamais négatif.`],
      ['Classement', 'vos 10 meilleurs essais du jour, et le meilleur des 30 derniers jours.'],
    ]),
    note('Les cendres récoltées pendant un Défi du jour comptent normalement.'),
  ].join('');
}

function modes(): string {
  const S = SURVIVOR;
  return [
    h3('Mode sans fin'),
    p(`Après le dernier gardien, l’évasion est acquise (elle compte comme telle, cendres comprises). Vous pouvez alors remonter à la surface, ou <b>continuer sans fin</b> : les cercles s’enchaînent en boucle (les mêmes régions, au choix) jusqu’à votre mort.`),
    dl([
      ['Salles', `${ROOMS.combatPerBiome} salles de combat par cercle, puis directement le gardien (pas d’Antichambre ni de salle spéciale).`],
      ['Récompenses', `Plus aucun bienfait ni marchand : chaque gardien vaincu (celui qui ouvre le mode sans fin compris) laisse un <b>Fruit d’Éther</b> (un bienfait gagne un niveau) ; les portes du cercle suivant s’ouvrent quand vous le ramassez. Les ennemis lâchent toujours leurs cendres (et leur or, sans plus rien pour le dépenser) ; un Champion apparaît toujours une fois par cercle.`],
      ['Difficulté', `Chaque salle traversée en mode sans fin donne aux ennemis +${pct(ENDLESS.hpPerRoom, 1)} de PV et +${pct(ENDLESS.dmgPerRoom, 1)} de dégâts (cumulés, en plus de la progression normale), soit +${pct(ENDLESS.hpPerRoom * ROOMS.combatPerBiome)} de PV par cercle. Les gardiens ont les PV de ceux du dernier cercle, +${pct(ENDLESS.bossHpPerCircle)} par cercle au-delà.`],
    ]),
    h3('Mode Survie'),
    p(`Accessible depuis le menu. Une grande arène, une arme et son style, aucun bienfait au départ, et des ennemis qui arrivent sans fin. <b>Aucune récompense</b> (ni cendres, ni or) : seuls votre meilleur temps et votre meilleur niveau sont gardés. L’Autel des Cendres s’applique.`),
    dl([
      ['Apparitions', `Un groupe toutes les ${s(S.spawnEvery[0])}, puis de plus en plus souvent jusqu’à toutes les ${s(S.spawnEvery[1])} après ${s(S.spawnRamp)} ; de ${S.spawnGroup[0]} à ${S.spawnGroup[1]} ennemis par groupe sur la même durée. Au plus ${S.maxAlive[0]} ennemis en vie au début, ${S.maxAlive[1]} après ${s(S.maxRamp)}. Ils surgissent à ${S.spawnDist[0]} – ${S.spawnDist[1]} px de vous.`],
      ['Ennemis', `Toutes les ${s(S.tierEvery)}, les ennemis des régions du cercle suivant se joignent à la horde (jusqu’au cercle ${CIRCLES}), et frappent comme dans ce cercle. Chaque minute leur donne +${pct(S.hpPerMinute)} de PV. Leurs dégâts (gardiens compris) commencent à <b>${pct(S.dmgStart)}</b> de la normale et gagnent +${pct(S.dmgPerMinute)} par minute : ${[2, 5, 10].map((m) => `${pct(S.dmgStart + m * S.dmgPerMinute)} à ${m} min`).join(", ")}.`],
      ['Élites', `${pct(S.eliteChance[0])} de chances par ennemi au début, ${pct(S.eliteChance[1])} après ${s(S.eliteRamp)} ; une variante au hasard.`],
      ['Gardiens', `Toutes les ${s(S.bossEvery)}, un gardien d’un cercle déjà atteint surgit, avec ${pct(S.bossHp)} de ses PV (et le bonus de PV par minute) et ${pct(S.bossDmg)} de ses dégâts (en plus de la réduction du mode). Tant qu’il est en vie, les apparitions ralentissent (×${n(S.bossSpawnMult)}). Le vaincre soigne ${pct(BOSS.victoryHeal)} de vos PV max.`],
      ['Expérience', `Chaque ennemi lâche un éclat d’âme : ${S.xpPerAsh} point par cendre qu’il porte (au moins 1), ×${S.xpElite} pour une élite, ${S.xpBoss} pour un gardien. Les éclats volent vers vous à moins de ${S.magnet} px. Passer du niveau n au suivant demande ${S.xpBase} × ${n(S.xpGrowth)}^(n − 1) points.`],
      ['Niveaux', `À chaque niveau, le jeu s’arrête : choisissez entre deux nouveaux bienfaits (de dieux différents) et l’amélioration d’un bienfait que vous avez (trois nouveaux bienfaits si rien ne peut monter). Tous les ${S.forgeEvery} niveaux, c’est le <b>Marteau de la Forge</b> qui propose 3 améliorations de votre arme (des bienfaits s’il n’en reste plus). Pendant les ${s(S.choiceLock)} qui suivent l’apparition du choix, clics et touches sont ignorés (une barre se remplit) : impossible de choisir par accident en plein combat.`],
      ['Festin des Ombres', `Ne soigne qu’une fois tous les ${FEAST_SURVIVOR_EVERY} ennemis vaincus (voir le bienfait).`],
      ['Soins', `Un ennemi tué lâche une potion (+${RUN.potionHeal} PV) avec ${pct(S.healDrop, 1)} de chances. Vaincre un gardien soigne aussi.`],
      ['Aptitudes', `À un passage de niveau, avec ${pct(S.perkChance)} de chances, une <b>aptitude</b> prend la place d’un nouveau bienfait : une amélioration pour cette partie seulement. ${PERKS.map((k) => `<b>${k.name}</b> (${strip(k.desc)} — ${S.perks[k.id].max} rangs)`).join(' ; ')}.`],
      ['Succès', `Survivre ${S.achieveAt.map((t) => s(t)).join(', ')}.`],
    ]),
  ].join('');
}

/** Every page of the wiki, in order. */
export function renderWiki(): WikiSection[] {
  return [
    { id: 'basics', title: 'Bases & formules', html: basics() },
    { id: 'weapons', title: 'Armes, Forge & styles', html: weapons() },
    { id: 'gods', title: 'Dieux & bienfaits', html: gods() },
    { id: 'duo', title: 'Alliances', html: alliances() },
    { id: 'enemies', title: 'Ennemis, élites & champions', html: enemies() },
    { id: 'bosses', title: 'Gardiens', html: guardians() },
    { id: 'run', title: 'Déroulement & récompenses', html: run() },
    { id: 'special', title: 'Salles spéciales & Pacte', html: specialRooms() },
    { id: 'altar', title: 'Autel des Cendres', html: altar() },
    { id: 'curses', title: 'Malédictions & Fardeau', html: curses() },
    { id: 'daily', title: 'Défi du jour', html: daily() },
    { id: 'modes', title: 'Modes sans fin & Survie', html: modes() },
  ];
}
