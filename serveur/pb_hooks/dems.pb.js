/// <reference path="../pb_data/types.d.ts" />
// Règles du serveur de comptes qui ne tiennent pas dans les règles d'accès (11/12/2026).

// 1. Signalements : au plus 30 par heure depuis une même adresse (une promotion peut partager une adresse d'opérateur ;
//    compteur en mémoire, remis à zéro au redémarrage).
onRecordCreateRequest((e) => {
  const cle = "signalements:" + e.realIP();
  const v = String($app.store().get(cle) || "");
  let n = 0, t0 = Date.now();
  if (v) { const p = v.split("|"); n = Number(p[0]) || 0; t0 = Number(p[1]) || t0; }
  if (Date.now() - t0 > 3600000) { n = 0; t0 = Date.now(); }
  if (n >= 30) throw new BadRequestError("Trop de signalements envoyés depuis cette connexion : réessayez dans une heure.");
  $app.store().set(cle, (n + 1) + "|" + t0);
  e.next();
}, "signalements");

// 2. Nommer un responsable depuis le serveur (le premier surtout, quand personne ne peut encore le faire depuis le site) :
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
