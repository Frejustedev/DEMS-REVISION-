/* Construction de site/fichiers/donnees.js à partir de contenu/ :
     node outils/construire-donnees.js contenu site/fichiers/donnees.js [--controler]
   À lancer après toute modification d'un fichier de contenu/, puis outils/version.py.
   Les champs text, words, heads et cards de chaque fiche sont recalculés (contenu-commun.js).
   --controler : ne rien écrire, seulement dire si le résultat diffère du fichier existant. */
'use strict';
const fs = require('fs'), path = require('path');
const { RACINE, ordonner, COLLECTIONS, derives } = require('./contenu-commun.js');

const [, , source, dest, option] = process.argv;
if (!source || !dest) { console.error('usage : node outils/construire-donnees.js <dossier contenu> <donnees.js> [--controler]'); process.exit(1); }
const S = JSON.parse(fs.readFileSync(path.join(source, 'structure.json'), 'utf8'));
const lignes = f => fs.readFileSync(path.join(source, f), 'utf8').split('\n').filter(l => l.trim()).map((l, i) => {
  try { return JSON.parse(l); } catch (e) { throw new Error(f + ', ligne ' + (i + 1) + ' : ' + e.message); }
});
const C = {}; for (const [k, f] of Object.entries(COLLECTIONS)) C[k] = lignes(f);

// Contrôles d'intégrité : identifiants uniques, fiches citées existantes.
const fiches = {}, erreurs = [];
for (const id of S.fiches_ordre) {
  const theme = fs.readdirSync(path.join(source, 'fiches')).find(t => fs.existsSync(path.join(source, 'fiches', t, id + '.json')));
  if (!theme) { erreurs.push('fiche absente : ' + id); continue; }
  const meta = JSON.parse(fs.readFileSync(path.join(source, 'fiches', theme, id + '.json'), 'utf8'));
  const html = fs.readFileSync(path.join(source, 'fiches', theme, id + '.html'), 'utf8');
  const d = derives(html);
  fiches[id] = ordonner(meta, { html, text: d.text, words: d.words, heads: d.heads, cards: C.cards.filter(c => c.f === id).map(c => c.id) });
}
for (const [k, liste] of Object.entries(C)) {
  const vus = new Set();
  for (const x of liste) {
    if (vus.has(x.id)) erreurs.push(k + ' : identifiant en double ' + x.id); vus.add(x.id);
    if (x.f && !fiches[x.f]) erreurs.push(k + ' ' + x.id + ' : fiche inconnue ' + x.f);
    (x.fids || []).forEach(fid => { if (!fiches[fid]) erreurs.push(k + ' ' + x.id + ' : fiche inconnue ' + fid); });
  }
}
S.order.forEach(id => { if (!fiches[id]) erreurs.push('order : fiche inconnue ' + id); });
if (erreurs.length) { console.error(erreurs.slice(0, 50).join('\n')); console.error(erreurs.length + ' erreur(s)'); process.exit(1); }

const D = { built: S.built, cats: S.cats, fiches, order: S.order, pdf: S.pdf, programmes: S.programmes };
Object.assign(D, C);
const R = {}; for (const k of RACINE) R[k] = D[k];
const sortie = 'window.DEMS=' + JSON.stringify(R) + ';';
if (option === '--controler') {
  const actuel = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8') : '';
  const pareil = actuel === sortie || actuel === sortie + '\n';
  console.log(pareil ? 'identique au fichier existant' : 'DIFFÉRENT du fichier existant');
  process.exit(pareil ? 0 : 2);
}
fs.writeFileSync(dest, sortie + '\n');
console.log('donnees.js construit : ' + Object.keys(fiches).length + ' fiches, ' + Object.entries(C).map(([k, v]) => k + ' ' + v.length).join(', ') + ' ; ' + Math.round(sortie.length / 1024) + ' Kio');
