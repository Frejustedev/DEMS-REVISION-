# Révision DEMS de médecine nucléaire (https://examen.nucleatlas.org)

Plateforme de révision du DEMS (diplôme d'études médicales spécialisées) de médecine nucléaire, créée par le Dr Fréjuste Agboton (admis au DEMS en décembre 2026) et laissée aux promotions suivantes.
Contenu : ses cours et résumés (fiches, PDF), la banque des questions d'examens passés, QCM, questions ouvertes, sujets rédactionnels, cas cliniques, programme intensif, sections par thème.

## Décisions de Fréjuste (à respecter)
- 10/12/2026 : adresse finale **examen.nucleatlas.org** ; site public, sans mot de passe d'accès ; dépôt GitHub public ; les pages manuscrites scannées sont retirées du site ; « vraie authentification » à venir (comptes avec options par profil) ; rendre le site beau ; vérifier que tout le contenu est juste (« pas de mensonge »), sans le résumer ; présenter les cours en tirets, avec des plans de chapitres harmonisés sur les plans des corrigés.
- 17/11/2026 : « laisse le dépôt en public ».
- Anciennes adresses (dems.nucleatlas.org, revision-dems.frejusteagboton.info) : supprimées le 11/12/2026 ; seule examen.nucleatlas.org sert le site.

## Règles
- Ne jamais écrire de mot de passe, clé SSH ou jeton dans ce dépôt, un script ou un message de commit.
- Écrire en français, vouvoyer, développer les sigles à leur première apparition.
- Contenu médical : aucune modification sans source nommée (recommandation, société savante, année) ; chaque correction est notée dans le journal des corrections. Sans source : signaler « à vérifier », ne rien inventer.
- Les corrigés de la banque viennent des vrais documents d'examen : ne pas les réécrire. Ne jamais rédiger de corrigé là où la banque n'en a pas. Les plans types rapprochés automatiquement gardent l'étiquette « à vérifier ».
- Les identifiants ne changent jamais (fiches `cdt-01`, cartes, phrases à trous `…-z12`, QCM, créneaux `s01`…, questions `Q0001`…) : la progression des utilisateurs y est accrochée.

## Structure
- `contenu/` : **la source du contenu, à modifier ici** (jamais dans `site/fichiers/donnees.js`, qui est reconstruit) :
  - `fiches/<thème>/<fiche>.html` (le cours) et `<fiche>.json` (titre, thème, PDF…) ;
  - `cartes.jsonl`, `phrases-a-trous.jsonl`, `a-verifier.jsonl` (points douteux, avec `etat`, `resolution`, `source` une fois tranchés), `ecarts.jsonl` (lectures déduites), `qcm.jsonl`, `ouvertes.jsonl`, `sujets.jsonl`, `cas.jsonl` : un élément par ligne ;
  - `structure.json` : arborescence des thèmes, ordre des fiches, PDF, programmes ;
  - `corrections.jsonl` : journal de toutes les corrections médicales (cible, avant, après, raison, source, date).
  - Après modification : `node outils/construire-donnees.js contenu site/fichiers/donnees.js`, puis `outils/version.py`.
- `serveur/` : comptes en ligne (PocketBase : `Dockerfile`, `pb_migrations/` avec le schéma et les règles d'accès). Servi sur le VPS par le service `comptes` du projet `app-dems`, derrière `/api/` ; l'interface d'administration `/_/` n'est jamais publiée (tunnel SSH).
- `site/` : racine web. `index.html`, `sw.js` (hors ligne), `manifest.webmanifest`, `fichiers/`.
  - `fichiers/app.js` : l'application (JavaScript sans framework).
  - `fichiers/donnees.js` (`window.DEMS`, chargé au démarrage) : structure, fiches (HTML), cartes, points à vérifier, lexique, encouragements, nombre d'exercices (`n`, `nx`) ; `fichiers/exercices.js` (`window.DEMS_EX`, chargé juste après le premier affichage) : phrases à trous, QCM, questions ouvertes, sujets, cas. Les deux sont produits par `construire-donnees.js` ; les pages d'exercices attendent leur arrivée (`EXO_ATTENTE` dans app.js).
  - `fichiers/monprogramme.js` : modèle de programme intensif de 9 jours (`window.MONPROG`), simple point de départ. Chaque profil a son propre programme dans `mem.mprog` (généré à partir de ses thèmes, copié du modèle ou construit à la main, puis modifiable : jours, créneaux, fiches, questions). Les identifiants `s01…` du modèle sont gardés (cases cochées dans `mem.mp`) ; les nouveaux créneaux prennent `u` + 8 caractères. Dates calculées à partir du premier jour choisi (`mem.mpStart`).
  - Les programmes ciblés de `structure.json` (`programmes`) sont des modèles : ils n'entrent dans le planning d'un profil qu'à la date qu'il choisit (`mem.progDebut`).
  - Ordre d'apprentissage (`order` de `structure.json`) : celui des catégories de cours (« À apprendre une seule fois », puis les bases physiques, puis les spécialités), chaque complément (`add-…`) placé juste après le thème qu'il complète.
  - `fichiers/sections.js` : sections par thème (`window.MONSEC`).
  - `fichiers/banque.js` : 1 158 questions d'examens (`window.BANQUE`), générée (voir plus bas).
  - `fichiers/pdf/` : cours et fiches en PDF.
- `outils/` : `version.py` (nouvelle version), `construire-donnees.js` et `decouper-donnees.js` (contenu ⇄ donnees.js), `paquet-verification.js` et `appliquer-corrections.js` (vérification médicale par thème : décisions contrôlées, appliquées et journalisées), `appliquer-lots.sh`, `questions-a-trancher.js` (régénère `contenu/QUESTIONS-A-TRANCHER.md`), `faits-reference.js` et `forme-valider.sh` (mise en forme sans perte de fait), `generer_banque.py`, `rapprocher_plans.py`.
- `deploy/` : ancienne installation nginx, obsolète (le site est servi par Caddy sur le VPS ; déploiement par le script `deployer-dems.sh` du dossier de migration).

## Vérifier un thème (corrections médicales)
1. `node outils/paquet-verification.js <thème> travail/paquet-<thème>.json` (dossier de travail du relecteur).
2. Le relecteur écrit `travail/decisions-<thème>.json` (format en tête de `outils/appliquer-corrections.js`) : chaque point « à vérifier » et chaque lecture déduite reçoit « corrige », « confirme » ou « a-verifier », avec une source nommée.
3. `node outils/appliquer-corrections.js travail/decisions-<thème>.json` (contrôle à blanc), puis avec `--appliquer`.
4. Reconstruire `donnees.js`, nouvelle version, essai local, publication.
5. Un doute sur un passage d'une fiche (hors valeurs à vérifier et lectures déduites) qui reste « a-verifier » s'inscrit aussi dans `contenu/points-en-suspens.jsonl` (`id`, `f`, `date`, `t`) : le site l'affiche en tête de la fiche et dans l'onglet « Autres points » de « À vérifier ». Une fois le point tranché (correction ou confirmation journalisée), supprimez sa ligne.

## Remettre en forme une fiche (plan type, tirets)
Fait pour les 171 fiches le 11/12/2026. Pour une fiche nouvelle ou réécrite :
1. `node outils/faits-reference.js releve contenu/fiches/<thème>/<fiche>.html travail/faits-<fiche>.json` (relevé des faits AVANT toute retouche).
2. Ranger le contenu sous l'un des plans de `contenu/PLANS-TYPES.md` (examen, pathologie, physique) ; garder son plan propre pour une fiche de synthèse ou un tableau. « À retenir » reste en tête, « Testez-vous » en fin. Paragraphes en tirets, une idée par tiret, jamais de phrase coupée. Recopier à l'identique les `span.v`, `span.def`, `b`, `sup`, `span.chk`, `span.dev`. Rien ne s'ajoute, rien ne se résume.
3. `bash outils/forme-valider.sh <lot> <fiche>…` : compare aux faits relevés (une fiche qui perd ou gagne un fait est remise à son état du dernier commit), reconstruit `donnees.js`, nouvelle version, commit et poussée.

## Faire une modification
1. Modifier les fichiers de `site/`.
2. `node --check site/fichiers/app.js` (et les autres `.js` modifiés).
3. Essai local : `python3 -m http.server 8765 --directory site`, puis http://127.0.0.1:8765.
4. **Nouvelle version, obligatoire après toute modification de `site/fichiers/`** : `python3 -I outils/version.py site v2-AAAAMMJJx`. Ce script change `VERSION` dans `sw.js` et ajoute `?v=<version>` aux adresses des `.js` et `.css` (dans `index.html` et `CORE_FILES`), pour que ni Cloudflare ni les navigateurs ne resservent un ancien fichier. Un nouveau `.js` ou `.css` s'ajoute à `CORE_FILES` et à `index.html`.
5. La date officielle du prochain DEMS se règle chaque année dans `EXAM_OFFICIEL` en tête de `app.js` (vide = inconnue : l'utilisateur la règle dans « Planning »).

## Tenir le site (responsables, signalements, réglages)
- Comptes : PocketBase (`serveur/`), service `comptes` du projet `app-dems`. Collections : `progressions`, `responsables`, `reglages` (ligne unique `reglagesgeneral` : date officielle de l'examen, annonce), `signalements` (erreurs signalées depuis les fiches, les QCM et les questions d'examen, avec ou sans compte ; 30 par heure et par connexion, limitation de débit intégrée posée par la migration).
- Espace responsable (`#/responsable`, visible des seuls responsables) : traiter les signalements (statut, réponse lue par l'auteur), fixer la date de l'examen, publier une annonce, nommer ou retirer un responsable (par l'identifiant de compte affiché dans « Réglages »).
- Premier responsable, ou secours : sur le VPS, `sudo /srv/infra/scripts/dems/nommer-responsable.sh <adresse du compte>` (route `/api/dems/responsable`, protégée par la clé du fichier `pb_data/cle-responsable` du volume des comptes ; jamais publiée par Caddy).
- Un signalement fondé se corrige dans `contenu/` avec sa source (méthode de « Vérifier un thème »), puis on le marque « Corrigé » avec une réponse.
- Lexique : `contenu/lexique.jsonl` (un sigle par ligne : `sigle`, `sens`, `en` facultatif, `src` = fiche où le sens est écrit, `f` = fiches où il apparaît). Encouragements : `contenu/encouragements.json` (phrases originales par moment ; `{n}` = nombre de jours).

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
