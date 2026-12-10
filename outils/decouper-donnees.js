/* Découpage, fait une fois, de site/fichiers/donnees.js en fichiers lisibles dans contenu/ :
     node outils/decouper-donnees.js site/fichiers/donnees.js contenu
   - contenu/structure.json : arborescence (cats), ordre pédagogique (order), PDF, programmes,
     ordre des fiches dans le fichier (fiches_ordre), date de construction (built) ;
   - contenu/fiches/<thème>/<fiche>.html : le cours (HTML) ; <fiche>.json : ses métadonnées ;
   - contenu/*.jsonl : cartes, phrases à trous, à vérifier, écarts, QCM, sujets, questions ouvertes, cas
     (un élément par ligne, dans l'ordre du fichier d'origine).
   Puis outils/construire-donnees.js refait donnees.js ; le résultat doit être identique à l'octet près. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { RACINE, ordonner, DERIVES, COLLECTIONS, derives } = require('./contenu-commun.js');

const [, , source, dest] = process.argv;
if (!source || !dest) { console.error('usage : node outils/decouper-donnees.js <donnees.js> <dossier contenu>'); process.exit(1); }
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(source, 'utf8'), ctx);
const D = ctx.window.DEMS;
if (JSON.stringify(Object.keys(D)) !== JSON.stringify(RACINE)) throw new Error('clés racine inattendues : ' + Object.keys(D));

fs.mkdirSync(path.join(dest, 'fiches'), { recursive: true });
const ids = Object.keys(D.fiches);
for (const id of ids) {
  const f = D.fiches[id], cles = Object.keys(f);
  const d = derives(f.html);
  for (const k of ['text', 'words', 'heads']) if (JSON.stringify(d[k]) !== JSON.stringify(f[k])) throw new Error(k + ' non reproductible pour ' + id);
  const cartes = D.cards.filter(c => c.f === id).map(c => c.id);
  if (JSON.stringify(cartes) !== JSON.stringify(f.cards)) throw new Error('cards non reproductible pour ' + id);
  const meta = {}; for (const k of cles) if (k !== 'html' && !DERIVES.includes(k)) meta[k] = f[k];
  if (JSON.stringify(Object.keys(ordonner(meta, f))) !== JSON.stringify(cles)) throw new Error('ordre des clés non reproductible pour ' + id + ' : ' + cles);
  const dir = path.join(dest, 'fiches', f.theme); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.html'), f.html);
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(meta, null, 1) + '\n');
}
fs.writeFileSync(path.join(dest, 'structure.json'), JSON.stringify({
  built: D.built, cats: D.cats, order: D.order, fiches_ordre: ids, pdf: D.pdf, programmes: D.programmes
}, null, 1) + '\n');
for (const [k, fichier] of Object.entries(COLLECTIONS)) {
  fs.writeFileSync(path.join(dest, fichier), D[k].map(x => JSON.stringify(x)).join('\n') + '\n');
}
console.log(ids.length + ' fiches ; ' + Object.keys(COLLECTIONS).map(k => k + ' ' + D[k].length).join(', '));
