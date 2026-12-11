#!/usr/bin/env bash
# Valide et committe des fiches remises en forme :   bash outils/forme-valider.sh <lot> <fiche> [<fiche>…]
# Pour chaque fiche : garde-fou des faits (travail/faits-<fiche>.json relevé AVANT la remise en forme) ;
# puis reconstruction de donnees.js, nouvelle version, commit et poussée. Une fiche en échec est remise
# à son état du dernier commit (git checkout) et signalée ; les autres sont gardées.
set -uo pipefail
cd "$(dirname "$0")/.."
lot="$1"; shift; ok=(); ko=()
for f in "$@"; do
  h=$(ls contenu/fiches/*/"$f".html 2>/dev/null | head -1)
  if [ -n "$h" ] && [ -f "travail/faits-$f.json" ] && node outils/faits-reference.js compare "travail/faits-$f.json" "$h" --corrections contenu/corrections.jsonl >/dev/null 2>&1; then ok+=("$f")
  else ko+=("$f"); [ -n "$h" ] && git checkout -q -- "$h"; fi
done
# Construction à partir du dernier commit + les seules fiches validées (le travail en cours des autres lots reste hors du commit).
tmp=$(mktemp -d); git archive HEAD contenu | tar -x -C "$tmp"; files=()
for f in "${ok[@]}"; do h=$(ls contenu/fiches/*/"$f".html | head -1); cp "$h" "$tmp/$h"; files+=("$h"); done
node outils/construire-donnees.js "$tmp/contenu" site/fichiers/donnees.js >/dev/null || { echo "construction en échec"; rm -rf "$tmp"; exit 1; }
rm -rf "$tmp"
v="v2-$(date +%Y%m%d%H%M)"; python -I outils/version.py site "$v" >/dev/null
git add site "${files[@]}"
git -c user.name="Frejustedev" commit -q -m "Mise en forme (plan type, tirets), lot $lot : ${ok[*]:-aucune}${ko[*]:+ ; écartées : ${ko[*]}}

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git log --oneline -1 | cut -c1-110
timeout 150 git push -q origin refonte 2>&1 | tail -1 || true
echo "validées : ${#ok[@]} ; écartées : ${ko[*]:-aucune}"
