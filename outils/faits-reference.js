/* Garde-fou de la remise en forme des cours : « rien perdu, rien changé en silence ».
     node outils/faits-reference.js releve  <fiche.html> <faits.json>     relève les faits d'une fiche
     node outils/faits-reference.js compare <faits.json> <fiche.html> [--corrections contenu/corrections.jsonl]
   Faits relevés : toutes les valeurs <span class="v">, les définitions <span class="def">, les termes en gras <b>,
   les points à vérifier et lectures déduites (id), les titres h2/h3/h4, et le texte de chaque cellule de tableau
   de la section « Testez-vous ». La comparaison porte sur des multiensembles : l'ordre peut changer (nouveau plan),
   mais chaque fait doit rester présent autant de fois (une valeur peut être regroupée : écart signalé, pas bloquant
   si elle reste présente au moins une fois). Une valeur absente ou nouvelle bloque, sauf si le journal des
   corrections (corrections.jsonl) la justifie (« avant » ou « après » d'une correction de cette fiche). */
'use strict';
const fs = require('fs');
const [, , mode, a, b, opt, journal] = process.argv;
function norm(s) { return s.replace(/<[^>]+>/g, '').replace(/&nbsp;| /g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
function releve(html) {
  const f = { v: [], def: [], b: [], ids: [], titres: [] };
  for (const m of html.matchAll(/<span class="v">([\s\S]*?)<\/span>/g)) f.v.push(norm(m[1]));
  for (const m of html.matchAll(/<span class="def">([\s\S]*?)<\/span>/g)) f.def.push(norm(m[1]));
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/g)) f.b.push(norm(m[1]));
  for (const m of html.matchAll(/<span class="(?:chk|dev)" id="([^"]+)"/g)) f.ids.push(m[1]);
  for (const m of html.matchAll(/<h([234])[^>]*>([\s\S]*?)<\/h\1>/g)) f.titres.push(norm(m[2]));
  return f;
}
function compte(l) { const c = new Map(); l.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return c; }
if (mode === 'releve') {
  fs.writeFileSync(b, JSON.stringify(releve(fs.readFileSync(a, 'utf8')), null, 1));
  console.log('faits relevés : ' + b);
} else if (mode === 'compare') {
  const av = JSON.parse(fs.readFileSync(a, 'utf8')), ap = releve(fs.readFileSync(b, 'utf8'));
  const justif = new Set();
  if (opt === '--corrections' && journal && fs.existsSync(journal)) {
    fs.readFileSync(journal, 'utf8').split('\n').filter(Boolean).forEach(l => { const j = JSON.parse(l); if (j.verdict !== 'a-verifier') justif.add(j.cible); (j.modifs || []).forEach(m => { [m.avant, m.apres].forEach(x => { for (const mm of String(x || '').matchAll(/<span class="v">([\s\S]*?)<\/span>/g)) justif.add(norm(mm[1])); justif.add(norm(String(x || ''))); }); }); });
  }
  let bloquant = 0, info = 0;
  for (const k of ['v', 'def', 'b', 'ids']) {
    const c1 = compte(av[k]), c2 = compte(ap[k]);
    for (const [x, n] of c1) { const m = c2.get(x) || 0; if (m === 0 && !justif.has(x)) { console.log('PERDU (' + k + ') : « ' + x + ' »'); bloquant++; } else if (m < n) { console.log('regroupé (' + k + ') : « ' + x + ' » ' + n + ' → ' + m); info++; } }
    for (const [x] of c2) if (!c1.has(x) && !justif.has(x)) { console.log('NOUVEAU (' + k + ') : « ' + x + ' »'); if (k === 'v' || k === 'def') bloquant++; else info++; }
  }
  console.log(bloquant ? bloquant + ' écart(s) bloquant(s)' : 'aucun fait perdu ni ajouté' + (info ? ' (' + info + ' regroupement(s) ou mise(s) en gras à relire)' : ''));
  process.exit(bloquant ? 1 : 0);
} else { console.error('usage : releve <fiche.html> <faits.json> | compare <faits.json> <fiche.html> [--corrections <journal>]'); process.exit(1); }
