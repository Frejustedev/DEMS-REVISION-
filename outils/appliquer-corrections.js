/* Applique un fichier de décisions de vérification au contenu :
     node outils/appliquer-corrections.js <decisions.json> [--appliquer]
   Sans --appliquer : contrôle tout et affiche ce qui serait fait, sans rien écrire.
   Format (un objet par thème) :
   { "theme": "pth", "verificateur": "…", "decisions": [
       { "cible": "pth-01-chk1" | "pth-01-dev2" | "pth-01" (autre erreur dans la fiche),
         "verdict": "corrige" | "confirme" | "a-verifier",
         "resume": "phrase qui dit ce qui est juste", "source": "référence nommée (auteur ou société savante, titre, année)",
         "valeur": "nouvelle valeur (lecture déduite corrigée seulement)",
         "modifs": [ { "fichier": "contenu/fiches/pth/pth-01.html", "avant": "…", "apres": "…" },
                     { "collection": "phrases-a-trous", "id": "pth-01-z12", "champ": "v", "avant": "…", "apres": "…" } ] } ] }
   Règles : chaque « avant » doit se trouver une seule fois dans sa cible ; un verdict « corrige » exige une source ;
   « confirme » d'une lecture déduite retire son soulignement ; « confirme » d'un point à vérifier retire la note ;
   « corrige » d'une lecture déduite remplace la valeur (champ « valeur ») ; « a-verifier » ne change rien au cours.
   Chaque décision est notée dans contenu/corrections.jsonl et sur l'élément (etat, resolution, source, date). */
'use strict';
const fs = require('fs'), path = require('path');
const [, , fichier, option] = process.argv;
if (!fichier) { console.error('usage : node outils/appliquer-corrections.js <decisions.json> [--appliquer]'); process.exit(1); }
const APPL = option === '--appliquer', C = 'contenu', AUJ = new Date().toISOString().slice(0, 10);
const D = JSON.parse(fs.readFileSync(fichier, 'utf8'));
const COLL = { cartes: 'cartes.jsonl', 'phrases-a-trous': 'phrases-a-trous.jsonl', qcm: 'qcm.jsonl', ouvertes: 'ouvertes.jsonl', sujets: 'sujets.jsonl', cas: 'cas.jsonl', 'a-verifier': 'a-verifier.jsonl', ecarts: 'ecarts.jsonl' };
const jl = {}; const lireJ = c => (jl[c] = jl[c] || fs.readFileSync(path.join(C, COLL[c]), 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l)));
const html = {}; const lireH = f => (html[f] = html[f] !== undefined ? html[f] : fs.readFileSync(f, 'utf8'));
const ficheDe = id => { const t = fs.readdirSync(path.join(C, 'fiches')).find(t => fs.existsSync(path.join(C, 'fiches', t, id + '.html'))); return t ? path.join(C, 'fiches', t, id + '.html').replace(/\\/g, '/') : null; };
const erreurs = [], journal = []; let nmod = 0;
function remplacer(texte, avant, apres, ou) {
  const n = texte.split(avant).length - 1;
  if (n !== 1) { erreurs.push(ou + ' : « ' + avant.slice(0, 90) + ' » trouvé ' + n + ' fois (il faut exactement 1)'); return texte; }
  nmod++; return texte.replace(avant, () => apres);
}
function modifier(m, cible) {
  if (m.fichier) {
    const f = m.fichier.replace(/\\/g, '/');
    if (!/^contenu\/fiches\/[a-z0-9-]+\/[a-z0-9-]+\.html$/.test(f) || !fs.existsSync(f)) return erreurs.push(cible + ' : fichier invalide ' + m.fichier);
    html[f] = remplacer(lireH(f), m.avant, m.apres, cible + ' (' + f + ')');
  } else if (m.collection && COLL[m.collection]) {
    const it = lireJ(m.collection).find(x => x.id === m.id);
    if (!it) return erreurs.push(cible + ' : ' + m.collection + ' ' + m.id + ' introuvable');
    const chemin = String(m.champ).split('.');
    let o = it; for (let i = 0; i < chemin.length - 1; i++) o = o == null ? o : o[chemin[i]];
    const k = chemin[chemin.length - 1];
    if (o == null || typeof o[k] !== 'string') return erreurs.push(cible + ' : champ ' + m.champ + ' absent dans ' + m.id);
    o[k] = remplacer(o[k], m.avant, m.apres, cible + ' (' + m.collection + ' ' + m.id + '.' + m.champ + ')');
  } else erreurs.push(cible + ' : modification sans cible');
}
for (const d of D.decisions || []) {
  const m = /^(.*)-(chk|dev)\d+$/.exec(d.cible);
  if (!['corrige', 'confirme', 'a-verifier'].includes(d.verdict)) { erreurs.push(d.cible + ' : verdict invalide ' + d.verdict); continue; }
  if (d.verdict === 'corrige' && !(d.source && d.source.trim().length > 8)) { erreurs.push(d.cible + ' : correction sans source'); continue; }
  const mods = (d.modifs || []).slice();
  if (m) {
    const [, fid, genre] = m, f = ficheDe(fid);
    if (!f) { erreurs.push(d.cible + ' : fiche ' + fid + ' introuvable'); continue; }
    const coll = genre === 'chk' ? 'a-verifier' : 'ecarts', it = lireJ(coll).find(x => x.id === d.cible);
    if (!it) { erreurs.push(d.cible + ' : élément introuvable'); continue; }
    mods.forEach(x => modifier(x, d.cible));
    const h = lireH(f), re = genre === 'chk'
      ? new RegExp(' ?<span class="chk" id="' + d.cible + '">[\\s\\S]*?</span>')
      : new RegExp('<span class="dev" id="' + d.cible + '"[^>]*>([\\s\\S]*?)</span>');
    if (d.verdict !== 'a-verifier') {
      if (!re.test(h)) { if (!mods.some(x => x.fichier)) erreurs.push(d.cible + ' : balise introuvable dans ' + f); }
      else if (genre === 'chk') html[f] = h.replace(re, '');
      else html[f] = h.replace(re, (s, v) => d.verdict === 'corrige' ? (d.valeur !== undefined ? d.valeur : (erreurs.push(d.cible + ' : « valeur » manquante'), v)) : v);
    }
    Object.assign(it, { etat: d.verdict, resolution: d.resume || '', source: d.source || '', date: AUJ });
  } else {
    if (!ficheDe(d.cible)) { erreurs.push(d.cible + ' : cible inconnue'); continue; }
    mods.forEach(x => modifier(x, d.cible));
  }
  journal.push({ date: AUJ, theme: D.theme, verificateur: D.verificateur || '', cible: d.cible, verdict: d.verdict, resume: d.resume || '', source: d.source || '', modifs: d.modifs || [] });
}
const n = v => (D.decisions || []).filter(d => d.verdict === v).length;
console.log(D.theme + ' : ' + (D.decisions || []).length + ' décisions (' + n('corrige') + ' corrigées, ' + n('confirme') + ' confirmées, ' + n('a-verifier') + ' laissées à vérifier), ' + nmod + ' remplacements');
if (erreurs.length) { console.error(erreurs.join('\n')); console.error(erreurs.length + ' erreur(s) : rien n\'est écrit.'); process.exit(1); }
if (!APPL) { console.log('Contrôle réussi. Rien n\'est écrit (ajouter --appliquer).'); process.exit(0); }
for (const [f, t] of Object.entries(html)) fs.writeFileSync(f, t);
for (const [c, l] of Object.entries(jl)) fs.writeFileSync(path.join(C, COLL[c]), l.map(x => JSON.stringify(x)).join('\n') + '\n');
fs.appendFileSync(path.join(C, 'corrections.jsonl'), journal.map(x => JSON.stringify(x)).join('\n') + '\n');
console.log('Appliqué ; journal : contenu/corrections.jsonl. Ensuite : construire-donnees.js puis version.py.');
