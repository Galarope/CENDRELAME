# Cendrelame — Fuir les Profondeurs

Un roguelike d'action en vue du dessus. Traversez cinq cercles infernaux,
recevez les bienfaits d'esprits élémentaires et affrontez leurs gardiens.

## Lancer le jeu

```bash
npm install
npm run dev        # serveur de développement : http://localhost:5173
npm run build      # version de production dans dist/
npm run preview    # sert dist/ sur http://localhost:4173
```

## Commandes

| Action          | Clavier / Souris        | Manette     |
|-----------------|-------------------------|-------------|
| Se déplacer     | ZQSD / WASD / Flèches   | Stick gauche|
| Viser           | Souris                  | Stick droit |
| Attaque         | Clic gauche / J         | X / RT      |
| Attaque puissante | Clic droit / K        | Y           |
| Sort (orbe)     | E / L                   | RB / LB     |
| Ruée            | Espace / Maj            | A / LT      |
| Interagir       | F / Entrée              | B           |
| Arsenal / Pause | Tab / Échap / P         | Start       |
| Couper le son   | M                       |             |
| Afficher les FPS | F3                     |             |

Les touches de déplacement utilisent la position physique : ZQSD sur AZERTY et WASD sur QWERTY.

## Contenu

- **3 armes** : Lame de Braise (combo + onde de choc), Lance d'Astre (estocs + lancer boomerang),
  Arc du Crépuscule (tir chargé avec « Tir parfait » + volée).
- **5 esprits, 30 bienfaits** répartis sur 5 emplacements (Attaque, Attaque puissante, Sort, Ruée, Passif), en 4 raretés.
  Effets : Brûlure, Gel/Éclat, Éclair en chaîne, Rafale (impact contre les murs et les autres ennemis, Déséquilibre sur
  les ennemis lourds), Fatalité (marque renforcée par vos coups, explosion de zone, déclenchée aussi à la mort de la cible).
  **Chaque emplacement cumule 2 bienfaits** (ex. Attaque feu + foudre) : le premier agit à 100 %, le second à **50 %**.
  Une fois un emplacement plein, plus aucun bienfait n'y est proposé : seulement des améliorations, ou des bienfaits pour d'autres emplacements.
- **Arsenal** (Tab ou Échap) : arme, bienfaits par emplacement avec infobulles au survol, forge et statistiques.
- **5 biomes** : 6 salles de combat chacun, une antichambre (fontaine + marchand), puis un boss à deux phases.
- **Des ennemis propres à chaque biome**, avec leurs versions élites en armure :
  - *Catacombes* : Spectre, Archer d'Os, Nécromancien (invoque des Squelettes), Colosse d'Os ;
  - *Fournaise* : Bélier Infernal, Braise Vive, Salamandre (lave en cloche), Golem de Magma (se scinde en Magmalets) ;
  - *Abysses* : Crapaud Vénéneux (bond + flaque de poison), Méduse Abyssale (anneau de bulles), Crabe Cuirassé (armure, pinces),
    Sirène (chant ondulant, plonge et refait surface) ;
  - *Cimes de Givre* : Loup de Givre (tourne autour, puis bondit), Feu Follet Glacé (éclat qui se fragmente en éventail),
    Sentinelle de Cristal (rayons de glace), Yéti (boules de neige, frappe au sol qui laisse du givre) ;
  - *Citadelle* : Chevalier Céleste (bouclier frontal, à contourner), Séraphin, Éclat Plongeur, Prisme Sacré.
- **5 boss aux schémas distincts** (dégâts des boss +15 %) :
  - *Morthra* : fauchages en cône, téléportation dans le dos, âmes à tête chercheuse, tombes qui vous suivent ;
  - *Vulkar* : bonds écrasants, pluie de météores, vagues de lave à trou, souffle de feu, failles au sol ;
  - *Nérëa* : marée à trou qui traverse la salle, tourbillon qui aspire, tentacules, bulles qui éclatent, plongeon sous vos pieds ;
  - *Hrimgar* : pluie de stalactites, souffle de givre en balayage, prison de glace, pics en étoile, avalanche ;
  - *Aethon* : lames suspendues, rayons rotatifs, jugement en damier, charge éclair, spirales de halo.

  Les boss visent là où vous allez, choisissent leurs attaques selon la distance (projectiles et bonds si vous restez loin,
  attaques de mêlée au contact) et lâchent une salve rapide si vous gardez vos distances. Ils résistent à **10 %** des
  dégâts élémentaires (effets et bonus des bienfaits).
- Les attaques au corps à corps et la lance **détruisent les projectiles ennemis**, sauf ceux cerclés de rouge (renforcés,
  un sur deux) et ceux tirés depuis moins de 0,35 s.
- **Récompenses visibles sur les portes**, avec le nom de l'esprit : bienfait, Cœur de Titan, trésor, cendres, Marteau de la Forge
  (modifications d'arme), Fruit d'Éther (amélioration de bienfait), marchand. Les portes restent scellées tant que la
  récompense de la salle n'a pas été ramassée.
- **Progression permanente** : les cendres récoltées s'échangent contre des améliorations à l'Autel des Cendres
  (sauvegarde locale dans le navigateur).
- Pièges à pointes, urnes destructibles, sons et musique générés procéduralement, support manette.
- **Mode Entraînement** (écran titre) : choisissez un des 5 gardiens, l'arme, la forge, les bienfaits (2 par emplacement,
  le 2e à 50 %), leur rareté et leur niveau, avec ou sans les améliorations de l'Autel, et éventuellement un départ
  directement en phase 2. **Aucune récompense** : ni cendres, ni or, et les statistiques de la sauvegarde ne changent pas.
  La pause propose « Recommencer » ; la configuration est mémorisée.
- Graphismes en pixel art avec le pack [16x16 DungeonTileset II](https://0x72.itch.io/dungeontileset-ii)
  de 0x72 (licence CC0, voir `src/assets/0x72/LICENCE.txt`), recolorisés par biome.
- L'Autel des Cendres propose de **réinitialiser la progression**.
- **Succès** (18) : un par gardien vaincu, un par amélioration de l'Autel au maximum, un pour l'Autel complet,
  un par arme avec laquelle on finit le jeu, un pour l'avoir fini avec toutes, et un pour le Codex complet.
  Une notification s'affiche au déblocage. Le mode Entraînement n'en débloque aucun.
- **Codex** : tous les bienfaits et améliorations de la Forge, éclairés une fois choisis en aventure, grisés sinon.
  Succès et Codex sont conservés même si l'on réinitialise l'Autel.
- **Paramètres** (écran titre et menu pause) : volume de la musique, volume des effets sonores et son activé/coupé,
  enregistrés dans le navigateur. Au clavier ou à la manette, gauche/droite règle le curseur sélectionné.

## Technique

TypeScript + Vite, rendu Canvas 2D, audio WebAudio. Les graphismes viennent de l'atlas `src/assets/0x72/atlas.png` ;
les sons sont synthétisés dans le code.

**Performances** : les halos lumineux sont des textures précalculées (pas de `shadowBlur`, coûteux pour le GPU),
la résolution interne est plafonnée à 1,5× la densité de pixels de l'écran, et si le jeu tourne sous ~48 images/s
pendant deux secondes, la résolution baisse automatiquement par paliers (jusqu'à 50 %). F3 affiche les FPS.

| Fichier             | Rôle                                                          |
|---------------------|---------------------------------------------------------------|
| `src/game.ts`       | Boucle de jeu, salles, collisions, dégâts, récompenses, rendu |
| `src/player.ts`     | Joueur, armes, ruée, sort                                     |
| `src/enemies.ts`    | Ennemis et leur IA                                            |
| `src/boss.ts`       | Les cinq boss et leurs attaques                               |
| `src/art.ts`        | Aides de dessin : contours encrés, ombrage, halos             |
| `src/sprites.ts`    | Rendu pixel art : personnages, salles, pièges, objets          |
| `src/sprite-atlas.ts` | Coordonnées des sprites dans l'atlas 0x72 (généré)        |
| `src/boons.ts`      | Esprits et bienfaits                                          |
| `src/room.ts`       | Génération et rendu des salles                                |
| `src/data.ts`       | Armes, forge, biomes, améliorations permanentes, sauvegarde   |
| `src/ui.ts`         | Menus HTML (titre, choix, boutique, pause, entraînement, fin) |
| `src/audio.ts`      | Effets sonores et musique procéduraux                         |
| `src/fx.ts`         | Particules, textes flottants, éclairs, ondes                  |

Dans la console du navigateur, l'objet `game` est exposé pour le débogage.
