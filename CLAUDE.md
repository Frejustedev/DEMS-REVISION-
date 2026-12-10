# Révision DEMS de médecine nucléaire (https://examen.nucleatlas.org)

Plateforme de révision du DEMS (diplôme d'études médicales spécialisées) de médecine nucléaire, créée par le Dr Fréjuste Agboton (admis au DEMS en décembre 2026) et laissée aux promotions suivantes.
Contenu : ses cours et résumés (fiches, PDF), la banque des questions d'examens passés, QCM, questions ouvertes, sujets rédactionnels, cas cliniques, programme intensif, sections par thème.

## Décisions de Fréjuste (à respecter)
- 10/12/2026 : adresse finale **examen.nucleatlas.org** ; site public, sans mot de passe d'accès ; dépôt GitHub public ; les pages manuscrites scannées sont retirées du site ; « vraie authentification » à venir (comptes avec options par profil) ; rendre le site beau ; vérifier que tout le contenu est juste (« pas de mensonge »), sans le résumer ; présenter les cours en tirets, avec des plans de chapitres harmonisés sur les plans des corrigés.
- 17/11/2026 : « laisse le dépôt en public ».
- Ancienne adresse dems.nucleatlas.org : gardée pendant la transition ; la page `site/transfert.html` permet à examen.nucleatlas.org de reprendre la progression enregistrée par l'ancienne adresse.

## Règles
- Ne jamais écrire de mot de passe, clé SSH ou jeton dans ce dépôt, un script ou un message de commit.
- Écrire en français, vouvoyer, développer les sigles à leur première apparition.
- Contenu médical : aucune modification sans source nommée (recommandation, société savante, année) ; chaque correction est notée dans le journal des corrections. Sans source : signaler « à vérifier », ne rien inventer.
- Les corrigés de la banque viennent des vrais documents d'examen : ne pas les réécrire. Ne jamais rédiger de corrigé là où la banque n'en a pas. Les plans types rapprochés automatiquement gardent l'étiquette « à vérifier ».
- Les identifiants ne changent jamais (fiches `cdt-01`, cartes, phrases à trous `…-z12`, QCM, créneaux `s01`…, questions `Q0001`…) : la progression des utilisateurs y est accrochée.

## Structure
- `site/` : racine web. `index.html`, `sw.js` (hors ligne), `manifest.webmanifest`, `transfert.html`, `fichiers/`.
  - `fichiers/app.js` : l'application (JavaScript sans framework).
  - `fichiers/donnees.js` : fiches, cartes, phrases à trous, QCM, questions ouvertes, sujets, cas (`window.DEMS`).
  - `fichiers/monprogramme.js` : programme intensif de 9 jours (`window.MONPROG`) ; dates calculées à partir du premier jour choisi par l'utilisateur.
  - `fichiers/sections.js` : sections par thème (`window.MONSEC`).
  - `fichiers/banque.js` : 1 158 questions d'examens (`window.BANQUE`), générée (voir plus bas).
  - `fichiers/pdf/` : cours et fiches en PDF.
- `outils/` : `version.py` (nouvelle version), `generer_banque.py`, `rapprocher_plans.py`.
- `deploy/` : ancienne installation nginx, obsolète (le site est servi par Caddy sur le VPS ; déploiement par le script `deployer-dems.sh` du dossier de migration).

## Faire une modification
1. Modifier les fichiers de `site/`.
2. `node --check site/fichiers/app.js` (et les autres `.js` modifiés).
3. Essai local : `python3 -m http.server 8765 --directory site`, puis http://127.0.0.1:8765.
4. **Nouvelle version, obligatoire après toute modification de `site/fichiers/`** : `python3 -I outils/version.py site v2-AAAAMMJJx`. Ce script change `VERSION` dans `sw.js` et ajoute `?v=<version>` aux adresses des `.js` et `.css` (dans `index.html` et `CORE_FILES`), pour que ni Cloudflare ni les navigateurs ne resservent un ancien fichier. Un nouveau `.js` ou `.css` s'ajoute à `CORE_FILES` et à `index.html`.
5. La date officielle du prochain DEMS se règle chaque année dans `EXAM_OFFICIEL` en tête de `app.js` (vide = inconnue : l'utilisateur la règle dans « Planning »).

## Régénérer la banque de questions
Source : dépôt Frejustedev/quizz-nucleatlas (`src/data/questions.json`).
```
python3 -I outils/generer_banque.py CHEMIN/quizz-nucleatlas/src/data/questions.json site/fichiers/banque.js
python3 -I outils/rapprocher_plans.py site/fichiers/donnees.js site/fichiers/banque.js
```
Niveaux : D = DEMS, P = pré-DEMS (affichés par défaut), C = contrôle pré-thèse, R = résidanat, A = autres.

## Vérifications avant de livrer
- Aucune erreur dans la console sur `#/`, `#/fiche/cdt-01`, `#/monprogramme`, `#/sections`, `#/banque`, `#/mescours`, `#/donnees`.
- Tous les liens de fiches, thèmes et PDF du programme et des sections existent.
- Une case « Fait » reste cochée après rechargement.
