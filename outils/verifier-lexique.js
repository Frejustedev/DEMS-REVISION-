/* Contrôle du lexique des abréviations (contenu/lexique.jsonl) contre le texte des fiches :
     node outils/verifier-lexique.js contenu [--ecrire]
   Pour chaque sigle dont « src » est une fiche : le sigle doit figurer dans cette fiche, et les mots
   significatifs de son sens (au moins 70 %) doivent apparaître à moins de 220 caractères d'une de ses
   occurrences. Les sigles « src: usage » (sens non écrit dans les fiches) sont listés à part, à relire
   à la main, comme les sigles à plusieurs sens (« ; »), que ce contrôle mot à mot ne sait pas juger.
   Les fiches de « f » doivent exister et contenir le sigle.
   --ecrire : réécrit contenu/lexique.jsonl sans les sigles en échec (la liste des retirés est affichée). */
'use strict';
const fs = require('fs'), path = require('path');
const { derives } = require('./contenu-commun.js');
const dossier = process.argv[2] || 'contenu', ecrire = process.argv.includes('--ecrire');
const fichierLex = path.join(dossier, 'lexique.jsonl');
const lex = fs.readFileSync(fichierLex, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
const textes = {};
for (const theme of fs.readdirSync(path.join(dossier, 'fiches'))) {
  for (const f of fs.readdirSync(path.join(dossier, 'fiches', theme))) {
    if (f.endsWith('.html')) textes[f.slice(0, -5)] = derives(fs.readFileSync(path.join(dossier, 'fiches', theme, f), 'utf8')).text;
  }
}
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');
const VIDES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'et', 'en', 'par', 'pour', 'sur', 'un', 'une', 'of', 'the', 'and', 'in', 'to', 'with']);
const motsSens = s => norm(s).split(/[^a-z0-9]+/).filter(m => m.length > 2 && !VIDES.has(m));
function occurrences(texte, sigle) {
  const o = [], re = new RegExp('(^|[^A-Za-z0-9À-ÿ-])' + sigle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z0-9À-ÿ-])', 'g');
  let m; while ((m = re.exec(texte))) o.push(m.index + m[1].length);
  return o;
}
const echecs = [], usage = [], bons = [], multiples = [];
for (const x of lex) {
  const pb = [];
  for (const f of x.f || []) if (!textes[f]) pb.push('fiche inconnue ' + f); else if (!occurrences(textes[f], x.sigle).length) pb.push('absent de ' + f);
  if (x.src === 'usage') { usage.push(x); if (pb.length) echecs.push([x, pb]); continue; }
  if (x.sens.indexOf(';') >= 0) { multiples.push(x); if (pb.length) echecs.push([x, pb]); continue; }
  const t = textes[x.src];
  if (!t) { echecs.push([x, pb.concat('fiche source inconnue ' + x.src)]); continue; }
  const occ = occurrences(t, x.sigle);
  if (!occ.length) { echecs.push([x, pb.concat('sigle absent de la fiche source')]); continue; }
  // chaque sens (plusieurs sens séparés par « ; ») doit être retrouvé près d'une occurrence
  const sens = x.sens.split(/\s*;\s*/).map(s => s.replace(/\([^)]*\)/g, ' '));
  const nt = norm(t);
  const trouve = sens.every(s => {
    const mots = motsSens(s); if (!mots.length) return true;
    return occ.some(i => { const fen = nt.slice(Math.max(0, i - 220), i + 220 + x.sigle.length); return mots.filter(m => fen.includes(m)).length / mots.length >= 0.7; });
  });
  if (!trouve) pb.push('sens non retrouvé près du sigle dans ' + x.src);
  if (pb.length) echecs.push([x, pb]); else bons.push(x);
}
console.log('sigles : ' + lex.length + ' ; conformes : ' + bons.length + ' ; « usage » : ' + usage.length + ' ; à plusieurs sens : ' + multiples.length + ' ; en échec : ' + echecs.length);
for (const x of multiples) console.log('PLUSIEURS ' + x.sigle + ' : ' + x.sens);
for (const [x, pb] of echecs) console.log('ÉCHEC ' + x.sigle + ' (' + x.sens + ') : ' + pb.join(' ; '));
for (const x of usage) console.log('USAGE ' + x.sigle + ' : ' + x.sens + (x.en ? ' [' + x.en + ']' : ''));
if (ecrire) {
  const retirer = new Set(echecs.map(([x]) => x.sigle));
  fs.writeFileSync(fichierLex, lex.filter(x => !retirer.has(x.sigle)).map(x => JSON.stringify(x)).join('\n') + '\n');
  console.log('réécrit sans ' + retirer.size + ' sigle(s)');
}
process.exit(echecs.length ? 2 : 0);
