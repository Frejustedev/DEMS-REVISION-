/// <reference path="../pb_data/types.d.ts" />
// Règles du serveur de comptes qui ne tiennent pas dans les règles d'accès (11/12/2026).

// La limite des signalements (30 par heure et par adresse) est une règle de la limitation de débit intégrée,
// posée par la migration 1765450000_responsables.js (« signalements:create »).

// Nommer un responsable depuis le serveur (le premier surtout, quand personne ne peut encore le faire depuis le site) :
//    POST /api/dems/responsable  {"email": "…"}  avec l'en-tête X-Cle-Responsable égal au contenu du fichier
//    /pb/pb_data/cle-responsable (dans le volume des comptes, jamais publié). Sans ce fichier, la route refuse tout.
//    Script prêt à l'emploi sur le VPS : /srv/infra/scripts/dems/nommer-responsable.sh <adresse>.
routerAdd("POST", "/api/dems/responsable", (e) => {
  let cle = "";
  try { cle = toString($os.readFile("/pb/pb_data/cle-responsable")).trim(); } catch (_) { cle = ""; }
  const recu = String(e.request.header.get("X-Cle-Responsable") || "").trim();
  if (cle.length < 32 || recu !== cle) throw new ForbiddenError("Refusé.");
  const email = String((e.requestInfo().body || {}).email || "").trim().toLowerCase();
  if (!email) throw new BadRequestError("Adresse manquante.");
  let u = null;
  try { u = $app.findAuthRecordByEmail("users", email); } catch (_) { throw new NotFoundError("Aucun compte avec cette adresse."); }
  let deja = false;
  try { $app.findFirstRecordByData("responsables", "user", u.id); deja = true; } catch (_) { deja = false; }
  if (!deja) {
    const r = new Record($app.findCollectionByNameOrId("responsables"));
    r.set("user", u.id);
    $app.save(r);
  }
  return e.json(200, { compte: u.id, deja: deja, compteCree: String(u.get("created")) });
});
