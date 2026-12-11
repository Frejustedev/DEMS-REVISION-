# Lexique des abréviations : rapport

Fichier produit : `contenu/lexique.jsonl` (une ligne JSON par sigle).

## Méthode

1. **Relevé automatique.** Un script lit les 171 fiches (`contenu/fiches/<thème>/<id>.html`) et en extrait le texte sans balises (exposants recollés, paragraphes « Sources : » ignorés). Il retient les mots de 2 à 12 caractères majoritairement en majuscules (chiffres, tirets et barres obliques admis), plus les abréviations à casse mixte (Tg, mIBG, TSHrh, iTEP…). Les composés sont découpés en sigles de base (18F-FDG → FDG, SPECT/CT → SPECT et CT), préfixes isotopiques retirés. Bilan : 1 243 graphies, 1 112 sigles de base distincts.
2. **Recherche des développements.** Pour chaque sigle, le script cherche les formes « développement (SIGLE) », « SIGLE (développement) », « SIGLE : développement », « SIGLE = développement », « développement = SIGLE » et la cellule voisine d’un tableau. Il cherche aussi, sigle par sigle, le développement attendu à moins de 200 caractères du sigle.
3. **Relecture.** Environ 300 sigles, les plus répandus et ceux dont un développement accolé avait été détecté, ont été relus un à un. Pour chaque sigle court, un contexte au moins a été relu dans chaque fiche, afin de repérer les sens multiples. En cas de doute, le sigle est écarté.
4. **Construction et contrôles (scripts).** Le lexique est généré depuis une table de décisions, puis contrôlé :
   - chaque ligne est un JSON valide et `id` = `sigle` ;
   - l’ordre est alphabétique et sans doublon ; `f` compte au plus 6 fiches, et `src` figure dans `f` (sauf « usage ») ;
   - le sigle figure dans chaque fiche de `f` ;
   - le développement est présent à côté du sigle dans la fiche `src` ;
   - aucun développement retenu ne provient d’un passage incertain (`span.dev`, `span.chk`) : PFS, lecture déduite dans add-04, a été pris dans nb-01.
   Les occurrences sont comptées selon la règle du site (`app.js`) : un sigle accolé par un tiret, comme dans 18F-FDG, TEP-FDG ou 99mTc-MAA, ne compte pas comme une occurrence de FDG ou de MAA. Enfin, `outils/verifier-lexique.js`, présent dans le dépôt, a été exécuté en lecture seule, sans `--ecrire` (voir plus bas).

## Conventions

- **Tri.** Ordre alphabétique du sigle, sans tenir compte de la casse (chiffres avant lettres). À égalité, la majuscule passe d’abord : MIBG avant mIBG, HCG avant hCG, CGA avant CgA.
- **`src`.** C’est la fiche où le développement est écrit à côté du sigle, choisie de préférence parmi celles où le sigle apparaît seul. Dans 24 cas, la source a été choisie à la main : CT (add-04), HMDP (traceurs-03), DOPA (tne-05), NET (riv-01), AADC (nb-01), DFG (rein-04), OE (rein-02), HTAP (poumon-01), EP (poumon-01), SUV (tep-02), SUVmax (communs-08), SUVpeak (communs-08), PFS (nb-01), RIV (tne-01), RTE (add-03), ADP (tep-03), RGO (indications-10), CCM (os-02), BDF (gamma-02), FP (traceurs-04), FN (traceurs-10), NB (indications-07), GR (coeur-15), CNE (tne-01).
  - Pour HTAP, EP, ADP, RGO et GR, le développement est dans la même phrase, dans la ligne voisine ou dans le même paragraphe, et non entre parenthèses.
  - Pour SUVmax, SUVpeak (communs-08), HMDP et EDTMP (traceurs-03), le développement est la cellule voisine d’un tableau.
- **`usage`** (54 sigles). Aucun développement à côté du sigle dans les fiches, mais un sens certain et unique.
  - Ce sont surtout des sigles médicaux courants : IRM, ECG, HTA, VG, IDM, AINS, PEC…
  - S’y ajoutent quelques sigles techniques univoques : OSEM, ROI, CQ, SPECT, LEHR, HMPAO, ECD, RECIST, PERCIST, Tg, TSHrh.
- **`f`.** La fiche `src` d’abord, puis les fiches où le sigle apparaît le plus souvent (au plus 6).
- **`en`** (72 sigles). Développement anglais des sigles d’origine anglaise, et équivalent anglais de TEP, TEMP, TDM, IRM et BEHR, comme dans l’exemple de la consigne.
  - Quand il n’existe pas de forme française usuelle, `sens` donne le développement d’origine, suivi d’une explication française éventuelle entre parenthèses : APUD, NIFTP, RECIP, PROMISE, QGS, OSEM, AIT, LNR, LNY, MDR1, RECIST, PERCIST.
- **Sens multiples** (15 sigles) : AG, CT, FDA, FE, FF, FP, HR, IA, IM, LH, LI, NB, NT, RC, SRS.
  - Chaque sens est suivi de son contexte entre parenthèses.
  - Tous les sens ont été relus dans les fiches.
  - Le sens secondaire n’est pas toujours développé à côté du sigle. Exemples : NB pour « nota bene » dans les encadrés « NB ! », AG pour « anesthésie générale », IM pour « intramusculaire ».

## Résultat : 257 sigles retenus

- 203 avec une fiche source, 54 en « usage », 72 avec un développement anglais, 15 à sens multiples.

## Points à connaître

- **Vérificateur `outils/verifier-lexique.js`.** Résultat obtenu : « sigles : 257 ; conformes : 177 ; « usage » : 54 ; en échec : 26 ». Les échecs restants sont attendus ; ils relèvent de quatre cas :
  - **Sens multiples.** Le vérificateur exige que chaque sens soit développé près du sigle dans la seule fiche `src`, ce que la consigne (« donne-les tous ») n’impose pas.
  - **Développement anglais traduit en français dans `sens`.** Exemples : VIP, MET, OAF, VMAT. Le vérificateur ne lit pas le champ `en`.
  - **Développement écrit seulement sur la forme accolée.** Exemples : 18F-FDG, 68Ga-FAPI, 177Lu-DOTATATE, 18F-FES, 18F-FLT. La forme accolée n’est pas une occurrence pour le vérificateur.
  - **Développement écrit avec un autre sigle.** DAVD : la fiche écrit « dysplasie arythmogène du VD » ; le sens donne « ventricule droit » en toutes lettres.
  - Lancer le vérificateur avec `--ecrire` retirerait ces sigles corrects. Il vaut mieux étendre le vérificateur : lecture du champ `en`, prise en compte des formes accolées, sens secondaires acceptés dans une autre fiche.
- **Formes accolées.** Le site ne souligne pas un sigle accolé par un tiret à un isotope ou à un autre sigle (18F-FDG, 99mTc-MAA, TEP-FDG, TEP-TDM, 131I-MIBG…). Ces formes ne reçoivent donc pas d’info-bulle. Les isotopes en exposant (`<sup>18</sup>F-FDG`) ne pourraient pas non plus être reconnus comme un sigle unique.
- **Remarques consignées dans `sens`.**
  - EAP : dans cdt-03, « EAP » reprend une abréviation des notes signalée comme non développée.
  - HR : dans poumon-01, « sd HR » reprend une abréviation des notes rapportée au syndrome hépato-pulmonaire.
  - FP : à distinguer de FP-CIT (ioflupane).
  - FDA : désigne aussi l’agence américaine (« approbation FDA », indications-09).
- **MRP** (médicament radiopharmaceutique) est distinct de **MRP2** et **MRP4** (transporteurs, rappels-01), non retenus faute de développement.
- **Variantes recopiées.** La graphie de la fiche source est reprise quand elle diffère de la graphie usuelle, avec la forme usuelle entre parenthèses. Exemples : 5-HIAA (« acide 5-hydroxy-indol-acétique »), mIBG (« méta-iodo-benzylguanidine »), HCG (« hormone chorionique placentaire »).

## Sigles écartés : 199 examinés un par un

### Ambigus (25)

- **IV** : chiffre romain (titres, stades I–IV) et « intraveineuse » (injection IV) dans les mêmes fiches.
- **RT** : au moins quatre sens : radiothérapie, reliquat thyroïdien (cdt-02), radiotraceur (acquisition-06, rein-04), radiothyroïdite (add-14).
- **PM** : quatre sens : photomultiplicateur, pacemaker (coeur-15), poids moléculaire (cdt-12, cdt-13, prostate-01), post-mictionnel (« NORA PM »).
- **CE** : corps entier, capture électronique, coefficient d’extraction rénal (rein-01, traceurs-04) et « CE (coût élevé) » (inf-02).
- **RP** : réponse partielle, radiopharmaceutique, radioprotection (mn-01).
- **RI** : risque intermédiaire, réponse indéterminée (add-10), rayonnements ionisants (communs-05, mn-01, cdt-01).
- **DD** : décubitus dorsal, diagnostic différentiel, débit de dose (communs-05, mn-01) ; aucun sens développé.
- **EC** : échographie cervicale, extension capsulaire, énergie cinétique, effet Compton, 99mTc-EC, cellules EC (entérochromaffines).
- **CV** : carcinome vésiculaire, « FDR CV » (cardiovasculaire), coefficient de variation (cdt-12, communs-06).
- **FR** : faible risque, fonction rénale, facteur rhumatoïde (« FR IgM », communs-10).
- **HT** : dose équivalente HT (communs-04), hyperthyroïdie (riv-01, cdt-14), 5-HT (sérotonine).
- **TD** : télédiastole (coeur-15), tube digestif (add-22), autres emplois au sens incertain (nb-01, cdt-12).
- **CA** : correction d’atténuation, marqueur « CA 15-3 » non développé, ligne CA-CP.
- **PN** : polynucléaires, pyélonéphrite, jonction P-N (coeur-14) ; aucun développement accolé.
- **FA** : fibrillation atriale et face antérieure (incidence) ; aucun sens développé.
- **OPG** : oblique postérieure gauche et ostéoprotégérine (RANKL/OPG) ; aucun sens développé.
- **RCP** : réunion de concertation pluridisciplinaire et résumé des caractéristiques du produit (communs-01, -02, -03, -06, indications-07, traceurs-08) ; aucun sens développé.
- **SPM** : scintigraphie aux polynucléaires marqués (coeur-13) ; dans tep-03 (« HPM, SPM, ADP »), probablement splénomégalie, non développé : doute.
- **SGI** : sérum glucosé isotonique, mais « la SGI au 99mTc-GR » (dig-02, ped-01) désigne une scintigraphie : ambigu.
- **SCA** : syndrome coronarien aigu (coeur-12) et altérations chromosomiques segmentaires (communs-08) ; aucun sens développé.
- **LM** : lobe moyen (add-07) et « S ou LM » (riv-01, annotation des notes) au sens incertain.
- **PC** : pureté chimique (« CCM : pH, PRC, PC »), « examen PC (pronostique) » (coeur-06), autres emplois issus des notes (ctc-01, dig-01).
- **SA** : petit axe, short axis (coupes cardiaques) et semaines d’aménorrhée (rappels-01, rappels-03).
- **PS** : pyrophosphate stanneux (coeur-15) et pression systolique (« PS × FC », coeur-17).
- **AA** : acides aminés (riv-01, nb-01, pth-01, tne-05) et amylose AA (coeur-09).

### Doute sur le développement (20)

- **HIDA** : ped-01 écrit « acide hydroxy-iminodiacétique » ; l’usage courant est hepatobiliary (ou hepatic) iminodiacetic acid : divergence.
- **HEGP** : « Haute énergie (HEGP) » : développement partiel (general purpose absent).
- **MEGP** : « Moyenne énergie (MEGP) » : développement partiel.
- **CES** : « corps entier (CES) » : la lettre S n’est pas développée.
- **IRTC** : « insuffisance rénale terminale (IRTC) » : la lettre C n’est pas développée.
- **CMI** : « origine ischémique (CMI) » : développement partiel.
- **CMNI** : « non ischémique (CMNI) » : développement partiel.
- **PTI** : « perfusabilité tissulaire (PTI) » : développement partiel (index).
- **UCR** : « cysto-urétrographie mictionnelle / rétrograde « CUM » (UCR) » : correspondance confuse.
- **TLG** : « MTV / TMTV, TLG | Volume métabolique (total) » : TLG non développé.
- **MTV** : « volume métabolique » seulement : développement partiel.
- **TTR** : seulement « transthyrétine, héréditaire = TTR mutée » (coeur-09) : rattachement indirect.
- **ATg** : non développé ; « ATG » désigne aussi les globulines antithymocytes.
- **AcTg** : non développé.
- **HDP** : présenté comme synonyme de HMDP (traceurs-03) sans développement propre.
- **C/M** : rapport cœur/médiastin non écrit à côté du sigle ; emploi aussi en scintigraphie de l’amylose (acquisition-03).
- **µCPT** : microcarcinome papillaire probable, non développé à côté du sigle.
- **SRE** : système réticulo-endothélial, jamais développé dans les fiches ; en oncologie, SRE désigne aussi les événements osseux (skeletal-related events).
- **LE** : « ou LE ? » (acquisition-01, -03, -06, coeur-11, traceurs-10) : question des notes, sens non établi.
- **CCR** : « attendre 4–6 h (CCR) », « fiche CCR » (traceurs-11) : sens non établi.

### Développement introuvable dans les fiches (114)

Aucune fiche ne développe ces sigles. La source « usage » a été réservée aux sigles les plus courants et univoques, ceux-ci ne sont donc pas retenus :

NORA, SDS, FMT, IBZM, COMT, MAO, GLUT, LAT1, NGC, BHE, HTIC, DT2, ESV, TSV, BAV, AOMI, PAS, PAD, ICa, BB, AMS, PSP, VADS, UIV, CUM, V/P, TVP, EFR, BPCO, DOTA, DOTANOC, HEDP, PYP, IRA, ARA, SRAA, NCA, RN, PAL, LLC, SR-TEP, FET, MIP, FWHM, IDRF, PI-RADS, ECOG, VHL, NF1, HER2, IL-6, GEP, CMD, IC, SNC, AVC, ME, BE, HE, LEGP, EPO, TNF, GLP-1, NEM, LT3, ACTH, FT3, LDH, DDR, SOPK, HDJ, FDOPA, TOC, TATE, NOC, miPSMA, PRIMARY, EET, MI, MA, VN, ITK, IRC, GH, AEG, VS, TLT, THS, RCUH, RAo, PNC, PL, PA, DE, CR, BP, MN, IVD, FID, ATP, IVL, qPET, OAD, OAG, OPD, WPW, HYNIC, EDDA, NOTA, IPPA, IHA, FFA, SSTR3, SSTR5.

### Sociétés savantes et organismes non développés (12)

EANM, SNMMI, ESC, ESMO, ATA, ETA, HAS, NCCN, CIPR, SFMN, OMS, NEMA. Aucune fiche ne les développe ; la consigne demande de ne les garder que développés.

### Retirés pour tenir le volume (28)

Ce sont des sigles corrects et développés, mais présents dans une seule fiche, qui les développe déjà sur place. Quelques-uns figurent dans deux fiches au plus et sont de faible portée (SUVmean, LS, SG, CA-CP) :

PET, RPF, SISCOM, DPR, DPRE, DSR, JUV, ECA, PRP, PER, SNP, CPTC, MCPT, TEN, CEN, NEN, PDI, CO, PAF, CDP, REM, RF, SII, OAT, SUVmean, LS, SG, CA-CP.

## Exclus par règle, sans examen individuel

- Unités et grandeurs : MBq, GBq, kBq, mCi, µCi, keV, MeV, mSv, µSv, mGy, Gy, Bq, mL, dL, kDa, UH, kV, mA, mAs, UI, mUI, mmHg, pH, 3D.
- Symboles, isotopes et formules chimiques : 99Mo, 68Ge, 235U, 111Cd, 112Cd, 67Zn, 68Zn, 211At, 201Hg, 123Te à 135Te, 11B, NaF, NaI, KI, NaCl, KClO4, TcO4, 99mTcO4, CO2, 12CO2, 13CO2, 14CO2, OH, H215O, NH3, 13NH3.
- Chiffres romains et stades : II, III, VI, VII, VIII, IX, XI–XIII, IIA, IIB, IIIA, IVa, IVb, IVs, T2N0, T2N1, T3N0, pT1a, pT1b, pT2, pT3, cT3, N0M0, M1… ; lettres isolées.
- Noms de gènes ou de protéines non développés : BRAF, RET, RAS, TERT, TP53, SDHB, SDHD, SDHx, MYCN, ALK, NTRK, MEN1, PHOX2B, PAX8, TTF1, PDX1, RANKL, CYP17A1, CYP11B1, CYP11B2, CYP21A2, SLC6A2, SLC7A5, KCNJ11, MRP2, MRP4, OCT1–OCT3, MAPK, VEGFR, CaSR, ATPase, GLUT1, GLUT4, VMAT1, CD20, TPO…
- Noms commerciaux et essais : DaTSCAN, LeukoScan, VISION, NETTER-1, NETTER-2, ALSYMPCA, STICH, PIOPED, PISAPED, ADMIRE-HF, REVIVED…
- Autres sociétés et classifications non développées : ISUP, AJCC, UICC, ENETS, ASNC, IMWG, EORTC, ASCO, ESGO, ESTRO, ESTS, ERS, NRC, KDIGO, AFU, ANMS, SIOPEN, ICRP, UNSCEAR.
- Moyens mnémotechniques en lettres séparées : P-C-P, P-O-P, D-G, I-C-M, D-S-E-F, D-S-R-R, M-H-D-E, G-H-P, H-P-B-D, ARQ-RD, A-A-T, Y-Re-Er…
- Notations électrocardiographiques, sans développement à donner : ST, RR, QT, QRS.
- Fragments de sigles composés : SR (SR-TEP), GLP (GLP-1), CSF (G-CSF), CAR (CAR-T), PI et RADS (PI-RADS), HIAA (5-HIAA).
- Protocoles de chimiothérapie : ABVD, BEACOPP, CHOP (R-CHOP)…
- Notations indicées : TEP0, TEP1, SUV0, SUV1.
- Mots écrits en capitales : AGRESSIF, NADIR, NON, CARTE, BLANCHE, SECONDAIRE, RÉFRACTAIRE, PREMIÈRE, BECKMAN, ROCHE, GATED…
- Le reste n’a pas été examiné individuellement : sigles présents dans quatre fiches au plus et non cités dans ce rapport, sans développement accolé détecté par le script. Un contrôle par script confirme que tout sigle présent dans cinq fiches ou plus est soit retenu, soit cité dans ce rapport.

