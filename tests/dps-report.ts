// `npm run dps`: theoretical DPS table of every weapon × forge upgrade × style (see src/dps.ts).
import { FORGE, WEAPONS } from '../src/data';
import { GUARDIAN, NO_BOONS, TYPICAL_BOONS, dpsTable, vsBase, type DpsBoost } from '../src/dps';

const f0 = (x: number) => String(Math.round(x)).padStart(4);
const forgeName = (id: string | null) => (id ? FORGE.find((f) => f.id === id)!.name : '—');

function print(title: string, boost: DpsBoost) {
  const rows = dpsTable(GUARDIAN, boost);
  console.log(`\n=== ${title} (cible : rayon ${GUARDIAN.radius} px à ${GUARDIAN.distance} px) ===`);
  console.log('Arme / Forge / Style'.padEnd(58) + ' Attq Spéc Rota Ruée  ×base');
  let last = '';
  for (const r of rows) {
    const head = `${WEAPONS[r.weapon].name} / ${forgeName(r.forge)}`;
    if (head !== last) { console.log(''); last = head; }
    const ratio = vsBase(r, rows);
    const flags = [r.specialChains ? 'spéciale en boucle' : '', r.parallel ? 'spéciale en parallèle' : '', r.perfectWindow !== undefined ? `fenêtre parfaite ${r.perfectWindow.toFixed(2)} s` : ''].filter(Boolean).join(', ');
    console.log(`${`${head} / ${r.style.name}`.padEnd(58)} ${f0(r.attack)} ${f0(r.special)} ${f0(r.best)} ${r.dashLoop ? f0(r.dashLoop) : '   –'}  ${ratio.toFixed(2)}${ratio > 1.25 || ratio < 0.85 ? ' !' : '  '} ${flags}`);
  }
}

print('Sans bienfait', NO_BOONS);
print(`Avec bienfaits communs (Attaque ×${TYPICAL_BOONS.atk}, Attaque puissante ×${TYPICAL_BOONS.spc})`, TYPICAL_BOONS);
console.log('\nAttq : Attaque seule · Spéc : Attaque puissante dès qu’elle est prête · Rota : meilleur enchaînement des deux (l’épée attaque pendant que sa lame tourne) · Ruée : Ruée + Frappe éclair en boucle.');
