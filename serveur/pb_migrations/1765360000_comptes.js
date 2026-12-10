/// <reference path="../pb_data/types.d.ts" />
// Schéma des comptes de Révision DEMS (10/12/2026).
// - users (collection d'authentification intégrée) : nom affiché + options du profil (JSON) ; connexion par adresse
//   électronique et mot de passe seulement (pas de connexion par un tiers) ; inscription ouverte ;
// - progressions : une ligne par compte (progression complète de l'application, JSON), visible et modifiable par
//   son seul propriétaire ; effacée avec le compte ;
// - réglages : nom et adresse du site, adresse réelle du visiteur lue dans CF-Connecting-IP (posé par Caddy),
//   limitation de débit intégrée activée, copie de la base chaque nuit dans pb_data/backups.
migrate((app) => {
  const s = app.settings();
  s.meta.appName = "Révision DEMS";
  s.meta.appURL = "https://examen.nucleatlas.org";
  s.meta.hideControls = true;
  s.trustedProxy.headers = ["CF-Connecting-IP"];
  s.trustedProxy.useLeftmostIP = false;
  s.rateLimits.enabled = true;
  // copie cohérente de la base chaque nuit (01 h 15), avant la sauvegarde restic de 01 h 30 ; 3 copies gardées
  s.backups.cron = "15 1 * * *";
  s.backups.cronMaxKeep = 3;
  app.save(s);

  const users = app.findCollectionByNameOrId("users");
  if (!users.fields.getByName("options")) users.fields.add(new JSONField({ name: "options", maxSize: 20000 }));
  users.passwordAuth.enabled = true;
  users.passwordAuth.identityFields = ["email"];
  users.oauth2.enabled = false;
  users.otp.enabled = false;
  users.mfa.enabled = false;
  // chacun ne voit et ne modifie que son propre compte ; l'inscription est ouverte
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  users.createRule = "";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = "id = @request.auth.id";
  app.save(users);

  const progressions = new Collection({
    type: "base",
    name: "progressions",
    listRule: "user = @request.auth.id",
    viewRule: "user = @request.auth.id",
    createRule: "@request.auth.id != '' && user = @request.auth.id",
    updateRule: "user = @request.auth.id && @request.body.user:isset = false",
    deleteRule: "user = @request.auth.id",
    fields: [
      { name: "user", type: "relation", required: true, collectionId: users.id, cascadeDelete: true, maxSelect: 1 },
      { name: "data", type: "json", maxSize: 4000000 },
      { name: "savedAt", type: "number" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true }
    ],
    indexes: ["CREATE UNIQUE INDEX idx_progressions_user ON progressions (user)"]
  });
  app.save(progressions);
}, (app) => {
  const p = app.findCollectionByNameOrId("progressions");
  app.delete(p);
  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("options");
  app.save(users);
});
