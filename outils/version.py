"""Nouvelle version du site : à lancer à chaque modification d'un fichier de site/fichiers/.

    python3 -I outils/version.py site v2-20261210a

- remplace VERSION en tête de site/sw.js (les navigateurs installent alors la nouvelle version
  hors ligne au chargement suivant) ;
- ajoute « ?v=<version> » aux adresses des fichiers .js et .css, dans site/index.html et dans
  CORE_FILES de site/sw.js : chaque version a ses propres adresses, si bien que ni le cache de
  Cloudflare ni celui du navigateur ne peuvent resservir un ancien fichier sous une nouvelle version.
"""
import pathlib
import re
import sys


def main():
    if len(sys.argv) != 3 or not re.fullmatch(r"[A-Za-z0-9._-]{3,40}", sys.argv[2]):
        sys.exit("usage : python3 -I outils/version.py <dossier site> <version, ex. v2-20261210a>")
    site, version = pathlib.Path(sys.argv[1]), sys.argv[2]
    motif = re.compile(r'(fichiers/[A-Za-z0-9_./-]+\.(?:js|css))(?:\?v=[A-Za-z0-9._-]*)?(?=")')

    sw = site / "sw.js"
    t = sw.read_text(encoding="utf-8")
    t, n = re.subn(r"var VERSION = '[^']*';", "var VERSION = '%s';" % version, t, count=1)
    if n != 1:
        sys.exit("VERSION introuvable dans sw.js")
    t, n_sw = motif.subn(lambda m: m.group(1) + "?v=" + version, t)
    sw.write_text(t, encoding="utf-8", newline="\n")

    ix = site / "index.html"
    t = ix.read_text(encoding="utf-8")
    t, n_ix = motif.subn(lambda m: m.group(1) + "?v=" + version, t)
    ix.write_text(t, encoding="utf-8", newline="\n")
    print("version %s : %d adresses dans sw.js, %d dans index.html" % (version, n_sw, n_ix))


if __name__ == "__main__":
    main()
