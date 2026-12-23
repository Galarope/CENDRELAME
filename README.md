# Cendrelame — Fuir les Profondeurs

Un roguelike d'action en vue du dessus. Traversez cinq cercles infernaux, recevez les bienfaits
d'esprits élémentaires et affrontez leurs gardiens.

**Jouer en ligne : <https://cendrelame.galarope.workers.dev/>**

Tous les chiffres du jeu (dégâts, PV, chances, prix…) et le détail de chaque règle sont dans le
**Wiki**, accessible depuis l'écran titre : il est généré à partir des données du jeu, il est donc
toujours à jour. Ce README donne la vue d'ensemble.

## Lancer le jeu

```bash
npm install
npm run dev        # serveur de développement : http://localhost:5173
npm run build      # version de production dans dist/
npm run preview    # sert dist/ sur http://localhost:4173
```

## Commandes

| Action            | Clavier / Souris        | Manette      |
|-------------------|-------------------------|--------------|
| Se déplacer       | ZQSD / WASD / Flèches   | Stick gauche |
| Viser             | Souris                  | Stick droit  |
| Attaque           | Clic gauche / J         | X / RT       |
| Attaque puissante | Clic droit / K          | Y            |
| Sort (orbe)       | E / L                   | RB / LB      |
| Ruée              | Espace / Maj            | A / LT       |
| Interagir         | F / Entrée              | B            |
| Arsenal / Pause   | Échap / Tab / P         | Start        |
| Dans les menus    | Flèches, Entrée, Échap  | Stick gauche ou croix, A, B |
| Couper le son     | M                       |              |
| Afficher les FPS  | F3                      |              |

Les touches de déplacement utilisent la position physique : ZQSD sur AZERTY et WASD sur QWERTY.
Toutes les actions peuvent être réattribuées dans les Paramètres. Le jeu se met en pause si la fenêtre perd le focus.

## Modes de jeu

- **Aventure** : six salles de combat par région, une antichambre (fontaine et marchand), puis le gardien.
  Après chaque gardien, on choisit la région du cercle suivant. Les **malédictions** (Fardeau) se choisissent
  avant de partir : plus le Fardeau est lourd, plus on gagne de cendres.
- **Mode sans fin** : proposé après le dernier gardien. Les cercles s'enchaînent, de plus en plus durs, jusqu'à la mort ;
  plus de bienfaits, seulement un Fruit d'Éther après chaque gardien.
- **Défi du jour** : la même aventure pour tout le monde à une date donnée (arme, style, malédictions, salles et
  récompenses viennent de la date), avec un score et un classement des dix meilleurs essais.
- **Mode Survie** : une arène ouverte, des vagues sans fin qui se renforcent avec le temps, et un gardien à intervalles
  réguliers. On gagne de l'expérience ; chaque niveau propose des bienfaits ou des aptitudes. Seuls le meilleur temps et le meilleur niveau
  sont gardés.
- **Entraînement** : n'importe quel gardien avec l'arme, le style, la forge, les bienfaits, la rareté et le niveau de
  votre choix, avec ou sans l'Autel, éventuellement en phase 2 directement. Aucune récompense, la sauvegarde ne change pas.

## Contenu

- **4 armes**, chacune avec un style de base et trois styles à acheter avec des cendres (chacun avec une contrepartie) :
  - *Lame de Braise* (combo et onde de choc) : Danse des Cendres, Fendeur de Montagnes, Contre-Lame ;
  - *Lance d'Astre* (estocs et lancer boomerang) : Lance du Zénith, Garde Immobile, Lance de Charge ;
  - *Arc du Crépuscule* (tir chargé et « Tir parfait », volée) : Œil du Faucon, Pluie d'Automne, Arc du Zéphyr ;
  - *Hache du Ressac* (hache lancée qui revient, Fracas au sol ou rappel de la hache) : Brise-Récif, Marée Montante, Hache Ricochet.

  Le **Marteau de la Forge** modifie l'arme pendant l'aventure.
- **5 esprits** (Ignis, Glacies, Fulgur, Zéphyra, Umbra) et leurs **bienfaits** sur cinq emplacements (Attaque,
  Attaque puissante, Sort, Ruée, Passif), en quatre raretés, plus des **Alliances** entre deux esprits.
  Effets : Brûlure, Gel et Éclat, Éclair en chaîne, Rafale (impacts contre les murs et les autres ennemis,
  Déséquilibre sur les ennemis lourds), Fatalité (marque renforcée par vos coups, qui explose aussi à la mort de la cible).
  Un emplacement porte deux bienfaits : le second agit à moitié de sa valeur.
- **5 cercles, 2 régions par cercle**, chacune avec ses ennemis, leurs versions d'élite et un champion :

  | Cercle | Région                     | Gardien    | Sa marque                                                                          |
  |--------|----------------------------|------------|------------------------------------------------------------------------------------|
  | 1      | Les Catacombes Oubliées    | Morthra    | ses crânes partent en anneaux, puis reviennent tous à elle                         |
  | 1      | Les Jardins Putrides       | Gorgoth    | des boules de ronces qui rebondissent ; sa charge l'assomme s'il finit dans un mur |
  | 2      | La Fournaise Ardente       | Vulkar     | la pluie de météores et le sol qui éclate en couronnes                             |
  | 2      | Les Mines Hurlantes        | Gromm      | il vous chasse sous terre et lance des trains de wagonnets                         |
  | 3      | Les Abysses Englouties     | Nérëa      | marées et courants qui vous entraînent                                             |
  | 3      | Le Bourbier Pestilentiel   | Malvoisin  | il couvre le sol de flaques, puis les fait exploser                                |
  | 4      | Les Cimes de Givre         | Hrimgar    | des stalactites qui restent plantées, puis se brisent                              |
  | 4      | Les Bois d'Ombrelune       | Lunelle    | l'éclipse : seuls les cercles de lune protègent                                    |
  | 5      | La Citadelle Céleste       | Aethon     | rayons qui tournent et lignes qui se croisent sur vous                             |
  | 5      | Le Néant Murmurant         | Nyxar      | son regard, dont seuls les piliers abritent                                        |

  Chaque gardien a deux phases et ses propres attaques ; le wiki du jeu dit comment esquiver chacune. Ils visent
  là où vous allez, choisissent leurs attaques selon la distance et résistent un peu aux effets élémentaires.
- **Salles** : les portes affichent leur récompense (bienfait et esprit, Cœur de Titan, or, cendres, Forge,
  Fruit d'Éther, marchand) ; certaines mènent à une Épreuve, une salle d'élite ou l'Autel du Pacte. Elles restent
  scellées tant que la récompense de la salle n'est pas ramassée. Pièges à pointes et urnes destructibles.
- Les attaques au corps à corps détruisent les projectiles ennemis, sauf ceux cerclés de rouge.
- **Progression permanente** : les cendres s'échangent contre des améliorations à l'Autel des Cendres, qui propose
  aussi de tout réinitialiser. **Succès**, **Codex** (bienfaits et améliorations déjà choisis) et **Historique** des
  aventures sont gardés même après une réinitialisation.
- **Paramètres** : volumes, tremblement de l'écran, effets réduits, éclairage dynamique, mode daltonien, compteur de dégâts par seconde,
  touches. Sauvegarde et réglages restent dans le navigateur.
- **Graphismes** en pixel art. Le héros, les créatures et la plupart des armes viennent du pack
  [16x16 DungeonTileset II](https://0x72.itch.io/dungeontileset-ii) de 0x72 (licence CC0, voir
  `src/assets/0x72/LICENCE.txt`), recolorisés par région ; les dix gardiens, le décor de chaque région, les objets et
  les icônes sont dessinés dans le code. Les salles sont éclairées par les torches, le feu et la magie. Sons et musique
  générés dans le code.

## Technique

TypeScript + Vite, rendu Canvas 2D, audio WebAudio.

```bash
npm run check      # tout ce qu'il faut vérifier avant d'envoyer : types, tests, build
npm test           # tests (tests/run.ts), dont la génération du wiki
npm run dps        # tableau des dégâts par seconde de chaque arme et style
```

La même vérification tourne sur GitHub à chaque envoi (`.github/workflows/check.yml`).

- **Équilibrage** : tout nombre réglable est dans `src/balance.ts` (ceux d'un bienfait dans `src/boons.ts`, ceux d'une
  malédiction dans `src/curses.ts`). Le code et les textes du jeu les lisent de là.
- **Boucle de jeu** : la simulation avance par pas fixes de 1/120 s, quelle que soit la fréquence de l'écran ; l'affichage
  place les objets en mouvement entre deux pas. Si une erreur survient, le jeu s'arrête sur un écran qui propose de
  revenir au titre.
- **Sauvegarde** : elle porte un numéro de version (`SAVE_VERSION` dans `src/data.ts`) ; une sauvegarde plus ancienne
  passe par les étapes de `MIGRATIONS` au chargement.
- **Rendu** : les formes lisses (zones de danger, coups, étincelles) sont dessinées dans des calques en basse résolution
  alignés sur le monde, puis agrandies sans lissage : elles ont les mêmes pixels que les sprites. L'éclairage est une image
  de lumière, elle aussi en basse résolution, multipliée à la salle ; les zones de danger et les ennemis y sont toujours
  éclairés. Le décor d'une salle est peint une fois, à l'entrée, à partir de sa graine, sans toucher au hasard du jeu.
- **Performances** : les halos lumineux sont des textures précalculées, la résolution interne est plafonnée à 1,5× la
  densité de pixels de l'écran, et elle baisse par paliers si le jeu ralentit pendant deux secondes. F3 affiche les FPS.
- **Référencement** : balises de description, d'aperçu de partage et données structurées dans `index.html` ; icônes,
  image de partage, `robots.txt`, `sitemap.xml` et manifeste dans `public/`. L'adresse du site y est écrite en entier :
  à changer partout si le jeu déménage.

| Fichier                 | Rôle                                                          |
|-------------------------|---------------------------------------------------------------|
| `src/main.ts`           | Démarrage, boucle d'affichage, écran d'erreur                 |
| `src/game.ts`           | État du jeu, déroulement d'une aventure, salles, récompenses, collisions |
| `src/combat.ts`         | Dégâts infligés aux ennemis et effets des éléments            |
| `src/survivor.ts`       | Mode Survie                                                   |
| `src/render.ts`         | Dessin du monde (salles, entités, effets)                     |
| `src/hud.ts`            | Interface en jeu (vie, emplacements, bannières)               |
| `src/player.ts`         | Joueur, armes, ruée, sort                                     |
| `src/enemies/`          | Ennemis : `base.ts` (classe commune), un fichier par région   |
| `src/boss/`             | Gardiens : `base.ts` (classe commune), un fichier par gardien |
| `src/balance.ts`        | Chiffres d'équilibrage                                        |
| `src/boons.ts`          | Esprits et bienfaits                                          |
| `src/curses.ts`         | Malédictions                                                  |
| `src/styles.ts`         | Styles d'armes                                                |
| `src/data.ts`           | Armes, forge, régions, améliorations permanentes, sauvegarde  |
| `src/room.ts`           | Génération et rendu des salles                                |
| `src/ui.ts`             | Menus HTML (titre, choix, boutique, pause, entraînement, fin) |
| `src/wiki.ts`           | Wiki du jeu, généré à partir des données                      |
| `src/art.ts`            | Aides de dessin : nuances d'une couleur, halos                |
| `src/pixel.ts`          | Boîte à outils du pixel art : grilles, volumes, bruit, recoloration |
| `src/zones.ts`          | Zones de danger : formes, qui est touché, ombre des piliers   |
| `src/layers.ts`         | Calques en basse résolution et éclairage des salles           |
| `src/decor.ts`          | Décor de chaque région : sols, murs, piliers, portes, accessoires |
| `src/guardian-art.ts`   | Dessin des dix gardiens                                       |
| `src/object-art.ts`     | Dessin des objets : projectiles, orbes, marchand, fontaine, autel |
| `src/icons.ts`          | Icônes en pixels, à la place des symboles du texte            |
| `src/sprites.ts`        | Personnages, armes et assemblage des salles                   |
| `src/sprite-atlas.ts`   | Coordonnées des sprites dans l'atlas 0x72 (généré)            |
| `src/audio.ts`          | Effets sonores et musique procéduraux                         |
| `src/fx.ts`             | Particules, textes flottants, éclairs, ondes                  |

Dans la console du navigateur, l'objet `game` est exposé pour le débogage.
