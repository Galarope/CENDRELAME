# Cendrelame

Roguelike d'action en TypeScript + Vite. Textes du jeu en français.

## Règles

- **Chiffres d'équilibrage** : tout nombre réglable (dégâts, PV, durées, chances, prix…) va dans `src/balance.ts` (ou, pour un bienfait, dans sa définition dans `src/boons.ts` ; pour une malédiction, dans `src/curses.ts`). Le code du jeu et les descriptions le lisent de là ; pas de nombre en dur dans une description.
- **Wiki** : le wiki du jeu (`src/wiki.ts`) est généré à partir de ces données. Toute nouvelle mécanique, ou tout changement de règle, doit y être décrit dans la même modification. Un simple changement de valeur dans `balance.ts` n'y demande rien.
- **Vérifier** : `npx tsc --noEmit -p .`, `npm test` (tests dans `tests/run.ts`, dont un qui vérifie que le wiki se génère sans trou), puis `npm run build`.
