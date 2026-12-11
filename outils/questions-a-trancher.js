/* Liste des points laissés « à vérifier » par la relecture, à trancher par le Dr Agboton :
     node outils/questions-a-trancher.js > contenu/QUESTIONS-A-TRANCHER.md
   Sources : contenu/a-verifier.jsonl et contenu/ecarts.jsonl (etat « a-verifier »), et contenu/points-en-suspens.jsonl
   (passages d'une fiche mis en doute sans être tranchés ; affichés sur le site en tête de la fiche). */
'use strict';
const fs = require('fs');
const L = f => fs.readFileSync('contenu/' + f, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const S = JSON.parse(fs.readFileSync('contenu/structure.json', 'utf8'));
const theme = {}; S.cats.forEach(c => c.themes.forEach(t => t.groups.forEach(g => g.fiches.forEach(f => { theme[f] = t.name; }))));
const items = [];
for (const [f, genre] of [['a-verifier.jsonl', 'point à vérifier'], ['ecarts.jsonl', 'lecture déduite']])
  L(f).filter(x => x.etat === 'a-verifier').forEach(x => items.push({ fiche: x.f, id: x.id, genre, q: x.resolution || x.txt }));
L('points-en-suspens.jsonl').forEach(x => items.push({ fiche: x.f, id: x.id, genre: 'autre point', q: x.t + (x.r ? ' [' + x.r + ']' : '') }));
const parTheme = {};
items.forEach(x => { const t = theme[x.fiche] || 'Autres'; (parTheme[t] = parTheme[t] || []).push(x); });
let out = '# Points à trancher par le Dr Fréjuste Agboton\n\n' +
  'La relecture (IA, sources nommées exigées) n\'a pas pu trancher ces ' + items.length + ' points avec certitude. Pour chacun : décidez la valeur juste et sa source ; la correction se fait ensuite avec `outils/appliquer-corrections.js` (verdict « corrige » ou « confirme »). Pour un « autre point », supprimez aussi sa ligne dans `contenu/points-en-suspens.jsonl` : l\'avertissement disparaît alors de la fiche.\n\n';
for (const t of Object.keys(parTheme).sort()) {
  out += '## ' + t + ' (' + parTheme[t].length + ')\n';
  parTheme[t].sort((a, b) => a.id < b.id ? -1 : 1).forEach(x => { out += '- **' + x.id + '** (' + x.genre + ') : ' + String(x.q).replace(/\s+/g, ' ').trim() + '\n'; });
  out += '\n';
}
process.stdout.write(out);
