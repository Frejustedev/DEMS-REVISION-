/* Règles communes au découpage et à la construction du contenu (contenu/ ⇄ site/fichiers/donnees.js). */
'use strict';

// Ordre des clés à la racine de window.DEMS et dans chaque fiche (celui du fichier d'origine du 20/10/2026).
const RACINE = ['built', 'cats', 'fiches', 'order', 'cards', 'clozes', 'chks', 'devs', 'qcm', 'sujets', 'pdf', 'programmes', 'ouvertes', 'cas', 'susp'];
// Les clés de tête, puis le HTML et les champs calculés, puis les autres clés (pdf, scan…) dans l'ordre du .json de la fiche.
const TETE = ['np', 'title', 'th', 'sub', 'theme', 'cat', 'group', 'src', 'pages'];
const MILIEU = ['html', 'text', 'cards', 'words', 'heads'];
function ordonner(meta, calcule) {
  const o = {};
  for (const k of TETE) if (k in meta) o[k] = meta[k];
  for (const k of MILIEU) if (k in calcule) o[k] = calcule[k];
  for (const k of Object.keys(meta)) if (!(k in o)) o[k] = meta[k];
  return o;
}
// Champs calculés à partir du HTML (jamais écrits à la main).
const DERIVES = ['text', 'words', 'heads', 'cards'];
// Collections : nom dans window.DEMS → fichier JSONL dans contenu/ (un élément par ligne, dans l'ordre).
const COLLECTIONS = {
  cards: 'cartes.jsonl', clozes: 'phrases-a-trous.jsonl', chks: 'a-verifier.jsonl', devs: 'ecarts.jsonl',
  qcm: 'qcm.jsonl', sujets: 'sujets.jsonl', ouvertes: 'ouvertes.jsonl', cas: 'cas.jsonl',
  // Points d'une fiche laissés non tranchés par la relecture (hors chks et devs) : supprimer la ligne quand le point est tranché.
  susp: 'points-en-suspens.jsonl'
};
// Titres de niveau 2 qui ne font pas partie du plan d'une fiche.
const HORS_PLAN = ['À retenir', 'Testez-vous', 'Plan type de réponse'];

function entites(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function texte(html) { return entites(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function derives(html) {
  const text = texte(html);
  return {
    text,
    words: text.split(' ').filter(Boolean).length,
    heads: [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map(m => texte(m[1])).filter(h => !HORS_PLAN.includes(h))
  };
}
module.exports = { RACINE, TETE, MILIEU, ordonner, DERIVES, COLLECTIONS, derives };
