/* Construction des données du site à partir de contenu/ :
     node outils/construire-donnees.js contenu site/fichiers/donnees.js [--controler]
   Deux fichiers, pour que le site s'affiche vite même sur un téléphone avec une connexion lente :
   - donnees.js (window.DEMS) : chargé au démarrage ; structure, fiches (HTML), cartes, points à vérifier,
     lexique, encouragements, nombre d'exercices (n) et nombre d'exercices par fiche (nx) ;
   - exercices.js (window.DEMS_EX), à côté : phrases à trous, QCM, sujets, questions ouvertes, cas cliniques,
     chargés par le site juste après le premier affichage (et gardés hors ligne par le service worker).
   Chaque fichier est écrit sous la forme window.X=JSON.parse("…") : analysé plus vite qu'un littéral d'objet.
   À lancer après toute modification d'un fichier de contenu/, puis outils/version.py.
   Les champs words, heads et cards de chaque fiche sont recalculés (contenu-commun.js) ; le texte brut
   des fiches n'est plus livré (le site le tire du HTML pour la recherche).
   --controler : ne rien écrire, seulement dire si le résultat diffère des fichiers existants. */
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
  fiches[id] = ordonner(meta, { html, words: d.words, heads: d.heads, cards: C.cards.filter(c => c.f === id).map(c => c.id) });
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
// Facultatifs : lexique des abréviations (une ligne par sigle) et phrases d'encouragement (objet par moment).
const lexique = fs.existsSync(path.join(source, 'lexique.jsonl')) ? lignes('lexique.jsonl') : [];
lexique.forEach(x => { if (!x.sigle || !x.sens) erreurs.push('lexique : ligne incomplète ' + JSON.stringify(x).slice(0, 80)); (x.f || []).forEach(fid => { if (!fiches[fid]) erreurs.push('lexique ' + x.sigle + ' : fiche inconnue ' + fid); }); });
const encouragements = fs.existsSync(path.join(source, 'encouragements.json')) ? JSON.parse(fs.readFileSync(path.join(source, 'encouragements.json'), 'utf8')) : {};
if (erreurs.length) { console.error(erreurs.slice(0, 50).join('\n')); console.error(erreurs.length + ' erreur(s)'); process.exit(1); }

const D = { built: S.built, cats: S.cats, fiches, order: S.order, pdf: S.pdf, programmes: S.programmes };
Object.assign(D, C);
const EXO = ['clozes', 'qcm', 'sujets', 'ouvertes', 'cas'];
const R = {}; for (const k of RACINE) if (!EXO.includes(k)) R[k] = D[k];
R.lexique = lexique; R.encouragements = encouragements;
R.n = {}; for (const k of EXO) R.n[k] = D[k].length;
// par fiche : [QCM, questions ouvertes, premier sujet rédactionnel], pour afficher ses liens avant l'arrivée des exercices
R.nx = {};
for (const id of Object.keys(fiches)) {
  const q = D.qcm.filter(x => x.f === id).length, o = D.ouvertes.filter(x => x.f === id).length, s = D.sujets.find(x => x.f === id);
  if (q || o || s) R.nx[id] = [q, o, s ? s.id : ''];
}
const X = {}; for (const k of EXO) X[k] = D[k];
const enJs = (nom, o) => 'window.' + nom + '=JSON.parse(' + JSON.stringify(JSON.stringify(o)) + ');';
const sortie = enJs('DEMS', R), sortieEx = enJs('DEMS_EX', X), destEx = path.join(path.dirname(dest), 'exercices.js');
if (option === '--controler') {
  const lire = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  const pareil = [[dest, sortie], [destEx, sortieEx]].every(([f, s]) => { const a = lire(f); return a === s || a === s + '\n'; });
  console.log(pareil ? 'identique aux fichiers existants' : 'DIFFÉRENT des fichiers existants');
  process.exit(pareil ? 0 : 2);
}
fs.writeFileSync(dest, sortie + '\n');
fs.writeFileSync(destEx, sortieEx + '\n');
console.log('donnees.js construit : ' + Object.keys(fiches).length + ' fiches, ' + Object.entries(C).filter(([k]) => !EXO.includes(k)).map(([k, v]) => k + ' ' + v.length).join(', ') + ', lexique ' + lexique.length + ' ; ' + Math.round(sortie.length / 1024) + ' Kio');
console.log('exercices.js construit : ' + EXO.map(k => k + ' ' + D[k].length).join(', ') + ' ; ' + Math.round(sortieEx.length / 1024) + ' Kio');
