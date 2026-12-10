#!/usr/bin/env bash
# Applique un ou plusieurs fichiers de décisions de vérification, reconstruit donnees.js, change la version,
# committe et pousse :   bash outils/appliquer-lots.sh <lot> [<lot>…]      (fichiers travail/decisions-<lot>.json)
# S'arrête au premier contrôle en échec (rien n'est écrit pour ce lot).
set -euo pipefail
cd "$(dirname "$0")/.."
resume=()
for lot in "$@"; do
  f="travail/decisions-$lot.json"
  [ -f "$f" ] || { echo "absent : $f"; exit 1; }
  node outils/appliquer-corrections.js "$f" >/dev/null
  r=$(node outils/appliquer-corrections.js "$f" --appliquer | head -1)
  echo "$r"; resume+=("$r")
done
node outils/construire-donnees.js contenu site/fichiers/donnees.js >/dev/null
v="v2-$(date +%Y%m%d%H%M)"
python -I outils/version.py site "$v" >/dev/null 2>&1 || python3 -I outils/version.py site "$v" >/dev/null
git add contenu site
git -c user.name="Frejustedev" commit -q -m "Vérification médicale : $(IFS=' ; '; echo "${resume[*]}")

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1
timeout 150 git push -q origin refonte 2>&1 | tail -1 || true
echo "distant : $(git ls-remote origin refs/heads/refonte | cut -c1-12) ; version $v"
