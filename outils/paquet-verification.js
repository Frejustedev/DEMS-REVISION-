/* Dossier de travail pour vérifier un thème :
     node outils/paquet-verification.js <thème> <sortie.json> [fiche1,fiche2,…]   (sous-ensemble de fiches d'un gros thème)
   Rassemble, pour les fiches du thème : chemin du cours HTML, points « à vérifier » (chks) et lectures
   déduites (devs) encore ouverts, et les éléments dérivés (cartes, phrases à trous, QCM, questions
   ouvertes, sujets, cas) qui s'y rattachent, avec leurs identifiants. */
'use strict';
const fs = require('fs'), path = require('path');
const [, , theme, sortie, choix] = process.argv;
if (!theme || !sortie) { console.error('usage : node outils/paquet-verification.js <thème> <sortie.json>'); process.exit(1); }
const C = 'contenu';
const lire = f => fs.readFileSync(path.join(C, f), 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
const dir = path.join(C, 'fiches', theme);
if (!fs.existsSync(dir)) { console.error('thème inconnu : ' + theme); process.exit(1); }
const ids = fs.readdirSync(dir).filter(f => f.endsWith('.html')).map(f => f.slice(0, -5)).sort().filter(id => !choix || choix.split(',').includes(id));
const dans = x => ids.includes(x.f) || (x.fids || []).some(f => ids.includes(f));
const ouvert = x => !x.etat || x.etat === 'a-verifier';
const paquet = {
  theme,
  fiches: ids.map(id => ({ id, cours: path.join(C, 'fiches', theme, id + '.html').replace(/\\/g, '/'), titre: JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8')).title })),
  a_verifier: lire('a-verifier.jsonl').filter(x => ids.includes(x.f) && ouvert(x)),
  lectures_deduites: lire('ecarts.jsonl').filter(x => ids.includes(x.f) && ouvert(x)),
  derives: {
    cartes: lire('cartes.jsonl').filter(dans),
    'phrases-a-trous': lire('phrases-a-trous.jsonl').filter(dans),
    qcm: lire('qcm.jsonl').filter(dans),
    ouvertes: lire('ouvertes.jsonl').filter(dans),
    sujets: lire('sujets.jsonl').filter(dans),
    cas: lire('cas.jsonl').filter(dans)
  }
};
fs.writeFileSync(sortie, JSON.stringify(paquet, null, 1));
console.log(theme + ' : ' + ids.length + ' fiche(s), ' + paquet.a_verifier.length + ' à vérifier, ' + paquet.lectures_deduites.length + ' lectures déduites, dérivés : ' +
  Object.entries(paquet.derives).map(([k, v]) => k + ' ' + v.length).join(', '));
