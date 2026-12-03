// Short lines from the gods, the guardians, the merchant and the Pact altar. Each character
// remembers how often you met (meta.talk) and picks a line that fits the moment: a new line
// first (the most specific one), then the generic ones again once everything has been said.
import type { Element } from './boons';
import type { MetaSave, WeaponId } from './data';

/** Who speaks, and when. Guardians: boss0 … boss9 (BIOMES index). */
export type TalkKey =
  | `${Element}:offer`
  | `boss${number}:${'intro' | 'defeat' | 'victory'}`
  | 'merchant:shop'
  | 'pact:offer';

export interface TalkCtx {
  /** previous times this line pool was used (encounters) */
  met: number;
  runs: number;
  wins: number;
  /** guardians: times you defeated it, times it killed you */
  kills: number;
  deaths: number;
  heat: number;
  daily: boolean;
  weapon: WeaponId;
  /** gods whose boons you hold in this adventure */
  gods: Element[];
  /** what ended the previous adventure ('' if it was an escape or the first one) */
  lastDeath: string;
  hpRatio: number;
  gold: number;
  biome: number;
}

interface Line {
  id: string;
  text: string | ((c: TalkCtx) => string);
  when?: (c: TalkCtx) => boolean;
  /** the most specific new line is said first */
  prio?: number;
}

const first = (c: TalkCtx) => c.met === 0;
const has = (el: Element) => (c: TalkCtx) => c.gods.includes(el);
const diedTo = (name: string) => (c: TalkCtx) => c.lastDeath.includes(name);

const LINES: Partial<Record<TalkKey, Line[]>> = {
  // ------------------------------------------------------------------ gods
  'fire:offer': [
    { id: 'f0', prio: 5, when: first, text: 'Une étincelle qui fuit les Profondeurs ? Je t’aime déjà. Prends ma flamme.' },
    { id: 'f1', text: 'Brûle tout ce qui se dresse devant toi. Le reste, on verra plus tard.' },
    { id: 'f2', text: 'Les cendres d’aujourd’hui sont les braises de demain.' },
    { id: 'f3', text: 'Ne réfléchis pas trop, fugitif. Le feu, lui, ne réfléchit jamais.' },
    { id: 'f4', prio: 2, when: has('ice'), text: 'Tu portes le froid de Glacies ? Mélange donc nos dons, et regarde-les se haïr.' },
    { id: 'f5', prio: 2, when: diedTo('Vulkar'), text: 'Vulkar t’a écrasé ? Il se croit maître du feu. Il n’en est que le charbon.' },
    { id: 'f6', prio: 2, when: (c) => c.heat >= 5, text: 'Tu as ajouté du poids à tes chaînes ? Voilà ce que j’appelle de l’ardeur !' },
    { id: 'f7', prio: 1, when: (c) => c.runs >= 10, text: 'Encore toi ! Tu as plus de vies qu’un tison sous la cendre.' },
    { id: 'f8', prio: 2, when: (c) => c.hpRatio < 0.3, text: 'Tu fumes encore… mais pas de la bonne façon. Tiens bon.' },
  ],
  'ice:offer': [
    { id: 'i0', prio: 5, when: first, text: 'Tu trembles. C’est le froid, ou la peur ? Peu importe : je peux t’apprendre à te servir des deux.' },
    { id: 'i1', text: 'La patience est une lame. Ralentis-les, puis brise-les.' },
    { id: 'i2', text: 'Tout finit par geler. Même la colère.' },
    { id: 'i3', text: 'Respire lentement, fugitif. La précipitation tue plus sûrement que l’hiver.' },
    { id: 'i4', prio: 2, when: has('fire'), text: 'Ignis te réchauffe ? Il te consumera. Moi, je te garderai intact.' },
    { id: 'i5', prio: 3, when: (c) => c.biome >= 3, text: 'Hrimgar règne sur les Cimes en mon nom… du moins le croit-il. Rappelle-lui qui est la Dame de l’Hiver.' },
    { id: 'i6', prio: 2, when: diedTo('Hrimgar'), text: 'Hrimgar t’a figé sur place. Il a toujours confondu la force et la froideur.' },
    { id: 'i7', prio: 1, when: (c) => c.wins >= 1, text: 'Tu as déjà vu la surface. Elle était aussi froide que dans tes souvenirs ?' },
  ],
  'lightning:offer': [
    { id: 'l0', prio: 5, when: first, text: 'HA ! Un mortel qui court plus vite que son destin ! Voyons s’il court plus vite que la foudre !' },
    { id: 'l1', text: 'Frappe une fois, frappe partout !' },
    { id: 'l2', text: 'Le tonnerre ne demande jamais la permission. Toi non plus.' },
    { id: 'l3', text: 'Pourquoi un seul ennemi, quand on peut en griller trois ?' },
    { id: 'l4', prio: 2, when: has('wind'), text: 'Zéphyra souffle, je frappe. Ensemble, nous faisons une tempête !' },
    { id: 'l5', prio: 2, when: (c) => c.weapon === 'bow', text: 'Un arc ! Enfin quelqu’un qui comprend qu’il faut frapper de loin… et fort.' },
    { id: 'l6', prio: 1, when: (c) => c.daily, text: 'Le Défi du jour ? Les autres mortels regardent. Donne-leur un spectacle !' },
    { id: 'l7', prio: 1, when: (c) => c.runs >= 5, text: 'Tu tombes, tu te relèves, tu tombes encore. Au moins, c’est bruyant !' },
  ],
  'wind:offer': [
    { id: 'w0', prio: 5, when: first, text: 'Oh, un voyageur ! Tu as l’air lourd. Laisse-moi t’alléger un peu.' },
    { id: 'w1', text: 'Ne reste jamais immobile. Ce qui ne bouge pas finit enterré.' },
    { id: 'w2', text: 'Pousse-les contre les murs. Les murs, eux, ne ratent jamais.' },
    { id: 'w3', text: 'Je suis partout où l’air circule. Même ici, tout au fond.' },
    { id: 'w4', prio: 2, when: has('shadow'), text: 'Umbra murmure à ton oreille ? Je souffle plus fort qu’elle.' },
    { id: 'w5', prio: 2, when: (c) => c.weapon === 'spear', text: 'Une lance ! Rien ne vole mieux, à part moi.' },
    { id: 'w6', prio: 2, when: diedTo('Nérëa'), text: 'Nérëa t’a noyé ? Prends une grande inspiration, cette fois.' },
    { id: 'w7', prio: 1, when: (c) => c.met >= 5, text: 'On se croise souvent, toi et moi. Comme deux brises dans un couloir.' },
    { id: 'w8', prio: 2, when: (c) => c.weapon === 'axe', text: 'Une hache qui revient toujours ? Voilà une arme qui a compris le vent.' },
  ],
  'shadow:offer': [
    { id: 's0', prio: 5, when: first, text: 'Je t’observe depuis ta première chute. Chaque fin est une promesse… acceptons-en une ensemble.' },
    { id: 's1', text: 'Marque-les. Le reste viendra, inévitable.' },
    { id: 's2', text: 'La mort n’est qu’un rendez-vous. Je te prête mon carnet.' },
    { id: 's3', text: 'Tu entends ce silence ? C’est celui qui suit mes coups.' },
    { id: 's4', prio: 2, when: (c) => c.lastDeath !== '' && c.lastDeath !== 'Abandon', text: (c) => `${c.lastDeath} t’a emporté la dernière fois. Je m’en souviens… et lui aussi s’en souviendra.` },
    { id: 's5', prio: 2, when: (c) => c.lastDeath === 'Abandon', text: 'Tu as abandonné la dernière fois. Même les ombres ont honte, parfois.' },
    { id: 's6', prio: 2, when: has('lightning'), text: 'Fulgur fait du bruit. Moi, je finis le travail.' },
    { id: 's7', prio: 1, when: (c) => c.runs >= 15, text: 'Combien de fois es-tu mort, déjà ? J’ai arrêté de compter. Pas toi ?' },
  ],

  // ------------------------------------------------------------------ guardians
  'boss0:intro': [
    { id: 'm0', prio: 5, when: first, text: 'Un vivant dans mes cryptes ? Allonge-toi, enfant. Ici, tout le monde finit par dormir.' },
    { id: 'm1', text: 'Mes morts ont besoin de compagnie.' },
    { id: 'm2', text: 'Encore des pas dans mes couloirs… Silence.' },
    { id: 'm3', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Tu reviens ? Ta tombe est restée ouverte, je l’ai gardée pour toi.' },
    { id: 'm4', prio: 3, when: (c) => c.kills >= 1, text: 'Tu m’as déjà renvoyée une fois. Les morts, eux, ne restent jamais au sol.' },
    { id: 'm5', prio: 2, when: (c) => c.kills >= 3, text: 'Toi, encore. Je commence à reconnaître le bruit de tes pas.' },
  ],
  'boss0:defeat': [
    { id: 'md0', prio: 5, when: (c) => c.kills === 0, text: 'Impossible… Les morts ne… perdent… pas…' },
    { id: 'md1', text: 'Va… Les cryptes te rappelleront.' },
    { id: 'md2', text: 'Mon sommeil ne sera que court.' },
  ],
  'boss0:victory': [
    { id: 'mv0', text: 'Dors. Tu l’as bien mérité.' },
    { id: 'mv1', text: 'Un gisant de plus dans ma collection.' },
    { id: 'mv2', prio: 2, when: (c) => c.deaths >= 3, text: 'Tu reviens toujours… et tu tombes toujours ici.' },
  ],
  'boss1:intro': [
    { id: 'v0', prio: 5, when: first, text: 'TOI. PETIT. MOI, FOURNAISE. TOI… CENDRE.' },
    { id: 'v1', text: 'LA FORGE A FAIM.' },
    { id: 'v2', text: 'TOUT FOND. TOUT.' },
    { id: 'v3', prio: 3, when: (c) => c.kills >= 1, text: 'TOI… DÉJÀ VU. CETTE FOIS, VULKAR FRAPPE PLUS FORT.' },
    { id: 'v4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'PETITE CENDRE REVIENT. VULKAR CONTENT.' },
    { id: 'v5', prio: 2, when: has('ice'), text: 'TU SENS LE FROID. VULKAR DÉTESTE LE FROID.' },
  ],
  'boss1:defeat': [
    { id: 'vd0', prio: 5, when: (c) => c.kills === 0, text: 'VULKAR… REFROIDIT…' },
    { id: 'vd1', text: 'LA FORGE… S’ÉTEINT…' },
    { id: 'vd2', text: 'PROCHAINE FOIS… PLUS CHAUD.' },
  ],
  'boss1:victory': [
    { id: 'vv0', text: 'CENDRE. COMME PRÉVU.' },
    { id: 'vv1', text: 'VULKAR GAGNE. VULKAR GAGNE TOUJOURS.' },
  ],
  'boss2:intro': [
    { id: 'n0', prio: 5, when: first, text: 'Quelle jolie chose remonte vers la lumière… Reste un peu. L’eau est si calme, ici.' },
    { id: 'n1', text: 'Les vagues reviennent toujours. Toi aussi, apparemment.' },
    { id: 'n2', text: 'Écoute la marée. Elle chante ta fin.' },
    { id: 'n3', prio: 3, when: (c) => c.kills >= 1, text: 'Tu m’as échappé une fois. L’océan, lui, a tout son temps.' },
    { id: 'n4', prio: 3, when: (c) => c.deaths >= 2, text: 'Te revoilà, mon petit noyé préféré.' },
    { id: 'n5', prio: 2, when: has('wind'), text: 'Le vent de Zéphyra ne soufflera pas sous mes eaux.' },
  ],
  'boss2:defeat': [
    { id: 'nd0', prio: 5, when: (c) => c.kills === 0, text: 'Le reflux… déjà ?' },
    { id: 'nd1', text: 'La mer… se retire… pour mieux revenir.' },
    { id: 'nd2', text: 'Monte, alors. La surface te décevra.' },
  ],
  'boss2:victory': [
    { id: 'nv0', text: 'Chut. Laisse-toi couler.' },
    { id: 'nv1', text: 'Un trésor de plus au fond de mon royaume.' },
  ],
  'boss3:intro': [
    { id: 'h0', prio: 5, when: first, text: 'Halte. Nul ne franchit les Cimes sans plier le genou devant le Roi de l’Hiver.' },
    { id: 'h1', text: 'Le froid juge. Le froid condamne.' },
    { id: 'h2', text: 'Ta chaleur est une insulte à mon royaume.' },
    { id: 'h3', prio: 3, when: (c) => c.kills >= 1, text: 'Tu m’as vaincu, jadis. L’hiver, lui, ne se souvient que des printemps qu’il a tués.' },
    { id: 'h4', prio: 3, when: has('ice'), text: 'Tu portes le don de Glacies ? Elle offre ce qu’elle ne mérite pas. L’hiver m’appartient.' },
    { id: 'h5', prio: 2, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Ta statue de glace m’a manqué. Reviens prendre la pose.' },
  ],
  'boss3:defeat': [
    { id: 'hd0', prio: 5, when: (c) => c.kills === 0, text: 'Le dégel… si tôt…' },
    { id: 'hd1', text: 'Même la glace… finit par céder.' },
    { id: 'hd2', text: 'Glacies rira de moi. Encore.' },
  ],
  'boss3:victory': [
    { id: 'hv0', text: 'Fige-toi. Pour l’éternité.' },
    { id: 'hv1', text: 'L’hiver a toujours le dernier mot.' },
  ],
  'boss4:intro': [
    { id: 'a0', prio: 5, when: first, text: 'Tant de chemin pour finir à mes pieds. J’étais roi de la surface, autrefois. Je sais ce qu’elle vaut. Tu n’y monteras pas.' },
    { id: 'a1', text: 'Agenouille-toi devant ce qui reste d’un souverain.' },
    { id: 'a2', text: 'La lumière que tu cherches m’a brûlé les yeux bien avant toi.' },
    { id: 'a3', prio: 3, when: (c) => c.kills >= 1, text: 'Tu as déjà vu le ciel. Tu reviens pourtant. Alors tu comprends, n’est-ce pas ?' },
    { id: 'a4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Si près, la dernière fois. Le « presque » est la plus cruelle des chaînes.' },
    { id: 'a5', prio: 2, when: (c) => c.heat >= 8, text: 'Tu portes tant de malédictions… Tu me ressembles plus que tu ne le crois.' },
  ],
  'boss4:defeat': [
    { id: 'ad0', prio: 5, when: (c) => c.kills === 0, text: 'Alors… va. Et dis au soleil… qu’Aethon se souvient de lui.' },
    { id: 'ad1', text: 'La couronne est à toi… pour ce qu’elle vaut.' },
    { id: 'ad2', text: 'Tu reviendras. Tout le monde revient.' },
  ],
  'boss4:victory': [
    { id: 'av0', text: 'La surface reste interdite. Comme pour moi.' },
    { id: 'av1', text: 'Si proche du ciel… et si bas, maintenant.' },
  ],

  'boss5:intro': [
    { id: 'go0', prio: 5, when: first, text: 'Grr… Un petit pied dans MON jardin. Gorgoth plante les pieds. Les pieds poussent pas. Gorgoth essaie quand même.' },
    { id: 'go1', text: 'Tout pourrit ici. Toi aussi, bientôt.' },
    { id: 'go2', text: 'Les ronces ont soif. Toi, tu es plein.' },
    { id: 'go3', prio: 3, when: (c) => c.kills >= 1, text: 'Toi encore ! Gorgoth a replanté tout le jardin depuis. Ne marche pas sur les choux.' },
    { id: 'go4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Ton dernier corps a fait de l’engrais. Merci, petit pied.' },
    { id: 'go5', prio: 2, when: has('fire'), text: 'Du feu ? DANS MON JARDIN ?!' },
  ],
  'boss5:defeat': [
    { id: 'god0', prio: 5, when: (c) => c.kills === 0, text: 'Gorgoth… retourne… à la terre…' },
    { id: 'god1', text: 'Les ronces… repousseront…' },
    { id: 'god2', text: 'Arrose… mes citrouilles…' },
  ],
  'boss5:victory': [
    { id: 'gov0', text: 'Engrais. Bon engrais.' },
    { id: 'gov1', text: 'Les ronces gardent toujours ce qu’elles prennent.' },
  ],
  'boss6:intro': [
    { id: 'gr0', prio: 5, when: first, text: 'Halte ! Galerie privée. Ici on creuse, on ne remonte pas. Personne ne remonte. C’est le règlement.' },
    { id: 'gr1', text: 'Encore un éboulement à déblayer. Toi.' },
    { id: 'gr2', text: 'Le filon est profond. Ta tombe le sera aussi.' },
    { id: 'gr3', prio: 3, when: (c) => c.kills >= 1, text: 'J’ai renforcé les étais depuis ta dernière visite. Et affûté la foreuse.' },
    { id: 'gr4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'On t’a retrouvé sous trois tonnes de roche, la dernière fois. Tu veux battre le record ?' },
    { id: 'gr5', prio: 2, when: (c) => c.weapon === 'axe', text: 'Une hache ? Joli outil. Le mien a un moteur.' },
  ],
  'boss6:defeat': [
    { id: 'grd0', prio: 5, when: (c) => c.kills === 0, text: 'La galerie… s’effondre… sur moi…' },
    { id: 'grd1', text: 'Fin… de… poste…' },
    { id: 'grd2', text: 'Qui va… creuser… maintenant ?' },
  ],
  'boss6:victory': [
    { id: 'grv0', text: 'Rebouchez le puits. Un de plus.' },
    { id: 'grv1', text: 'La roche gagne toujours. Il suffit d’attendre.' },
  ],
  'boss7:intro': [
    { id: 'ma0', prio: 5, when: first, text: 'Ah, un patient. Respirez profondément… Voilà. Les miasmes feront le reste. Je ne facture que l’âme.' },
    { id: 'ma1', text: 'Votre teint est affreux. Laissez-moi vous soigner. Définitivement.' },
    { id: 'ma2', text: 'Le marais guérit tout. Surtout la vie.' },
    { id: 'ma3', prio: 3, when: (c) => c.kills >= 1, text: 'Vous m’avez laissé une cicatrice. Je l’ai étudiée. Fascinant. Voyons la vôtre.' },
    { id: 'ma4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Rechute, déjà ? Le pronostic n’était pourtant pas bon.' },
    { id: 'ma5', prio: 2, when: (c) => c.hpRatio < 0.4, text: 'Vous saignez. Excellent : la fièvre entrera plus vite.' },
  ],
  'boss7:defeat': [
    { id: 'mad0', prio: 5, when: (c) => c.kills === 0, text: 'Diagnostic… fatal… pour le médecin…' },
    { id: 'mad1', text: 'Notez… l’heure du décès…' },
    { id: 'mad2', text: 'Le remède… était… vous…' },
  ],
  'boss7:victory': [
    { id: 'mav0', text: 'Le patient n’a pas survécu. Comme prévu.' },
    { id: 'mav1', text: 'Suivant !' },
  ],
  'boss8:intro': [
    { id: 'lu0', prio: 5, when: first, text: 'Chut. Les arbres dorment, et toi tu cours. Reste un peu. Mes racines adorent les visiteurs… elles ne les laissent jamais repartir.' },
    { id: 'lu1', text: 'La lune te regarde. Elle aime les fins tragiques.' },
    { id: 'lu2', text: 'Danse avec moi, petite ombre.' },
    { id: 'lu3', prio: 3, when: (c) => c.kills >= 1, text: 'Tu as brisé mon cercle de fées, la dernière fois. Je ne suis pas rancunière. Juste très patiente.' },
    { id: 'lu4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'Tu as poussé de si jolies fleurs, là où tu es tombé.' },
    { id: 'lu5', prio: 2, when: has('wind'), text: 'Le vent de Zéphyra dans mes branches ? Comme c’est indiscret.' },
  ],
  'boss8:defeat': [
    { id: 'lud0', prio: 5, when: (c) => c.kills === 0, text: 'La lune… se couche… si tôt…' },
    { id: 'lud1', text: 'Les bois… se souviendront de toi…' },
    { id: 'lud2', text: 'Encore une danse… une autre nuit…' },
  ],
  'boss8:victory': [
    { id: 'luv0', text: 'Dors, maintenant. Les racines te bercent.' },
    { id: 'luv1', text: 'Une fleur de plus dans mes bois.' },
  ],
  'boss9:intro': [
    { id: 'ny0', prio: 5, when: first, text: 'JE TE VOIS. JE T’AI TOUJOURS VU. CHAQUE PAS, CHAQUE CHUTE. AU BOUT DU CHEMIN, IL N’Y A QUE MOI.' },
    { id: 'ny1', text: 'LE NÉANT N’A PAS DE SORTIE.' },
    { id: 'ny2', text: 'REGARDE-MOI. TU NE PEUX PLUS DÉTOURNER LES YEUX.' },
    { id: 'ny3', prio: 3, when: (c) => c.kills >= 1, text: 'TU M’AS FERMÉ, UNE FOIS. UN ŒIL SE ROUVRE TOUJOURS.' },
    { id: 'ny4', prio: 3, when: (c) => c.deaths >= 1 && c.kills === 0, text: 'TU ES REVENU. JE L’AVAIS VU AUSSI.' },
    { id: 'ny5', prio: 2, when: (c) => c.heat >= 8, text: 'TANT DE CHAÎNES. LE VIDE LES ALLÈGE TOUTES.' },
  ],
  'boss9:defeat': [
    { id: 'nyd0', prio: 5, when: (c) => c.kills === 0, text: 'L’ŒIL… SE FERME… ENFIN…' },
    { id: 'nyd1', text: 'JE NE VOIS… PLUS RIEN…' },
    { id: 'nyd2', text: 'LE VIDE… ATTENDRA…' },
  ],
  'boss9:victory': [
    { id: 'nyv0', text: 'RIEN. COMME TOUT LE RESTE.' },
    { id: 'nyv1', text: 'JE L’AVAIS VU.' },
  ],

  // ------------------------------------------------------------------ others
  'merchant:shop': [
    { id: 'c0', prio: 5, when: first, text: 'Un client ! Ne regarde pas mon visage, regarde mes prix. Ils sont bien plus intéressants.' },
    { id: 'c1', text: 'Tout a un prix, même l’espoir.' },
    { id: 'c2', text: 'Achète, fugitif. L’or ne te servira à rien une fois mort.' },
    { id: 'c3', text: 'Je ne fais pas de crédit. Les morts paient mal.' },
    { id: 'c4', prio: 2, when: (c) => c.gold < 30, text: 'Ta bourse sonne creux. Reviens quand elle chantera.' },
    { id: 'c5', prio: 2, when: (c) => c.gold >= 250, text: 'Oh… quelle belle bourse. Assieds-toi, assieds-toi.' },
    { id: 'c6', prio: 2, when: (c) => c.hpRatio < 0.3, text: 'Tu saignes sur mon tapis. La potion, peut-être ?' },
    { id: 'c7', prio: 1, when: (c) => c.met >= 8, text: 'Mon meilleur client ! Enfin, le seul qui revienne.' },
  ],
  'pact:offer': [
    { id: 'p0', prio: 5, when: first, text: 'Une voix sans bouche murmure : « Donne, et il te sera donné. Peut-être. »' },
    { id: 'p1', text: 'L’autel attend. Il a toujours faim.' },
    { id: 'p2', text: 'Ce que tu offres ne te sera pas rendu.' },
    { id: 'p3', prio: 2, when: (c) => c.hpRatio < 0.3, text: 'Ton sang est faible… et pourtant si tentant.' },
  ],
};


/** Number of lines in a pool (tests). */
export const lineCount = (key: TalkKey) => LINES[key]?.length ?? 0;

/**
 * Picks a line for this moment and records it: a new line first (highest prio), else any
 * generic line that fits. Uses Math.random on purpose: dialogue must not shift the Défi du jour's
 * seeded generation.
 */
export function say(meta: MetaSave, key: TalkKey, ctx: Omit<TalkCtx, 'met'>): string | null {
  const pool = LINES[key];
  if (!pool?.length) return null;
  const t = meta.talk;
  const metKey = `met:${key}`;
  const c: TalkCtx = { ...ctx, met: t.counts[metKey] ?? 0 };
  const ok = pool.filter((l) => !l.when || l.when(c));
  const fresh = ok.filter((l) => !t.seen.includes(key + ':' + l.id));
  let line: Line | undefined;
  if (fresh.length) {
    const top = Math.max(...fresh.map((l) => l.prio ?? 0));
    const best = fresh.filter((l) => (l.prio ?? 0) === top);
    line = best[Math.floor(Math.random() * best.length)];
    t.seen.push(key + ':' + line.id);
  } else {
    // everything has been said: repeat a line that fits, but not a first-meeting one
    const again = ok.filter((l) => (l.prio ?? 0) < 5);
    if (!again.length) return null;
    line = again[Math.floor(Math.random() * again.length)];
  }
  t.counts[metKey] = c.met + 1;
  return typeof line.text === 'function' ? line.text(c) : line.text;
}

/** Bumps a counter (`kill:boss2`, `death:boss2`…). */
export function remember(meta: MetaSave, counter: string) {
  meta.talk.counts[counter] = (meta.talk.counts[counter] ?? 0) + 1;
}

export const recall = (meta: MetaSave, counter: string) => meta.talk.counts[counter] ?? 0;
