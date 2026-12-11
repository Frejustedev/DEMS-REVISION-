/// <reference path="../pb_data/types.d.ts" />
// Responsables du site, réglages publics et signalements d'erreurs (11/12/2026).
// - responsables : comptes qui tiennent le site (traitent les signalements, fixent la date de l'examen, publient une annonce,
//   nomment d'autres responsables). Le premier est nommé depuis le serveur (pb_hooks/dems.pb.js, route /api/dems/responsable) ;
// - reglages : une seule ligne publique (id « reglagesgeneral ») : date officielle de l'examen et annonce ;
// - signalements : erreurs signalées par les étudiants, avec ou sans compte ; lisibles par les responsables et par leur auteur.
migrate((app) => {
  // limite de débit intégrée de PocketBase pour les signalements : 30 par heure et par adresse
  const s = app.settings();
  try {
    const regles = [];
    for (let i = 0; i < s.rateLimits.rules.length; i++) regles.push(s.rateLimits.rules[i]);
    regles.push({ label: "signalements:create", audience: "", duration: 3600, maxRequests: 30 });
    s.rateLimits.rules = regles;
    s.rateLimits.enabled = true;
    app.save(s);
  } catch (err) {
    console.log("signalements : limite de débit non posée (" + err + ")");
  }

  const users = app.findCollectionByNameOrId("users");
  // Toujours exiger un compte connecté d'abord : sans compte, @request.auth.id vaut « », et « champ = '' » est vrai pour
  // un champ vide (jointure sans ligne) ; sans cette garde, un visiteur passait pour responsable (trouvé par l'essai sur copie).
  const estResp = "(@request.auth.id != '' && @collection.responsables.user ?= @request.auth.id)";

  // règles posées après la création : elles citent la collection elle-même
  const responsables = new Collection({
    type: "base",
    name: "responsables",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "user", type: "relation", required: true, collectionId: users.id, cascadeDelete: true, maxSelect: 1 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false }
    ],
    indexes: ["CREATE UNIQUE INDEX idx_responsables_user ON responsables (user)"]
  });
  app.save(responsables);
  responsables.listRule = "@request.auth.id != '' && (user = @request.auth.id || @collection.responsables.user ?= @request.auth.id)";
  responsables.viewRule = responsables.listRule;
  responsables.createRule = estResp;
  responsables.deleteRule = estResp;
  app.save(responsables);

  const reglages = new Collection({
    type: "base",
    name: "reglages",
    listRule: "", viewRule: "", createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "examen", type: "text", max: 10, pattern: "^([0-9]{4}-[0-9]{2}-[0-9]{2})?$" },
      { name: "annonce", type: "text", max: 1500 },
      { name: "annonceDate", type: "text", max: 10 },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true }
    ]
  });
  app.save(reglages);
  reglages.updateRule = estResp + " && @request.body.id:isset = false";
  app.save(reglages);
  const ligne = new Record(reglages);
  ligne.set("id", "reglagesgeneral");
  app.save(ligne);

  const signalements = new Collection({
    type: "base",
    name: "signalements",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "cible", type: "text", required: true, max: 120 },
      { name: "titre", type: "text", max: 300 },
      { name: "message", type: "text", required: true, min: 5, max: 3000 },
      { name: "page", type: "text", max: 400 },
      { name: "auteur", type: "relation", collectionId: users.id, cascadeDelete: false, maxSelect: 1 },
      { name: "statut", type: "select", values: ["en_cours", "corrige", "rejete"], maxSelect: 1 },
      { name: "reponse", type: "text", max: 3000 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true }
    ]
  });
  app.save(signalements);
  signalements.listRule = estResp + " || (@request.auth.id != '' && auteur = @request.auth.id)";
  signalements.viewRule = signalements.listRule;
  // n'importe qui peut signaler (limite par adresse dans pb_hooks), sans fixer le statut ni la réponse, ni un autre auteur que soi
  signalements.createRule = "@request.body.statut:isset = false && @request.body.reponse:isset = false && (@request.body.auteur:isset = false || @request.body.auteur = @request.auth.id)";
  signalements.updateRule = estResp + " && @request.body.cible:isset = false && @request.body.message:isset = false && @request.body.auteur:isset = false";
  signalements.deleteRule = estResp;
  app.save(signalements);
}, (app) => {
  for (const n of ["signalements", "reglages", "responsables"]) {
    try { app.delete(app.findCollectionByNameOrId(n)); } catch (_) { /* déjà absente */ }
  }
});
