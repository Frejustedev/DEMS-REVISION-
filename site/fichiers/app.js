/* Révision DEMS — application locale (aucune connexion requise) */
(function () {
  'use strict';
  var D = window.DEMS;
  if (!D) { document.body.textContent = 'Le fichier de données est introuvable (fichiers/donnees.js).'; return; }
  // Exercices (phrases à trous, QCM, sujets, questions ouvertes, cas) : fichier exercices.js, chargé juste après le premier
  // affichage (chargerExercices) ; d'ici là, D.n donne leur nombre et D.nx les liens de chaque fiche.
  var EXO = ['clozes', 'qcm', 'sujets', 'ouvertes', 'cas'], EX_OK = false;
  EXO.forEach(function (k) { D[k] = D[k] || []; });
  function nEx(k) { return EX_OK ? D[k].length : ((D.n || {})[k] || D[k].length); }

  /* ------------------------------------------------------------------ données dérivées */
  var F = D.fiches, ORDER = D.order;
  var THEMES = {}, CATS = {};
  D.cats.forEach(function (c) {
    CATS[c.id] = c;
    c.themes.forEach(function (t) { t.cat = c.id; THEMES[t.id] = t; t.all = []; t.groups.forEach(function (g) { t.all = t.all.concat(g.fiches); }); });
  });
  var CARD = {}; D.cards.forEach(function (c) { CARD[c.id] = c; });
  var NORM = {}; // texte normalisé pour la recherche (calculé à la demande)
  var TREE_ORDER = []; D.cats.forEach(function (c) { c.themes.forEach(function (t) { TREE_ORDER = TREE_ORDER.concat(t.all); }); });

  /* ------------------------------------------------------------------ stockage */
  var KEY = 'revision-dems-v1', mem = null, canStore = true;
  // Date officielle du prochain examen (AAAA-MM-JJ), de secours : le responsable du site la fixe dans son espace (« reglages »).
  var EXAM_OFFICIEL = '';
  function examDefaut() { var t = today(), o = lireReglages().examen || EXAM_OFFICIEL; return o && o > t ? o : addDays(t, 90); }
  function blank() {
    return { v: 1, exam: examDefaut(), examSet: false, start: today(), fiches: {}, cards: {}, clozes: {}, chks: {}, devs: {}, log: {}, qcm: {}, sujets: {}, exams: [], theme: 'auto' };
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { canStore = false; return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { canStore = false; return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* rien */ } }
  function memKey(id) { id = id === undefined ? (me && me.id) : id; return id ? KEY + ':' + id : KEY; }
  function normMem(o) {
    var m = Object.assign(blank(), o || {});
    if (!m.examSet) m.exam = examDefaut(); // date par défaut tant qu'elle n'a pas été réglée à la main
    ['fiches', 'cards', 'clozes', 'chks', 'devs', 'log', 'qcm', 'sujets'].forEach(function (k) { m[k] = m[k] || {}; }); m.exams = m.exams || [];
    // programme intensif : un profil qui suivait déjà le modèle de 9 jours (date de départ ou cases s01…) en garde une copie modifiable
    if (m.mprog === undefined && (m.mpStart || Object.keys(m.mp || {}).some(function (k) { return /^s\d\d$/.test(k); }))) m.mprog = mpModele();
    return m;
  }
  function load() {
    var s = null;
    try { s = JSON.parse(lsGet(memKey()) || 'null'); } catch (e) { s = null; }
    mem = normMem(s);
  }
  function save() {
    mem.savedAt = Date.now();
    lsSet(memKey(), JSON.stringify(mem));
    if (me && me.last !== today()) { me.last = today(); saveProfils(); }
    if (me && me.compte) syncPousser();
  }

  /* ------------------------------------------------------------------ profils : comptes personnels gardés sur cet appareil (aucun serveur) */
  var PKEY = 'revision-dems-profils', profils = { v: 1, list: [], current: null }, me = null;
  function loadProfils() {
    var o = null; try { o = JSON.parse(lsGet(PKEY) || 'null'); } catch (e) { o = null; }
    profils = o && o.list ? o : { v: 1, list: [], current: null };
  }
  function saveProfils() { lsSet(PKEY, JSON.stringify(profils)); }
  function profById(id) { for (var i = 0; i < profils.list.length; i++) if (profils.list[i].id === id) return profils.list[i]; return null; }
  function profByName(n) { n = normalize(n.trim()); for (var i = 0; i < profils.list.length; i++) if (normalize(profils.list[i].nom) === n) return profils.list[i]; return null; }
  function initials(n) { var w = n.trim().split(/\s+/); return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase(); }
  function rndHex(n) { var a = new Uint8Array(n); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); }); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function hashPwd(salt, pwd) {
    var txt = salt + ':' + pwd;
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)).then(function (b) { return 'sha256:' + Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
    }
    var h1 = 0x811c9dc5, h2 = 0x01000193; // repli sans WebCrypto (page ouverte hors contexte sécurisé)
    for (var i = 0; i < txt.length; i++) { h1 = Math.imul(h1 ^ txt.charCodeAt(i), 16777619) >>> 0; h2 = Math.imul(h2 ^ txt.charCodeAt(i), 2246822519) >>> 0; }
    return Promise.resolve('fnv:' + h1.toString(16) + h2.toString(16));
  }
  function legacyInfo() { // progression enregistrée avant les profils (une seule par navigateur)
    var o = null; try { o = JSON.parse(lsGet(KEY) || 'null'); } catch (e) { o = null; }
    if (!o) return null;
    var nf = Object.keys(o.fiches || {}).filter(function (f) { return (o.fiches[f] || {}).learned; }).length, nq = Object.keys(o.qcm || {}).length, nc = Object.keys(o.cards || {}).length;
    return nf || nq || nc ? { mem: o, txt: plural(nf, 'fiche apprise', 'fiches apprises') + ', ' + plural(nq, 'QCM fait', 'QCM faits') } : null;
  }

  /* ------------------------------------------------------------------ dates */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function diff(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function fdate(s) { var d = parse(s); return d.getDate() + ' ' + MOIS[d.getMonth()]; }
  function phases() {
    // phases proportionnelles au temps restant depuis le début des révisions : 55 % / 25 % / 20 %
    var e = mem.exam, total = Math.max(21, diff(mem.start, e));
    var p3 = addDays(e, -Math.max(7, Math.round(total * .2))), p2 = addDays(p3, -Math.max(7, Math.round(total * .25)));
    return [
      { n: 1, name: 'Premier passage', from: mem.start < p2 ? mem.start : today(), to: addDays(p2, -1), what: 'Apprendre toutes les fiches une première fois, dans l’ordre des cours : « À apprendre une seule fois », puis les bases physiques, puis chaque spécialité.' },
      { n: 2, name: 'Deuxième passage', from: p2, to: addDays(p3, -1), what: 'Repasser vite sur tout, insister sur les fiches ratées, rédiger des plans chronométrés.' },
      { n: 3, name: 'Consolidation', from: p3, to: e, what: 'Encadrés « À retenir », questions et examens blancs. Rien de nouveau.' }
    ];
  }
  function currentPhase() { var t = today(), ps = phases(); for (var i = 0; i < ps.length; i++) if (t <= ps[i].to) return ps[i]; return ps[2]; }

  /* ------------------------------------------------------------------ outils */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var ISO = /\b(\d{2,3}m?)(Tc|In|Ga|Ge|Lu|Tl|Xe|Kr|Rb|Sr|Sm|Re|Ra|Ac|Bi|Er|Cr|Co|Cu|Zr|Mo|Te|Tb|At|Ho|Cs|Ba|Gd|Se|Fe|Na|Ca|Br|Zn|Ru|Rh|Pb|Sn|Yb|Dy|Y|I|F|C|N|O|P|K|U)(?![a-z])/g;
  function qt(x) { return esc(x).replace(ISO, '<sup>$1</sup>$2'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function strip(s) { var d = document.createElement('div'); d.innerHTML = s; return d.textContent; }
  function normalize(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function plural(n, a, b) { return n + ' ' + (n > 1 ? (b || a + 's') : a); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function link(fid) { return '#/fiche/' + fid; }
  function fpages(fid) { return F[fid].np || 1; } // pages manuscrites couvertes par la fiche
  function logToday(k, n) { var t = today(); mem.log[t] = mem.log[t] || {}; mem.log[t][k] = (mem.log[t][k] || 0) + (n || 1); }

  /* ------------------------------------------------------------------ maîtrise (carte de fixation) */
  var LUT = ['--lut0', '--lut1', '--lut2', '--lut3', '--lut4', '--lut5'];
  var lutRGB = null;
  function readLut() {
    var cs = getComputedStyle(document.documentElement);
    lutRGB = LUT.map(function (v) { var h = cs.getPropertyValue(v).trim(); return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; });
  }
  function lut(x) {
    if (!lutRGB) readLut();
    x = Math.max(0, Math.min(1, x)) * (lutRGB.length - 1);
    var i = Math.min(lutRGB.length - 2, Math.floor(x)), f = x - i, a = lutRGB[i], b = lutRGB[i + 1];
    return 'rgb(' + [0, 1, 2].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * f); }).join(',') + ')';
  }
  function mastery(fid) {
    var st = mem.fiches[fid]; if (!st || !st.learned) return -1;
    var cs = F[fid].cards; if (!cs.length) return .5;
    var s = 0;
    cs.forEach(function (c) { var k = mem.cards[c]; s += k ? Math.min(1, (k.int || 0) / 30) : 0; });
    return .08 + .92 * (s / cs.length);
  }
  function dotColor(fid) { var m = mastery(fid); return m < 0 ? '' : lut(m); }

  /* ------------------------------------------------------------------ répétition espacée (SM-2 simplifié) */
  function dueCards() {
    var t = today(), out = [];
    Object.keys(mem.cards).forEach(function (cid) { var k = mem.cards[cid]; if (CARD[cid] && k.due <= t) out.push(cid); });
    out.sort(function (a, b) { return mem.cards[a].due < mem.cards[b].due ? -1 : 1; });
    return out;
  }
  function schedule(cid, g, dry) {
    var k = Object.assign({ int: 0, ease: 2.5, reps: 0, lapses: 0 }, mem.cards[cid] || {});
    var iv;
    if (g === 1) { k.lapses++; k.reps = 0; k.ease = Math.max(1.3, k.ease - .2); iv = 0; }
    else if (g === 2) { k.ease = Math.max(1.3, k.ease - .15); iv = k.reps === 0 ? 1 : Math.max(1, Math.round(k.int * 1.2)); k.reps++; }
    else if (g === 3) { iv = k.reps === 0 ? 1 : k.reps === 1 ? 4 : Math.round(k.int * k.ease); k.reps++; }
    else { k.ease += .15; iv = k.reps === 0 ? 4 : Math.round(Math.max(k.int, 1) * k.ease * 1.3); k.reps++; }
    iv = Math.min(iv, Math.max(1, diff(today(), mem.exam))); // inutile de reporter après l'examen
    if (g !== 1 && iv < 1) iv = 1;
    if (dry) return iv;
    k.int = iv; k.due = addDays(today(), iv); k.last = today();
    mem.cards[cid] = k;
    return iv;
  }
  function ivLabel(n) { return n === 0 ? 'tout de suite' : n === 1 ? 'demain' : 'dans ' + n + ' j'; }
  function learnFiche(fid) {
    var t = today();
    mem.fiches[fid] = Object.assign(mem.fiches[fid] || {}, { learned: t, rereads: [] });
    F[fid].cards.forEach(function (cid) { if (!mem.cards[cid]) mem.cards[cid] = { int: 0, ease: 2.5, reps: 0, lapses: 0, due: addDays(t, 1) }; });
    logToday('learned'); save();
  }
  function rereadsDue() { // relectures J+1, J+7, J+21
    var t = today(), out = [];
    Object.keys(mem.fiches).forEach(function (fid) {
      var st = mem.fiches[fid]; if (!st.learned || !F[fid]) return;
      var done = st.rereads || [];
      [1, 7, 21].forEach(function (d, i) { if (done.length === i && addDays(st.learned, d) <= t) out.push({ f: fid, step: d }); });
    });
    return out;
  }

  /* ------------------------------------------------------------------ rendu général */
  var app = $('#app'), main = $('#main');
  // crédit de conception, toujours en bas de la page affichée (y compris quand une page se redessine elle-même)
  var CREDIT = 'Conception : <a href="https://frejusteagboton.info/" target="_blank" rel="noopener">Frejuste Agboton</a>';
  function creditEnBas() {
    var c = main.querySelector(':scope > .page-credit'); if (c && main.lastElementChild === c) return;
    if (!c) { c = document.createElement('footer'); c.className = 'credit page-credit'; c.innerHTML = CREDIT; }
    main.appendChild(c);
  }
  if (window.MutationObserver) new MutationObserver(creditEnBas).observe(main, { childList: true });
  function setTheme() {
    if (mem.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', mem.theme);
    lutRGB = null;
  }
  function renderSide(route) {
    var due = dueCards().length, chkOpen = D.chks.filter(function (c) { return !tranche(c) && !(mem.chks[c.id] || {}).done; }).length;
    var errN = Object.keys(mem.qcm).filter(function (id) { return QCM[id] && mem.qcm[id].lastOk === false; }).length;
    var G = function (nom) { return ['', nom, '', 'head']; };
    // les cours d'abord (arbre #tree, placé au-dessus du menu), puis leurs outils, puis l'organisation des révisions
    var nav = [
      ['#/mescours', 'Cours et PDF', ''],
      ['#/carte', 'Cartes mentales', ''],
      ['#/chiffres', 'Chiffres', ''],
      ['#/pdf', 'Fiches en PDF', '']
    ].concat(LEX.length ? [['#/lexique', 'Lexique', LEX.length]] : [], [
      G('Programme'),
      ['#/', 'Aujourd’hui', ''],
      ['#/priorites', 'Que réviser maintenant ?', ''],
      ['#/monprogramme', 'Programme intensif', (function () { var f = mpFlat(); return f.length ? f.filter(function (x) { return mpDone(x.s.id); }).length + '/' + f.length : ''; })()],
      ['#/sections', 'Sections', (function () { var t = 0, n = 0; (SEC.ordre || []).forEach(function (id) { var d = secDone(id); t += d.tot; n += d.n; }); return t ? n + '/' + t : ''; })()]
    ].concat((function () { var fp = featuredProg(); if (!fp) return []; var i = progDayIdx(fp.p); return [['#/programme/' + fp.p.id, fp.p.court || fp.p.titre, fp.st === 0 ? 'jour ' + (i + 1) + '/' + fp.p.jours.length : fp.st === 1 ? 'bientôt' : 'fini']]; })(), [
      ['#/planning', 'Planning', ''],
      G('Questions'),
      ['#/banque', 'Questions de DEMS', ''],
      ['#/annales', 'Annales', ''],
      ['#/revision', 'Réviser les questions', due ? due : ''],
      ['#/defi', 'Défi du jour', (mem.defi || {})[today()] ? 'fait' : (defiStreak() ? 'série ' + defiStreak() : '')],
      ['#/qcm', 'QCM', nEx('qcm')],
      ['#/ouvertes', 'Questions ouvertes', nEx('ouvertes') || ''],
      ['#/cas', 'Cas cliniques', nEx('cas') || ''],
      ['#/sujets', 'Sujets rédactionnels', nEx('sujets')],
      ['#/oral', 'Oral blanc', ''],
      ['#/examen', 'Examen blanc', exam && !exam.done ? 'en cours' : ''],
      G('Suivi'),
      ['#/erreurs', 'Carnet d’erreurs', errN || ''],
      ['#/stats', 'Statistiques', ''],
      ['#/a-verifier', 'À vérifier', chkOpen],
      ['#/donnees', 'Réglages et sauvegarde', '']
    ]));
    if (estResponsable()) nav.push(['#/responsable', 'Espace responsable', '']);
    var si = nav.map(function (n) { return n[0]; }).indexOf('#/sections');
    if (si >= 0) { var sub = (SEC.ordre || []).map(function (id) { var d = secDone(id); return ['#/section/' + id, SEC[id].court || SEC[id].titre, d.n + '/' + d.tot, 'sub']; }); Array.prototype.splice.apply(nav, [si + 1, 0].concat(sub)); }
    $('#nav').innerHTML = nav.map(function (n) {
      if (n[3] === 'head') return '<div class="navhead">' + esc(n[1]) + '</div>';
      var on = (route.name === '' && n[0] === '#/') || (n[0] !== '#/' && (n[0].slice(2) === route.name || n[0].slice(2) === route.name + '/' + route.arg || (route.name === 'sujet' && n[0] === '#/sujets')));
      return '<a href="' + n[0] + '"' + (on || n[3] ? ' class="' + (on ? 'on' : '') + (n[3] ? ' sub' : '') + '"' : '') + (on ? ' aria-current="page"' : '') + '><span>' + n[1] + '</span><span class="count">' + n[2] + '</span></a>';
    }).join('');
    $$('#tabbar a').forEach(function (a) { var k = a.getAttribute('href').slice(2).split('?')[0]; var on = (k === '' && route.name === '') || (k && (route.name === k || (k === 'mescours' && (route.name === 'fiche' || route.name === 'theme')))); a.classList.toggle('on', !!on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var tbd = $('#tabdue'); if (tbd) { tbd.textContent = due ? (due > 99 ? '99+' : due) : ''; tbd.hidden = !due; }
    var cur = route.name === 'fiche' ? route.arg : null;
    var curTheme = cur && F[cur] ? F[cur].theme : (route.name === 'theme' ? route.arg : null);
    // les catégories restent ouvertes d'une page à l'autre ; au premier affichage, « À apprendre une seule fois » est ouverte
    var wasOpen = {}; $$('#tree details.cat[open]').forEach(function (x) { wasOpen[x.dataset.cat] = 1; });
    var first = !$('#tree details');
    $('#tree').innerHTML = '<div class="navhead">Cours</div>' + D.cats.map(function (c, ci) {
      var openC = wasOpen[c.id] || (curTheme ? THEMES[curTheme].cat === c.id : first && ci === 0);
      return '<details class="cat" data-cat="' + c.id + '"' + (openC ? ' open' : '') + '><summary>' + esc(c.name) + '</summary>' +
        c.themes.map(function (t) {
          var inner = t.groups.map(function (g) {
            return (g.name ? '<div class="grp">' + esc(g.name) + '</div>' : '') + g.fiches.map(function (fid) {
              var col = dotColor(fid);
              return '<a class="f' + (fid === cur ? ' on' : '') + '" href="' + link(fid) + '"><span class="dot"' + (col ? ' style="background:' + col + '"' : '') + '></span><span>' + F[fid].th + '</span></a>';
            }).join('');
          }).join('');
          if (c.themes.length === 1) return '<div class="th">' + inner + '</div>';
          return '<details class="th"' + (t.id === curTheme ? ' open' : '') + '><summary>' + esc(t.short) + '</summary>' + inner + '</details>';
        }).join('') + '</details>';
    }).join('');
    var d = diff(today(), mem.exam);
    $('#examline').textContent = !mem.examSet ? 'date d’examen ?' : d >= 0 ? 'J−' + d : 'examen passé';
    var tw = $('#topwho'); if (tw) { tw.hidden = !me; if (me) { tw.textContent = initials(me.nom); tw.title = me.nom + ' : mon profil'; } }
    var wb = $('#whoami');
    if (wb) { wb.hidden = !me; if (me) { wb.innerHTML = '<span class="ini">' + esc(initials(me.nom)) + '</span><span class="nm">' + esc(me.nom) + '</span><button class="linkbtn" id="bout">Se déconnecter</button>'; $('#bout').onclick = logout; } }
    var on = $('#tree a.f.on'); if (on && on.scrollIntoViewIfNeeded) on.scrollIntoViewIfNeeded(); else if (on) on.scrollIntoView({ block: 'nearest' });
  }

  /* ------------------------------------------------------------------ page : aujourd'hui */
  function nextToLearn() {
    var ph = currentPhase(), remaining = ORDER.filter(function (f) { return !(mem.fiches[f] || {}).learned; });
    var pagesLeft = remaining.reduce(function (s, f) { return s + fpages(f); }, 0);
    var p1 = phases()[0];
    var daysLeft = Math.max(1, diff(today(), p1.to) + 1);
    var target = (mem.prefs || {}).objectif || (ph.n === 1 ? Math.max(4, Math.ceil(pagesLeft / daysLeft)) : Math.max(4, Math.ceil(pagesLeft / Math.max(1, diff(today(), phases()[2].from)))));
    var learnedToday = Object.keys(mem.fiches).filter(function (f) { return mem.fiches[f].learned === today(); });
    var done = learnedToday.reduce(function (s, f) { return s + fpages(f); }, 0);
    var pick = [], acc = done;
    for (var i = 0; i < remaining.length && acc < target; i++) { pick.push(remaining[i]); acc += fpages(remaining[i]); }
    return { pick: pick, target: target, done: done, remaining: remaining, pagesLeft: pagesLeft, learnedToday: learnedToday };
  }
  function pageToday() {
    var d = diff(today(), mem.exam), ph = currentPhase(), due = dueCards(), rr = rereadsDue(), nl = nextToLearn();
    var learned = Object.keys(mem.fiches).filter(function (f) { return mem.fiches[f].learned && F[f]; }).length;
    var seen = Object.keys(mem.cards).filter(function (c) { return CARD[c] && mem.cards[c].reps > 0; }).length;
    var solid = Object.keys(mem.cards).filter(function (c) { return CARD[c] && mem.cards[c].int >= 21; }).length;
    var h = '<div class="page wide">';
    h += heroHtml(d, ph, progPanel());
    h += annonceHtml();
    h += encHtml(encouragementDuJour(d, nl));
    h += mpTodayHtml();

    h += '<div class="today">';
    // apprendre
    var fpa = featuredProg(), inProg = fpa && fpa.st === 0;
    if (inProg) h += '<div><h3>Apprendre</h3><div class="muted small">Aujourd’hui, le programme « ' + esc(fpa.p.court || fpa.p.titre) + ' » remplace l’objectif habituel du plan.</div><ul>';
    else h += '<div><h3>Apprendre</h3><div class="muted small">Objectif du jour : environ ' + nl.target + ' pages' + (nl.done ? ', ' + nl.done + ' déjà faites' : '') + '.</div><ul>';
    if (inProg) h += '<li><a href="#/programme/' + fpa.p.id + '">Voir le programme complet</a></li>';
    else if (nl.pick.length) nl.pick.forEach(function (f) { h += '<li><a href="' + link(f) + '">' + F[f].th + '</a><span class="muted small num nowrap">' + fpages(f) + ' p.</span></li>'; });
    else h += '<li>' + (nl.remaining.length ? 'Objectif atteint pour aujourd’hui.' : 'Toutes les fiches ont été apprises.') + '</li>';
    h += '</ul>' + (nl.pick.length && !inProg ? '<a class="btn primary" href="' + link(nl.pick[0]) + '">Ouvrir la prochaine fiche</a>' : '') + '</div>';
    // réviser
    h += '<div><h3>Réviser</h3><div class="big">' + due.length + '</div><div class="muted small">' + (due.length > 1 ? 'questions arrivées à échéance' : 'question arrivée à échéance') + '</div>';
    h += '<p class="small muted">Les questions d’une fiche entrent en révision quand vous la marquez comme apprise.</p>';
    h += due.length ? '<a class="btn primary" href="#/revision">Commencer la révision</a>' : '<span class="muted small">Rien à réviser pour l’instant.</span>';
    h += '</div>';
    // relire + chiffres
    h += '<div><h3>Relire</h3>';
    if (rr.length) {
      h += '<ul>' + rr.slice(0, 6).map(function (r) { return '<li><a href="' + link(r.f) + '">' + F[r.f].th + '</a><span class="muted small">J+' + r.step + '</span></li>'; }).join('') + '</ul>';
      if (rr.length > 6) h += '<div class="muted small">et ' + (rr.length - 6) + ' autres</div>';
    } else h += '<ul><li class="muted">Aucune relecture prévue aujourd’hui.</li></ul>';
    h += '<a class="btn" href="#/chiffres">10 minutes de chiffres</a></div>';
    h += '</div>';

    // s'entraîner
    var lf = learnedFiches().length, sc = lf ? 'apprises' : 'tout';
    h += '<h2 class="sec">S’entraîner</h2><div class="train">' +
      '<a class="tile" href="#/priorites"><b>Que réviser maintenant ?</b><span>vos thèmes du plus urgent au moins urgent</span></a>' +
      '<a class="tile" href="#/annales"><b>Annales</b><span>les questions d’une épreuve datée, chronométrées</span></a>' +
      '<a class="tile" href="#/defi"><b>Défi du jour</b><span>' + ((mem.defi || {})[today()] ? 'fait aujourd’hui' + (defiStreak() > 1 ? ', série de ' + defiStreak() + ' jours' : '') : '15 questions mêlées sur ce que vous avez vu') + '</span></a>' +
      (nEx('cas') ? '<a class="tile" href="#/cas"><b>Un cas clinique</b><span>dossier progressif, étape par étape</span></a>' : '') +
      '<a class="tile" href="#/oral"><b>Oral blanc</b><span>question lue, réponse à voix haute, chronométrée</span></a>' +
      '<a class="tile" href="#/qcm?s=' + sc + '&n=20&go=1"><b>20 QCM</b><span>' + (lf ? 'sur vos fiches apprises' : 'au hasard dans toutes les fiches') + '</span></a>' +
      (nEx('ouvertes') ? '<a class="tile" href="#/ouvertes?s=' + sc + '&n=10&go=1"><b>10 questions ouvertes</b><span>réponse écrite ou dictée, points clés</span></a>' : '') +
      '<a class="tile" href="' + (EX_OK ? '#/sujet/' + pickSujet(sc) : '#/sujets') + '"><b>Un sujet rédactionnel</b><span>plan en temps limité, puis plan attendu</span></a>' +
      '<a class="tile" href="#/examen"><b>Examen blanc</b><span>QCM chronométrés, note sur 20</span></a>' +
      '<a class="tile" href="#/chiffres?portee=' + (lf ? 'apprises' : 'tout') + '&mode=qcm"><b>Chiffres en QCM</b><span>énergies, activités, délais, seuils</span></a></div>';
    // carte de fixation
    h += '<h2 class="sec">Carte de fixation</h2><div class="map">';
    D.cats.forEach(function (c) {
      c.themes.forEach(function (t) {
        h += '<div class="mrow"><div class="mname" title="' + esc(t.name) + '">' + esc(t.short) + '</div><div class="cells">';
        t.all.forEach(function (fid) {
          var col = dotColor(fid), isDue = F[fid].cards.some(function (cid) { var k = mem.cards[cid]; return k && k.due <= today(); });
          h += '<a class="cell' + (isDue ? ' due' : '') + '" href="' + link(fid) + '" title="' + esc(F[fid].title) + '"' + (col ? ' style="background:' + col + '"' : '') + '></a>';
        });
        h += '</div></div>';
      });
    });
    h += '<div class="legend"><span class="cold"></span>pas encore apprise<span class="ramp" aria-hidden="true"></span>apprise, puis maîtrisée</div></div>';
    h += '<div class="stats"><span><b>' + learned + '</b> / ' + ORDER.length + ' fiches apprises</span><span><b>' + seen + '</b> / ' + D.cards.length + ' questions travaillées</span><span><b>' + solid + '</b> questions solides (intervalle ≥ 3 semaines)</span></div>';
    h += '<details class="guide"><summary>Comment utiliser ce site</summary><ol>' +
      '<li><b>Apprendre</b> : ouvrez la fiche proposée, lisez « À retenir », puis la fiche. Tranchez les mentions [à vérifier] au fur et à mesure.</li>' +
      '<li><b>Comparer</b> : un doute sur une valeur ? Le lien « Fiche en PDF » ouvre la version imprimable du cours, et la page « À vérifier » liste les points où les sources divergent.</li>' +
      '<li><b>Réciter</b> : activez le mode plan, récitez chaque partie de tête, cliquez sur le titre pour vérifier.</li>' +
      '<li><b>Écouter</b> : le bouton « Écouter » d’une fiche la lit à voix haute (toute la fiche, « À retenir » seul, ou questions et réponses) ; cliquez sur un paragraphe pour y sauter. Dans un programme, « Écouter les « À retenir » » enchaîne les encadrés du jour.</li>' +
      '<li><b>Répondre à l’oral</b> : dans « Questions ouvertes », dictez votre réponse (Chrome, Edge ou Safari) puis comparez-la à la réponse attendue ; les points clés cités sont cochés tout seuls.</li>' +
      '<li><b>Valider</b> : cliquez sur « J’ai appris cette fiche ». Ses questions entrent dans la révision espacée et des relectures sont prévues à J+1, J+7 et J+21.</li>' +
      '<li><b>Réviser chaque jour</b> : faites les questions arrivées à échéance et 10 minutes de chiffres. La carte de fixation chauffe à mesure que vous maîtrisez.</li>' +
      '<li><b>Sauvegarder et changer d’appareil</b> : chaque collègue a son profil sur l’appareil où il l’a créé. « Transférer mon profil » (Réglages et sauvegarde) crée un fichier à importer sur un autre appareil ; gardez-en une copie de temps en temps.</li></ol></details>';
    if (!canStore) h += '<p class="nb">Ce navigateur bloque l’enregistrement local : votre progression sera perdue à la fermeture. Ouvrez le site avec Chrome, Edge ou Firefox.</p>';
    h += '</div>';
    main.innerHTML = h;
    bindAnnonce();
    var eh = $('#examhome'); if (eh) eh.addEventListener('change', function () { if (this.value) { mem.exam = this.value; mem.examSet = true; save(); route(); } });
  }


  /* compte à rebours et calendrier à petits carreaux : jours passés barrés, programme surligné, examen entouré */
  var MOISL = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function heroHtml(d, ph, extra) {
    if (!mem.examSet) return '<section class="hero hero-date"><div><h1 class="title">Quand passez-vous votre examen ?</h1><p class="lede">Indiquez la date de votre examen : le plan de révision, les relectures et le compte à rebours se calculent à partir d’elle. Vous pourrez la changer dans « Planning ».</p><div class="field"><label for="examhome"><b>Date de l’examen</b></label><input type="date" id="examhome" min="' + today() + '"></div>' + (extra || '') + '</div></section>';
    var t = today(), e = mem.exam, ps = phases(), ed = parse(e);
    var h = '<section class="hero"><div><div class="count"><span class="days num">' + Math.max(0, d) + '</span><span class="unit">' +
      (d < 0 ? 'examen passé' : d === 1 ? 'jour avant l’examen' : d === 0 ? 'c’est le jour de l’examen' : 'jours avant l’examen') +
      '<span>' + cap(JOURS[ed.getDay()]) + ' ' + ed.getDate() + ' ' + MOISL[ed.getMonth()] + '</span></span></div>' +
      '<p class="phase"><b>Phase ' + ph.n + ' : ' + ph.name.toLowerCase() + '</b>, jusqu’au ' + fdate(ph.to).replace(/\.$/, '') + '. ' + esc(ph.what) + '</p>' + (extra || '') + '</div>';
    h += calHtml(t, e, ps) + '</section>';
    return h;
  }
  function calHtml(t, e, ps) {
    if (e < t) return '';
    var from = mem.start && mem.start < t ? (diff(mem.start, t) > 14 ? addDays(t, -14) : mem.start) : t;
    from = addDays(from, -((parse(from).getDay() + 6) % 7));
    var to = addDays(e, (7 - parse(e).getDay()) % 7);
    var pdays = {}, pnames = [];
    progs().forEach(function (p) {
      if (progEnd(p) < t || p.debut > e) return;
      pnames.push(p.court || p.titre);
      p.jours.forEach(function (j, i) { pdays[progDate(p, i)] = (p.court || p.titre) + ', jour ' + (i + 1) + ' : ' + j.titre; });
    });
    var h = '<div><div class="cal" aria-hidden="true"><span></span>' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (x) { return '<span class="wd">' + x + '</span>'; }).join('');
    for (var w = from; w <= to; w = addDays(w, 7)) {
      var lab = '';
      for (var k = 0; k < 7; k++) { var dd = addDays(w, k), pd = parse(dd); if (pd.getDate() === 1 || (w === from && k === 0)) { lab = MOIS[pd.getMonth()]; break; } }
      h += '<span class="mo">' + lab + '</span>';
      for (var k2 = 0; k2 < 7; k2++) {
        var day = addDays(w, k2), cls = ['sq'], tip = cap(wday(day)) + ' ' + fdate(day);
        if (day > e) { h += '<span class="sq off"></span>'; continue; }
        if (day < t) {
          cls.push('past'); var lg = mem.log[day];
          if (lg && Object.keys(lg).some(function (x) { return lg[x] > 0; })) { cls.push('act'); tip += ' : travail enregistré'; }
        } else if (day === e) { cls.push('exam'); tip += ' : examen'; }
        else if (day >= ps[2].from) cls.push('p3');
        else if (day >= ps[1].from) cls.push('p2');
        if (pdays[day]) { cls.push('prog'); tip += ' : ' + pdays[day]; }
        if (day === t) { cls.push('now'); tip += ' (aujourd’hui)'; }
        h += '<span class="' + cls.join(' ') + '" title="' + esc(tip) + '">' + parse(day).getDate() + '</span>';
      }
    }
    h += '</div><div class="callegend"><span><i class="k-now"></i>aujourd’hui</span>' + (pnames.length ? '<span><i class="k-prog"></i>' + esc(pnames.join(', ')) + '</span>' : '') +
      '<span><i class="k-p2"></i>2e passage dès le ' + fdate(ps[1].from).replace(/\.$/, '') + '</span><span><i class="k-p3"></i>consolidation dès le ' + fdate(ps[2].from).replace(/\.$/, '') + '</span><span><i class="k-exam"></i>examen</span></div></div>';
    return h;
  }



  /* ------------------------------------------------------------------ page : fiche */
  function pageFiche(fid, anchor, params) {
    var f = F[fid]; if (!f) { main.innerHTML = '<div class="page"><p class="empty">Fiche introuvable.</p></div>'; return; }
    var t = THEMES[f.theme], c = CATS[f.cat], st = mem.fiches[fid] || {};
    var idx = TREE_ORDER.indexOf(fid), prev = TREE_ORDER[idx - 1], next = TREE_ORDER[idx + 1];
    var h = '<div class="page">';
    h += '<div class="crumbs"><a href="#/theme/' + t.id + '">' + esc(c.name) + (c.themes.length > 1 ? ' / ' + esc(t.short) : '') + '</a>' + (f.group ? ' / ' + esc(f.group) : '') + '</div>';
    h += '<div class="fiche-head"><div><h1 class="title">' + f.th + '</h1><div class="meta">' + (f.theme === 'rappels' ? 'Rappels de référence, relus pour l’examen ; les liens renvoient aux fiches où ils servent' : f.src === 'Synthèse transversale' ? 'Synthèse construite à partir de toutes les fiches. Les mentions « réf. » sont des compléments absents des cours d’origine' : 'Cours « ' + esc(f.src) + ' »') + (f.sub ? '. ' + esc(f.sub) : '.') + (f.pdf ? ' <a class="pdfl" target="_blank" href="' + f.pdf + '">Fiche en PDF</a>' : '') + '</div></div>' +
      '' + '</div>';
    h += '<div class="toolbar row">';
    h += st.learned ? '<span class="status learned">Apprise le ' + fdate(st.learned) + '</span>' : '<button class="btn primary" id="blearn">J’ai appris cette fiche</button>';
    h += '<span class="tgroup"><button class="btn" id="bplan" aria-pressed="false">Mode plan</button>';
    if (f.html.indexOf('<table') >= 0) h += '<button class="btn" id="btabs" aria-pressed="false">Tableaux à trous</button>';
    h += '</span><span class="tgroup">';
    if (f.cards.length) h += '<a class="btn" href="#/revision?f=' + fid + '">Questions (' + f.cards.length + ')</a>';
    var nx = EX_OK ? [(QBYF[fid] || []).length, (OBYF[fid] || []).length, (SBYF[fid] || [])[0] || ''] : ((D.nx || {})[fid] || [0, 0, '']);
    if (nx[0]) h += '<a class="btn" href="#/qcm?s=f:' + fid + '&n=tout&go=1">QCM (' + nx[0] + ')</a>';
    if (nx[1]) h += '<a class="btn" href="#/ouvertes?s=f:' + fid + '&n=tout&go=1">Ouvertes (' + nx[1] + ')</a>';
    if (nx[2]) h += '<a class="btn" href="#/sujet/' + nx[2] + '">Sujet</a>';
    h += '</span><span class="tgroup"><details class="ecoute"><summary class="btn">Écouter</summary><div class="pop"><button data-m="all">Toute la fiche</button><button data-m="cle">« À retenir » seulement</button><button data-m="qr">Questions et réponses</button></div></details>';
    h += '<button class="btn" id="bsignal" title="Sélectionnez d’abord le passage en cause, si vous le pouvez">Signaler une erreur</button>';
    h += '</span>';
    var rr = rereadsDue().filter(function (r) { return r.f === fid; })[0];
    if (rr) h += '<button class="btn" id="breread">Relecture J+' + rr.step + ' faite</button>';
    h += '</div><p class="status planhint" id="planhint" hidden>Récitez chaque partie de tête, puis cliquez sur son titre pour vérifier.</p>';
    var su = SUSP[fid] || [];
    if (su.length) h += '<details class="suspens"><summary><b>' + (su.length > 1 ? su.length + ' passages de cette fiche restent en suspens' : 'Un passage de cette fiche reste en suspens') + '</b> : la relecture n’a pas pu ' + (su.length > 1 ? 'les' : 'le') + ' trancher faute de source sûre. Vérifiez-' + (su.length > 1 ? 'les' : 'le') + ' dans un ouvrage de référence. <span class="small">Lire ' + (su.length > 1 ? 'les notes' : 'la note') + '</span></summary>' + su.map(suspHtml).join('') + '</details>';
    h += '<article class="fiche" id="art">' + f.html + '</article>';
    h += '<div class="notes"><label for="notes"><b>Mes notes</b> <span class="muted small">(corrections après vérification, moyens mnémotechniques…)</span></label><textarea id="notes">' + esc(st.notes || '') + '</textarea><div class="row"><button class="btn" id="ndict">Dicter une note</button><span class="status" id="ndst"></span></div></div>';
    h += '<div class="pager">' + (prev ? '<a href="' + link(prev) + '">Précédente : ' + F[prev].th + '</a>' : '<span></span>') + (next ? '<a href="' + link(next) + '" style="text-align:right">Suivante : ' + F[next].th + '</a>' : '') + '</div>';
    h += '</div>';
    main.innerHTML = h;
    var art = $('#art');
    $$('table', art).forEach(function (tb) { var w = document.createElement('div'); w.className = 'tablewrap'; tb.parentNode.insertBefore(w, tb); w.appendChild(tb); });
    lexiquer(art);
    $$('table.qr tr', art).forEach(function (tr) { var td = tr.children[1]; if (td) { td.classList.add('ans', 'hidden'); td.addEventListener('click', function () { td.classList.toggle('hidden'); }); } });
    var hint = $('.autotest .hint', art); if (hint) hint.innerHTML = 'Cliquez sur une réponse pour l’afficher. <button class="linkbtn" id="ballans">Tout afficher</button>';
    var ba = $('#ballans'); if (ba) ba.addEventListener('click', function () { $$('td.ans', art).forEach(function (td) { td.classList.remove('hidden'); }); });
    // mode plan
    $('#bplan').addEventListener('click', function () {
      var on = art.classList.toggle('planmode'); this.setAttribute('aria-pressed', on); this.classList.toggle('on', on);
      $$('.reveal', art).forEach(function (e) { e.classList.remove('reveal'); }); $$('.opened', art).forEach(function (e) { e.classList.remove('opened'); });
      $('#planhint').hidden = !on;
      if (on) window.scrollTo(0, art.offsetTop - 80);
    });
    art.addEventListener('click', function (e) {
      var hd = e.target.closest('h2,h3,h4'); if (!hd || !art.classList.contains('planmode')) return;
      var lvl = +hd.tagName[1], n = hd.nextElementSibling; hd.classList.add('opened');
      while (n && !(/^H[2-4]$/.test(n.tagName) && +n.tagName[1] <= lvl)) { n.classList.add('reveal'); n = n.nextElementSibling; }
    });
    var bt = $('#btabs');
    if (bt) bt.addEventListener('click', function () {
      var on = art.classList.toggle('tabmode'); this.setAttribute('aria-pressed', on); this.classList.toggle('on', on);
      $$('table:not(.qr) td', art).forEach(function (td) { var first = !td.previousElementSibling; if (on && !first) td.classList.add('cellhide'); else td.classList.remove('cellhide'); });
    });
    art.addEventListener('click', function (e) { var td = e.target.closest('td.cellhide'); if (td) td.classList.remove('cellhide'); });
    var bsg = $('#bsignal'); if (bsg) bsg.addEventListener('click', function () { signalerErreur('Fiche « ' + F[fid].title + ' »', location.href, 'fiche:' + fid); });
    $$('.ecoute .pop button').forEach(function (b) { b.addEventListener('click', function () { b.closest('details').open = false; ficheAudio(fid, b.dataset.m, art); }); });
    art.addEventListener('click', function (e) { if (!tts) return; var el = e.target.closest('h2, h3, h4, p, li, tr'); if (!el) return; for (var i = 0; i < tts.blocks.length; i++) if (tts.blocks[i].el === el) { ttsJump(i); return; } });
    var bl = $('#blearn'); if (bl) bl.addEventListener('click', function () { learnFiche(fid); route(); annonceBreve(encourager('fiche_apprise')); });
    var br = $('#breread'); if (br) br.addEventListener('click', function () { var s = mem.fiches[fid]; s.rereads = (s.rereads || []).concat([today()]); logToday('reread'); save(); route(); });
    var nt = $('#notes'), timer = null; attachDictation(nt, $('#ndict'), $('#ndst'));
    nt.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { mem.fiches[fid] = Object.assign(mem.fiches[fid] || {}, { notes: nt.value }); save(); }, 400); });
    var ptarget = params && (params.hl || params.sec) ? progFicheExtras(fid, params, art) : null;
    if (anchor) { var a = document.getElementById(anchor); if (a) { a.scrollIntoView({ block: 'center' }); a.classList.add('flash'); } }
    else if (ptarget) ptarget.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------ page : thème */
  function pageTheme(tid) {
    var t = THEMES[tid]; if (!t) return pageToday();
    var nq = EX_OK ? qcmPool('t:' + tid).length : t.all.reduce(function (a, f) { return a + ((D.nx || {})[f] || [0])[0]; }, 0);
    var h = '<div class="page"><div class="crumbs">' + esc(CATS[t.cat].name) + '</div><h1 class="title">' + esc(t.name) + '</h1><p class="lede">' + plural(t.all.length, 'fiche') + ', ' + plural(nq, 'QCM') + '</p>';
    h += '<div class="row">' + (nq ? '<a class="btn primary" href="#/qcm?s=t:' + tid + '&n=20&go=1">20 QCM sur ce thème</a>' : '') + '<a class="btn" href="#/chiffres?portee=' + tid + '">Chiffres du thème</a>' + (D.pdf && D.pdf.themes && D.pdf.themes[tid] ? '<a class="btn" target="_blank" href="' + D.pdf.themes[tid] + '">PDF du thème</a>' : '') + '<a class="btn" href="#/carte/' + tid + '">Carte mentale</a>' + (casFor(t.all).length ? '<a class="btn" href="#/cas?t=' + tid + '">Cas cliniques (' + casFor(t.all).length + ')</a>' : '') + (ouvPool('t:' + tid).length ? '<a class="btn" href="#/ouvertes?s=t:' + tid + '&n=10&go=1">Questions ouvertes (' + ouvPool('t:' + tid).length + ')</a>' : '') + '</div>';
    t.groups.forEach(function (g) {
      if (g.name) h += '<h2 class="sec">' + esc(g.name) + '</h2>';
      h += '<div class="list">' + g.fiches.map(function (fid) {
        var st = mem.fiches[fid] || {}, col = dotColor(fid);
        return '<div class="it"><span class="dot"' + (col ? ' style="background:' + col + '"' : '') + '></span><div><a class="ttl" href="' + link(fid) + '">' + F[fid].th + '</a><div class="small muted">' + (st.learned ? 'Apprise le ' + fdate(st.learned) : 'Pas encore apprise') + ', ' + plural(F[fid].cards.length, 'question') + ', environ ' + fpages(fid) + ' p.</div></div></div>';
      }).join('') + '</div>';
    });
    main.innerHTML = h + '</div>'; window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------ page : révision */
  var session = null;
  function pageRevision(params) {
    var fid = params.f;
    if (params.p) { var pa = parseP('p:' + params.p); if (pa.p && (!session || session.key !== 'p:' + params.p)) session = { key: 'p:' + params.p, list: shuffle(progCards(pa.p, pa.d)), i: 0, shown: false, done: 0, again: [] }; if (pa.p) return renderCard(); }
    if (!session || session.key !== (fid || 'due')) {
      var list = fid ? F[fid].cards.slice() : dueCards();
      session = { key: fid || 'due', list: fid ? shuffle(list) : list, i: 0, shown: false, done: 0, again: [] };
    }
    renderCard();
  }
  function renderCard() {
    var s = session, h = '<div class="page">';
    var title = s.key === 'due' ? 'Réviser les questions' : 'M’interroger : ' + (s.key.indexOf('p:') === 0 ? esc(scopeLabel(s.key)) : F[s.key].th);
    h += '<h1 class="title">' + title + '</h1>';
    if (s.i >= s.list.length) {
      var nextDue = Object.keys(mem.cards).map(function (c) { return mem.cards[c].due; }).filter(function (d) { return d > today(); }).sort()[0];
      h += '<div class="card"><div class="q">' + (s.done ? 'Session terminée : ' + plural(s.done, 'question revue', 'questions revues') + '.' : (s.key === 'due' ? 'Aucune question à réviser aujourd’hui.' : 'Cette fiche n’a pas de questions.')) + '</div>';
      h += '<p class="muted">' + (nextDue ? 'Prochaines questions le ' + fdate(nextDue) + '.' : 'Marquez des fiches comme apprises pour alimenter la révision.') + '</p>';
      h += '<div class="actions row"><a class="btn primary" href="#/">Retour à aujourd’hui</a>' + (s.key.indexOf('p:') === 0 ? '<a class="btn" href="#/programme/' + s.key.slice(2).split(':')[0] + '">Revenir au programme</a>' : s.key !== 'due' ? '<a class="btn" href="' + link(s.key) + '">Revenir à la fiche</a>' : '') + '</div></div></div>';
      main.innerHTML = h; session = null; renderSide(parseRoute()); return;
    }
    var cid = s.list[s.i], c = CARD[cid], f = F[c.f];
    h += '<div class="muted small">' + (s.i + 1) + ' sur ' + s.list.length + '</div><div class="progress"><span style="width:' + Math.round(100 * s.i / s.list.length) + '%"></span></div>';
    h += '<div class="card"><div class="src"><a href="' + link(c.f) + '">' + f.th + '</a></div><div class="q">' + c.q + '</div>';
    if (s.shown) {
      h += '<div class="a">' + c.a + '</div><div class="actions"><div class="muted small" style="margin-bottom:8px">Comment ça s’est passé ?</div><div class="row grade">' +
        [[1, 'Raté'], [2, 'Difficile'], [3, 'Bien'], [4, 'Facile']].map(function (g) {
          return '<button class="btn g' + g[0] + '" data-g="' + g[0] + '">' + g[1] + ' <small>' + ivLabel(schedule(cid, g[0], true)) + ', touche ' + g[0] + '</small></button>';
        }).join('') + '</div></div>';
    } else h += '<div class="actions"><button class="btn primary" id="bshow">Afficher la réponse <kbd>Espace</kbd></button></div>';
    h += '</div></div>';
    main.innerHTML = h;
    var bs = $('#bshow'); if (bs) { bs.addEventListener('click', show); bs.focus(); }
    $$('[data-g]').forEach(function (b) { b.addEventListener('click', function () { grade(+b.dataset.g); }); });
  }
  function show() { if (session && !session.shown) { session.shown = true; renderCard(); } }
  function grade(g) {
    var s = session; if (!s || !s.shown) return;
    var cid = s.list[s.i]; schedule(cid, g);
    if (g === 1) s.list.push(cid); // revient en fin de session
    s.i++; s.done++; s.shown = false; logToday('cards'); save(); renderCard();
  }

  /* ------------------------------------------------------------------ page : chiffres */
  var drill = null;
  function pageChiffres(params) {
    var scope = params.portee || (Object.keys(mem.fiches).some(function (f) { return mem.fiches[f].learned; }) ? 'apprises' : 'tout'), mode = params.mode === 'qcm' ? 'qcm' : 'libre';
    var learnedSet = {}; Object.keys(mem.fiches).forEach(function (f) { if (mem.fiches[f].learned) learnedSet[f] = 1; });
    var pp = scope.indexOf('p:') === 0 ? parseP(scope) : null;
    var pool = pp ? (pp.p ? progClozes(pp.p, pp.d) : []) : D.clozes.filter(function (z) {
      if (scope === 'erreurs') { var k = mem.clozes[z.id]; return k && k.miss > (k.ok || 0); }
      return scope === 'tout' || (scope === 'apprises' ? learnedSet[z.f] : F[z.f].theme === scope);
    });
    if (!drill || drill.scope !== scope || drill.mode !== mode) {
      var missed = pool.filter(function (z) { var k = mem.clozes[z.id]; return k && k.miss > (k.ok || 0); });
      var unseen = shuffle(pool.filter(function (z) { return !mem.clozes[z.id]; }));
      var rest = shuffle(pool.filter(function (z) { var k = mem.clozes[z.id]; return k && k.miss <= (k.ok || 0); }));
      var list = (scope === 'erreurs' ? shuffle(missed) : shuffle(missed).slice(0, 8).concat(unseen, rest));
      if (mode === 'qcm') list = list.filter(function (z) { return (z._ch = numChoices(z)); });
      drill = { scope: scope, mode: mode, list: list.slice(0, 20), i: 0, shown: false, ok: 0, pick: null };
    }
    var q = function (o) { return '#/chiffres?portee=' + (o.portee || scope) + '&mode=' + (o.mode || mode); };
    var h = '<div class="page"><h1 class="title">S’entraîner sur les chiffres</h1><p class="lede">Phrases tirées de vos fiches, la valeur surlignée est masquée. ' + (mode === 'qcm' ? 'Choisissez la bonne valeur parmi quatre.' : 'Retrouvez‑la de tête, puis vérifiez.') + '</p>';
    h += '<div class="tabs"><a class="btn' + (mode === 'libre' ? ' on' : '') + '" href="' + q({ mode: 'libre' }) + '">Réponse libre</a><a class="btn' + (mode === 'qcm' ? ' on' : '') + '" href="' + q({ mode: 'qcm' }) + '">QCM</a><span class="sep"></span>' +
      '<a class="btn' + (scope === 'apprises' ? ' on' : '') + '" href="' + q({ portee: 'apprises' }) + '">Fiches apprises</a><a class="btn' + (scope === 'tout' ? ' on' : '') + '" href="' + q({ portee: 'tout' }) + '">Toutes</a><a class="btn' + (scope === 'erreurs' ? ' on' : '') + '" href="' + q({ portee: 'erreurs' }) + '">Mes erreurs</a>' +
      '<select class="btn" id="sth" aria-label="Choisir un thème"><option value="">Un thème…</option>' + Object.keys(THEMES).map(function (k) { return '<option value="' + k + '"' + (scope === k ? ' selected' : '') + '>' + esc(THEMES[k].short) + '</option>'; }).join('') + '</select></div>';
    if (!drill.list.length) { h += '<div class="empty">' + (scope === 'apprises' ? 'Aucune fiche apprise pour l’instant. Choisissez « Toutes » ou un thème.' : scope === 'erreurs' ? 'Aucun chiffre raté pour l’instant.' : 'Rien à proposer ici.') + '</div></div>'; main.innerHTML = h; bindTh(mode); return; }
    var d = drill;
    if (d.i >= d.list.length) {
      h += '<div class="card"><div class="q">Série terminée : ' + d.ok + ' sur ' + d.list.length + ' trouvés.</div><div class="actions row"><button class="btn primary" id="bagain">Nouvelle série</button><a class="btn" href="#/">Retour à aujourd’hui</a></div></div></div>';
      main.innerHTML = h; bindTh(mode); $('#bagain').addEventListener('click', function () { drill = null; pageChiffres(params); }); return;
    }
    var z = d.list[d.i];
    h += '<div class="muted small">' + (d.i + 1) + ' sur ' + d.list.length + '</div><div class="progress"><span style="width:' + Math.round(100 * d.i / d.list.length) + '%"></span></div>';
    h += '<div class="card cloze"><div class="src"><a href="' + link(z.f) + '">' + F[z.f].th + '</a>' + (z.h ? ', ' + esc(z.h) : '') + '</div><div class="text">' + esc(z.b) + ' <span class="blank">' + (d.shown ? esc(z.v) : '?') + '</span> ' + esc(z.a) + '</div>';
    if (mode === 'qcm') {
      h += '<ol class="opts">' + z._ch.map(function (v, i) { var cls = ''; if (d.shown) cls = v === z.v ? ' ok' : (d.pick === i ? ' ko' : ''); return '<li><button class="opt' + cls + '" data-c="' + i + '"' + (d.shown ? ' disabled' : '') + '><span class="let">' + LET[i] + '</span><span>' + esc(v) + '</span></button></li>'; }).join('') + '</ol>';
      if (d.shown) h += '<div class="actions"><button class="btn primary" id="bnextz">Suivante <kbd>Entrée</kbd></button></div>';
    } else h += d.shown ? '<div class="actions row"><button class="btn" data-z="0">À revoir <kbd>1</kbd></button><button class="btn primary" data-z="1">Je savais <kbd>2</kbd></button></div>'
      : '<div class="actions"><button class="btn primary" id="bshowz">Afficher la valeur <kbd>Espace</kbd></button></div>';
    h += '</div></div>';
    main.innerHTML = h; bindTh(mode);
    var b = $('#bshowz'); if (b) { b.focus(); b.addEventListener('click', function () { d.shown = true; pageChiffres(params); }); }
    $$('[data-z]').forEach(function (x) { x.addEventListener('click', function () { zgrade(+x.dataset.z, params); }); });
    $$('[data-c]').forEach(function (x) { x.addEventListener('click', function () { zpick(+x.dataset.c, params); }); });
    var nz = $('#bnextz'); if (nz) { nz.focus(); nz.addEventListener('click', function () { d.i++; d.shown = false; d.pick = null; pageChiffres(params); }); }
  }
  function zpick(i, params) {
    var d = drill, z = d.list[d.i]; if (d.shown) return;
    var ok = z._ch[i] === z.v, k = mem.clozes[z.id] || { ok: 0, miss: 0 };
    if (ok) { k.ok++; d.ok++; } else k.miss++;
    mem.clozes[z.id] = k; d.pick = i; d.shown = true; logToday('clozes'); save(); pageChiffres(params);
  }
  function zgrade(ok, params) {
    var d = drill, z = d.list[d.i], k = mem.clozes[z.id] || { ok: 0, miss: 0 };
    if (ok) { k.ok++; d.ok++; } else k.miss++;
    mem.clozes[z.id] = k; d.i++; d.shown = false; logToday('clozes'); save(); pageChiffres(params);
  }
  function bindTh(mode) { var s = $('#sth'); if (s) s.addEventListener('change', function () { if (s.value) location.hash = '#/chiffres?portee=' + s.value + '&mode=' + (mode || 'libre'); }); }

  /* ------------------------------------------------------------------ page : recherche */
  var TXT = {};
  function texteFiche(fid) { // même calcul que texte() dans outils/contenu-commun.js
    return TXT[fid] || (TXT[fid] = F[fid].html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim());
  }
  function pageSearch(q) {
    var h = '<div class="page"><h1 class="title">Recherche</h1>';
    q = (q || '').trim();
    if (q.length < 2) { main.innerHTML = h + '<p class="lede">Tapez au moins deux caractères dans le champ de recherche.</p></div>'; return; }
    var terms = normalize(q).split(/\s+/).filter(Boolean), res = [];
    Object.keys(F).forEach(function (fid) {
      var n = NORM[fid] || (NORM[fid] = normalize(F[fid].title + ' ' + texteFiche(fid))), score = 0;
      for (var i = 0; i < terms.length; i++) { var c = n.split(terms[i]).length - 1; if (!c) return; score += c; }
      if (normalize(F[fid].title).indexOf(terms[0]) >= 0) score += 50;
      res.push({ f: fid, s: score });
    });
    res.sort(function (a, b) { return b.s - a.s; });
    h += '<p class="lede">' + plural(res.length, 'fiche trouvée', 'fiches trouvées') + ' pour « ' + esc(q) + ' ».</p><div class="list">';
    res.slice(0, 60).forEach(function (r) {
      var txt = texteFiche(r.f), n = NORM[r.f].slice(F[r.f].title.length + 1), p = n.indexOf(terms[0]);
      var a = Math.max(0, p - 90), snip = (a ? '…' : '') + esc(txt.slice(a, p + 160)) + '…';
      terms.forEach(function (t) { snip = snip.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); });
      h += '<div class="it"><span class="dot" style="' + (dotColor(r.f) ? 'background:' + dotColor(r.f) : '') + '"></span><div><a class="ttl" href="' + link(r.f) + '">' + F[r.f].th + '</a><div class="ctx">' + snip + '</div></div></div>';
    });
    main.innerHTML = h + '</div></div>';
  }


  /* ------------------------------------------------------------------ page : à vérifier */
  // Point tranché par la relecture (outils/appliquer-corrections.js) : etat « corrige » ou « confirme », avec résolution et source.
  function tranche(x) { return x.etat === 'corrige' || x.etat === 'confirme'; }
  function suspHtml(x) {
    return '<div class="resolu a-verifier"><b>Non tranché' + (x.date ? ' (relecture du ' + fdate(x.date).replace(/\.$/, '') + ')' : '') + ' :</b> ' + esc(x.t) + (x.r ? ' <span class="src">' + esc(x.r) + '</span>' : '') + '</div>';
  }
  function verifTabs(tab) {
    return '<a class="btn' + (tab === 'chks' ? ' on' : '') + '" href="#/a-verifier">Valeurs à vérifier (' + D.chks.length + ')</a><a class="btn' + (tab === 'devs' ? ' on' : '') + '" href="#/a-verifier?onglet=deduites">Lectures déduites (' + D.devs.length + ')</a>' +
      '<a class="btn' + (tab === 'susp' ? ' on' : '') + '" href="#/a-verifier?onglet=autres">Autres points (' + (D.susp || []).length + ')</a>';
  }
  function pageSusp() {
    var L = D.susp || [], lastTheme = null;
    var h = '<div class="page"><h1 class="title">À vérifier</h1>';
    h += '<p class="lede">Passages des fiches que la relecture a mis en doute sans pouvoir trancher, faute de source sûre. Ils restent écrits tels quels dans les fiches, sous un encadré d’avertissement : vérifiez-les dans un ouvrage de référence.</p>';
    h += '<div class="tabs">' + verifTabs('susp') + '</div>';
    if (!L.length) h += '<div class="empty">Rien dans cette liste.</div>';
    h += '<div class="list">';
    L.forEach(function (x) {
      var f = F[x.f]; if (!f) return;
      if (f.theme !== lastTheme) { lastTheme = f.theme; h += '<div class="it" style="background:var(--sunk)"><span></span><b>' + esc(THEMES[f.theme].name) + '</b></div>'; }
      h += '<div class="it"><span></span><div><a class="ttl" href="#/fiche/' + x.f + '">' + f.th + '</a>' + suspHtml(x) + '</div></div>';
    });
    main.innerHTML = h + '</div></div>';
  }
  function pageVerif(params) {
    if (params.onglet === 'autres') { pageSusp(); return; }
    var tab = params.onglet === 'deduites' ? 'devs' : 'chks', items = D[tab], hide = params.masquer === '1';
    var open = items.filter(function (x) { return !tranche(x) && !(mem[tab][x.id] || {}).done; }).length, nT = items.filter(tranche).length;
    var h = '<div class="page"><h1 class="title">À vérifier</h1>';
    h += '<p class="lede">' + (tab === 'chks' ? 'Endroits où les cours s’écartaient des valeurs usuelles. Les points tranchés par la relecture indiquent la correction retenue et sa source ; les autres restent à vérifier avec un ouvrage de référence.' : 'Passages des notes d’origine dont la lecture a été déduite du contexte (soulignés en pointillés dans les fiches). Les lectures vérifiées indiquent leur source.') + '</p>';
    h += '<div class="tabs">' + verifTabs(tab) +
      '<a class="btn' + (hide ? ' on' : '') + '" href="#/a-verifier?' + (tab === 'devs' ? 'onglet=deduites&' : '') + 'masquer=' + (hide ? '0' : '1') + '">' + (hide ? 'Afficher les éléments traités' : 'Masquer les éléments traités') + '</a></div>';
    h += '<p class="small muted">' + open + ' restant' + (open > 1 ? 's' : '') + ' sur ' + items.length + (nT ? ' ; ' + nT + ' tranché' + (nT > 1 ? 's' : '') + ' par la relecture' : '') + '.</p>';
    if (!items.length) h += '<div class="empty">Rien dans cette liste.</div>';
    var lastTheme = null;
    h += '<div class="list">';
    items.forEach(function (x) {
      var st = mem[tab][x.id] || {}; if (hide && (st.done || tranche(x))) return;
      var f = F[x.f];
      if (f.theme !== lastTheme) { lastTheme = f.theme; h += '<div class="it" style="background:var(--sunk)"><span></span><b>' + esc(THEMES[f.theme].name) + '</b></div>'; }
      h += '<div class="it' + (st.done ? ' done' : '') + '"><input type="checkbox" data-id="' + x.id + '"' + (st.done ? ' checked' : '') + ' aria-label="Marquer comme vérifié"><div><a class="ttl" href="#/fiche/' + x.f + '?ancre=' + x.id + '">' + f.th + '</a>' +
        '<div class="ctx">' + (tab === 'chks' ? esc(x.ctx.replace(x.txt, '')) + ' <span class="chk">' + esc(x.txt) + '</span>' : esc(x.ctx).replace(esc(x.txt), '<span class="dev">' + esc(x.txt) + '</span>')) + '</div>' +
        (x.etat ? '<div class="resolu ' + x.etat + '"><b>' + (x.etat === 'corrige' ? 'Corrigé' : x.etat === 'confirme' ? 'Vérifié, juste' : 'Non tranché') + (x.date ? ' le ' + fdate(x.date).replace(/\.$/, '') : '') + ' :</b> ' + esc(x.resolution || '') + (x.source ? ' <span class="src">Source : ' + esc(x.source) + '</span>' : '') + '</div>' : '') +
        '<input type="text" data-note="' + x.id + '" placeholder="Ma conclusion (valeur retenue, source…)" value="' + esc(st.note || '') + '"></div></div>';
    });
    main.innerHTML = h + '</div></div>';
    $$('input[type=checkbox][data-id]').forEach(function (cb) { cb.addEventListener('change', function () { var k = mem[tab][cb.dataset.id] = mem[tab][cb.dataset.id] || {}; k.done = cb.checked; save(); cb.closest('.it').classList.toggle('done', cb.checked); renderSide(parseRoute()); }); });
    $$('input[data-note]').forEach(function (it) { it.addEventListener('change', function () { var k = mem[tab][it.dataset.note] = mem[tab][it.dataset.note] || {}; k.note = it.value; save(); }); });
  }

  /* ------------------------------------------------------------------ page : planning */
  function pagePlanning() {
    var ps = phases(), cur = currentPhase(), nl = nextToLearn();
    var h = '<div class="page wide"><h1 class="title">Planning</h1><p class="lede">Calculé à partir de la date d’examen. Modifiez‑la si besoin, tout se recalcule.</p>';
    h += '<div class="field"><label for="exam"><b>Date de l’examen</b></label><input type="date" id="exam" value="' + mem.exam + '"></div>';
    h += '<div class="phases">' + ps.map(function (p) { return '<div' + (p.n === cur.n ? ' class="now"' : '') + '><h3>Phase ' + p.n + ' : ' + p.name + '</h3><div class="small muted">du ' + fdate(p.from) + ' au ' + fdate(p.to) + '</div><p class="small">' + esc(p.what) + '</p></div>'; }).join('') + '</div>';
    h += '<p>Reste à apprendre : <b class="num">' + nl.remaining.length + '</b> fiches, environ <b class="num">' + nl.pagesLeft + '</b> pages. Rythme conseillé : <b class="num">' + nl.target + '</b> pages par jour.</p>';
    h += progPlanningHtml();
    h += '<h2 class="sec">Ordre d’étude conseillé</h2><p class="small muted">Gros thèmes cliniques d’abord ; les fiches « Compléments » sont rattachées à leur thème.</p>';
    var seen = {}, rows = [];
    ORDER.forEach(function (fid) { var t = F[fid].theme === 'add' ? null : F[fid].theme; if (t && !seen[t]) { seen[t] = 1; rows.push(t); } });
    h += '<table class="plain"><thead><tr><th>Thème</th><th class="n">Fiches</th><th class="n">Pages</th><th>Progression</th></tr></thead><tbody>';
    rows.forEach(function (tid) {
      var t = THEMES[tid], fs = t.all, l = fs.filter(function (f) { return (mem.fiches[f] || {}).learned; }).length, pg = fs.reduce(function (s, f) { return s + fpages(f); }, 0);
      h += '<tr><td><a href="#/theme/' + tid + '">' + esc(t.name) + '</a></td><td class="n">' + l + ' / ' + fs.length + '</td><td class="n">' + pg + '</td><td><div class="bar"><span style="width:' + Math.round(100 * l / fs.length) + '%"></span></div></td></tr>';
    });
    var ad = THEMES.add; var la = ad.all.filter(function (f) { return (mem.fiches[f] || {}).learned; }).length;
    h += '<tr><td><a href="#/theme/add">' + esc(ad.name) + '</a> <span class="small muted">(réparties dans les thèmes)</span></td><td class="n">' + la + ' / ' + ad.all.length + '</td><td class="n">' + ad.all.reduce(function (s, f) { return s + fpages(f); }, 0) + '</td><td><div class="bar"><span style="width:' + Math.round(100 * la / ad.all.length) + '%"></span></div></td></tr>';
    h += '</tbody></table>';
    // activité récente
    var days = Object.keys(mem.log).sort().slice(-14);
    if (days.length) {
      h += '<h2 class="sec">Activité des derniers jours</h2><table class="plain"><thead><tr><th>Jour</th><th class="n">Fiches apprises</th><th class="n">Questions</th><th class="n">Chiffres</th><th class="n">Relectures</th></tr></thead><tbody>';
      days.reverse().forEach(function (d) { var l = mem.log[d]; h += '<tr><td>' + fdate(d) + '</td><td class="n">' + (l.learned || 0) + '</td><td class="n">' + (l.cards || 0) + '</td><td class="n">' + (l.clozes || 0) + '</td><td class="n">' + (l.reread || 0) + '</td></tr>'; });
      h += '</tbody></table>';
    }
    main.innerHTML = h + '</div>';
    $('#exam').addEventListener('change', function () { if (this.value) { mem.exam = this.value; mem.examSet = true; save(); route(); } });
    bindProgPlanning();
  }

  /* ------------------------------------------------------------------ page : réglages et sauvegarde */
  function pageData(params) {
    var h = '<div class="page"><h1 class="title">Réglages et sauvegarde</h1>';
    h += '<p class="lede">' + (me ? 'Profil de <b>' + esc(me.nom) + '</b>. ' : '') + 'Votre progression est enregistrée dans ce navigateur, sur cet appareil. Exportez‑la régulièrement : un nettoyage du navigateur l’effacerait.</p>';
    h += '<h2 class="sec">Sauvegarde et transfert</h2><p class="small muted">Le fichier contient votre profil et toute votre progression. Sur un autre appareil, ouvrez le site puis « Importer un profil » sur l’écran de connexion : vous vous connecterez avec le même mot de passe. Si le profil existe déjà là-bas, la version la plus récente est gardée.</p>';
    h += '<div class="row"><button class="btn primary" id="bexp">' + (me ? 'Transférer mon profil (fichier)' : 'Exporter ma progression') + '</button><label class="btn" for="fimp">Importer une sauvegarde dans ce profil</label><input type="file" id="fimp" accept=".json,application/json" hidden></div><p class="small muted" id="msg"></p>';
    if (me) h += '<h2 class="sec">Mon profil</h2><form class="row" id="fpwd" style="align-items:flex-end"><label class="field" style="margin:0"><b>Mot de passe actuel</b><input class="field-in" type="password" id="pw0" autocomplete="current-password" required></label><label class="field" style="margin:0"><b>Nouveau mot de passe</b><input class="field-in" type="password" id="pw1" autocomplete="new-password" minlength="4" required></label><button class="btn" type="submit">Changer le mot de passe</button></form><p class="small muted" id="pmsg"></p>' +
      '<div class="row"><button class="btn" id="blogout">Se déconnecter</button><button class="btn" id="bdelp">Supprimer ce profil de cet appareil</button></div>';
    var pf0 = prefs();
    h += '<h2 class="sec" id="compte">Mon compte</h2>';
    if (me && me.compte) {
      h += '<p class="small">Connecté en tant que <b>' + esc(me.compte.email) + '</b>. <span id="syncetat">' + esc(etatSync()) + '</span></p>' +
        '<p class="small">Identifiant de votre compte : <code>' + esc(me.compte.id) + '</code> (à donner au responsable du site s’il veut vous nommer responsable).</p>' +
        '<details class="panel" style="margin-top:10px" id="dmsig"><summary>Mes signalements</summary><div id="messig"><p class="small muted">Chargement…</p></div></details>' +
        '<div class="row"><button class="btn" id="bsync">Synchroniser maintenant</button>' + (!me.compte.jeton ? '<button class="btn primary" id="breco">Me reconnecter</button>' : '') + '</div>' +
        '<details class="panel" style="margin-top:10px"><summary>Changer le mot de passe du compte</summary><form class="row" id="fcpwd" style="align-items:flex-end"><label class="field" style="margin:0"><b>Actuel</b><input class="field-in" type="password" id="cp0" autocomplete="current-password" required></label><label class="field" style="margin:0"><b>Nouveau (8 caractères au moins)</b><input class="field-in" type="password" id="cp1" autocomplete="new-password" minlength="8" required></label><button class="btn" type="submit">Changer</button></form><p class="small muted" id="cpmsg"></p></details>' +
        '<details class="panel" style="margin-top:10px"><summary>Supprimer mon compte</summary><p class="small">Efface du serveur votre compte et votre progression. La copie gardée sur cet appareil est effacée aussi. Exportez d’abord votre progression si vous voulez la garder.</p><button class="btn" id="bdelc">Supprimer définitivement mon compte</button><p class="small muted" id="delmsg"></p></details>';
    } else {
      h += '<p class="small">Ce profil n’est enregistré que dans ce navigateur. Avec un compte, votre progression et vos options vous suivent sur tous vos appareils.</p><div class="row"><button class="btn primary" id="bmkc">Créer un compte avec cette progression</button><button class="btn" id="blogc">Me connecter à un compte</button></div>';
    }
    h += '<h2 class="sec">Mes options</h2><div class="opts">' +
      '<label class="field"><b>Nom affiché</b><input class="field-in" id="onom" maxlength="60" value="' + esc(me ? me.nom : '') + '"' + (me ? '' : ' disabled') + '></label>' +
      '<label class="field"><b>Date de l’examen</b><input class="field-in" type="date" id="oexam" value="' + (mem.examSet ? mem.exam : '') + '"></label>' +
      '<label class="field"><b>Taille du texte des fiches</b><select class="field-in" id="otexte">' + [['normal', 'Normale'], ['grand', 'Grande'], ['tresgrand', 'Très grande']].map(function (o) { return '<option value="' + o[0] + '"' + ((pf0.texte || 'normal') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><b>Questions de DEMS affichées par défaut</b><select class="field-in" id="oniv">' + [['DP', 'DEMS et pré-DEMS'], ['D', 'DEMS seulement'], ['P', 'Pré-DEMS seulement'], ['ALL', 'Toutes les épreuves']].map(function (o) { return '<option value="' + o[0] + '"' + ((pf0.niv || 'DP') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><b>Objectif de lecture quotidien</b><select class="field-in" id="oobj">' + [[0, 'Calculé selon la date d’examen'], [10, '10 pages par jour'], [20, '20 pages par jour'], [30, '30 pages par jour'], [45, '45 pages par jour'], [60, '60 pages par jour']].map(function (o) { return '<option value="' + o[0] + '"' + ((pf0.objectif || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '</div><p class="small muted" id="omsg"></p>';
    h += '<h2 class="sec" id="appli">Appli et hors ligne</h2><div id="offline"></div>';
    h += '<h2 class="sec">Affichage</h2><div class="row">' + [['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(function (o) { return '<button class="btn' + (mem.theme === o[0] ? ' on' : '') + '" data-th="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    h += '<h2 class="sec">Repartir de zéro</h2><p class="small muted">Efface toute la progression ' + (me ? 'de ce profil' : 'de ce navigateur') + ' (fiches apprises, révisions, notes).</p><button class="btn" id="breset">Tout effacer</button>';
    h += '<h2 class="sec">À propos des fiches</h2><p class="small">' + ORDER.length + ' fiches, ' + D.cards.length + ' questions, ' + nEx('clozes') + ' phrases à trous sur les chiffres, ' + D.chks.length + ' valeurs à vérifier, ' + D.devs.length + ' lectures déduites. Contenu tiré des cours et résumés du Dr Fréjuste Agboton, sous licence CC BY-NC-SA 4.0 ; énoncés d’examens reproduits à des fins pédagogiques.</p><p class="small muted">Mesure d’audience : ce site mesure sa fréquentation avec Umami, un outil hébergé sur nos propres serveurs, qui n’utilise aucun cookie et ne conserve pas votre adresse IP : seules des données agrégées (pages vues, provenance, type d’appareil) sont gardées. Les comptes (nom, adresse, progression) sont gardés sur ce même serveur, sans usage commercial ; chacun peut exporter ses données ou supprimer son compte dans « Mon compte ».</p>';
    main.innerHTML = h + '</div>';
    var dms = $('#dmsig'); if (dms) dms.addEventListener('toggle', function () { if (dms.open) mesSignalementsHtml($('#messig')); });
    $('#bexp').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(me ? profilFile() : mem)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = (me ? 'profil-' + normalize(me.nom).replace(/[^a-z0-9]+/g, '-') : 'progression') + '-revision-dems-' + today() + '.json'; document.body.appendChild(a); a.click(); a.remove();
      $('#msg').textContent = me ? 'Fichier du profil téléchargé. Sur l’autre appareil : écran de connexion, « Importer un profil ».' : 'Fichier de sauvegarde téléchargé.';
    });
    $('#fimp').addEventListener('change', function () {
      var file = this.files[0]; if (!file) return; var r = new FileReader();
      r.onload = function () { try { var o = JSON.parse(r.result); if (o && o.type === 'revision-dems-profil') o = o.mem; if (!o || o.v !== 1) throw 0; mem = normMem(o); save(); setTheme(); $('#msg').textContent = 'Sauvegarde importée.'; route(); } catch (e) { $('#msg').textContent = 'Ce fichier n’est pas une sauvegarde valide de Révision d’examen.'; } };
      r.readAsText(file);
    });
    $$('[data-th]').forEach(function (b) { b.addEventListener('click', function () { mem.theme = b.dataset.th; save(); setTheme(); route(); }); });
    renderOffline();
    (function () { // compte et options
      if (me && me.compte) { var fpw = $('#fpwd'); if (fpw) fpw.hidden = true; } // le mot de passe d'un compte se change dans « Mon compte »
      var om = $('#omsg'), dit = function (x) { if (om) om.textContent = x; };
      var bs = $('#bsync'); if (bs) bs.onclick = function () { syncPousser(true); dit('Synchronisation lancée.'); };
      var br = $('#breco'); if (br) br.onclick = function () { profils.current = null; saveProfils(); showAuth('login', me.id); };
      var bm = $('#bmkc'); if (bm) bm.onclick = function () { var src = me; profils.current = null; saveProfils(); showAuth('inscription', null, 'La progression du profil « ' + src.nom + ' » sera rattachée au nouveau compte.'); var s = $('#arat'); if (s) s.value = src.id; };
      var bg = $('#blogc'); if (bg) bg.onclick = function () { var src = me; profils.current = null; saveProfils(); showAuth('compte'); var s = $('#arat'); if (s) s.value = src.id; };
      var fc = $('#fcpwd'); if (fc) fc.onsubmit = function (e) {
        e.preventDefault(); var cm = $('#cpmsg'), a0 = $('#cp0').value, a1 = $('#cp1').value;
        if (a1.length < 8) { cm.textContent = '8 caractères au moins.'; return; }
        cm.textContent = 'Changement…';
        api('PATCH', 'collections/users/records/' + me.compte.id, { oldPassword: a0, password: a1, passwordConfirm: a1 }, me.compte.jeton)
          .then(function () { return compteConnecter(me.compte.email, a1); })
          .then(function (p2) { me = p2; cm.textContent = 'Mot de passe changé.'; fc.reset(); }, function (er) { cm.textContent = er.message; });
      };
      var arm = false, bd = $('#bdelc'); if (bd) bd.onclick = function () {
        if (!arm) { arm = true; bd.textContent = 'Confirmer : supprimer mon compte et ma progression du serveur'; bd.classList.add('primary'); return; }
        $('#delmsg').textContent = 'Suppression…';
        api('DELETE', 'collections/users/records/' + me.compte.id, null, me.compte.jeton).then(function () {
          lsDel(memKey()); profils.list = profils.list.filter(function (x) { return x.id !== me.id; }); profils.current = null; saveProfils(); mem = null; location.hash = '#/'; location.reload();
        }, function (er) { $('#delmsg').textContent = er.message; });
      };
      var on = $('#onom'); if (on) on.onchange = function () {
        var v = this.value.trim().replace(/\s+/g, ' '); if (v.length < 2 || !me) return dit('Nom trop court.');
        me.nom = v; saveProfils(); renderSide(parseRoute()); dit('Nom enregistré.');
        if (me.compte && me.compte.jeton) api('PATCH', 'collections/users/records/' + me.compte.id, { name: v }, me.compte.jeton).catch(function () { /* repris au prochain essai */ });
      };
      $('#oexam').onchange = function () { if (this.value) { mem.exam = this.value; mem.examSet = true; save(); renderSide(parseRoute()); dit('Date d’examen enregistrée.'); } };
      $('#otexte').onchange = function () { prefs().texte = this.value; save(); appliquerPrefs(); dit('Taille du texte enregistrée.'); };
      $('#oniv').onchange = function () { prefs().niv = this.value; save(); dit('Choix enregistré.'); };
      $('#oobj').onchange = function () { prefs().objectif = +this.value; save(); dit('Objectif enregistré.'); };
    })();
    if (params && params.appli) { var ap = $('#appli'); if (ap) ap.scrollIntoView(); }
    if (me) {
      $('#fpwd').addEventListener('submit', function (e) {
        e.preventDefault(); var pm = $('#pmsg'), n1 = $('#pw1').value;
        hashPwd(me.salt, $('#pw0').value).then(function (hh) {
          if (hh !== me.hash) { pm.textContent = 'Le mot de passe actuel est incorrect.'; return; }
          if (n1.length < 4) { pm.textContent = 'Le nouveau mot de passe doit faire 4 caractères au moins.'; return; }
          me.salt = rndHex(12); hashPwd(me.salt, n1).then(function (h2) { me.hash = h2; saveProfils(); pm.textContent = 'Mot de passe changé.'; $('#fpwd').reset(); });
        });
      });
      $('#blogout').addEventListener('click', logout);
      var armedP = false;
      $('#bdelp').addEventListener('click', function () {
        if (!armedP) { armedP = true; this.textContent = 'Confirmer : supprimer « ' + me.nom + ' » et sa progression'; this.classList.add('primary'); return; }
        lsDel(memKey()); profils.list = profils.list.filter(function (x) { return x.id !== me.id; }); profils.current = null; saveProfils(); mem = null; location.hash = '#/'; location.reload();
      });
    }
    var armed = false;
    $('#breset').addEventListener('click', function () {
      if (!armed) { armed = true; this.textContent = 'Confirmer : tout effacer'; this.classList.add('primary'); return; }
      var exam = mem.exam; mem = blank(); mem.exam = exam; save(); route();
    });
  }

  /* ================================================================== OUTILS D'ENTRAÎNEMENT */
  var QCM = {}, QBYF = {}, SUJ = {}, SBYF = {};
  (D.qcm || []).forEach(function (q) { QCM[q.id] = q; (QBYF[q.f] = QBYF[q.f] || []).push(q.id); });
  (D.sujets || []).forEach(function (s) { SUJ[s.id] = s; (SBYF[s.f] = SBYF[s.f] || []).push(s.id); });
  // Passages mis en doute par la relecture sans source sûre pour trancher (contenu/points-en-suspens.jsonl).
  var SUSP = {}; (D.susp || []).forEach(function (s) { (SUSP[s.f] = SUSP[s.f] || []).push(s); });
  var LET = ['A', 'B', 'C', 'D', 'E', 'F'];

  function learnedFiches() { return ORDER.filter(function (f) { return (mem.fiches[f] || {}).learned; }); }
  function scopeLabel(s) {
    if (!s || s === 'apprises') return 'fiches apprises';
    if (s === 'tout') return 'toutes les fiches';
    if (s === 'erreurs') return 'mes erreurs';
    if (s.indexOf('t:') === 0) return THEMES[s.slice(2)] ? THEMES[s.slice(2)].name : s;
    if (s.indexOf('c:') === 0) return CATS[s.slice(2)] ? CATS[s.slice(2)].name : s;
    if (s.indexOf('f:') === 0) return F[s.slice(2)] ? F[s.slice(2)].title : s;
    if (s.indexOf('p:') === 0) { var pp = parseP(s); return pp.p ? (pp.p.court || pp.p.titre) + (pp.d !== null ? ', ' + progDayName(pp.p, pp.d).toLowerCase() : '') : s; }
    return s;
  }
  function scopeFiches(s) {
    if (!s || s === 'apprises') return learnedFiches();
    if (s === 'tout' || s === 'erreurs') return ORDER.slice();
    if (s.indexOf('t:') === 0) return (THEMES[s.slice(2)] || { all: [] }).all;
    if (s.indexOf('c:') === 0) { var c = CATS[s.slice(2)]; return c ? [].concat.apply([], c.themes.map(function (t) { return t.all; })) : []; }
    if (s.indexOf('f:') === 0) return [s.slice(2)];
    if (s.indexOf('p:') === 0) { var pp = parseP(s); return pp.p ? progFiches(pp.p, pp.d) : []; }
    return [];
  }
  function qcmPool(s, niveau) {
    var out = [];
    if (s === 'erreurs') out = Object.keys(mem.qcm).filter(function (id) { return QCM[id] && mem.qcm[id].lastOk === false; });
    else if (s && s.indexOf('p:') === 0) { var pp = parseP(s); out = pp.p ? progQcm(pp.p, pp.d) : []; }
    else scopeFiches(s).forEach(function (f) { out = out.concat(QBYF[f] || []); });
    if (niveau && niveau !== 'tous') out = out.filter(function (id) { return String(QCM[id].niveau) === String(niveau); });
    return out;
  }
  function scoreQ(q, sel) {
    var a = sel.slice().sort(), b = q.bonnes.slice().sort();
    if (a.length === b.length && a.every(function (x, i) { return x === b[i]; })) return 1;
    if (q.type !== 'multiple') return 0;
    var disc = 0; for (var i = 0; i < q.choix.length; i++) if ((sel.indexOf(i) >= 0) !== (q.bonnes.indexOf(i) >= 0)) disc++;
    return disc === 1 ? .5 : 0;
  }
  function recordQ(id, sc) {
    var k = mem.qcm[id] || { n: 0, ok: 0 };
    k.n++; if (sc === 1) k.ok++; k.last = today(); k.lastOk = sc === 1; mem.qcm[id] = k; logToday('qcm');
  }
  function themeOptions(sel, withCats) {
    var h = '';
    D.cats.forEach(function (c) {
      h += '<optgroup label="' + esc(c.name) + '">';
      if (withCats && c.themes.length > 1) h += '<option value="c:' + c.id + '"' + (sel === 'c:' + c.id ? ' selected' : '') + '>Toute la catégorie</option>';
      c.themes.forEach(function (t) { h += '<option value="t:' + t.id + '"' + (sel === 't:' + t.id ? ' selected' : '') + '>' + esc(t.short) + '</option>'; });
      h += '</optgroup>';
    });
    return h;
  }
  function scopeSelect(id, sel) {
    return '<select class="field-in" id="' + id + '">' +
      '<option value="apprises"' + (sel === 'apprises' ? ' selected' : '') + '>Fiches apprises</option>' +
      '<option value="tout"' + (sel === 'tout' ? ' selected' : '') + '>Toutes les fiches</option>' +
      '<option value="erreurs"' + (sel === 'erreurs' ? ' selected' : '') + '>Mes erreurs</option>' + progOptions(sel) + themeOptions(sel, true) + '</select>';
  }
  function progOptions(sel) {
    var ps = progs(); if (!ps.length) return '';
    return '<optgroup label="Programmes">' + ps.map(function (p) { var v = 'p:' + p.id; return '<option value="' + v + '"' + (sel === v ? ' selected' : '') + '>' + esc(p.court || p.titre) + ' (tout)</option>' + p.jours.map(function (j, k) { var w = v + ':' + k; return '<option value="' + w + '"' + (sel === w ? ' selected' : '') + '>' + esc((p.court || p.titre) + ', ' + progDayName(p, k).toLowerCase()) + '</option>'; }).join(''); }).join('') + '</optgroup>';
  }
  function qcmCard(q, st, opts) { // opts: {feedback:bool, n, total}
    var h = '<div class="card qcm"><div class="src"><a href="' + link(q.f) + '">' + F[q.f].th + '</a><span class="muted">, niveau ' + (q.niveau || 1) + '</span></div>';
    h += '<div class="q">' + qt(q.q) + '</div><div class="muted small">' + (q.type === 'multiple' ? 'Plusieurs réponses possibles' : 'Une seule réponse') + '</div><ol class="opts">';
    q.choix.forEach(function (c, i) {
      var on = st.sel.indexOf(i) >= 0, cls = on ? ' on' : '';
      if (opts.feedback) { var good = q.bonnes.indexOf(i) >= 0; cls += good ? (on ? ' ok' : ' miss') : (on ? ' ko' : ''); }
      h += '<li><button class="opt' + cls + '" data-o="' + i + '"' + (opts.feedback ? ' disabled' : '') + '><span class="let">' + LET[i] + '</span><span>' + qt(c) + '</span></button></li>';
    });
    h += '</ol>';
    if (opts.feedback) {
      var sc = scoreQ(q, st.sel);
      h += '<div class="verdict ' + (sc === 1 ? 'good' : sc ? 'half' : 'bad') + '">' + (sc === 1 ? 'Juste.' : sc ? 'Presque : une erreur (½ point).' : 'Faux. Bonne réponse : ' + q.bonnes.map(function (b) { return LET[b]; }).join(', ') + '.') + '</div>';
      if (q.explication) h += '<div class="expl">' + qt(q.explication) + '</div>';
      h += '<p class="small"><button class="linkbtn" data-signal="qcm:' + q.id + '" data-titre="QCM de la fiche « ' + esc(F[q.f].title) + ' »">Signaler une erreur dans ce QCM</button></p>';
    }
    return h;
  }
  function bindOpts(st, onChange) {
    $$('button.opt[data-o]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.dataset.o, q = st.q;
        if (q.type === 'multiple') { var k = st.sel.indexOf(i); if (k >= 0) st.sel.splice(k, 1); else st.sel.push(i); }
        else st.sel = [i];
        onChange();
      });
    });
  }

  /* ---------------------------------------------------------------- QCM d'entraînement */
  var quiz = null;
  function pageQcm(params) {
    var s = params.s, go = params.go;
    if (s && go && (!quiz || quiz.key !== s + '|' + (params.niv || '') + '|' + (params.n || ''))) {
      var pool = shuffle(qcmPool(s, params.niv));
      var n = params.n === 'tout' ? pool.length : Math.min(pool.length, +(params.n || (s.indexOf('f:') === 0 ? pool.length : 20)));
      quiz = { key: s + '|' + (params.niv || '') + '|' + (params.n || ''), scope: s, list: pool.slice(0, n), i: 0, sel: [], checked: false, res: [] };
    }
    if (!quiz || !s || !go) return qcmConfig(params);
    renderQuiz();
  }
  function qcmConfig(params) {
    var learnedN = learnedFiches().length, errN = qcmPool('erreurs').length;
    var h = '<div class="page"><h1 class="title">QCM</h1><p class="lede">' + D.qcm.length + ' QCM rédigés à partir de vos fiches, avec correction expliquée. Réponse unique ou multiple ; une erreur sur un QCM multiple vaut ½ point.</p>';
    h += '<div class="panel"><div class="grid2"><label class="field"><b>Sur quoi ?</b>' + scopeSelect('qs', params.s || (learnedN ? 'apprises' : 'tout')) + '</label>' +
      '<label class="field"><b>Combien ?</b><select class="field-in" id="qn"><option>10</option><option selected>20</option><option>40</option><option value="tout">Tout</option></select></label>' +
      '<label class="field"><b>Niveau</b><select class="field-in" id="qniv"><option value="tous">Tous</option><option value="1">1 : connaissance</option><option value="2">2 : association, chiffres</option><option value="3">3 : raisonnement, cas</option></select></label></div>';
    h += '<div class="row" style="margin-top:14px"><button class="btn primary" id="qgo">Commencer</button><span class="muted small" id="qcount"></span></div></div>';
    h += '<h2 class="sec">Raccourcis</h2><div class="row">';
    h += '<a class="btn" href="#/qcm?s=' + (learnedN ? 'apprises' : 'tout') + '&n=20&go=1">20 QCM ' + (learnedN ? 'sur mes fiches apprises' : 'au hasard') + '</a>';
    if (errN) h += '<a class="btn" href="#/qcm?s=erreurs&n=tout&go=1">Refaire mes ' + errN + ' QCM ratés</a>';
    h += '<a class="btn" href="#/examen">Examen blanc chronométré</a></div>';
    h += '<h2 class="sec">Par thème</h2><table class="plain"><thead><tr><th>Thème</th><th class="n">QCM</th><th class="n">Faits</th><th class="n">Réussite</th><th></th></tr></thead><tbody>';
    D.cats.forEach(function (c) {
      c.themes.forEach(function (t) {
        var ids = qcmPool('t:' + t.id); if (!ids.length) return;
        var done = ids.filter(function (id) { return mem.qcm[id]; }), ok = done.filter(function (id) { return mem.qcm[id].lastOk; }).length;
        h += '<tr><td>' + esc(t.name) + '</td><td class="n">' + ids.length + '</td><td class="n">' + done.length + '</td><td class="n">' + (done.length ? Math.round(100 * ok / done.length) + ' %' : '–') + '</td><td><a href="#/qcm?s=t:' + t.id + '&n=20&go=1">S’entraîner</a></td></tr>';
      });
    });
    main.innerHTML = h + '</tbody></table></div>';
    function upd() { $('#qcount').textContent = qcmPool($('#qs').value, $('#qniv').value).length + ' QCM disponibles.'; }
    ['qs', 'qniv'].forEach(function (id) { $('#' + id).addEventListener('change', upd); }); upd();
    $('#qgo').addEventListener('click', function () { quiz = null; location.hash = '#/qcm?s=' + encodeURIComponent($('#qs').value) + '&n=' + $('#qn').value + '&niv=' + $('#qniv').value + '&go=1'; });
  }
  function renderQuiz() {
    var z = quiz, h = '<div class="page"><h1 class="title">QCM : ' + esc(scopeLabel(z.scope)) + '</h1>';
    if (!z.list.length) { main.innerHTML = h + '<div class="empty">Aucun QCM dans cette sélection. <a href="#/qcm">Choisir une autre sélection</a></div></div>'; return; }
    if (z.i >= z.list.length) return quizEnd();
    var q = QCM[z.list[z.i]]; z.q = q;
    h += '<div class="muted small">' + (z.i + 1) + ' sur ' + z.list.length + (z.res.length ? ', score ' + fmtScore(z.res) : '') + '</div><div class="progress"><span style="width:' + Math.round(100 * z.i / z.list.length) + '%"></span></div>';
    h += qcmCard(q, z, { feedback: z.checked });
    h += '<div class="actions row">' + (z.checked ? '<button class="btn primary" id="qnext">Question suivante <kbd>Entrée</kbd></button>' : '<button class="btn primary" id="qcheck"' + (z.sel.length ? '' : ' disabled') + '>Valider <kbd>Entrée</kbd></button>') +
      '<a class="btn" href="#/qcm">Arrêter</a></div></div></div>';
    main.innerHTML = h;
    bindOpts(z, renderQuiz);
    var c = $('#qcheck'); if (c) c.addEventListener('click', quizCheck);
    var n = $('#qnext'); if (n) { n.addEventListener('click', quizNext); n.focus(); }
  }
  function fmtScore(res) { var s = res.reduce(function (a, r) { return a + r.sc; }, 0); return (Math.round(s * 2) / 2).toString().replace('.', ',') + ' / ' + res.length; }
  function quizCheck() { var z = quiz; if (!z || z.checked || !z.sel.length) return; var sc = scoreQ(z.q, z.sel); recordQ(z.q.id, sc); z.res.push({ id: z.q.id, sel: z.sel.slice(), sc: sc }); z.checked = true; save(); renderQuiz(); }
  function quizNext() { var z = quiz; if (!z || !z.checked) return; z.i++; z.sel = []; z.checked = false; renderQuiz(); window.scrollTo(0, 0); }
  function quizEnd() {
    var z = quiz, wrong = z.res.filter(function (r) { return r.sc < 1; });
    var h = '<div class="page"><h1 class="title">Résultat : ' + fmtScore(z.res) + '</h1><p class="lede">' + esc(scopeLabel(z.scope)) + ', ' + plural(z.res.length, 'question') + '. ' + (wrong.length ? plural(wrong.length, 'erreur') + ' à revoir ci-dessous.' : 'Aucune erreur.') + '</p>';
    h += encHtml(encScore(z.res.reduce(function (a, r) { return a + r.sc; }, 0) / Math.max(1, z.res.length)));
    h += '<div class="row">' + (wrong.length ? '<button class="btn primary" id="qredo">Refaire mes erreurs</button>' : '') + '<a class="btn" href="#/qcm">Nouvelle série</a><a class="btn" href="#/">Retour à aujourd’hui</a></div>';
    h += reviewList(wrong);
    main.innerHTML = h + '</div>';
    var b = $('#qredo'); if (b) b.addEventListener('click', function () { var ids = wrong.map(function (r) { return r.id; }); quiz = { key: 'redo', scope: z.scope, list: shuffle(ids), i: 0, sel: [], checked: false, res: [] }; renderQuiz(); });
    renderSide(parseRoute());
  }
  function reviewList(items) {
    if (!items.length) return '';
    return '<h2 class="sec">Corrections</h2><div class="list">' + items.map(function (r) {
      var q = QCM[r.id];
      return '<div class="it"><span></span><div><div class="ttl">' + qt(q.q) + '</div><ol class="opts small">' + q.choix.map(function (c, i) {
        var good = q.bonnes.indexOf(i) >= 0, on = r.sel.indexOf(i) >= 0;
        return '<li class="' + (good ? 'okt' : on ? 'kot' : '') + '"><b>' + LET[i] + '</b> ' + qt(c) + (good ? ' ✓' + (r.sel.length && !on ? ' <span class="muted">(oubliée)</span>' : '') : on ? ' ✗' : '') + '</li>';
      }).join('') + '</ol>' + (q.explication ? '<div class="ctx">' + qt(q.explication) + '</div>' : '') + '<div class="small"><a href="' + link(q.f) + '">' + F[q.f].th + '</a> · <button class="linkbtn" data-signal="qcm:' + q.id + '" data-titre="QCM de la fiche « ' + esc(F[q.f].title) + ' »">Signaler une erreur</button></div></div></div>';
    }).join('') + '</div>';
  }

  /* ---------------------------------------------------------------- examen blanc */
  var exam = null, examTimer = null;
  function pageExamen(params) {
    if (exam && params.go) return renderExam();
    var learnedN = learnedFiches().length;
    var h = '<div class="page"><h1 class="title">Examen blanc</h1><p class="lede">Conditions réelles : QCM tirés au hasard, chronomètre, aucune correction avant la fin. Résultats par thème et corrections à la fin.</p>';
    if (exam && !exam.done) h += '<p class="nb">Un examen est en cours (' + mmss(examLeft()) + ' restantes). <a href="#/examen?go=1">Reprendre l’examen</a></p>';
    h += '<div class="panel"><div class="grid2"><label class="field"><b>Sur quoi ?</b>' + scopeSelect('es', params.s || (learnedN >= 10 ? 'apprises' : 'tout')) + '</label>' +
      '<label class="field"><b>Nombre de QCM</b><select class="field-in" id="en"><option>20</option><option selected>40</option><option>60</option><option>100</option></select></label>' +
      '<label class="field"><b>Temps par QCM</b><select class="field-in" id="et"><option value="45">45 s</option><option value="60" selected>1 min</option><option value="90">1 min 30</option></select></label>' +
      '<label class="field check"><input type="checkbox" id="esuj" checked> Enchaîner avec un sujet rédactionnel</label></div>';
    h += '<div class="row" style="margin-top:14px"><button class="btn primary" id="ego">Démarrer l’examen</button></div></div>';
    var hist = (mem.exams || []).slice(-10).reverse();
    if (hist.length) {
      h += '<h2 class="sec">Mes examens blancs</h2><table class="plain"><thead><tr><th>Date</th><th>Périmètre</th><th class="n">Note /20</th><th class="n">Score</th><th class="n">Durée</th></tr></thead><tbody>' +
        hist.map(function (x) { return '<tr><td>' + fdate(x.date) + '</td><td>' + esc(x.label) + '</td><td class="n"><b>' + (Math.round(20 * x.score / x.n * 10) / 10).toString().replace('.', ',') + '</b></td><td class="n">' + String(x.score).replace('.', ',') + ' / ' + x.n + '</td><td class="n">' + Math.round(x.dur / 60) + ' min</td></tr>'; }).join('') + '</tbody></table>';
    }
    main.innerHTML = h + '</div>';
    $('#ego').addEventListener('click', function () {
      var s = $('#es').value, n = +$('#en').value, per = +$('#et').value, pool = shuffle(qcmPool(s));
      if (!pool.length) { alertBox('Aucun QCM dans cette sélection.'); return; }
      var list = pool.slice(0, n);
      exam = { scope: s, label: scopeLabel(s), list: list, ans: {}, flag: {}, i: 0, start: Date.now(), limit: list.length * per, sujet: $('#esuj').checked, done: false };
      location.hash = '#/examen?go=1';
    });
  }
  function alertBox(m) { var p = document.createElement('p'); p.className = 'nb'; p.textContent = m; main.querySelector('.page').appendChild(p); }
  function examLeft() { return Math.max(0, exam.limit - Math.round((Date.now() - exam.start) / 1000)); }
  function mmss(s) { return Math.floor(s / 60) + ':' + pad(s % 60); }
  function renderExam() {
    var x = exam; if (x.done) return examResults();
    clearInterval(examTimer);
    examTimer = setInterval(function () { var el = $('#etime'); if (!exam || exam.done) { clearInterval(examTimer); return; } if (!el) return; var l = examLeft(); el.textContent = mmss(l); el.classList.toggle('late', l < 120); if (!l) examFinish(); }, 1000);
    var q = QCM[x.list[x.i]], st = { q: q, sel: (x.ans[q.id] || []).slice() };
    var answered = Object.keys(x.ans).filter(function (k) { return x.ans[k].length; }).length;
    var h = '<div class="page wide"><div class="exambar"><b>Examen blanc</b><span class="muted">' + esc(x.label) + '</span><span class="muted">' + answered + ' / ' + x.list.length + ' répondues</span><span class="timer num" id="etime">' + mmss(examLeft()) + '</span><button class="btn" id="efin">Terminer et corriger</button></div>';
    h += '<div class="examgrid">' + x.list.map(function (id, i) { return '<button class="qn' + (i === x.i ? ' cur' : '') + ((x.ans[id] || []).length ? ' done' : '') + (x.flag[id] ? ' flag' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>'; }).join('') + '</div>';
    h += '<div class="examq"><div class="muted small">Question ' + (x.i + 1) + ' sur ' + x.list.length + '</div>' + qcmCard(q, st, { feedback: false }).replace('<div class="src"><a href="' + link(q.f) + '">' + F[q.f].th + '</a>', '<div class="src"><span>' + esc(THEMES[F[q.f].theme].short) + '</span>');
    h += '<div class="actions row"><button class="btn" id="eprev"' + (x.i ? '' : ' disabled') + '>Précédente</button><button class="btn primary" id="enext">' + (x.i < x.list.length - 1 ? 'Suivante <kbd>Entrée</kbd>' : 'Revoir la grille') + '</button><button class="btn" id="eflag">' + (x.flag[q.id] ? 'Retirer le marque-page' : 'Marquer pour y revenir') + '</button></div></div></div></div>';
    main.innerHTML = h;
    bindOpts(st, function () { x.ans[q.id] = st.sel.slice(); renderExam(); });
    $$('.examgrid .qn').forEach(function (b) { b.addEventListener('click', function () { x.i = +b.dataset.i; renderExam(); }); });
    $('#eprev').addEventListener('click', function () { if (x.i) { x.i--; renderExam(); } });
    $('#enext').addEventListener('click', examNext);
    $('#eflag').addEventListener('click', function () { x.flag[q.id] = !x.flag[q.id]; renderExam(); });
    var armed = false;
    $('#efin').addEventListener('click', function () {
      var left = x.list.length - Object.keys(x.ans).filter(function (k) { return x.ans[k].length; }).length;
      if (left && !armed) { armed = true; this.textContent = left + ' sans réponse : confirmer'; this.classList.add('primary'); return; }
      examFinish();
    });
  }
  function examNext() { var x = exam; if (!x || x.done) return; if (x.i < x.list.length - 1) { x.i++; renderExam(); } else { var first = x.list.findIndex(function (id) { return !(x.ans[id] || []).length; }); x.i = first >= 0 ? first : 0; renderExam(); } }
  function examFinish() {
    var x = exam; if (!x || x.done) return; clearInterval(examTimer);
    x.done = true; x.dur = Math.round((Date.now() - x.start) / 1000);
    x.res = x.list.map(function (id) { var sel = x.ans[id] || [], sc = sel.length ? scoreQ(QCM[id], sel) : 0; recordQ(id, sc); return { id: id, sel: sel, sc: sc }; });
    var score = x.res.reduce(function (a, r) { return a + r.sc; }, 0), by = {};
    x.res.forEach(function (r) { var t = F[QCM[r.id].f].theme; by[t] = by[t] || [0, 0]; by[t][0] += r.sc; by[t][1]++; });
    mem.exams = mem.exams || []; mem.exams.push({ date: today(), label: x.label, n: x.res.length, score: score, dur: x.dur, by: by }); logToday('exam'); save();
    examResults(); renderSide(parseRoute());
  }
  function examResults() {
    var x = exam, last = mem.exams[mem.exams.length - 1], wrong = x.res.filter(function (r) { return r.sc < 1; });
    var note = Math.round(20 * last.score / last.n * 10) / 10;
    var h = '<div class="page"><h1 class="title">Examen blanc : ' + String(note).replace('.', ',') + ' / 20</h1><p class="lede">' + String(last.score).replace('.', ',') + (last.score > 1 ? ' points' : ' point') + ' sur ' + last.n + ' en ' + (last.dur < 60 ? 'moins d’une minute' : Math.round(last.dur / 60) + ' min') + '. ' + esc(x.label) + '.</p>';
    h += encHtml(encourager('fin_examen_blanc'));
    h += '<h2 class="sec">Par thème</h2><table class="plain"><thead><tr><th>Thème</th><th class="n">Score</th><th>Réussite</th></tr></thead><tbody>';
    Object.keys(last.by).sort(function (a, b) { return last.by[a][0] / last.by[a][1] - last.by[b][0] / last.by[b][1]; }).forEach(function (t) {
      var v = last.by[t], p = Math.round(100 * v[0] / v[1]);
      h += '<tr><td><a href="#/theme/' + t + '">' + esc(THEMES[t].name) + '</a></td><td class="n">' + String(v[0]).replace('.', ',') + ' / ' + v[1] + '</td><td><div class="bar"><span class="' + (p < 50 ? 'lo' : '') + '" style="width:' + p + '%"></span></div></td></tr>';
    });
    h += '</tbody></table>';
    h += '<div class="row" style="margin-top:16px">' + (x.sujet ? '<a class="btn primary" href="#/sujet/' + pickSujet(x.scope) + '?examen=1">Passer au sujet rédactionnel</a>' : '') + '<a class="btn" href="#/examen">Nouvel examen</a><a class="btn" href="#/qcm?s=erreurs&n=tout&go=1">Refaire mes erreurs</a></div>';
    h += reviewList(wrong);
    main.innerHTML = h + '</div>';
  }

  /* ---------------------------------------------------------------- sujets rédactionnels */
  function pickSujet(scope) {
    if (scope && scope.indexOf('p:') === 0) { var pp = parseP(scope); if (pp.p) return pickFrom(progSujets(pp.p, pp.d)); }
    var fids = scopeFiches(scope || 'apprises'); if (!fids.length) fids = ORDER;
    var ids = []; fids.forEach(function (f) { ids = ids.concat(SBYF[f] || []); });
    if (!ids.length) ids = Object.keys(SUJ);
    ids.sort(function (a, b) { return ((mem.sujets[a] || {}).tries || []).length - ((mem.sujets[b] || {}).tries || []).length; });
    var few = ids.filter(function (i) { return ((mem.sujets[i] || {}).tries || []).length === ((mem.sujets[ids[0]] || {}).tries || []).length; });
    return few[Math.floor(Math.random() * few.length)];
  }
  function pageSujets(params) {
    var h = '<div class="page"><h1 class="title">Sujets rédactionnels</h1><p class="lede">' + Object.keys(SUJ).length + ' sujets type examen avec leur plan attendu. Rédigez votre plan en temps limité, puis cochez les points que vous aviez.</p>';
    h += '<div class="row"><a class="btn primary" href="#/sujet/' + pickSujet('apprises') + '">Sujet au hasard (fiches apprises)</a><a class="btn" href="#/sujet/' + pickSujet('tout') + '">Sujet au hasard (tout)</a></div>';
    D.cats.forEach(function (c) {
      var rows = '';
      c.themes.forEach(function (t) { t.all.forEach(function (f) { (SBYF[f] || []).forEach(function (sid) { var s = SUJ[sid], tr = (mem.sujets[sid] || {}).tries || []; var best = tr.length ? Math.max.apply(null, tr.map(function (x) { return Math.round(100 * x.s / x.m); })) : null; rows += '<div class="it"><span class="dot"' + (best !== null ? ' style="background:' + lut(best / 100) + '"' : '') + '></span><div><a class="ttl" href="#/sujet/' + sid + '">' + qt(s.sujet) + '</a><div class="small muted">' + s.duree + ' min' + (tr.length ? ', ' + plural(tr.length, 'essai') + ', meilleur ' + best + ' %' : '') + '</div></div></div>'; }); }); });
      if (rows) h += '<h2 class="sec">' + esc(c.name) + '</h2><div class="list">' + rows + '</div>';
    });
    main.innerHTML = h + '</div>';
  }
  var sujTimer = null;
  function pageSujet(sid, params) {
    var s = SUJ[sid]; if (!s) return pageSujets({});
    var st = mem.sujets[sid] = mem.sujets[sid] || { tries: [], draft: '' };
    var h = '<div class="page"><div class="crumbs"><a href="#/sujets">Sujets rédactionnels</a> / <a href="' + link(s.f) + '">' + F[s.f].th + '</a></div><h1 class="title">' + qt(s.sujet) + '</h1>';
    h += '<div class="row"><span class="timer num" id="stime">' + s.duree + ':00</span><button class="btn" id="sstart">Lancer le chrono (' + s.duree + ' min)</button><span class="muted small">Rédigez votre plan détaillé : parties, sous-parties, chiffres clés.</span></div>';
    h += '<textarea class="draft" id="sdraft" placeholder="I. Introduction&#10;   - …&#10;II. …">' + esc(st.draft || '') + '</textarea>';
    h += '<div class="row"><button class="btn" id="sdict">Dicter</button><span class="status" id="sdst"></span></div>';
    h += '<div class="row"><button class="btn primary" id="sreveal">Afficher le plan attendu</button><a class="btn" href="#/sujet/' + pickSujet('apprises') + '">Autre sujet</a></div>';
    h += '<div id="splan" hidden><h2 class="sec">Plan attendu : cochez ce que vous aviez</h2><div class="plancheck">' + s.plan.map(function (p, i) {
      return '<div class="pp"><b>' + qt(p.partie) + '</b><ul>' + p.points.map(function (pt, j) { return '<li><label><input type="checkbox" data-k="' + i + '-' + j + '"> ' + qt(pt) + '</label></li>'; }).join('') + '</ul></div>';
    }).join('') + '</div><div class="row"><button class="btn primary" id="ssave">Enregistrer mon score</button><span id="sscore" class="muted"></span></div></div>';
    if (st.tries.length) h += '<p class="small muted">Essais précédents : ' + st.tries.map(function (t) { return fdate(t.d) + ' (' + Math.round(100 * t.s / t.m) + ' %)'; }).join(', ') + '.</p>';
    main.innerHTML = h + '</div>';
    var ta = $('#sdraft'), tmo; ta.addEventListener('input', function () { clearTimeout(tmo); tmo = setTimeout(function () { st.draft = ta.value; save(); }, 400); });
    attachDictation(ta, $('#sdict'), $('#sdst'));
    clearInterval(sujTimer);
    function startTimer() {
      var end = Date.now() + s.duree * 60000; $('#sstart').disabled = true;
      sujTimer = setInterval(function () { var el = $('#stime'); if (!el) { clearInterval(sujTimer); return; } var l = Math.max(0, Math.round((end - Date.now()) / 1000)); el.textContent = mmss(l); el.classList.toggle('late', l < 120); if (!l) { clearInterval(sujTimer); beep(); el.textContent = 'Temps écoulé'; } }, 1000);
    }
    $('#sstart').addEventListener('click', startTimer);
    if (params.examen) startTimer();
    $('#sreveal').addEventListener('click', function () { $('#splan').hidden = false; $('#splan').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    function cnt() { var all = $$('#splan input[type=checkbox]'), ok = all.filter(function (c) { return c.checked; }).length; $('#sscore').textContent = ok + ' / ' + all.length + ' points (' + Math.round(100 * ok / all.length) + ' %)'; return [ok, all.length]; }
    $$('#splan input[type=checkbox]').forEach(function (c) { c.addEventListener('change', cnt); }); cnt();
    $('#ssave').addEventListener('click', function () { var r = cnt(); st.tries.push({ d: today(), s: r[0], m: r[1] }); logToday('sujet'); save(); this.textContent = 'Score enregistré'; this.disabled = true; });
  }

  /* ---------------------------------------------------------------- carnet d'erreurs */
  function pageErreurs() {
    var qe = qcmPool('erreurs'), ce = Object.keys(mem.cards).filter(function (c) { return CARD[c] && mem.cards[c].lapses > 0; }).sort(function (a, b) { return mem.cards[b].lapses - mem.cards[a].lapses; });
    var ze = D.clozes.filter(function (z) { var k = mem.clozes[z.id]; return k && k.miss > (k.ok || 0); });
    var h = '<div class="page"><h1 class="title">Carnet d’erreurs</h1><p class="lede">Tout ce que vous avez raté récemment, au même endroit. Une erreur disparaît dès que vous réussissez la question.</p>';
    h += '<div class="row"><a class="btn primary' + (qe.length ? '' : ' disabled') + '" href="#/qcm?s=erreurs&n=tout&go=1">Refaire les QCM ratés (' + qe.length + ')</a><a class="btn" href="#/chiffres?portee=erreurs">Revoir les chiffres ratés (' + ze.length + ')</a><a class="btn" href="#/revision">Réviser les questions dues</a></div>';
    if (!qe.length && !ce.length && !ze.length) { main.innerHTML = h + '<div class="empty" style="margin-top:20px">Aucune erreur enregistrée pour l’instant.</div></div>'; return; }
    if (qe.length) h += '<h2 class="sec">QCM ratés</h2>' + reviewList(qe.slice(0, 40).map(function (id) { return { id: id, sel: [] }; })).replace('<h2 class="sec">Corrections</h2>', '');
    if (ce.length) h += '<h2 class="sec">Questions de révision les plus ratées</h2><div class="list">' + ce.slice(0, 30).map(function (cid) { var c = CARD[cid]; return '<div class="it"><span class="small muted num">' + mem.cards[cid].lapses + '×</span><div><div class="ttl">' + c.q + '</div><div class="ctx">' + c.a + '</div><div class="small"><a href="' + link(c.f) + '">' + F[c.f].th + '</a></div></div></div>'; }).join('') + '</div>';
    if (ze.length) h += '<h2 class="sec">Chiffres à revoir</h2><div class="list">' + ze.slice(0, 40).map(function (z) { return '<div class="it"><span></span><div class="ctx">' + esc(z.b) + ' <b class="v">' + esc(z.v) + '</b> ' + esc(z.a) + ' <a class="small" href="' + link(z.f) + '">' + F[z.f].th + '</a></div></div>'; }).join('') + '</div>';
    main.innerHTML = h + '</div>';
  }

  /* ---------------------------------------------------------------- statistiques */
  function pageStats() {
    var learned = learnedFiches().length, qdone = Object.keys(mem.qcm).filter(function (id) { return QCM[id]; }), qok = qdone.filter(function (id) { return mem.qcm[id].lastOk; }).length;
    var solid = Object.keys(mem.cards).filter(function (c) { return CARD[c] && mem.cards[c].int >= 21; }).length;
    var h = '<div class="page wide"><h1 class="title">Statistiques</h1>' + (me ? '<p class="lede">Profil de ' + esc(me.nom) + '</p>' : '');
    h += '<div class="kpis"><div><b>' + learned + '</b><span>/ ' + ORDER.length + ' fiches apprises</span></div><div><b>' + qdone.length + '</b><span>/ ' + D.qcm.length + ' QCM faits</span></div><div><b>' + (qdone.length ? Math.round(100 * qok / qdone.length) + ' %' : '–') + '</b><span>de réussite aux QCM</span></div><div><b>' + solid + '</b><span>questions solides</span></div><div><b>' + (mem.exams || []).length + '</b><span>examens blancs</span></div></div>';
    // activité 21 jours (SVG)
    var days = []; for (var i = 20; i >= 0; i--) days.push(addDays(today(), -i));
    var keys = [['learned', 'Fiches', 'var(--lut2)', 5], ['cards', 'Questions', 'var(--teal)', 1], ['qcm', 'QCM', 'var(--lut3)', 1], ['clozes', 'Chiffres', 'var(--muted)', 1]];
    var tot = days.map(function (d) { var l = mem.log[d] || {}; return keys.reduce(function (s, k) { return s + (l[k[0]] || 0) * k[3]; }, 0); }), mx = Math.max.apply(null, tot.concat([10]));
    var W = 840, H = 160, bw = W / days.length;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + (H + 22) + '" class="chart" role="img" aria-label="Activité des 21 derniers jours">';
    days.forEach(function (d, i) {
      var l = mem.log[d] || {}, y = H;
      keys.forEach(function (k) { var v = (l[k[0]] || 0) * k[3]; if (!v) return; var hh = v / mx * (H - 8); y -= hh; svg += '<rect x="' + (i * bw + 3) + '" y="' + y + '" width="' + (bw - 6) + '" height="' + hh + '" fill="' + k[2] + '" rx="2"><title>' + fdate(d) + ' : ' + (l[k[0]] || 0) + ' ' + k[1].toLowerCase() + '</title></rect>'; });
      if (i % 3 === 0) svg += '<text x="' + (i * bw + bw / 2) + '" y="' + (H + 16) + '" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">' + fdate(d) + '</text>';
    });
    if (!tot.some(function (t) { return t; })) svg += '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" font-size="14" fill="currentColor" opacity=".55">Votre activité s’affichera ici dès vos premières révisions.</text>';
    svg += '</svg>';
    h += '<h2 class="sec">Activité des 3 dernières semaines</h2><div class="panel">' + svg + '<div class="legend">' + keys.map(function (k) { return '<span class="sw" style="background:' + k[2] + '"></span>' + k[1] + (k[3] > 1 ? ' (×' + k[3] + ')' : ''); }).join('') + '</div></div>';
    // par thème
    var rows = [];
    D.cats.forEach(function (c) { c.themes.forEach(function (t) {
      var fl = t.all.filter(function (f) { return (mem.fiches[f] || {}).learned; }).length, ids = qcmPool('t:' + t.id), dn = ids.filter(function (id) { return mem.qcm[id]; }), ok = dn.filter(function (id) { return mem.qcm[id].lastOk; }).length;
      rows.push({ t: t, fl: fl, n: t.all.length, q: ids.length, dn: dn.length, p: dn.length ? Math.round(100 * ok / dn.length) : null });
    }); });
    var weak = rows.filter(function (r) { return r.p !== null && r.dn >= 5; }).sort(function (a, b) { return a.p - b.p; }).slice(0, 5);
    if (weak.length) h += '<h2 class="sec">Points faibles</h2><div class="list">' + weak.map(function (r) { return '<div class="it"><b class="num">' + r.p + ' %</b><div><a class="ttl" href="#/theme/' + r.t.id + '">' + esc(r.t.name) + '</a><div class="small"><a href="#/qcm?s=t:' + r.t.id + '&n=20&go=1">20 QCM sur ce thème</a></div></div></div>'; }).join('') + '</div>';
    h += '<h2 class="sec">Par thème</h2><table class="plain"><thead><tr><th>Thème</th><th class="n">Fiches apprises</th><th class="n">QCM faits</th><th>Réussite QCM</th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr><td><a href="#/theme/' + r.t.id + '">' + esc(r.t.name) + '</a></td><td class="n">' + r.fl + ' / ' + r.n + '</td><td class="n">' + r.dn + ' / ' + r.q + '</td><td>' + (r.p === null ? '<span class="muted small">–</span>' : '<div class="bar"><span class="' + (r.p < 50 ? 'lo' : '') + '" style="width:' + r.p + '%"></span></div>') + '</td></tr>';
    }).join('') + '</tbody></table>';
    main.innerHTML = h + '</div>';
  }

  /* ---------------------------------------------------------------- bibliothèque PDF */
  function pagePdf() {
    var P = D.pdf || {};
    var h = '<div class="page"><h1 class="title">Fiches en PDF</h1><p class="lede">Pour imprimer, annoter ou réviser hors du site. Les PDF s’ouvrent dans un nouvel onglet.</p>';
    h += '<div class="list">';
    if (P.all) h += '<div class="it"><span></span><div><a class="ttl" target="_blank" href="' + P.all + '">Toutes les fiches, avec sommaire et signets</a><div class="small muted">Le document complet, à feuilleter ou imprimer.</div></div></div>';
    if (P.qcm) h += '<div class="it"><span></span><div><a class="ttl" target="_blank" href="' + P.qcm + '">Cahier de QCM avec corrigé</a><div class="small muted">Tous les QCM par thème, corrigés en fin de thème.</div></div></div>';
    if (P.sujets) h += '<div class="it"><span></span><div><a class="ttl" target="_blank" href="' + P.sujets + '">Sujets rédactionnels et plans attendus</a></div></div>';
    h += '</div>';
    D.cats.forEach(function (c) {
      h += '<h2 class="sec">' + esc(c.name) + '</h2><div class="list">';
      c.themes.forEach(function (t) {
        h += '<div class="it"><span></span><div>' + (P.themes && P.themes[t.id] ? '<a class="ttl" target="_blank" href="' + P.themes[t.id] + '">' + esc(t.name) + ' (thème complet)</a>' : '<b>' + esc(t.name) + '</b>') +
          '<ul class="pdfl">' + t.all.map(function (f) { return '<li><a target="_blank" href="' + F[f].pdf + '">' + F[f].th + '</a></li>'; }).join('') + '</ul></div></div>';
      });
      h += '</div>';
    });
    main.innerHTML = h + '</div>';
  }

  /* ---------------------------------------------------------------- minuteur de travail */
  var pomo = null;
  function beep() {
    try { var a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 660; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.2, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + 1.2); o.start(); o.stop(a.currentTime + 1.2); } catch (e) { }
  }
  function renderPomo() {
    var el = $('#pomo'); if (!el) return;
    if (!pomo) { el.innerHTML = '<button class="linkbtn" data-p="25">Minuteur 25 min</button> <button class="linkbtn" data-p="50">50 min</button>'; }
    else { var l = Math.max(0, Math.round((pomo.end - Date.now()) / 1000)); el.innerHTML = '<span class="num">' + (pomo.pause ? 'Pause ' : 'Travail ') + mmss(l) + '</span> <button class="linkbtn" data-p="0">Arrêter</button>'; }
    $$('#pomo [data-p]').forEach(function (b) { b.onclick = function () { var m = +b.dataset.p; if (!m) { clearInterval(pomo.t); pomo = null; renderPomo(); return; } startPomo(m, false); }; });
  }
  function startPomo(min, pause) {
    if (pomo) clearInterval(pomo.t);
    pomo = { end: Date.now() + min * 60000, pause: pause, min: min };
    pomo.t = setInterval(function () {
      if (Date.now() >= pomo.end) { beep(); var was = pomo; clearInterval(pomo.t); if (!was.pause) startPomo(was.min >= 50 ? 10 : 5, true); else { pomo = null; renderPomo(); } document.title = was.pause ? 'Au travail – Révision d’examen' : 'Pause – Révision d’examen'; return; }
      renderPomo();
    }, 1000);
    renderPomo();
  }

  /* ---------------------------------------------------------------- QCM automatiques sur les chiffres */
  function unitOf(v) { var m = String(v).match(/[0-9][0-9.,\s]*([^\d\s].*)$/); return m ? m[1].replace(/[)\].;:]+$/, '').trim().toLowerCase() : ''; }
  var PARUNITE = null; // phrases à trous regroupées par unité (choix de réponses des QCM sur les chiffres)
  function numChoices(z) {
    if (!PARUNITE) { PARUNITE = {}; D.clozes.forEach(function (c) { var u = unitOf(c.v); if (!u) return; (PARUNITE[u] = PARUNITE[u] || []).push(c); }); }
    var u = unitOf(z.v); if (!u || !PARUNITE[u]) return null;
    var same = PARUNITE[u].filter(function (c) { return c.v !== z.v; }), theme = F[z.f].theme;
    var pref = shuffle(same.filter(function (c) { return F[c.f].theme === theme; })).concat(shuffle(same));
    var vals = []; pref.forEach(function (c) { if (vals.indexOf(c.v) < 0 && vals.length < 3) vals.push(c.v); });
    if (vals.length < 3) return null;
    return shuffle(vals.concat([z.v]));
  }

  /* ================================================================== PROGRAMMES CIBLÉS (week-ends thématiques) */
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  function wday(s) { return JOURS[parse(s).getDay()]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  // programmes ciblés : les modèles du site n'entrent dans le planning qu'à la date choisie par ce profil (mem.progDebut), plus ceux qu'il a créés
  function progs() {
    var hid = mem.hiddenProgs || {}, pd = mem.progDebut || {};
    return (D.programmes || []).filter(function (p) { return !hid[p.id] && pd[p.id]; }).map(progDate0).concat(mem.progs || []);
  }
  var progCopies = {};
  function progDate0(p) { // copie du modèle datée au premier jour choisi (aujourd'hui tant qu'aucun n'est choisi)
    var d = (mem.progDebut || {})[p.id] || today(), k = p.id + '@' + d;
    if (!progCopies[k]) progCopies[k] = Object.assign({}, p, { debut: d });
    return progCopies[k];
  }
  function progModele(id) { return (D.programmes || []).some(function (p) { return p.id === id; }); }
  function progById(id) {
    for (var i = 0; i < (D.programmes || []).length; i++) if (D.programmes[i].id === id) return progDate0(D.programmes[i]);
    var u = mem.progs || []; for (var j = 0; j < u.length; j++) if (u[j].id === id) return u[j];
    return null;
  }
  function progEnd(p) { return addDays(p.debut, p.jours.length - 1); }
  function progDayIdx(p, t) { var i = diff(p.debut, t || today()); return i >= 0 && i < p.jours.length ? i : -1; }
  function progDate(p, i) { return addDays(p.debut, i); }
  function progDayName(p, i) { var d = progDate(p, i); return cap(wday(d)) + ' ' + fdate(d); }
  // programme à mettre en avant : en cours, sinon qui commence dans ≤ 3 jours, sinon terminé depuis ≤ 2 jours
  function featuredProg() {
    var t = today(), best = null;
    progs().forEach(function (p) {
      var st = progDayIdx(p, t) >= 0 ? 0 : (diff(t, p.debut) > 0 && diff(t, p.debut) <= 3 ? 1 : (diff(progEnd(p), t) > 0 && diff(progEnd(p), t) <= 2 ? 2 : 9));
      if (st < 9 && (!best || st < best.st)) best = { p: p, st: st };
    });
    return best;
  }
  function progRx(p, k) { var key = '_rx_' + k; if (p[k] && !p[key]) p[key] = new RegExp(p[k], 'i'); return p[key]; }
  function progMatch(p, text) {
    var rx = progRx(p, 'motif'); if (!rx) return true;
    var ig = progRx(p, 'ignore'); if (ig) text = text.replace(new RegExp(p.ignore, 'gi'), ' ');
    if (!rx.test(text)) return false;
    var ex = progRx(p, 'exclu'), fo = progRx(p, 'fort');
    if (ex && ex.test(text) && fo && !fo.test(text)) return false;
    return true;
  }
  function progItems(p, d) { return d === undefined || d === null || d === '' ? [].concat.apply([], p.jours.map(function (j) { return j.items; })) : (p.jours[+d] || { items: [] }).items; }
  function parseP(s) { var a = s.slice(2).split(':'); return { p: progById(a[0]), d: a.length > 1 ? +a[1] : null }; }
  function itemHref(p, it) {
    if (!it.partiel) return link(it.f);
    return '#/fiche/' + it.f + '?hl=' + encodeURIComponent(p.id) + (it.sec ? '&sec=' + encodeURIComponent(it.sec) : '');
  }
  function itemOk(p, it, text) { return !it.partiel || progMatch(p, text); }
  function qText(q) { return q.q + ' ' + q.choix.join(' ') + ' ' + (q.explication || ''); }
  function progQcm(p, d) { var out = []; progItems(p, d).forEach(function (it) { (QBYF[it.f] || []).forEach(function (id) { if (out.indexOf(id) < 0 && itemOk(p, it, qText(QCM[id]))) out.push(id); }); }); return out; }
  function progCards(p, d) { var out = []; progItems(p, d).forEach(function (it) { F[it.f].cards.forEach(function (cid) { var c = CARD[cid]; if (out.indexOf(cid) < 0 && itemOk(p, it, strip(c.q + ' ' + c.a))) out.push(cid); }); }); return out; }
  function progClozes(p, d) {
    var items = progItems(p, d), by = {};
    items.forEach(function (it) { (by[it.f] = by[it.f] || []).push(it); });
    return D.clozes.filter(function (z) { var its = by[z.f]; if (!its) return false; var tx = z.h + ' ' + z.b + ' ' + z.v + ' ' + z.a; return its.some(function (it) { return itemOk(p, it, tx); }); });
  }
  function progSujets(p, d) { var out = []; progItems(p, d).forEach(function (it) { (SBYF[it.f] || []).forEach(function (sid) { var s = SUJ[sid]; if (out.indexOf(sid) < 0 && itemOk(p, it, s.sujet)) out.push(sid); }); }); return out; }
  function progFiches(p, d) { var out = []; progItems(p, d).forEach(function (it) { if (out.indexOf(it.f) < 0) out.push(it.f); }); return out; }
  function doneKey(p, f, sec) { return p.id + '|' + f + '|' + (sec || ''); }
  function itemDone(p, it) { var pd = mem.progDone || {}; return !!(mem.fiches[it.f] || {}).learned || !!pd[doneKey(p, it.f, it.sec)] || !!pd[it.f + '|' + (it.sec || '')]; }
  function progStats(p, d) {
    var its = progItems(p, d), done = its.filter(function (it) { return itemDone(p, it); }).length, qs = progQcm(p, d), qd = qs.filter(function (id) { return mem.qcm[id]; }), qok = qd.filter(function (id) { return mem.qcm[id].lastOk; }).length;
    var pages = its.reduce(function (s, it) { return s + (it.partiel ? Math.max(1, Math.round(fpages(it.f) / 5)) : fpages(it.f)); }, 0);
    return { items: its.length, done: done, qcm: qs.length, qdone: qd.length, qok: qok, pages: pages };
  }
  function pickFrom(ids) {
    if (!ids.length) return pickSujet('tout');
    ids = ids.slice().sort(function (a, b) { return ((mem.sujets[a] || {}).tries || []).length - ((mem.sujets[b] || {}).tries || []).length; });
    var few = ids.filter(function (i) { return ((mem.sujets[i] || {}).tries || []).length === ((mem.sujets[ids[0]] || {}).tries || []).length; });
    return few[Math.floor(Math.random() * few.length)];
  }
  function itemsHtml(p, its) {
    return '<ul class="plist">' + its.map(function (it) {
      var done = itemDone(p, it), f = F[it.f];
      return '<li class="' + (done ? 'done' : '') + '"><span class="ck" aria-hidden="true">' + (done ? '✓' : '') + '</span><div><a href="' + itemHref(p, it) + '">' + f.th + '</a>' +
        (it.partiel ? '<div class="small muted">' + (it.sec ? 'Partie « ' + esc(it.sec) + ' » seulement' : 'Passages sur le sujet surlignés dans la fiche') + '</div>' : '') +
        '</div><span class="muted small num nowrap">' + (it.partiel ? 'extrait' : fpages(it.f) + ' p.') + '</span></li>';
    }).join('') + '</ul>';
  }
  function dayActions(p, d, primary) {
    var sc = 'p:' + p.id + ':' + d, nq = progQcm(p, d).length, nc = progCards(p, d).length, nz = progClozes(p, d).length, ss = progSujets(p, d);
    var h = '<div class="row">';
    var first = p.jours[d].items.filter(function (it) { return !itemDone(p, it); })[0];
    if (primary && first) h += '<a class="btn primary" href="' + itemHref(p, first) + '">Ouvrir la prochaine fiche</a>';
    if (nq) h += '<a class="btn" href="#/qcm?s=' + sc + '&n=tout&go=1">QCM du jour (' + nq + ')</a>';
    if (nc) h += '<a class="btn" href="#/revision?p=' + p.id + ':' + d + '">Questions (' + nc + ')</a>';
    var no = progOuv(p, d).length;
    if (no) h += '<a class="btn" href="#/ouvertes?s=' + sc + '&n=10&go=1">Questions ouvertes (' + no + ')</a>';
    if (nz) h += '<a class="btn" href="#/chiffres?portee=' + sc + '&mode=qcm">Chiffres (' + nz + ')</a>';
    h += '<button class="btn" data-cle="' + p.id + ':' + d + '">Écouter les « À retenir »</button>';
    var ncas = casFor(progItems(p, d).map(function (it) { return it.f; })).length;
    if (ncas) h += '<a class="btn" href="#/cas?p=' + p.id + ':' + d + '">Cas cliniques (' + ncas + ')</a>';
    if (ss.length) h += '<a class="btn" href="#/sujet/' + pickFrom(ss) + '">Sujet rédactionnel</a>';
    if (p.jours[d].examen) h += '<a class="btn' + (primary && !first ? ' primary' : '') + '" href="#/examen?s=p:' + p.id + '">Examen blanc du programme</a>';
    return h + '</div>';
  }
  // encadré de la page « Aujourd'hui »
  function progPanel() {
    var fp = featuredProg(); if (!fp) return '';
    var p = fp.p, t = today(), i = progDayIdx(p, t), h = '<div class="prog panel">';
    if (fp.st === 0) {
      var j = p.jours[i], s = progStats(p, i);
      h += '<div class="phead"><div><div class="eyebrow">' + esc(p.titre) + ', jour ' + (i + 1) + ' sur ' + p.jours.length + '</div><h2>' + esc(progDayName(p, i)) + ' : ' + esc(j.titre) + '</h2></div>' +
        '<a class="small" href="#/programme/' + p.id + '">Tout le programme</a></div>';
      if (j.conseil) h += '<p class="small muted">' + esc(j.conseil) + '</p>';
      h += itemsHtml(p, j.items);
      h += '<div class="small muted pstat">' + s.done + ' / ' + s.items + ' fiches faites aujourd’hui' + (s.qdone ? ', ' + s.qdone + ' / ' + s.qcm + ' QCM du jour faits, ' + Math.round(100 * s.qok / s.qdone) + ' % justes' : '') + '</div>';
      h += dayActions(p, i, true);
    } else if (fp.st === 1) {
      var n = diff(t, p.debut);
      h += '<div class="phead"><div><div class="eyebrow">Programme à venir</div><h2>' + esc(p.titre) + ' : ' + (n === 1 ? 'demain' : 'dans ' + n + ' jours') + '</h2></div><a class="small" href="#/programme/' + p.id + '">Voir le programme</a></div>';
      h += '<p class="small muted">' + esc(p.intro || '') + '</p><ol class="pdays">' + p.jours.map(function (j, k) { return '<li><b>' + esc(progDayName(p, k)) + '</b> : ' + esc(j.titre) + '</li>'; }).join('') + '</ol>';
    } else {
      var sa = progStats(p);
      h += '<div class="phead"><div><div class="eyebrow">Programme terminé</div><h2>' + esc(p.titre) + '</h2></div><a class="small" href="#/programme/' + p.id + '">Bilan</a></div>';
      h += '<p class="small">' + sa.done + ' / ' + sa.items + ' fiches faites' + (sa.qdone ? ', ' + sa.qdone + ' QCM faits (' + Math.round(100 * sa.qok / sa.qdone) + ' % justes)' : '') + '. Les questions des fiches apprises reviennent maintenant dans la révision espacée.</p>' +
        '<div class="row"><a class="btn" href="#/qcm?s=p:' + p.id + '&n=20&go=1">20 QCM de rappel</a><a class="btn" href="#/qcm?s=erreurs&n=tout&go=1">Refaire mes erreurs</a></div>';
    }
    return h + '</div>';
  }
  // page d'un programme
  function pageProgramme(id) {
    var p = progById(id); if (!p) { main.innerHTML = '<div class="page"><p class="empty">Programme introuvable.</p></div>'; return; }
    var s = progStats(p), t = today(), cur = progDayIdx(p, t);
    var h = '<div class="page wide"><div class="crumbs"><a href="#/planning">Planning</a> / Programmes</div><h1 class="title">' + esc(p.titre) + '</h1>';
    var modele = progModele(p.id), sched = modele && (mem.progDebut || {})[p.id];
    h += '<p class="lede">' + (modele && !sched ? 'Modèle : les dates partent d’aujourd’hui tant que vous n’avez pas choisi votre premier jour. ' : '') + esc(cap(wday(p.debut))) + ' ' + fdate(p.debut) + ' → ' + wday(progEnd(p)) + ' ' + fdate(progEnd(p)).replace(/\.$/, '') + '. ' + esc(p.intro || '') + '</p>';
    if (modele) h += '<label class="field pdeb"><b>Premier jour</b><input class="field-in" type="date" id="pdeb" value="' + esc(sched || '') + '"></label>';
    h += '<div class="kpis"><div><b>' + s.done + '</b><span>/ ' + s.items + ' fiches faites</span></div><div><b>' + s.pages + '</b><span>pages environ</span></div><div><b>' + s.qdone + '</b><span>/ ' + s.qcm + ' QCM faits</span></div><div><b>' + (s.qdone ? Math.round(100 * s.qok / s.qdone) + ' %' : '–') + '</b><span>de réussite</span></div><div><b>' + progSujets(p).length + '</b><span>sujets rédactionnels</span></div></div>';
    h += '<div class="row" style="margin:14px 0 4px"><a class="btn primary" href="#/qcm?s=p:' + p.id + '&n=20&go=1">20 QCM sur tout le programme</a><a class="btn" href="#/examen?s=p:' + p.id + '">Examen blanc du programme</a><a class="btn" href="#/chiffres?portee=p:' + p.id + '&mode=qcm">Chiffres</a><a class="btn" href="#/sujet/' + pickFrom(progSujets(p)) + '">Sujet rédactionnel</a></div>';
    h += '<div class="pgrid">' + p.jours.map(function (j, k) {
      var st = progStats(p, k);
      return '<section class="panel' + (k === cur ? ' now' : '') + '"><div class="eyebrow">Jour ' + (k + 1) + (k === cur ? ', aujourd’hui' : '') + '</div><h2>' + esc(progDayName(p, k)) + '</h2><p class="ptitle">' + esc(j.titre) + '</p>' +
        (j.conseil ? '<p class="small muted">' + esc(j.conseil) + '</p>' : '') + itemsHtml(p, j.items) +
        '<div class="small muted pstat">' + st.done + ' / ' + st.items + ' faites, environ ' + st.pages + ' pages, ' + st.qcm + ' QCM</div>' + dayActions(p, k, k === cur) + '</section>';
    }).join('') + '</div>';
    h += '<p class="small muted">Une fiche est cochée quand vous cliquez sur « J’ai appris cette fiche ». Pour les extraits (une partie d’un chapitre transversal), utilisez le bouton « Extrait fait » en haut de la fiche ouverte depuis ce programme.</p>';
    if ((mem.progs || []).some(function (x) { return x.id === p.id; })) h += '<button class="btn" id="pdel">Supprimer ce programme</button>';
    else if (sched) h += '<button class="linkbtn small" id="punsched">Retirer de mon planning</button>';
    else h += '<button class="linkbtn small" id="phide">Masquer ce modèle</button>';
    main.innerHTML = h + '</div>';
    var del = $('#pdel'); if (del) del.addEventListener('click', function () { mem.progs = (mem.progs || []).filter(function (x) { return x.id !== p.id; }); save(); location.hash = '#/planning'; });
    var hide = $('#phide'); if (hide) hide.addEventListener('click', function () { mem.hiddenProgs = mem.hiddenProgs || {}; mem.hiddenProgs[p.id] = 1; save(); location.hash = '#/planning'; });
    var uns = $('#punsched'); if (uns) uns.addEventListener('click', function () { if (mem.progDebut) delete mem.progDebut[p.id]; save(); location.hash = '#/planning'; });
    var pdb = $('#pdeb'); if (pdb) pdb.addEventListener('change', function () { mem.progDebut = mem.progDebut || {}; if (this.value) mem.progDebut[p.id] = this.value; else delete mem.progDebut[p.id]; save(); route(); });
  }
  // bloc « Programmes » de la page Planning, avec création d'un programme par thèmes
  function progPlanningHtml() {
    var h = '<h2 class="sec">Programmes ciblés</h2><p class="small muted">Un thème sur quelques jours (un week-end, par exemple) : fiches réparties par jour, QCM, questions, chiffres et sujets limités à ce thème, examen blanc le dernier jour.</p>';
    var list = progs();
    if (list.length) h += '<div class="list">' + list.map(function (p) { var s = progStats(p); return '<div class="it"><span></span><div><a class="ttl" href="#/programme/' + p.id + '">' + esc(p.titre) + '</a><div class="small muted">' + cap(wday(p.debut)) + ' ' + fdate(p.debut) + ' → ' + wday(progEnd(p)) + ' ' + fdate(progEnd(p)) + ', ' + s.done + ' / ' + s.items + ' fiches faites, ' + s.qcm + ' QCM</div></div></div>'; }).join('') + '</div>';
    var pd = mem.progDebut || {}, hid = mem.hiddenProgs || {};
    var modeles = (D.programmes || []).filter(function (p) { return !pd[p.id] && !hid[p.id]; });
    if (modeles.length) h += '<h3>Modèles prêts à l’emploi</h3><p class="small muted">Choisissez le premier jour pour ajouter un modèle à votre planning.</p><div class="list">' + modeles.map(function (p) { return '<div class="it"><span></span><div><a class="ttl" href="#/programme/' + p.id + '">' + esc(p.titre) + '</a><div class="small muted">' + p.jours.length + ' jour' + (p.jours.length > 1 ? 's' : '') + '. ' + esc(p.intro || '') + '</div><div class="row pmod"><input class="field-in" type="date" data-pdate="' + p.id + '" value="' + addDays(today(), 1) + '" aria-label="Premier jour de « ' + esc(p.titre) + ' »"><button type="button" class="btn" data-pgo="' + p.id + '">Ajouter à mon planning</button></div></div></div>'; }).join('') + '</div>';
    var hidden = (D.programmes || []).filter(function (p) { return hid[p.id]; });
    if (hidden.length) h += '<p class="small"><button class="linkbtn" id="punhide">Réafficher les programmes masqués (' + hidden.length + ')</button></p>';
    h += '<details class="panel pnew"><summary><b>Créer un programme</b></summary><div class="grid2" style="margin-top:12px">' +
      '<label class="field"><b>Nom</b><input class="field-in" id="pn-name" placeholder="Week-end cœur"></label>' +
      '<label class="field"><b>Premier jour</b><input class="field-in" type="date" id="pn-start" value="' + addDays(today(), 1) + '"></label>' +
      '<label class="field"><b>Nombre de jours</b><select class="field-in" id="pn-days">' + [1, 2, 3, 4, 5, 6, 7].map(function (n) { return '<option' + (n === 3 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="field" style="margin-top:10px"><b>Thèmes</b><div class="pthemes">' + D.cats.map(function (c) { return c.themes.filter(function (t) { return t.id !== 'add'; }).map(function (t) { return '<label><input type="checkbox" value="' + t.id + '"> ' + esc(t.short) + '</label>'; }).join(''); }).join('') + '</div></div>' +
      '<p class="small muted">Les fiches des thèmes choisis (et leurs compléments) sont réparties par jour selon leur nombre de pages, dans l’ordre conseillé.</p>' +
      '<div class="row"><button class="btn primary" id="pn-go">Créer</button><span class="small muted" id="pn-msg"></span></div></details>';
    return h;
  }
  function bindProgPlanning() {
    var un = $('#punhide'); if (un) un.addEventListener('click', function () { mem.hiddenProgs = {}; save(); route(); });
    $$('[data-pgo]').forEach(function (b) { b.addEventListener('click', function () { var v = $('[data-pdate="' + b.dataset.pgo + '"]').value; if (!v) return; mem.progDebut = mem.progDebut || {}; mem.progDebut[b.dataset.pgo] = v; save(); route(); }); });
    var go = $('#pn-go'); if (!go) return;
    go.addEventListener('click', function () {
      var themes = $$('.pthemes input:checked').map(function (x) { return x.value; }), n = +$('#pn-days').value, start = $('#pn-start').value, name = $('#pn-name').value.trim();
      if (!themes.length || !start) { $('#pn-msg').textContent = 'Choisissez au moins un thème et une date.'; return; }
      var sel = {}; themes.forEach(function (t) { sel[t] = 1; });
      var fs = [], last = null;
      ORDER.forEach(function (f) { var th = F[f].theme; if (th !== 'add') last = th; if (sel[th] || (th === 'add' && sel[last])) fs.push(f); });
      var total = fs.reduce(function (s, f) { return s + fpages(f); }, 0), per = total / n, days = [], acc = 0;
      for (var k = 0; k < n; k++) days.push({ titre: 'Partie ' + (k + 1), items: [] });
      fs.forEach(function (f) { var k = Math.min(n - 1, Math.floor(acc / per)); days[k].items.push({ f: f }); acc += fpages(f); });
      days = days.filter(function (d) { return d.items.length; });
      days[days.length - 1].examen = true;
      days.forEach(function (d) { d.titre = d.items.map(function (it) { return F[it.f].title; }).slice(0, 2).join(' ; ') + (d.items.length > 2 ? '…' : ''); });
      var p = { id: 'u' + Date.now().toString(36), titre: name || themes.map(function (t) { return THEMES[t].short; }).join(', '), debut: start, intro: '', jours: days };
      p.court = p.titre;
      mem.progs = (mem.progs || []).concat([p]); save(); location.hash = '#/programme/' + p.id;
    });
  }
  // fiche ouverte depuis un programme : surligner les passages, aller à la partie, cocher l'extrait
  function progFicheExtras(fid, params, art) {
    var p = params.hl ? progById(params.hl) : null, target = null;
    if (params.sec) {
      $$('h2,h3,h4', art).some(function (hd) { if (hd.textContent.indexOf(params.sec) >= 0) { target = hd; return true; } return false; });
      if (target) target.classList.add('flash');
    }
    if (!p) return target;
    var hits = [];
    var scopeEls = target ? (function () { var out = [], lvl = +target.tagName[1], n = target.nextElementSibling; while (n && !(/^H[2-4]$/.test(n.tagName) && +n.tagName[1] <= lvl)) { out.push(n); n = n.nextElementSibling; } return out; })() : [art];
    scopeEls.forEach(function (root) {
      $$('tr, li, p', root).concat(/^(TR|LI|P)$/.test(root.tagName) ? [root] : []).forEach(function (el) {
        if (el.closest('.autotest') || el.closest('.cle') || el.classList.contains('sources') || el.querySelector('li, p, tr')) return;
        if (progMatch(p, el.textContent)) { el.classList.add('hlprog'); hits.push(el); }
      });
    });
    var key = doneKey(p, fid, params.sec), done = !!(mem.progDone || {})[key];
    var bar = document.createElement('div'); bar.className = 'progbar';
    bar.innerHTML = '<span><b>' + esc(p.court || p.titre) + '</b> : ' + (params.sec ? 'partie « ' + esc(params.sec) + ' »' : 'extrait') + (hits.length ? ', ' + plural(hits.length, 'passage surligné', 'passages surlignés') : '') + '</span>' +
      (hits.length ? '<button class="btn" id="hlnext">Passage suivant</button>' : '') +
      '<button class="btn' + (done ? ' on' : ' primary') + '" id="hldone">' + (done ? 'Extrait fait ✓' : 'Extrait fait') + '</button><a class="btn" href="#/programme/' + p.id + '">Retour au programme</a>';
    art.parentNode.insertBefore(bar, art);
    var k = -1;
    var nx = $('#hlnext'); if (nx) nx.addEventListener('click', function () { k = (k + 1) % hits.length; hits[k].scrollIntoView({ block: 'center', behavior: 'smooth' }); hits.forEach(function (e) { e.classList.remove('hlcur'); }); hits[k].classList.add('hlcur'); });
    $('#hldone').addEventListener('click', function () { mem.progDone = mem.progDone || {}; if (mem.progDone[key]) delete mem.progDone[key]; else mem.progDone[key] = today(); save(); this.textContent = mem.progDone[key] ? 'Extrait fait ✓' : 'Extrait fait'; this.classList.toggle('primary', !mem.progDone[key]); this.classList.toggle('on', !!mem.progDone[key]); });
    return target || (hits[0] || null);
  }

  /* ================================================================== Programme intensif, sections, cours et PDF, banque DEMS */
  var MP = window.MONPROG || { jours: [], pdfs: [] }, BQ = window.BANQUE || [];
  var DOMC = { o: '#b4540a', t: '#2f6f6a', k: '#a23b52', r: '#3d5ba9', a: '#7a5ea8', p: '#4a7d3a', e: '#9a7b12', x: '#6b7280' };
  var BTH = { 'Coeur/Cardiologie': 'Cardiologie', 'Thyroide': 'Thyroïde', 'Therapie (Iode131 etc)': 'Thérapie (iode 131…)', 'Uro-nephrologie/Rein': 'Rein et urologie', 'Os': 'Os', 'Autre': 'Autres sujets', 'Parathyroide (PTH)': 'Parathyroïdes', 'Infectieux': 'Infection', 'Cerveau/Neurologie': 'Cerveau', 'Poumon/Pneumologie': 'Poumon', 'TNE (tumeurs neuroendocrines)': 'Tumeurs neuroendocrines', 'Octreoscan': 'Octréoscan', 'Prostate': 'Prostate', 'TEP': 'TEP', 'Pediatrie': 'Pédiatrie', 'MIBG': 'MIBG', 'Physique et instrumentation': 'Physique et instrumentation', 'RIV (Radio-Immuno-Vectorisation)': 'RIV', 'Neuroblastome': 'Neuroblastome', 'Oncologie': 'Oncologie', 'Digestif/Hepato-biliaire': 'Digestif', 'Gynecologie': 'Gynécologie', 'Hematologie': 'Hématologie', 'Surrenale': 'Surrénale', 'Radioprotection': 'Radioprotection' };
  var BSITE = { 'Coeur/Cardiologie': ['coeur'], 'Thyroide': ['cdt'], 'Therapie (Iode131 etc)': ['cdt', 'riv'], 'Uro-nephrologie/Rein': ['rein'], 'Os': ['os'], 'Parathyroide (PTH)': ['pth'], 'Infectieux': ['inf'], 'Cerveau/Neurologie': ['cer', 'lcr'], 'Poumon/Pneumologie': ['poumon'], 'TNE (tumeurs neuroendocrines)': ['tne'], 'Octreoscan': ['tne'], 'Prostate': ['prostate'], 'TEP': ['tep'], 'Pediatrie': ['ped'], 'MIBG': ['tne'], 'Physique et instrumentation': ['gamma'], 'RIV (Radio-Immuno-Vectorisation)': ['riv'], 'Neuroblastome': ['nb'], 'Digestif/Hepato-biliaire': ['dig'], 'Surrenale': ['ctc'] };
  var BLEV = { D: 'DEMS', P: 'Pré-DEMS', C: 'Contrôle pré-thèse', R: 'Résidanat', A: 'Autre épreuve' };
  /* Programme intensif : chaque profil construit le sien, enregistré dans mem.mprog = { jours: [{ segs: [créneau…] }] }.
     Un créneau : { id, h, t, ch: [], q: [], f: [], th: [], pdf: [[libellé, lien]], lk: [[libellé, #/…]], bt: [thèmes de la banque], dom }.
     Le modèle de 9 jours (monprogramme.js) n'est qu'un point de départ : il est copié dans le profil, puis modifiable.
     Les identifiants s01… du modèle sont gardés (cases déjà cochées) ; les nouveaux créneaux prennent « u » + 8 caractères. */
  var MPH = ['8 h – 12 h', '14 h – 18 h', '20 h – 00 h'], mpEdit = false, mpFicheOpts = null;
  function mpJours() { return (mem.mprog && mem.mprog.jours) || []; }
  function mpDays() { // jours datés à partir du premier jour choisi (mem.mpStart), sans écrire les dates dans le profil
    return mpJours().map(function (j, i) { var d = mem.mpStart ? addDays(mem.mpStart, i) : ''; return { i: i, d: d, lab: 'Jour ' + (i + 1) + (d ? ' · ' + cap(wday(d)) + ' ' + fdate(d) : ''), segs: j.segs || [] }; });
  }
  function mpModele() { return { jours: JSON.parse(JSON.stringify((window.MONPROG || { jours: [] }).jours)).map(function (j) { return { segs: j.segs }; }) }; }
  function mpSegVide(k) { return { id: 'u' + rndHex(4), h: MPH[k] || '', t: '', ch: [], q: [], f: [], th: [], pdf: [], lk: [], bt: [] }; }
  function mpFlat() { var o = []; mpDays().forEach(function (j) { j.segs.forEach(function (s) { o.push({ j: j, s: s }); }); }); return o; }
  function mpDone(id) { return !!(mem.mp || {})[id]; }
  function mpNow() {
    var t = today(), hr = new Date().getHours(), best = null;
    mpFlat().forEach(function (x) { if (x.j.d !== t) return; var st = parseInt(x.s.h, 10); if (st <= hr || !best) best = x; });
    return best;
  }
  function mpBt(themes) { // thèmes de la banque de questions qui correspondent à des thèmes du site
    return Object.keys(BSITE).filter(function (k) { return BSITE[k].some(function (t) { return themes.indexOf(t) >= 0; }); });
  }
  function mpSegThemes(s) { var o = (s.th || []).slice(); (s.f || []).forEach(function (f) { var t = F[f] && F[f].theme; if (t && t !== 'add' && o.indexOf(t) < 0) o.push(t); }); return o; }
  function bqCount(themes, lv) { var n = 0; BQ.forEach(function (q) { if (themes.indexOf(q.t) >= 0 && (lv ? lv.indexOf(q.l) >= 0 : true)) n++; }); return n; }
  function mpSegHtml(x, now) {
    var s = x.s, done = mpDone(s.id), h = '', ch = s.ch || [], q = s.q || [];
    h += '<article class="mpseg' + (now ? ' now' : '') + (done ? ' done' : '') + '" id="mp-' + esc(s.id) + '" style="--dc:' + (DOMC[s.dom] || '#6b7280') + '">';
    h += '<div class="mphead"><label class="mpck"><input type="checkbox" data-mp="' + esc(s.id) + '"' + (done ? ' checked' : '') + '><span>Fait</span></label><span class="mphour num">' + esc(s.h || '') + '</span><h3>' + esc(s.t || 'Créneau sans titre') + '</h3>' + (now ? '<span class="mpnow">en ce moment</span>' : '') + '</div>';
    if (ch.length || q.length) {
      h += '<div class="mpcols">';
      if (ch.length) h += '<div><h4>Chapitres à faire</h4><ul>' + ch.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
      if (q.length) h += '<div><h4>Vous devez savoir répondre à</h4><ul>' + q.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
      h += '</div>';
    }
    var L = [];
    (s.f || []).forEach(function (f) { if (F[f]) L.push('<a class="chip" href="#/fiche/' + f + '">' + esc(F[f].th) + '</a>'); });
    (s.th || []).forEach(function (t) { if (THEMES[t]) L.push('<a class="chip" href="#/theme/' + t + '">Thème : ' + esc(THEMES[t].name) + '</a>'); });
    (s.pdf || []).forEach(function (p) { L.push('<a class="chip pdf" target="_blank" rel="noopener" href="' + esc(p[1]) + '">PDF · ' + esc(p[0]) + '</a>'); });
    (s.lk || []).forEach(function (p) { if (/^#\//.test(p[1])) L.push('<a class="chip" href="' + esc(p[1]) + '">' + esc(p[0]) + '</a>'); });
    var bt = (s.bt || []);
    if (bt.length) { var n = bqCount(bt, 'DP'); L.push('<a class="chip bq" href="#/banque?t=' + encodeURIComponent(bt.join('|')) + '">Questions de DEMS et pré-DEMS · ' + n + '</a>'); }
    if (L.length) h += '<div class="mplinks"><span class="small muted">Pour réviser :</span> ' + L.join('') + '</div>';
    return h + '</article>';
  }
  function mpThemeChecks() {
    return D.cats.map(function (c) {
      var ts = c.themes.filter(function (t) { return t.id !== 'add'; }); if (!ts.length) return '';
      return '<div class="mpthc"><b>' + esc(c.name) + '</b>' + ts.map(function (t) { return '<label><input type="checkbox" value="' + t.id + '"> ' + esc(t.short || t.name) + '</label>'; }).join('') + '</div>';
    }).join('');
  }
  function mpGenerer(themes, n, c) { // fiches des thèmes choisis (et leurs compléments), réparties sur n × c créneaux selon leurs pages
    var sel = {}; themes.forEach(function (t) { sel[t] = 1; });
    var fs = [], last = null;
    ORDER.forEach(function (f) { var th = F[f].theme; if (th !== 'add') last = th; if (sel[th] || (th === 'add' && sel[last])) fs.push(f); });
    var slots = n * c, total = fs.reduce(function (a, f) { return a + fpages(f); }, 0) || 1, per = total / slots, acc = 0, S = [], jours = [];
    for (var k = 0; k < slots; k++) S.push([]);
    fs.forEach(function (f) { S[Math.min(slots - 1, Math.floor(acc / per))].push(f); acc += fpages(f); });
    for (var d = 0; d < n; d++) {
      var segs = [];
      for (var k2 = 0; k2 < c; k2++) {
        var fl = S[d * c + k2]; if (!fl.length) continue;
        var ths = []; fl.forEach(function (f) { var t = F[f].theme; if (t !== 'add' && ths.indexOf(t) < 0) ths.push(t); });
        var s = mpSegVide(k2);
        s.t = ths.map(function (t) { return THEMES[t].short || THEMES[t].name; }).join(' · ') || 'Compléments';
        s.ch = fl.map(function (f) { return F[f].title; }); s.f = fl; s.bt = mpBt(ths);
        segs.push(s);
      }
      if (segs.length) jours.push({ segs: segs });
    }
    return { jours: jours };
  }
  function mpJourSection(id) { // une section (déroulé heure par heure d'un thème) devient une journée du programme
    var sec = SEC[id], segs = sec.etapes.map(function (e) {
      var s = mpSegVide(0); s.h = e.h || ''; s.t = e.t || ''; s.ch = e.d ? [e.d] : []; s.f = (e.f || []).slice(); s.pdf = (e.pdf || []).slice(); s.lk = (e.lk || []).slice(); s.bt = e.bq ? e.bq[0].split('|') : []; s.dom = 'e';
      return s;
    });
    if (segs.length) { segs[0].lk = [['Section : ' + sec.titre, '#/section/' + id]].concat(segs[0].lk); if (!segs[0].bt.length && sec.bt) segs[0].bt = sec.bt.split('|'); }
    return { segs: segs };
  }
  function mpFicheOptions() {
    if (!mpFicheOpts) mpFicheOpts = '<option value="">Ajouter une fiche…</option>' + D.cats.map(function (c) { return c.themes.map(function (t) { return '<optgroup label="' + esc(t.short || t.name) + '">' + t.all.map(function (f) { return '<option value="' + f + '">' + esc(F[f].title) + '</option>'; }).join('') + '</optgroup>'; }).join(''); }).join('');
    return mpFicheOpts;
  }
  function mpThemeOptions() { return '<option value="">Ajouter un thème entier…</option>' + D.cats.map(function (c) { return c.themes.map(function (t) { return '<option value="' + t.id + '">' + esc(t.name) + '</option>'; }).join(''); }).join(''); }
  function mpChipX(label, kind, i, href) {
    return '<span class="chip mpchip">' + (href ? '<a href="' + esc(href) + '"' + (/^#\//.test(href) ? '' : ' target="_blank" rel="noopener"') + '>' + esc(label) + '</a>' : esc(label)) + '<button type="button" class="chipx" data-act="rm" data-kind="' + kind + '" data-i="' + i + '" aria-label="Retirer « ' + esc(label) + ' »">×</button></span>';
  }
  function mpEditorHtml(days) {
    var h = '<div id="mped"><p class="small muted">Chaque changement est enregistré tout de suite dans votre profil. Dans « Chapitres à faire » et « Vous devez savoir répondre à », une ligne = un point.</p>';
    days.forEach(function (j, di) {
      h += '<section class="mpday mped"><div class="mpedhead"><h2 class="sec">' + esc(j.lab) + '</h2><div class="row">' +
        '<button type="button" class="btn" data-act="jup" data-d="' + di + '"' + (di ? '' : ' disabled') + '>Monter</button>' +
        '<button type="button" class="btn" data-act="jdown" data-d="' + di + '"' + (di < days.length - 1 ? '' : ' disabled') + '>Descendre</button>' +
        '<button type="button" class="btn" data-act="jdel" data-d="' + di + '">Supprimer ce jour</button></div></div>';
      if (!j.segs.length) h += '<p class="small muted">Aucun créneau ce jour-là.</p>';
      j.segs.forEach(function (s, si) {
        var C = [];
        (s.f || []).forEach(function (f, i) { if (F[f]) C.push(mpChipX(F[f].title, 'f', i, '#/fiche/' + f)); });
        (s.th || []).forEach(function (t, i) { if (THEMES[t]) C.push(mpChipX('Thème : ' + THEMES[t].name, 'th', i, '#/theme/' + t)); });
        (s.pdf || []).forEach(function (p, i) { C.push(mpChipX('PDF · ' + p[0], 'pdf', i, p[1])); });
        (s.lk || []).forEach(function (p, i) { if (/^#\//.test(p[1])) C.push(mpChipX(p[0], 'lk', i, p[1])); });
        h += '<article class="mpseg mpform" data-d="' + di + '" data-s="' + si + '" style="--dc:' + (DOMC[s.dom] || '#6b7280') + '">' +
          '<div class="grid2"><label class="field"><b>Horaire</b><input class="field-in" data-k="h" value="' + esc(s.h || '') + '" placeholder="8 h – 12 h"></label>' +
          '<label class="field"><b>Titre du créneau</b><input class="field-in" data-k="t" value="' + esc(s.t || '') + '" placeholder="Thyroïde : cancers différenciés"></label></div>' +
          '<label class="field"><b>Chapitres à faire</b><textarea class="field-in" data-k="ch" rows="' + mpRows(s.ch) + '" placeholder="Une ligne par point">' + esc((s.ch || []).join('\n')) + '</textarea></label>' +
          '<label class="field"><b>Vous devez savoir répondre à</b><textarea class="field-in" data-k="q" rows="' + mpRows(s.q) + '" placeholder="Une ligne par question">' + esc((s.q || []).join('\n')) + '</textarea></label>' +
          '<div class="field"><b>Fiches et liens</b>' + (C.length ? '<div class="mplinks">' + C.join('') + '</div>' : '<span class="small muted">Aucun pour l’instant.</span>') +
          '<div class="grid2 mpadd"><select class="field-in" data-add="f" aria-label="Ajouter une fiche">' + mpFicheOptions() + '</select><select class="field-in" data-add="th" aria-label="Ajouter un thème entier">' + mpThemeOptions() + '</select></div></div>' +
          '<div class="row mpsegact"><button type="button" class="btn" data-act="sup"' + (si ? '' : ' disabled') + '>Monter</button><button type="button" class="btn" data-act="sdown"' + (si < j.segs.length - 1 ? '' : ' disabled') + '>Descendre</button><button type="button" class="btn" data-act="sdel">Supprimer ce créneau</button></div></article>';
      });
      h += '<button type="button" class="btn" data-act="sadd" data-d="' + di + '">Ajouter un créneau à ce jour</button></section>';
    });
    h += '<section class="panel mpaddday"><h2>Ajouter un jour</h2><div class="row"><button type="button" class="btn primary" data-act="jadd">Ajouter un jour vide</button>' +
      ((SEC.ordre || []).length ? '<select class="field-in" id="mpsec" aria-label="Ajouter une journée depuis une section"><option value="">Ajouter une journée toute faite depuis une section…</option>' + SEC.ordre.map(function (id) { return '<option value="' + id + '">' + esc(SEC[id].titre) + '</option>'; }).join('') + '</select>' : '') + '</div></section>';
    h += '<p class="row"><button type="button" class="btn primary" id="mpfin">Terminer les modifications</button><button type="button" class="linkbtn" data-act="tout">Supprimer tout mon programme</button></p></div>';
    return h;
  }
  function mpRows(l) { var n = (l || []).reduce(function (a, x) { return a + Math.ceil((x.length || 1) / 60); }, 0); return Math.min(12, Math.max(3, n + 1)); }
  function mpRedraw() { var y = window.scrollY; save(); route(); window.scrollTo(0, y); }
  function bindMpEditor() {
    var box = $('#mped'); if (!box) return;
    function segOf(el) { var a = el.closest('[data-s]'); return a ? { d: +a.dataset.d, i: +a.dataset.s, s: mpJours()[+a.dataset.d].segs[+a.dataset.s] } : null; }
    function swap(arr, i, k) { if (k < 0 || k >= arr.length) return; var x = arr[i]; arr[i] = arr[k]; arr[k] = x; }
    box.addEventListener('change', function (e) {
      var el = e.target, x = segOf(el);
      if (el.id === 'mpsec') { if (el.value) { mpJours().push(mpJourSection(el.value)); mpRedraw(); } return; }
      if (!x) return;
      if (el.dataset.k === 'h' || el.dataset.k === 't') { x.s[el.dataset.k] = el.value.trim(); save(); route0(); return; }
      if (el.dataset.k === 'ch' || el.dataset.k === 'q') { x.s[el.dataset.k] = el.value.split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean); save(); return; }
      if (el.dataset.add && el.value) {
        var k = el.dataset.add; x.s[k] = x.s[k] || [];
        if (x.s[k].indexOf(el.value) < 0) x.s[k].push(el.value);
        if (k === 'f' && !x.s.t && F[el.value]) x.s.t = F[el.value].title;
        if (k === 'th' && !x.s.t && THEMES[el.value]) x.s.t = THEMES[el.value].name;
        x.s.bt = mpBt(mpSegThemes(x.s)); mpRedraw();
      }
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act, js = mpJours(), x = segOf(b), d = +b.dataset.d;
      if (act === 'jup') swap(js, d, d - 1);
      else if (act === 'jdown') swap(js, d, d + 1);
      else if (act === 'jdel') { var nS = js[d].segs.length; if (nS && !confirm('Supprimer le jour ' + (d + 1) + ' et ses ' + nS + ' créneau' + (nS > 1 ? 'x' : '') + ' ?')) return; js.splice(d, 1); }
      else if (act === 'sadd') js[d].segs.push(mpSegVide(Math.min(2, js[d].segs.length)));
      else if (act === 'jadd') js.push({ segs: [mpSegVide(0)] });
      else if (act === 'tout') { if (!confirm('Supprimer tout votre programme intensif ? Les cases cochées des créneaux seront perdues.')) return; mem.mprog = { jours: [] }; mpEdit = false; }
      else if (x && act === 'sup') swap(js[x.d].segs, x.i, x.i - 1);
      else if (x && act === 'sdown') swap(js[x.d].segs, x.i, x.i + 1);
      else if (x && act === 'sdel') { if ((x.s.t || (x.s.ch || []).length || (x.s.f || []).length) && !confirm('Supprimer le créneau « ' + (x.s.t || 'sans titre') + ' » ?')) return; delete (mem.mp || {})[x.s.id]; js[x.d].segs.splice(x.i, 1); }
      else if (x && act === 'rm') { var kind = b.dataset.kind; (x.s[kind] || []).splice(+b.dataset.i, 1); if (kind === 'f' || kind === 'th') x.s.bt = mpBt(mpSegThemes(x.s)); }
      else return;
      mpRedraw();
    });
    $('#mpfin').addEventListener('click', function () { mpEdit = false; mpRedraw(); });
  }
  function pageMpVide() {
    var M = (window.MONPROG || { jours: [] }).jours;
    var h = '<div class="page wide"><h1 class="title">Programme intensif</h1>';
    h += '<p class="lede">Construisez votre programme pour la dernière ligne droite : le nombre de jours, les créneaux et ce que vous y travaillez. Il reste modifiable à tout moment et il est enregistré dans votre profil.</p><div class="mpstart3">';
    h += '<section class="panel"><h2>À partir de vos thèmes</h2><p class="small muted">Les fiches des thèmes cochés, avec leurs compléments, sont réparties sur les créneaux selon leur nombre de pages, dans l’ordre des cours.</p>' +
      '<div class="grid2"><label class="field"><b>Nombre de jours</b><input class="field-in" type="number" id="mpg-n" min="1" max="60" value="7"></label>' +
      '<label class="field"><b>Créneaux par jour</b><select class="field-in" id="mpg-c"><option value="1">1</option><option value="2">2</option><option value="3" selected>3</option></select></label></div>' +
      '<div class="field"><b>Thèmes</b><div class="mpthemes">' + mpThemeChecks() + '</div></div>' +
      '<div class="row"><button type="button" class="btn primary" id="mpg-go">Générer mon programme</button><span class="small muted" id="mpg-msg" role="status"></span></div></section>';
    h += '<section class="panel"><h2>À partir du modèle de ' + M.length + ' jours</h2><p class="small muted">Un programme complet, trois créneaux par jour, que vous adaptez ensuite.</p>' +
      '<details><summary class="small">Voir le contenu du modèle</summary><ol class="small">' + M.map(function (j) { return '<li>' + esc(j.segs.map(function (s) { return s.t; }).join(' ; ')) + '</li>'; }).join('') + '</ol></details>' +
      '<div class="row"><button type="button" class="btn" id="mp-modele">Utiliser ce modèle</button></div></section>';
    h += '<section class="panel"><h2>Page blanche</h2><p class="small muted">Un premier jour vide : vous ajoutez vous-même les jours, les créneaux et les fiches, ou des journées toutes faites tirées des sections.</p><div class="row"><button type="button" class="btn" id="mp-vide">Créer un programme vide</button></div></section></div>';
    main.innerHTML = h + '</div>';
    $('#mp-modele').addEventListener('click', function () { mem.mprog = mpModele(); save(); route(); });
    $('#mp-vide').addEventListener('click', function () { mem.mprog = { jours: [{ segs: [mpSegVide(0)] }] }; mpEdit = true; save(); route(); });
    $('#mpg-go').addEventListener('click', function () {
      var themes = $$('.mpthemes input:checked').map(function (x) { return x.value; }), n = Math.max(1, Math.min(60, parseInt($('#mpg-n').value, 10) || 0)), c = +$('#mpg-c').value;
      if (!themes.length) { $('#mpg-msg').textContent = 'Cochez au moins un thème.'; return; }
      var p = mpGenerer(themes, n, c);
      if (!p.jours.length) { $('#mpg-msg').textContent = 'Aucune fiche dans ces thèmes.'; return; }
      mem.mprog = p; save(); route();
    });
  }
  function pageMonProgramme() {
    if (!mpJours().length) { mpEdit = false; pageMpVide(); return; }
    var days = mpDays(), fl = mpFlat(), nd = fl.filter(function (x) { return mpDone(x.s.id); }).length, nw = mpNow(), t = today();
    var h = '<div class="page wide"><h1 class="title">Programme intensif</h1>';
    h += '<p class="lede">Votre programme pour la dernière ligne droite. Choisissez le premier jour : les dates se calculent seules. Cochez « Fait » en fin de créneau. « Modifier le programme » permet de changer les jours, les horaires, les titres, les fiches et les questions à savoir.</p>';
    h += '<div class="mptools"><label class="field"><b>Premier jour du programme</b><input class="field-in" type="date" id="mpstart" value="' + esc(mem.mpStart || '') + '"></label>' +
      (mpEdit ? '' : '<button type="button" class="btn" id="mpedit">Modifier le programme</button>') + '</div>';
    if (mpEdit) {
      h += mpEditorHtml(days);
    } else {
      h += '<div class="kpis mpk"><div><b>' + nd + ' / ' + fl.length + '</b><span>créneaux faits</span></div><div><b>' + Math.max(0, diff(t, mem.exam)) + '</b><span>jours avant l’examen</span></div><div><b>' + (nw ? esc(nw.s.h || '–') : '–') + '</b><span>' + (nw ? esc(nw.s.t || 'créneau en cours') : 'pas de créneau en cours') + '</span></div></div>';
      h += '<div class="row" style="margin:12px 0"><a class="btn primary" href="#/banque">Questions de DEMS et pré-DEMS</a><a class="btn" href="#/mescours">Cours et PDF</a>' + (nw ? '<a class="btn" href="#mp-' + esc(nw.s.id) + '" data-jump="' + esc(nw.s.id) + '">Aller au créneau en cours</a>' : '') + '</div>';
      days.forEach(function (j) {
        var dn = j.segs.filter(function (s) { return mpDone(s.id); }).length;
        h += '<section class="mpday' + (j.d === t ? ' istoday' : '') + '"><h2 class="sec">' + esc(j.lab) + (j.d === t ? ' <span class="mpnow">aujourd’hui</span>' : '') + ' <span class="small muted">' + dn + ' / ' + j.segs.length + '</span></h2>';
        if (!j.segs.length) h += '<p class="small muted">Aucun créneau ce jour-là.</p>';
        j.segs.forEach(function (s) { h += mpSegHtml({ j: j, s: s }, nw && nw.s.id === s.id); });
        h += '</section>';
      });
    }
    main.innerHTML = h + '</div>';
    $('#mpstart').addEventListener('change', function () { mem.mpStart = this.value || ''; mpRedraw(); });
    if (mpEdit) { bindMpEditor(); return; }
    $('#mpedit').addEventListener('click', function () { mpEdit = true; mpRedraw(); });
    $$('input[data-mp]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        mem.mp = mem.mp || {}; if (cb.checked) mem.mp[cb.dataset.mp] = today(); else delete mem.mp[cb.dataset.mp]; save();
        var art = cb.closest('.mpseg'); art.classList.toggle('done', cb.checked); route0();
      });
    });
    $$('[data-jump]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); var el = document.getElementById('mp-' + a.dataset.jump); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
    var cur = $('.mpseg.now'); if (cur) setTimeout(function () { cur.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); }, 60);
  }
  /* Sections : une page par thème complet (données : sections.js) */
  var SEC = window.MONSEC || { ordre: [] };
  function secKey(id, x) { return id + ':' + x; }
  function secItems(sec) { return sec.etapes.map(function (e, i) { return 'e' + (i + 1); }).concat(sec.criteres.map(function (c, i) { return 'c' + (i + 1); })); }
  function secDone(id) { var sec = SEC[id]; mem.mp = mem.mp || {}; var it = secItems(sec); return { n: it.filter(function (x) { return mem.mp[secKey(id, x)]; }).length, tot: it.length }; }
  function bqSearchN(th, q) { var ths = th.split('|'), nq = normalize(q || ''); return BQ.filter(function (x) { return 'DP'.indexOf(x.l) >= 0 && ths.indexOf(x.t) >= 0 && (!nq || normalize(x.q + ' ' + x.c + ' ' + x.a).indexOf(nq) >= 0); }).length; }
  function secBqLink(bqd) { return '#/banque?t=' + encodeURIComponent(bqd[0]) + '&n=DP' + (bqd[1] ? '&q=' + encodeURIComponent(bqd[1]) : ''); }
  function pageSections() {
    mem.mp = mem.mp || {};
    var h = '<div class="page wide"><h1 class="title">Sections</h1><p class="lede">Une section par thème complet : le déroulé de la journée heure par heure, ce qu’il faut savoir faire pour dire « j’ai fini », les cours et toutes les questions de DEMS du thème. Les cases sont enregistrées sur cet appareil.</p><div class="secgrid">';
    SEC.ordre.forEach(function (id) {
      var sec = SEC[id], d = secDone(id), n = bqSearchN(sec.bt, '');
      h += '<a class="panel secard" href="#/section/' + id + '"><div class="eyebrow">' + esc(sec.jour) + '</div><h3>' + esc(sec.titre) + '</h3><p class="small muted">' + d.n + ' / ' + d.tot + ' cases · ' + n + ' questions de DEMS et pré-DEMS</p><div class="secbar"><i style="width:' + Math.round(100 * d.n / d.tot) + '%"></i></div></a>';
    });
    h += '</div>';
    if (SEC.reste && SEC.reste.length) h += '<h2 class="sec">À travailler ensuite</h2><p class="small muted">Thèmes qui n’ont pas encore leur section.</p><ul>' + SEC.reste.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>';
    main.innerHTML = h + '</div>';
  }
  function pageSection(id) {
    var sec = SEC[id]; if (!sec) { pageSections(); return; }
    mem.mp = mem.mp || {};
    var h = '<div class="page wide"><p class="small"><a href="#/sections">← Sections</a></p><h1 class="title">' + esc(sec.titre) + '</h1>';
    h += '<p class="lede">' + esc(sec.jour) + ' : le déroulé de la journée, ce qu’il faut savoir faire pour dire « j’ai fini », les cours et toutes les questions de DEMS du thème. Les cases sont enregistrées sur cet appareil.</p>';
    var nDems = BQ.filter(function (x) { return sec.bt.split('|').indexOf(x.t) >= 0 && 'DP'.indexOf(x.l) >= 0; }).length, nAns = BQ.filter(function (x) { return sec.bt.split('|').indexOf(x.t) >= 0 && 'DP'.indexOf(x.l) >= 0 && x.a; }).length;
    h += '<div class="kpis mpk"><div><b id="secn"></b><span>cases cochées</span></div><div><b>' + nDems + '</b><span>questions de DEMS et pré-DEMS</span></div><div><b>' + nAns + '</b><span>avec corrigé type</span></div></div>';
    h += '<h2 class="sec">Déroulé</h2>';
    sec.etapes.forEach(function (e, i) {
      var key = 'e' + (i + 1), done = !!mem.mp[secKey(id, key)], L = [];
      var C = '';
      (e.f || []).forEach(function (f) { if (F[f]) C += '<details class="seccours" data-fid="' + f + '"><summary><span class="seck">Cours</span> ' + F[f].th + ' <span class="small muted">' + F[f].np + ' p.</span></summary><div class="seccbody"></div></details>'; });
      (e.pdf || []).forEach(function (p) { C += '<details class="seccours" data-pdf="' + p[1] + '"><summary><span class="seck pdf">PDF</span> ' + esc(p[0]) + '</summary><div class="seccbody"></div></details>'; });
      (e.lk || []).forEach(function (p) { L.push('<a class="chip" href="' + p[1] + '">' + esc(p[0]) + '</a>'); });
      if (e.bq) L.push('<a class="chip bq" href="' + secBqLink(e.bq) + '">Questions de DEMS' + (e.bq[1] ? ' : ' + esc(e.bq[1]) : '') + ' · ' + bqSearchN(e.bq[0], e.bq[1]) + '</a>');
      if (e.b) h += '<h3 class="secbloc">' + esc(e.b) + '</h3>';
      h += '<article class="mpseg' + (done ? ' done' : '') + '" style="--dc:' + DOMC.e + '"><div class="mphead"><label class="mpck"><input type="checkbox" data-sec="' + key + '"' + (done ? ' checked' : '') + '><span>Fait</span></label><span class="mphour num">' + esc(e.h) + '</span><h3>' + esc(e.t) + '</h3></div><p>' + esc(e.d) + '</p>' + (C ? '<div class="seccours-l">' + C + '</div>' : '') + (L.length ? '<div class="mplinks">' + L.join('') + '</div>' : '') + '</article>';
    });
    h += '<h2 class="sec">J’ai fini quand je sais…</h2><div class="panel">';
    sec.criteres.forEach(function (c, i) {
      var key = 'c' + (i + 1);
      h += '<label class="mpck" style="display:flex;gap:8px;margin:6px 0"><input type="checkbox" data-sec="' + key + '"' + (mem.mp[secKey(id, key)] ? ' checked' : '') + '><span>' + esc(c) + '</span></label>';
    });
    h += '</div><h2 class="sec">Index des cours de cette section</h2><p class="small muted">Les cours s’ouvrent directement dans chaque étape ci-dessus ; cette liste ouvre la fiche seule.</p><div class="mplinks">';
    (sec.pdf || []).forEach(function (p) { h += '<a class="chip pdf" target="_blank" href="' + p[1] + '">PDF · ' + esc(p[0]) + '</a>'; });
    (sec.th || []).forEach(function (t) { if (THEMES[t]) h += '<a class="chip" href="#/theme/' + t + '">Thème : ' + esc(THEMES[t].name) + '</a>'; });
    sec.fiches.forEach(function (f) { if (F[f]) h += '<a class="chip" href="#/fiche/' + f + '">' + esc(F[f].title) + '</a>'; });
    h += '</div>';
    var sj = Object.keys(SUJ).filter(function (k) { return sec.fiches.indexOf(SUJ[k].f) >= 0; }).slice(0, 12);
    if (sj.length) h += '<h2 class="sec">Sujets rédactionnels liés</h2><ul>' + sj.map(function (k) { return '<li><a href="#/sujet/' + k + '">' + esc(SUJ[k].sujet) + '</a></li>'; }).join('') + '</ul>';
    h += '<h2 class="sec">Questions de DEMS et pré-DEMS du thème</h2><p class="small muted">Les plus récentes en premier. « Corrigé type » quand la banque en contient un ; « Je sais » et « À revoir » sont enregistrés.</p>';
    h += '<div id="bqfreq"></div><p class="small muted" id="bqcount"></p><div id="bqlist"></div><div class="row"><button class="btn" id="bqmore">Afficher la suite</button></div></div>';
    main.innerHTML = h;
    $$('details.seccours').forEach(function (dt) {
      dt.addEventListener('toggle', function () {
        if (!dt.open || dt.dataset.ok) return; dt.dataset.ok = '1';
        var b = $('.seccbody', dt);
        if (dt.dataset.fid) {
          b.innerHTML = '<p class="small"><a href="#/fiche/' + dt.dataset.fid + '">Ouvrir cette fiche seule (apprendre, notes, écoute)</a></p><article class="fiche">' + F[dt.dataset.fid].html + '</article>';
          $$('table', b).forEach(function (tb) { var w = document.createElement('div'); w.className = 'tablewrap'; tb.parentNode.insertBefore(w, tb); w.appendChild(tb); });
          $$('table.qr tr', b).forEach(function (tr) { var td = tr.children[1]; if (td) { td.classList.add('ans', 'hidden'); td.addEventListener('click', function () { td.classList.toggle('hidden'); }); } });
        } else {
          b.innerHTML = '<p class="small"><a target="_blank" href="' + dt.dataset.pdf + '">Ouvrir le PDF dans un onglet</a></p><iframe class="secpdf" src="' + dt.dataset.pdf + '" title="PDF du cours"></iframe>';
        }
      });
    });
    function maj() { var d = secDone(id); $('#secn').textContent = d.n + ' / ' + d.tot; }
    maj();
    bq.th = sec.bt; bq.q = ''; bq.niv = 'DP'; bq.ans = false; bq.lim = 30;
    $('#bqmore').addEventListener('click', function () { bq.lim += 30; bqRender(); });
    bqRender();
    $$('input[data-sec]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var k = secKey(id, cb.dataset.sec);
        if (cb.checked) mem.mp[k] = today(); else delete mem.mp[k]; save();
        var art = cb.closest('.mpseg'); if (art) art.classList.toggle('done', cb.checked);
        maj();
      });
    });
  }
  function route0() { renderSide(parseRoute()); }
  function mpTodayHtml() {
    var t = today(), j = mpDays().filter(function (x) { return x.d === t; })[0]; if (!j || !j.segs.length) return '';
    var nw = mpNow();
    return '<section class="panel mptoday"><div class="eyebrow">Programme intensif · ' + esc(j.lab) + '</div>' + j.segs.map(function (s) {
      return '<div class="mprow' + (mpDone(s.id) ? ' done' : '') + (nw && nw.s.id === s.id ? ' now' : '') + '"><span class="num">' + esc(s.h || '') + '</span><a href="#/monprogramme">' + esc(s.t || 'Créneau sans titre') + '</a><span class="small muted">' + (mpDone(s.id) ? 'fait' : '') + '</span></div>';
    }).join('') + '<a class="btn primary" href="#/monprogramme">Ouvrir le programme</a></section>';
  }

  function pageMesCours() {
    var h = '<div class="page wide"><h1 class="title">Cours</h1><p class="lede">Les cours dans l’ordre où les apprendre : d’abord « À apprendre une seule fois » (rappels, radiotraceurs, paramètres d’acquisition, indications et éléments communs, qui servent dans tous les chapitres), puis les bases physiques, puis chaque spécialité. Les cours en PDF et les outils d’entraînement suivent. Tapez un mot pour filtrer.</p>';
    h += '<div class="field"><input class="field-in" id="mcq" type="search" placeholder="Filtrer : cardiologie, TEP, rein, C1, O3…" aria-label="Filtrer"></div>';
    h += '<h2 class="sec">Cours, par spécialité</h2><p class="small muted">Chaque thème s’ouvre en page propre ; les fiches sont listées dessous.</p>';
    D.cats.forEach(function (c, ci) {
      var nf = c.themes.reduce(function (a, t) { return a + t.all.length; }, 0);
      h += '<details class="mcit mccat"' + (ci === 0 ? ' open' : '') + '><summary><span class="mcn num">' + (ci + 1) + '</span> ' + esc(c.name) + ' <span class="small muted">' + nf + ' fiche' + (nf > 1 ? 's' : '') + '</span></summary>';
      c.themes.forEach(function (t) {
        h += '<div class="mcth"><a class="ttl" href="#/theme/' + t.id + '">' + esc(t.name) + '</a><ul class="pdfl one">' + t.all.map(function (f) { return '<li class="mcit"><a href="#/fiche/' + f + '">' + esc(F[f].title) + '</a></li>'; }).join('') + '</ul></div>';
      });
      h += '</details>';
    });
    h += '<h2 class="sec">Cours en PDF</h2>';
    MP.pdfs.forEach(function (g) {
      h += '<details class="mcit"><summary>' + esc(g.n) + ' <span class="small muted">' + g.l.length + ' PDF</span></summary><ul class="pdfl one">' + g.l.map(function (p) { return '<li class="mcit"><a target="_blank" href="' + p[1] + '">' + esc(p[0]) + '</a></li>'; }).join('') + '</ul></details>';
    });
    h += '<h2 class="sec">S’entraîner</h2><div class="row"><a class="btn primary" href="#/banque">Questions de DEMS et pré-DEMS</a><a class="btn" href="#/sujets">Sujets rédactionnels</a><a class="btn" href="#/cas">Cas cliniques</a><a class="btn" href="#/qcm">QCM</a><a class="btn" href="#/oral">Oral blanc</a><a class="btn" href="#/chiffres">Chiffres</a>' + (LEX.length ? '<a class="btn" href="#/lexique">Lexique des abréviations</a>' : '') + '</div>';
    main.innerHTML = h + '</div>';
    $('#mcq').addEventListener('input', function () {
      var v = normalize(this.value.trim());
      $$('details.mcit').forEach(function (d) {
        var any = false;
        $$('li.mcit', d).forEach(function (li) { var ok = !v || normalize(li.textContent).indexOf(v) >= 0; li.hidden = !ok; if (ok) any = true; });
        var head = normalize(d.querySelector('summary').textContent), hm = v && head.indexOf(v) >= 0;
        if (hm) { $$('li.mcit', d).forEach(function (li) { li.hidden = false; }); any = true; }
        d.hidden = !!v && !any; if (v && any) d.open = true;
      });
    });
  }

  var bq = { niv: 'DP', th: '', q: '', ans: false, lim: 30 };
  function bqPool() {
    var q = normalize(bq.q.trim()), ths = bq.th ? bq.th.split('|') : null;
    return BQ.filter(function (x) {
      if (bq.niv !== 'ALL' && bq.niv.indexOf(x.l) < 0) return false;
      if (ths && ths.indexOf(x.t) < 0) return false;
      if (bq.ans && !x.a) return false;
      if (q && normalize(x.q + ' ' + x.c + ' ' + x.a).indexOf(q) < 0) return false;
      return true;
    });
  }
  function pageBanque(params) {
    bq.th = params.t || ''; bq.q = params.q || ''; bq.niv = params.n || (mem.prefs || {}).niv || 'DP'; bq.ans = false; bq.lim = 30;
    var ths = {}; BQ.forEach(function (x) { ths[x.t] = (ths[x.t] || 0) + (('DP').indexOf(x.l) >= 0 ? 1 : 0); });
    var thl = Object.keys(ths).filter(function (k) { return ths[k] > 0; }).sort(function (a, b) { return ths[b] - ths[a]; });
    var h = '<div class="page wide"><h1 class="title">Questions de DEMS et pré-DEMS</h1>';
    h += '<p class="lede">Les vraies questions des examens passés (DEMS depuis 2003, pré-DEMS), regroupées par thème, avec le corrigé quand la banque en contient un. Les sujets les plus souvent posés sont en tête de chaque thème.</p>';
    h += '<div class="bqbar"><label class="field"><b>Niveau</b><select class="field-in" id="bqn"><option value="DP">DEMS et pré-DEMS (priorité)</option><option value="D">DEMS seulement</option><option value="P">Pré-DEMS seulement</option><option value="ALL">Toutes les épreuves (contrôle pré-thèse, résidanat…)</option></select></label>';
    h += '<label class="field"><b>Thème</b><select class="field-in" id="bqt"><option value="">Tous les thèmes</option>' + thl.map(function (k) { return '<option value="' + esc(k) + '">' + esc(BTH[k] || k) + ' (' + ths[k] + ')</option>'; }).join('') + '</select></label>';
    h += '<label class="field"><b>Recherche</b><input class="field-in" id="bqq" type="search" placeholder="mot du sujet ou du corrigé"></label><label class="mpck bqa"><input type="checkbox" id="bqa"><span>Avec corrigé seulement</span></label></div>';
    h += '<div id="bqfreq"></div><p class="small muted" id="bqcount"></p><div id="bqlist"></div><div class="row"><button class="btn" id="bqmore">Afficher la suite</button></div></div>';
    main.innerHTML = h;
    $('#bqn').value = bq.niv;
    // un thème de l'URL peut en regrouper plusieurs (t=A|B) : on l'ajoute au menu si besoin
    if (bq.th && bq.th.indexOf('|') >= 0) { var o = document.createElement('option'); o.value = bq.th; o.textContent = bq.th.split('|').map(function (k) { return BTH[k] || k; }).join(' + '); $('#bqt').appendChild(o); }
    $('#bqt').value = bq.th; $('#bqq').value = bq.q;
    $('#bqn').addEventListener('change', function () { bq.niv = this.value; bq.lim = 30; bqRender(); });
    $('#bqt').addEventListener('change', function () { bq.th = this.value; bq.lim = 30; bqRender(); });
    $('#bqq').addEventListener('input', function () { bq.q = this.value; bq.lim = 30; bqRender(); });
    $('#bqa').addEventListener('change', function () { bq.ans = this.checked; bq.lim = 30; bqRender(); });
    $('#bqmore').addEventListener('click', function () { bq.lim += 30; bqRender(); });
    bqRender();
  }
  function bqRender() {
    var P = bqPool(), box = $('#bqlist'); if (!box) return;
    mem.bq = mem.bq || {};
    // sujets fréquents : même intitulé de chapitre, compté par année d'épreuve distincte
    var g = {}; P.forEach(function (x) { var k = normalize(x.c); var o = g[k] = g[k] || { c: x.c, ys: {}, n: 0 }; o.n++; var y = (x.y.match(/\d{4}/) || ['?'])[0]; o.ys[y] = 1; });
    var fr = Object.keys(g).map(function (k) { return g[k]; }).filter(function (o) { return Object.keys(o.ys).length >= 2; }).sort(function (a, b) { return Object.keys(b.ys).length - Object.keys(a.ys).length || b.n - a.n; }).slice(0, 8);
    $('#bqfreq').innerHTML = fr.length ? '<div class="panel bqfr"><div class="eyebrow">Sujets souvent posés dans cette sélection</div><ul>' + fr.map(function (o) { var ys = Object.keys(o.ys).sort(); return '<li><button class="linkbtn" data-fq="' + esc(o.c) + '">' + esc(o.c) + '</button> <span class="small muted">tombé en ' + ys.length + ' sessions (' + ys.join(', ') + ')</span></li>'; }).join('') + '</ul></div>' : '';
    $$('[data-fq]').forEach(function (b) { b.addEventListener('click', function () { bq.q = b.dataset.fq; $('#bqq').value = bq.q; bq.lim = 30; bqRender(); window.scrollTo(0, 0); }); });
    var nAns = P.filter(function (x) { return x.a; }).length;
    $('#bqcount').textContent = P.length + ' question' + (P.length > 1 ? 's' : '') + ', dont ' + nAns + ' avec corrigé.';
    box.innerHTML = P.slice(0, bq.lim).map(bqItemHtml).join('') || '<p class="empty">Aucune question avec ces filtres.</p>';
    $('#bqmore').hidden = P.length <= bq.lim;
    bindBqMarks();
  }
  function bqItemHtml(x) {
    mem.bq = mem.bq || {};
    var st = mem.bq[x.i], sl = (BSITE[x.t] || []).filter(function (t) { return THEMES[t]; });
    var h = '<article class="bqq' + (st === 1 ? ' ok' : st === 2 ? ' rev' : '') + '" data-id="' + x.i + '"><div class="bqmeta"><span class="chip lv' + x.l + '">' + esc(BLEV[x.l]) + '</span><span class="small muted">' + esc(x.e) + (x.y && x.e.indexOf(x.y) < 0 ? ' · ' + esc(x.y) : '') + ' · ' + esc(BTH[x.t] || x.t) + '</span></div>';
    h += '<div class="bqt">' + esc(x.q).replace(/\n/g, '<br>') + '</div>';
    if (x.m) h += '<p class="small muted">Cette question comportait une image, absente de la banque.</p>';
    if (x.a) h += '<details class="bqa2"><summary>Corrigé type</summary><div class="bqans">' + esc(x.a).replace(/\n/g, '<br>') + '</div></details>';
    else {
      var lk = (window.BANQUE_LIENS || {})[x.i];
      if (lk) {
        h += '<details class="bqa2"><summary>Plan type tiré de vos cours <span class="small muted">(rapprochement automatique, à vérifier)</span></summary><div class="bqans">';
        if (lk.s && SUJ[lk.s]) h += '<p><a href="#/sujet/' + lk.s + '"><b>' + esc(SUJ[lk.s].sujet) + '</b></a></p><ol class="bqplan">' + SUJ[lk.s].plan.map(function (p) { return '<li><b>' + esc(p.partie) + '</b><ul>' + p.points.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></li>'; }).join('') + '</ol>';
        (lk.o || []).forEach(function (id) { if (OUV[id]) h += '<p><b>' + esc(OUV[id].q) + '</b><br>' + esc(OUV[id].reponse) + '</p>'; });
        h += '</div></details>';
      }
      h += '<p class="small muted">Pas de corrigé dans la banque. Pour construire la réponse à partir des cours : ' + (sl.length ? sl.map(function (t) { return '<a href="#/theme/' + t + '">' + esc(THEMES[t].name) + '</a>'; }).join(', ') : '<a href="#/mescours">Cours</a>') + (x.d ? '' : '') + '.</p>';
    }
    h += '<div class="bqact"><button class="btn small' + (st === 1 ? ' on' : '') + '" data-st="1">Je sais</button><button class="btn small' + (st === 2 ? ' on' : '') + '" data-st="2">À revoir</button><button class="btn small" data-signal="bq:' + x.i + '" data-titre="Question d’examen ' + x.i + ' (' + esc(x.e) + ')">Signaler</button>' + (x.d ? '<span class="small muted">doublon possible</span>' : '') + '</div></article>';
    return h;
  }
  function bindBqMarks() {
    $$('#bqlist [data-st]').forEach(function (b) {
      b.addEventListener('click', function () {
        var art = b.closest('.bqq'), id = art.dataset.id, v = +b.dataset.st;
        mem.bq = mem.bq || {}; if (mem.bq[id] === v) delete mem.bq[id]; else mem.bq[id] = v; save();
        var s = mem.bq[id]; art.classList.toggle('ok', s === 1); art.classList.toggle('rev', s === 2);
        $$('[data-st]', art).forEach(function (x) { x.classList.toggle('on', s === +x.dataset.st); });
      });
    });
  }

  /* ================================================================== ENCOURAGEMENTS (contenu/encouragements.json) */
  var ENC = D.encouragements || {};
  function encourager(k, n, graine) {
    var l = ENC[k] || []; if (!l.length) return '';
    var i = graine === undefined ? Math.floor(Math.random() * l.length) : Math.abs(graine) % l.length;
    return l[i].replace('{n}', n);
  }
  function jourNum() { return Math.floor(parse(today()).getTime() / 864e5); }
  function joursDeSuite() { // jours consécutifs avec une activité, jusqu'à aujourd'hui (ou hier si rien encore aujourd'hui)
    var d = today(), n = 0, actif = function (x) { var l = mem.log[x]; return l && Object.keys(l).length; };
    if (!actif(d)) d = addDays(d, -1);
    while (actif(d) && n < 999) { n++; d = addDays(d, -1); }
    return n;
  }
  function derniereSeance() { var t = today(), ks = Object.keys(mem.log).filter(function (k) { return k < t && Object.keys(mem.log[k] || {}).length; }).sort(); return ks[ks.length - 1] || ''; }
  function encouragementDuJour(d, nl) {
    var g = jourNum();
    if (mem.examSet && d >= 0 && d <= 14) return encourager('examen_proche', 0, g);
    if (nl && nl.target && nl.done >= nl.target) return encourager('objectif_atteint', 0, g);
    var dern = derniereSeance(), aujourdhui = Object.keys(mem.log[today()] || {}).length;
    if (dern && !aujourdhui && diff(dern, today()) >= 4) return encourager('retour', 0, g);
    var sr = joursDeSuite(); if (sr >= 3) return encourager('serie', sr, g);
    return encourager('accueil', 0, g);
  }
  function encHtml(txt) { return txt ? '<p class="encourage">' + esc(txt) + '</p>' : ''; }
  function encScore(ratio) { return encourager(ratio >= .8 ? 'qcm_bien' : ratio >= .5 ? 'qcm_moyen' : 'qcm_difficile'); }
  var breveT = null;
  function annonceBreve(txt) { // petit message en bas de l'écran, qui s'efface seul
    if (!txt) return;
    var b = $('#breve'); if (!b) { b = document.createElement('div'); b.id = 'breve'; b.className = 'breve'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.textContent = txt; b.classList.add('on'); clearTimeout(breveT); breveT = setTimeout(function () { b.classList.remove('on'); }, 6000);
  }

  /* ================================================================== QUE RÉVISER MAINTENANT ? */
  // Pour chaque thème : fréquence dans la banque (questions de DEMS et de pré-DEMS rattachées au thème) et ce qu'il reste à maîtriser
  // (fiches non apprises, QCM jamais réussis, questions d'examen marquées « à revoir »). Les thèmes du socle passent d'abord.
  var SOCLE = 'c1';
  function bqParTheme() {
    var o = {}; BQ.forEach(function (x) { if ('DP'.indexOf(x.l) < 0) return; (BSITE[x.t] || []).forEach(function (t) { (o[t] = o[t] || []).push(x); }); });
    return o;
  }
  function etatTheme(t, bqt) {
    var fs = t.all, appris = fs.filter(function (f) { return (mem.fiches[f] || {}).learned; }).length;
    var qs = EX_OK ? qcmPool('t:' + t.id) : [], qok = qs.filter(function (id) { return mem.qcm[id] && mem.qcm[id].lastOk === true; }).length;
    var qko = qs.filter(function (id) { return mem.qcm[id] && mem.qcm[id].lastOk === false; }).length;
    var bl = bqt || [], bsait = bl.filter(function (x) { return (mem.bq || {})[x.i] === 1; }).length, brev = bl.filter(function (x) { return (mem.bq || {})[x.i] === 2; }).length;
    var mf = fs.length ? appris / fs.length : 1, mq = qs.length ? qok / qs.length : mf, mb = bl.length ? bsait / bl.length : mf;
    var maitrise = .5 * mf + .35 * mq + .15 * mb;
    var suivante = fs.filter(function (f) { return !(mem.fiches[f] || {}).learned; })[0] || '';
    return { t: t, n: fs.length, appris: appris, nq: qs.length, qok: qok, qko: qko, nb: bl.length, brev: brev, maitrise: maitrise, suivante: suivante };
  }
  function pagePriorites() {
    var bpt = bqParTheme(), max = 1, socle = [], autres = [];
    Object.keys(bpt).forEach(function (k) { max = Math.max(max, bpt[k].length); });
    D.cats.forEach(function (c) {
      c.themes.forEach(function (t) {
        if (t.id === 'add') return;
        var e = etatTheme(t, bpt[t.id]);
        e.prio = (c.id === SOCLE ? 1 : .25 + .75 * (e.nb / max)) * (1 - e.maitrise);
        (c.id === SOCLE ? socle : autres).push(e);
      });
    });
    autres.sort(function (a, b) { return b.prio - a.prio; });
    var restantSocle = socle.filter(function (e) { return e.appris < e.n; });
    var due = dueCards().length, errs = Object.keys(mem.qcm).filter(function (id) { return QCM[id] && mem.qcm[id].lastOk === false; }).length;
    var h = '<div class="page wide"><h1 class="title">Que réviser maintenant ?</h1>';
    h += '<p class="lede">Les thèmes sont classés en croisant deux choses : combien de fois ils ont été interrogés aux DEMS et pré-DEMS de la banque, et ce qu’il vous reste à maîtriser (fiches non apprises, QCM pas encore réussis, questions d’examen marquées « à revoir »). Le socle « À apprendre une seule fois » passe en premier tant qu’il n’est pas appris.</p>';
    var A = [];
    if (due) A.push('<a class="btn primary" href="#/revision">Réviser ' + plural(due, 'question arrivée', 'questions arrivées') + ' à échéance</a>');
    var premier = restantSocle[0] || autres.filter(function (e) { return e.suivante; })[0];
    if (premier && premier.suivante) A.push('<a class="btn' + (A.length ? '' : ' primary') + '" href="' + link(premier.suivante) + '">Apprendre : ' + esc(F[premier.suivante].title) + '</a>');
    if (errs) A.push('<a class="btn" href="#/qcm?s=erreurs&n=20&go=1">Refaire ' + plural(errs, 'QCM raté', 'QCM ratés') + '</a>');
    if (A.length) h += '<section class="panel"><div class="eyebrow">Aujourd’hui, en priorité</div><div class="row">' + A.join('') + '</div></section>';
    if (restantSocle.length) {
      h += '<h2 class="sec">D’abord le socle : « À apprendre une seule fois »</h2><p class="small muted">Rappels, radiotraceurs, paramètres d’acquisition, indications et éléments communs servent dans tous les chapitres.</p><div class="prio">';
      restantSocle.forEach(function (e) { h += prioCarte(e, null); });
      h += '</div>';
    }
    h += '<h2 class="sec">Les thèmes, du plus urgent au moins urgent</h2><div class="prio">';
    autres.slice(0, 12).forEach(function (e) { h += prioCarte(e, bpt[e.t.id]); });
    h += '</div>';
    if (autres.length > 12) h += '<details class="panel"><summary>Les ' + (autres.length - 12) + ' autres thèmes</summary><div class="prio">' + autres.slice(12).map(function (e) { return prioCarte(e, bpt[e.t.id]); }).join('') + '</div></details>';
    if (!EX_OK) h += '<p class="small muted">Les résultats aux QCM seront pris en compte dès le chargement des exercices.</p>';
    main.innerHTML = h + '</div>';
  }
  function prioCarte(e, bl) {
    var reste = Math.round(100 * (1 - e.maitrise)), bt = Object.keys(BSITE).filter(function (k) { return BSITE[k].indexOf(e.t.id) >= 0; });
    var P = [e.appris + ' / ' + e.n + ' fiche' + (e.n > 1 ? 's' : '') + ' apprise' + (e.n > 1 ? 's' : '')];
    if (e.nq) P.push(e.qok + ' / ' + e.nq + ' QCM réussis');
    if (bl && bl.length) P.push(plural(bl.length, 'question', 'questions') + ' aux DEMS et pré-DEMS');
    if (e.brev) P.push(e.brev + ' à revoir');
    var h = '<article class="panel prioc"><h3><a href="#/theme/' + e.t.id + '">' + esc(e.t.name) + '</a></h3><p class="small muted">' + P.join(' · ') + '</p>';
    h += '<div class="secbar" title="Reste à maîtriser : environ ' + reste + ' %"><i style="width:' + (100 - reste) + '%"></i></div><div class="row">';
    if (e.suivante) h += '<a class="btn" href="' + link(e.suivante) + '">Fiche suivante</a>';
    if (e.nq) h += '<a class="btn" href="#/qcm?s=t:' + e.t.id + '&n=20&go=1">20 QCM</a>';
    if (bt.length && bl && bl.length) h += '<a class="btn" href="#/banque?t=' + encodeURIComponent(bt.join('|')) + '&n=DP">Questions d’examen</a>';
    return h + '</div></article>';
  }

  /* ================================================================== ANNALES : une épreuve complète, chronométrée */
  // Épreuves de la banque datées (libellé avec une année, hors recueils « session non précisée ») ; la durée est choisie par l'étudiant.
  function annaleCode(e) { return normalize(e).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function annaleNom(e) { return e.replace(/\s*\++\s*/g, ' ').replace(/\s+/g, ' ').trim(); }
  var ANN = null;
  function annales() {
    if (ANN) return ANN;
    var o = {};
    BQ.forEach(function (x) {
      if (!x.e || /non precis/i.test(x.e) || !/(19|20)\d{2}/.test(x.e)) return;
      var k = annaleCode(x.e), a = o[k] = o[k] || { code: k, nom: annaleNom(x.e), l: x.l, an: (x.e.match(/(19|20)\d{2}/) || [''])[0], qs: [] };
      a.qs.push(x);
    });
    ANN = Object.keys(o).map(function (k) { return o[k]; }).filter(function (a) { return a.qs.length >= 2; }).sort(function (a, b) { return b.an.localeCompare(a.an) || a.nom.localeCompare(b.nom); });
    return ANN;
  }
  function pageAnnales() {
    var L = annales(), groupes = [['D', 'DEMS'], ['P', 'Pré-DEMS'], ['', 'Autres épreuves (évaluations, contrôles, résidanat)']];
    mem.annales = mem.annales || {};
    var h = '<div class="page wide"><h1 class="title">Annales</h1><p class="lede">Composez, en temps limité, les questions de la banque rattachées à une épreuve datée : vous écrivez vos réponses, puis vous les comparez au corrigé type quand la banque en contient un, et aux fiches du thème. La banque ne contient pas toujours l’épreuve entière : le nombre de questions est indiqué pour chacune. Seules les épreuves dont l’année est connue figurent ici.</p>';
    groupes.forEach(function (g) {
      var sel = L.filter(function (a) { return g[0] ? a.l === g[0] : 'DP'.indexOf(a.l) < 0; }); if (!sel.length) return;
      h += '<h2 class="sec">' + esc(g[1]) + '</h2><div class="list">' + sel.map(function (a) {
        var st = mem.annales[a.code], nc = a.qs.filter(function (x) { return x.a; }).length;
        return '<div class="it"><span></span><div><a class="ttl" href="#/annale/' + a.code + '">' + esc(a.nom) + '</a><div class="small muted">' + plural(a.qs.length, 'question') + ', dont ' + nc + ' avec corrigé type' + (st ? (st.fin ? ' · composée le ' + fdate(st.fin.slice(0, 10)) : ' · en cours') : '') + '</div></div></div>';
      }).join('') + '</div>';
    });
    main.innerHTML = h + '</div>';
  }
  var annT = null;
  function pageAnnale(code) {
    clearInterval(annT);
    var a = annales().filter(function (x) { return x.code === code; })[0]; if (!a) { pageAnnales(); return; }
    mem.annales = mem.annales || {};
    var st = mem.annales[code];
    var h = '<div class="page"><div class="crumbs"><a href="#/annales">Annales</a></div><h1 class="title">' + esc(a.nom) + '</h1>';
    if (!st || (!st.debut && !st.fin)) {
      var defaut = Math.min(240, Math.max(30, 15 * a.qs.length));
      h += '<p class="lede">' + plural(a.qs.length, 'question') + '. Fixez la durée de votre épreuve, puis composez sans ouvrir vos fiches. Vos réponses sont enregistrées au fur et à mesure.</p>';
      h += '<label class="field annd"><b>Durée (en minutes)</b><input class="field-in" type="number" id="annd" min="5" max="600" value="' + defaut + '"></label>';
      h += '<div class="row"><button class="btn primary" id="anngo">Commencer l’épreuve</button></div>';
      main.innerHTML = h + '</div>';
      $('#anngo').addEventListener('click', function () {
        var m = Math.max(5, Math.min(600, parseInt($('#annd').value, 10) || 60));
        mem.annales[code] = { debut: Date.now(), duree: m, rep: {} }; save(); route();
      });
      return;
    }
    if (!st.fin) {
      h += '<div class="annbar"><span id="annchrono" class="num"></span><button class="btn primary" id="annfin">Terminer et voir la correction</button></div>';
      h += a.qs.map(function (x, i) {
        return '<section class="bqq anq"><div class="bqmeta"><b>Question ' + (i + 1) + '</b><span class="small muted">' + esc(BTH[x.t] || x.t) + '</span></div><div class="bqt">' + esc(x.q).replace(/\n/g, '<br>') + '</div>' +
          (x.m ? '<p class="small muted">Cette question comportait une image, absente de la banque.</p>' : '') +
          '<label class="field"><b>Votre réponse</b><textarea class="field-in" rows="8" data-anr="' + x.i + '">' + esc((st.rep || {})[x.i] || '') + '</textarea></label></section>';
      }).join('');
      main.innerHTML = h + '<div class="row"><button class="btn primary" id="annfin2">Terminer et voir la correction</button></div></div>';
      $$('[data-anr]').forEach(function (ta) { ta.addEventListener('input', function () { st.rep = st.rep || {}; st.rep[ta.dataset.anr] = ta.value; clearTimeout(ta._t); ta._t = setTimeout(save, 800); }); });
      var finir = function () { if (!confirm('Terminer l’épreuve et afficher la correction ?')) return; st.fin = new Date().toISOString(); logToday('annale'); save(); clearInterval(annT); route(); window.scrollTo(0, 0); };
      $('#annfin').addEventListener('click', finir); $('#annfin2').addEventListener('click', finir);
      var tic = function () {
        var el = $('#annchrono'); if (!el) { clearInterval(annT); return; }
        var reste = Math.round((st.debut + st.duree * 60000 - Date.now()) / 1000), neg = reste < 0, r = Math.abs(reste);
        el.textContent = (neg ? 'Temps dépassé de ' : 'Temps restant : ') + Math.floor(r / 3600) + ' h ' + ('0' + Math.floor(r % 3600 / 60)).slice(-2) + ' min ' + ('0' + r % 60).slice(-2) + ' s';
        el.classList.toggle('depasse', neg);
      };
      tic(); annT = setInterval(tic, 1000);
      return;
    }
    var duree = Math.round((Date.parse(st.fin) - st.debut) / 60000);
    h += encHtml(encourager('fin_examen_blanc'));
    h += '<p class="lede">Épreuve composée en ' + plural(duree, 'minute') + ' (durée choisie : ' + st.duree + ' minutes). Comparez chaque réponse au corrigé type quand il existe, puis marquez « Je sais » ou « À revoir » : les questions à revoir remontent dans « Que réviser maintenant ? ».</p>';
    h += '<div class="row"><button class="btn" id="annre">Recommencer cette épreuve</button><a class="btn" href="#/annales">Autres annales</a></div><div id="bqlist">';
    h += a.qs.map(function (x) { return '<div class="anrep"><div class="eyebrow">Votre réponse</div><div class="anv">' + (((st.rep || {})[x.i] || '').trim() ? esc(st.rep[x.i]).replace(/\n/g, '<br>') : '<span class="muted">(pas de réponse)</span>') + '</div></div>' + bqItemHtml(x); }).join('');
    main.innerHTML = h + '</div></div>';
    bindBqMarks();
    $('#annre').addEventListener('click', function () { if (!confirm('Effacer vos réponses à cette épreuve et recommencer ?')) return; delete mem.annales[code]; save(); route(); });
  }

  /* ================================================================== SITE : réglages publics, annonce, signalements, espace responsable */
  // Réglages publics (collection « reglages » du serveur de comptes) gardés sur l'appareil pour marcher hors ligne.
  var RKEY = 'revision-dems-reglages';
  function lireReglages() { try { return JSON.parse(lsGet(RKEY) || 'null') || {}; } catch (e) { return {}; } }
  function majReglages() {
    if (!/^https:$/.test(location.protocol) || navigator.onLine === false) return;
    api('GET', 'collections/reglages/records/reglagesgeneral').then(function (j) {
      var avant = lsGet(RKEY) || '', r = { examen: j.examen || '', annonce: j.annonce || '', annonceDate: j.annonceDate || '' }, apres = JSON.stringify(r);
      if (apres === avant) return;
      lsSet(RKEY, apres);
      if (mem && !mem.examSet) mem.exam = examDefaut();
      if (mem && !locked() && parseRoute().name === '') route();
    }, function () { /* serveur injoignable : on garde la copie locale */ });
  }
  function annonceHtml() {
    var r = lireReglages(); if (!r.annonce || mem.annonceVue === r.annonceDate + ':' + r.annonce.length) return '';
    return '<section class="panel annonce"><div class="eyebrow">Annonce du responsable du site' + (r.annonceDate ? ' · ' + fdate(r.annonceDate) : '') + '</div><p>' + esc(r.annonce).replace(/\n/g, '<br>') + '</p><button class="linkbtn small" id="annvu">Masquer</button></section>';
  }
  function bindAnnonce() {
    var b = $('#annvu'); if (!b) return;
    b.addEventListener('click', function () { var r = lireReglages(); mem.annonceVue = r.annonceDate + ':' + (r.annonce || '').length; save(); var s = b.closest('.annonce'); if (s) s.remove(); });
  }
  function estResponsable() { return !!(me && me.compte && me.compte.jeton && me.compte.resp); }
  function majResponsable() {
    if (!me || !me.compte || !me.compte.jeton || navigator.onLine === false) return;
    api('GET', 'collections/responsables/records?perPage=1&filter=' + encodeURIComponent("user='" + me.compte.id + "'"), null, me.compte.jeton).then(function (j) {
      var oui = !!(j.items && j.items.length); if (oui === !!me.compte.resp) return;
      me.compte.resp = oui; saveProfils(); if (mem && !locked()) renderSide(parseRoute());
    }, function () { /* hors ligne ou session expirée : on garde l'état connu */ });
  }

  // Signaler une erreur : envoyée au serveur (avec ou sans compte) ; hors ligne, gardée et envoyée au retour d'internet.
  var SGKEY = 'revision-dems-signalements-en-attente';
  function signalerErreur(quoi, adresse, cible) {
    var sel = ''; try { sel = String(window.getSelection() || '').trim().slice(0, 600); } catch (e) { /* rien */ }
    var d = document.createElement('div'); d.className = 'modal'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'sgtitre');
    d.innerHTML = '<div class="modal-card"><h2 id="sgtitre">Signaler une erreur</h2><p class="small muted">' + esc(quoi) + '</p>' +
      '<label class="field"><b>Qu’est-ce qui est faux, et qu’est-ce qui serait juste ?</b><textarea class="field-in" id="sgm" rows="6">' + (sel ? esc('« ' + sel + ' »\n\n') : '') + '</textarea></label>' +
      '<label class="field"><b>Votre source</b><input class="field-in" id="sgs" placeholder="Recommandation, société savante, année ou traité (facultatif, mais précieux)"></label>' +
      '<p class="amsg" id="sgmsg" role="status"></p><div class="row"><button class="btn primary" id="sgok">Envoyer</button><button class="btn" id="sgno">Annuler</button></div>' +
      '<p class="small muted">Le responsable du site lit chaque signalement et corrige en citant la source.' + (me && me.compte ? ' Vous suivrez la réponse dans « Réglages ».' : ' Avec un compte, vous pourriez suivre la réponse.') + '</p></div>';
    document.body.appendChild(d); $('#sgm').focus();
    var fermer = function () { d.remove(); };
    $('#sgno').onclick = fermer;
    d.addEventListener('click', function (e) { if (e.target === d) fermer(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermer(); });
    $('#sgok').onclick = function () {
      var m = $('#sgm').value.trim(), s = $('#sgs').value.trim();
      if (m.length < 5) { $('#sgmsg').textContent = 'Décrivez l’erreur en quelques mots.'; return; }
      var corps = { cible: String(cible || 'site').slice(0, 120), titre: String(quoi).slice(0, 300), message: (m + (s ? '\n\nSource : ' + s : '')).slice(0, 3000), page: String(adresse || '').slice(0, 400) };
      $('#sgok').disabled = true; $('#sgmsg').textContent = 'Envoi…';
      envoyerSignalement(corps).then(function (attente) {
        d.querySelector('.modal-card').innerHTML = '<h2>Merci</h2><p>' + (attente ? 'Vous êtes hors ligne : le signalement partira tout seul au retour d’internet.' : 'Votre signalement est enregistré. Le responsable du site va le vérifier.') + '</p><div class="row"><button class="btn primary" id="sgfin">Fermer</button></div>';
        $('#sgfin').onclick = fermer; $('#sgfin').focus();
      }, function (er) { $('#sgok').disabled = false; $('#sgmsg').textContent = er.message; });
    };
  }
  function posterSignalement(corps) {
    var c = me && me.compte && me.compte.jeton ? me.compte : null, avec = Object.assign({}, corps);
    if (c) avec.auteur = c.id;
    return api('POST', 'collections/signalements/records', avec, c ? c.jeton : '').catch(function (er) {
      if (c && (er.status === 400 || er.status === 401 || er.status === 403)) return api('POST', 'collections/signalements/records', corps); // session expirée : envoi sans compte
      throw er;
    });
  }
  function envoyerSignalement(corps) {
    if (!/^https:$/.test(location.protocol)) return Promise.reject(new Error('Les signalements partent seulement depuis le site en ligne.'));
    var garder = function () { var l = []; try { l = JSON.parse(lsGet(SGKEY) || '[]'); } catch (e) { l = []; } l.push(corps); lsSet(SGKEY, JSON.stringify(l.slice(-30))); return true; };
    if (navigator.onLine === false) return Promise.resolve(garder());
    return posterSignalement(corps).then(function () { return false; }, function (er) { if (er.status === 0) return garder(); throw er; });
  }
  function viderSignalements() {
    var l = []; try { l = JSON.parse(lsGet(SGKEY) || '[]'); } catch (e) { l = []; }
    if (!l.length || navigator.onLine === false || !/^https:$/.test(location.protocol)) return;
    var c = l.shift(); lsSet(SGKEY, JSON.stringify(l));
    posterSignalement(c).then(viderSignalements, function (er) { if (er.status === 0) { l.unshift(c); lsSet(SGKEY, JSON.stringify(l)); } else viderSignalements(); });
  }
  window.addEventListener('online', viderSignalements);
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-signal]'); if (!b) return;
    e.preventDefault(); signalerErreur(b.dataset.titre || b.dataset.signal, location.href, b.dataset.signal);
  });
  var STATUTS = { '': 'À traiter', en_cours: 'En cours', corrige: 'Corrigé', rejete: 'Rejeté (pas une erreur)' };
  function mesSignalementsHtml(box) {
    if (!box || !me || !me.compte || !me.compte.jeton) return;
    api('GET', 'collections/signalements/records?perPage=30&sort=-created&filter=' + encodeURIComponent("auteur='" + me.compte.id + "'"), null, me.compte.jeton).then(function (j) {
      var it = j.items || []; if (!it.length) { box.innerHTML = '<p class="small muted">Vous n’avez encore rien signalé.</p>'; return; }
      box.innerHTML = '<ul class="sigl">' + it.map(function (s) { return '<li><b>' + esc(STATUTS[s.statut || ''] || s.statut) + '</b> · ' + esc(s.titre || s.cible) + ' <span class="small muted">(' + fdate(String(s.created).slice(0, 10)) + ')</span>' + (s.reponse ? '<div class="small">Réponse : ' + esc(s.reponse) + '</div>' : '') + '</li>'; }).join('') + '</ul>';
    }, function () { box.innerHTML = '<p class="small muted">Vos signalements s’afficheront quand vous serez en ligne.</p>'; });
  }
  function cibleHtml(s) {
    var c = String(s.cible || ''), k = c.split(':')[0], id = c.slice(k.length + 1), h = '';
    if (k === 'fiche' && F[id]) h = '<a href="#/fiche/' + id + '">Fiche : ' + esc(F[id].title) + '</a>';
    else if (k === 'qcm' && QCM[id]) h = '<a href="' + link(QCM[id].f) + '">QCM de la fiche « ' + esc(F[QCM[id].f].title) + ' »</a><div class="small muted">' + qt(QCM[id].q) + '</div>';
    else if (k === 'bq') { var x = BQ.filter(function (q) { return q.i === id; })[0]; h = 'Question d’examen ' + esc(id) + (x ? ' (' + esc(x.e) + ')<div class="small muted">' + esc(x.q.slice(0, 300)) + (x.q.length > 300 ? '…' : '') + '</div>' : ''); }
    else h = esc(s.titre || c);
    return h;
  }
  function pageResponsable() {
    var h = '<div class="page wide"><h1 class="title">Espace responsable</h1>';
    if (!(me && me.compte && me.compte.jeton)) { main.innerHTML = h + '<p class="lede">Connectez-vous à votre compte pour accéder à cet espace.</p></div>'; return; }
    if (!me.compte.resp) { main.innerHTML = h + '<p class="lede">Cet espace est réservé aux responsables du site. Un responsable peut vous nommer : donnez-lui l’identifiant de votre compte, <code>' + esc(me.compte.id) + '</code>.</p></div>'; majResponsable(); return; }
    var r = lireReglages(), J = me.compte.jeton;
    h += '<p class="lede">Vous gardez le site juste et à jour pour les promotions suivantes : traitez les signalements, fixez la date de l’examen, publiez une annonce, et nommez un successeur avant de partir.</p>';
    h += '<section class="panel"><h2>Signalements</h2><div class="row"><select class="field-in rsel" id="rsf"><option value="ouverts">À traiter et en cours</option><option value="tous">Tous</option></select></div><div id="rsl"><p class="muted">Chargement…</p></div></section>';
    h += '<section class="panel"><h2>Date officielle de l’examen</h2><p class="small muted">Date proposée à tous les étudiants qui n’ont pas réglé la leur (compte à rebours, plan de révision).</p><div class="row"><input class="field-in rsel" type="date" id="rexam" value="' + esc(r.examen || '') + '"><button class="btn primary" id="rexamok">Enregistrer</button></div><p class="amsg" id="rexammsg" role="status"></p></section>';
    h += '<section class="panel"><h2>Annonce</h2><p class="small muted">Affichée en haut de la page d’accueil de chaque étudiant, jusqu’à ce qu’il la masque.</p><textarea class="field-in" id="rann" rows="4" maxlength="1500">' + esc(r.annonce || '') + '</textarea><div class="row"><button class="btn primary" id="rannok">Publier</button><button class="btn" id="rannno">Retirer l’annonce</button></div><p class="amsg" id="rannmsg" role="status"></p></section>';
    h += '<section class="panel"><h2>Responsables</h2><div id="rrl"><p class="muted">Chargement…</p></div><p class="small muted">Pour nommer un responsable : il crée son compte sur le site, puis vous donne l’identifiant affiché dans ses « Réglages ».</p><div class="row"><input class="field-in rsel" id="rrid" placeholder="Identifiant de compte" maxlength="15"><button class="btn" id="rrok">Nommer responsable</button></div><p class="amsg" id="rrmsg" role="status"></p></section>';
    h += '<section class="panel"><h2>Corriger un contenu</h2><p class="small">Les cours sont dans le dépôt GitHub du site, dossier <code>contenu/</code>. La marche à suivre (corriger, reconstruire, publier) est décrite dans <code>CLAUDE.md</code> et <code>README.md</code>. Chaque correction cite sa source ; un point sans source sûre reste signalé « à vérifier ».</p></section>';
    main.innerHTML = h + '</div>';
    var msg = function (id, t) { var e = $('#' + id); if (e) e.textContent = t; };
    var majReg = function (champs, id, ok) {
      msg(id, 'Enregistrement…');
      api('PATCH', 'collections/reglages/records/reglagesgeneral', champs, J).then(function (j) {
        lsSet(RKEY, JSON.stringify({ examen: j.examen || '', annonce: j.annonce || '', annonceDate: j.annonceDate || '' })); if (mem && !mem.examSet) mem.exam = examDefaut(); msg(id, ok);
      }, function (er) { msg(id, er.message); });
    };
    $('#rexamok').addEventListener('click', function () { majReg({ examen: $('#rexam').value || '' }, 'rexammsg', 'Date enregistrée.'); });
    $('#rannok').addEventListener('click', function () { var t = $('#rann').value.trim(); if (!t) { msg('rannmsg', 'Écrivez d’abord l’annonce.'); return; } majReg({ annonce: t, annonceDate: today() }, 'rannmsg', 'Annonce publiée.'); });
    $('#rannno').addEventListener('click', function () { $('#rann').value = ''; majReg({ annonce: '', annonceDate: '' }, 'rannmsg', 'Annonce retirée.'); });
    var chargerSig = function () {
      var f = $('#rsf').value === 'tous' ? '' : '&filter=' + encodeURIComponent("statut='' || statut='en_cours'");
      api('GET', 'collections/signalements/records?perPage=100&sort=-created' + f, null, J).then(function (j) {
        var it = j.items || [], box = $('#rsl'); if (!box) return;
        if (!it.length) { box.innerHTML = '<p class="small muted">Aucun signalement ' + ($('#rsf').value === 'tous' ? '' : 'à traiter ') + 'pour le moment.</p>'; return; }
        box.innerHTML = it.map(function (s) {
          var pg = String(s.page || '').replace(/^https?:\/\/[^#]*/, ''); if (!/^#\/[A-Za-z0-9_\-\/?=&%.:]*$/.test(pg)) pg = '';
          return '<article class="sig" data-sig="' + esc(s.id) + '"><div class="small muted">' + fdate(String(s.created).slice(0, 10)) + ' · ' + (s.auteur ? 'étudiant avec un compte' : 'sans compte') + (pg ? ' · <a href="' + esc(pg) + '">page signalée</a>' : '') + '</div>' +
            '<div class="sigc">' + cibleHtml(s) + '</div><div class="sigm">' + esc(s.message).replace(/\n/g, '<br>') + '</div>' +
            '<div class="grid2"><label class="field"><b>Statut</b><select class="field-in" data-k="statut">' + Object.keys(STATUTS).map(function (k) { return '<option value="' + k + '"' + ((s.statut || '') === k ? ' selected' : '') + '>' + esc(STATUTS[k]) + '</option>'; }).join('') + '</select></label>' +
            '<label class="field"><b>Réponse (visible par l’auteur)</b><textarea class="field-in" data-k="reponse" rows="2">' + esc(s.reponse || '') + '</textarea></label></div>' +
            '<div class="row"><button class="btn primary" data-sok>Enregistrer</button><span class="small muted" data-smsg role="status"></span></div></article>';
        }).join('');
      }, function (er) { var box = $('#rsl'); if (box) box.innerHTML = '<p class="amsg">' + esc(er.message) + '</p>'; });
    };
    $('#rsf').addEventListener('change', chargerSig); chargerSig();
    $('#rsl').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sok]'); if (!b) return;
      var a = b.closest('.sig'), m = $('[data-smsg]', a); m.textContent = 'Enregistrement…';
      api('PATCH', 'collections/signalements/records/' + a.dataset.sig, { statut: $('[data-k="statut"]', a).value, reponse: $('[data-k="reponse"]', a).value.trim() }, J)
        .then(function () { m.textContent = 'Enregistré.'; }, function (er) { m.textContent = er.message; });
    });
    var chargerResp = function () {
      api('GET', 'collections/responsables/records?perPage=50&sort=created', null, J).then(function (j) {
        var it = j.items || [], box = $('#rrl'); if (!box) return;
        box.innerHTML = '<ul class="sigl">' + it.map(function (x) { var moi = x.user === me.compte.id; return '<li><code>' + esc(x.user) + '</code>' + (moi ? ' (vous)' : '') + ' <span class="small muted">depuis le ' + fdate(String(x.created).slice(0, 10)) + '</span> <button class="linkbtn small" data-rdel="' + esc(x.id) + '" data-moi="' + (moi ? 1 : 0) + '">' + (moi ? 'Me retirer' : 'Retirer') + '</button></li>'; }).join('') + '</ul>';
        $$('[data-rdel]', box).forEach(function (b) {
          b.addEventListener('click', function () {
            var moi = b.dataset.moi === '1';
            if (moi && it.length < 2) { msg('rrmsg', 'Nommez d’abord un autre responsable : le site ne doit pas rester sans responsable.'); return; }
            if (!confirm(moi ? 'Vous retirer de la liste des responsables ? Vous perdrez l’accès à cet espace.' : 'Retirer ce responsable ?')) return;
            api('DELETE', 'collections/responsables/records/' + b.dataset.rdel, null, J).then(function () { if (moi) { me.compte.resp = false; saveProfils(); location.hash = '#/'; } else chargerResp(); }, function (er) { msg('rrmsg', er.message); });
          });
        });
      }, function (er) { var box = $('#rrl'); if (box) box.innerHTML = '<p class="amsg">' + esc(er.message) + '</p>'; });
    };
    chargerResp();
    $('#rrok').addEventListener('click', function () {
      var id = $('#rrid').value.trim(); if (!/^[a-z0-9]{15}$/.test(id)) { msg('rrmsg', 'Un identifiant de compte compte 15 caractères (lettres minuscules et chiffres).'); return; }
      msg('rrmsg', 'Enregistrement…');
      api('POST', 'collections/responsables/records', { user: id }, J).then(function () { $('#rrid').value = ''; msg('rrmsg', 'Responsable nommé.'); chargerResp(); }, function (er) { msg('rrmsg', er.status === 400 ? 'Identifiant inconnu, ou ce compte est déjà responsable.' : er.message); });
    });
  }

  /* ================================================================== LEXIQUE DES ABRÉVIATIONS (contenu/lexique.jsonl) */
  var LEX = D.lexique || [], LEXM = {}, LEXRX = null;
  LEX.forEach(function (x) { LEXM[x.sigle] = x; });
  function lexRegex() {
    if (LEXRX !== null) return LEXRX;
    if (!LEX.length) return (LEXRX = false);
    var alt = LEX.map(function (x) { return x.sigle; }).sort(function (a, b) { return b.length - a.length; }).map(function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|');
    try { LEXRX = new RegExp('(^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9-])(' + alt + ')(?![A-Za-zÀ-ÖØ-öø-ÿ0-9-])', 'g'); } catch (e) { LEXRX = false; }
    return LEXRX;
  }
  // Souligne chaque sigle connu à sa première apparition dans chaque partie (titre de niveau 2) de la fiche.
  function lexiquer(root) {
    var rx = lexRegex(); if (!rx || !root || !document.createTreeWalker) return;
    var horsTexte = /^(A|ABBR|CODE|H1|H2|H3|BUTTON|SUMMARY|SCRIPT|STYLE|TEXTAREA|SELECT|LABEL)$/;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) return n.nodeName === 'H2' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        for (var p = n.parentNode; p && p !== root; p = p.parentNode) if (horsTexte.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var noeuds = []; while (w.nextNode()) noeuds.push(w.currentNode);
    var vus = {};
    noeuds.forEach(function (n) {
      if (n.nodeType === 1) { vus = {}; return; }
      var t = n.nodeValue, m, last = 0, frag = null;
      rx.lastIndex = 0;
      while ((m = rx.exec(t))) {
        var s = m[2], debut = m.index + m[1].length;
        if (vus[s] || !LEXM[s]) continue;
        vus[s] = 1; frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(t.slice(last, debut)));
        var ab = document.createElement('abbr'); ab.className = 'lex'; ab.tabIndex = 0; ab.textContent = s; ab.title = LEXM[s].sens;
        frag.appendChild(ab); last = debut + s.length;
      }
      if (!frag) return;
      frag.appendChild(document.createTextNode(t.slice(last))); n.parentNode.replaceChild(frag, n);
    });
  }
  function lexTexte(x) { return x.sigle + ' : ' + x.sens + (x.en ? ' (en anglais : ' + x.en + ')' : ''); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('abbr.lex'); if (!a || !LEXM[a.textContent]) return;
    annonceBreve(lexTexte(LEXM[a.textContent]));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target.matches || !e.target.matches('abbr.lex') || !LEXM[e.target.textContent]) return;
    annonceBreve(lexTexte(LEXM[e.target.textContent]));
  });
  function pageLexique(params) {
    var h = '<div class="page wide"><h1 class="title">Lexique des abréviations</h1><p class="lede">' + plural(LEX.length, 'sigle') + ' employés dans les fiches, avec leur sens. Dans une fiche, touchez un sigle souligné en pointillé pour voir son sens.</p>';
    h += '<div class="field"><input class="field-in" id="lexq" type="search" placeholder="Chercher un sigle ou un mot : TEMP, fixation, thyroïde…" aria-label="Chercher dans le lexique"></div><div id="lexl"></div></div>';
    main.innerHTML = h;
    var rendre = function () {
      var v = normalize($('#lexq').value.trim()), L = LEX.filter(function (x) { return !v || normalize(x.sigle + ' ' + x.sens + ' ' + (x.en || '')).indexOf(v) >= 0; });
      $('#lexl').innerHTML = L.length ? '<dl class="lexl">' + L.map(function (x) {
        var fs = (x.f || []).filter(function (f) { return F[f]; }).slice(0, 4);
        return '<dt id="lex-' + esc(x.sigle) + '">' + esc(x.sigle) + '</dt><dd>' + esc(x.sens) + (x.en ? ' <span class="muted">(en anglais : ' + esc(x.en) + ')</span>' : '') + (fs.length ? '<div class="small">Dans : ' + fs.map(function (f) { return '<a href="' + link(f) + '">' + esc(F[f].title) + '</a>'; }).join(' · ') + '</div>' : '') + '</dd>';
      }).join('') + '</dl>' : '<p class="empty">Aucun sigle ne correspond.</p>';
    };
    $('#lexq').value = params.q || ''; $('#lexq').addEventListener('input', rendre); rendre();
  }

  /* ------------------------------------------------------------------ routeur */
  function parseRoute() {
    var h = location.hash.replace(/^#\/?/, ''), q = '', i = h.indexOf('?');
    if (i >= 0) { q = h.slice(i + 1); h = h.slice(0, i); }
    var parts = h.split('/'), params = {};
    q.split('&').forEach(function (kv) { if (!kv) return; var p = kv.split('='); params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    return { name: parts[0] || '', arg: parts[1], params: params };
  }
  function route() {
    var r = parseRoute();
    app.classList.remove('menu');
    if (r.name !== 'revision') session = null;
    if (r.name !== 'chiffres') drill = null;
    if (r.name !== 'qcm') quiz = null;
    if (r.name !== 'sujet') clearInterval(sujTimer);
    if (tts && tts.blocks.some(function (b) { return b.el; })) ttsStop();
    if (r.name !== 'ouvertes') oq = null;
    if (r.name !== 'cas') cst = null;
    if (r.name !== 'monprogramme') mpEdit = false;
    if (r.name !== 'annale') clearInterval(annT);
    if (EXO_ATTENTE[r.name] && !EX_OK) { pageAttenteExercices(); renderSide(r); chargerExercices(); window.scrollTo(0, 0); return; }
    if (r.name !== 'oral') { clearInterval(oralTimer); oralStopRec(); if (oral && !r.params.go) oral = null; }
    switch (r.name) {
      case 'fiche': pageFiche(r.arg, r.params.ancre, r.params); break;
      case 'programme': pageProgramme(r.arg); break;
      case 'theme': pageTheme(r.arg); break;
      case 'revision': pageRevision(r.params); break;
      case 'chiffres': pageChiffres(r.params); break;
      case 'recherche': pageSearch(r.params.q); break;
      case 'a-verifier': pageVerif(r.params); break;
      case 'qcm': pageQcm(r.params); break;
      case 'ouvertes': pageOuvertes(r.params); break;
      case 'cas': if (r.arg) pageCas(r.arg); else pageCasList(r.params); break;
      case 'defi': pageDefi(); break;
      case 'oral': pageOral(r.params); break;
      case 'carte': pageCarte(r.arg); break;
      case 'examen': pageExamen(r.params); break;
      case 'sujets': pageSujets(r.params); break;
      case 'sujet': pageSujet(r.arg, r.params); break;
      case 'erreurs': pageErreurs(); break;
      case 'stats': pageStats(); break;
      case 'pdf': pagePdf(); break;
      case 'planning': pagePlanning(); break;
      case 'monprogramme': pageMonProgramme(); break;
      case 'pth': pageSection('pth'); break;
      case 'section': pageSection(r.arg); break;
      case 'sections': pageSections(); break;
      case 'mescours': pageMesCours(); break;
      case 'priorites': pagePriorites(); break;
      case 'lexique': pageLexique(r.params); break;
      case 'responsable': pageResponsable(); break;
      case 'annales': pageAnnales(); break;
      case 'annale': pageAnnale(r.arg); break;
      case 'banque': pageBanque(r.params); break;
      case 'donnees': pageData(r.params); break;
      default: pageToday();
    }
    renderSide(r);
    var titles = { lexique: 'Lexique', responsable: 'Espace responsable', priorites: 'Que réviser maintenant ?', annales: 'Annales', annale: 'Annale', fiche: r.arg && F[r.arg] ? F[r.arg].title : '', revision: 'Révision', chiffres: 'Chiffres', recherche: 'Recherche', 'a-verifier': 'À vérifier', planning: 'Planning', donnees: 'Réglages', qcm: 'QCM', ouvertes: 'Questions ouvertes', cas: 'Cas cliniques', defi: 'Défi du jour', oral: 'Oral blanc', carte: 'Carte mentale', examen: 'Examen blanc', sujets: 'Sujets rédactionnels', sujet: 'Sujet', erreurs: 'Carnet d’erreurs', stats: 'Statistiques', pdf: 'PDF', programme: 'Programme', monprogramme: 'Programme intensif', pth: 'Parathyroïdes (PTH)', section: 'Section', sections: 'Sections', mescours: 'Cours', banque: 'Questions de DEMS et pré-DEMS' };
    document.title = (titles[r.name] ? titles[r.name] + ' – ' : '') + 'Révision d’examen';
    if (r.name !== 'fiche' && r.name !== 'revision' && r.name !== 'chiffres') window.scrollTo(0, 0);
  }



  /* ================================================================== QUESTIONS OUVERTES (réponse écrite ou dictée) */
  var OUV = {}, OBYF = {};
  (D.ouvertes || []).forEach(function (o) { OUV[o.id] = o; (OBYF[o.f] = OBYF[o.f] || []).push(o.id); });
  var TYPEL = { courte: 'Question courte', moyenne: 'Question moyenne', longue: 'Question longue' };
  function ouvPool(s, ty) {
    var out = [];
    mem.ouv = mem.ouv || {};
    if (s === 'erreurs') out = Object.keys(mem.ouv).filter(function (id) { return OUV[id] && mem.ouv[id].last < .6; });
    else if (s && s.indexOf('p:') === 0) { var pp = parseP(s); out = pp.p ? progOuv(pp.p, pp.d) : []; }
    else scopeFiches(s).forEach(function (f) { out = out.concat(OBYF[f] || []); });
    if (ty && ty !== 'toutes') out = out.filter(function (id) { return OUV[id].type === ty; });
    return out;
  }
  function progOuv(p, d) { var out = []; progItems(p, d).forEach(function (it) { (OBYF[it.f] || []).forEach(function (id) { var o = OUV[id]; if (out.indexOf(id) < 0 && itemOk(p, it, o.q + ' ' + o.reponse)) out.push(id); }); }); return out; }
  // comparaison tolérante de la réponse (écrite ou dictée) avec les mots-clés de chaque point
  function normAns(s) { return ' ' + normalize(String(s)).replace(/pour ?cents?/g, '%').replace(/(\d),(\d)/g, '$1.$2').replace(/[’']/g, ' ').replace(/[^a-z0-9%.\/+\-<>=µ ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '; }
  function hasMot(ans, m) {
    var n = normAns(m).trim(); if (!n) return false;
    if (/^[0-9.]+$/.test(n)) return new RegExp('(^|[^0-9.])' + n.replace(/\./g, '\\.') + '([^0-9]|$)').test(ans);
    if (ans.indexOf(n) >= 0 || ans.replace(/ /g, '').indexOf(n.replace(/ /g, '')) >= 0) return true;
    // mot isolé : on tolère une autre terminaison (hydrate / hydratation, obstructif / obstruction)
    if (/^[a-z]{5,}$/.test(n)) return ans.split(' ').some(function (w) { var k = 0; while (k < w.length && k < n.length && w[k] === n[k]) k++; return k >= 5 && k >= Math.min(w.length, n.length) - 2; });
    return false;
  }
  function pointHit(ans, pt) { return pt.mots.some(function (m) { return hasMot(ans, m); }); }
  function fmtAnswer(txt) {
    var h = '', inList = false;
    String(txt).split(/\n+/).forEach(function (l) {
      l = l.trim(); if (!l) return;
      if (/^[-•–]\s+/.test(l)) { if (!inList) { h += '<ul>'; inList = true; } h += '<li>' + qt(l.replace(/^[-•–]\s+/, '')) + '</li>'; return; }
      if (inList) { h += '</ul>'; inList = false; }
      h += /:$/.test(l) && l.length < 90 ? '<p class="ohead">' + qt(l) + '</p>' : '<p>' + qt(l) + '</p>';
    });
    return h + (inList ? '</ul>' : '');
  }
  var oq = null;
  function pageOuvertes(params) {
    var s = params.s, go = params.go, key = s + '|' + (params.t || '') + '|' + (params.n || '');
    if (s && go && (!oq || oq.key !== key)) {
      var pool = shuffle(ouvPool(s, params.t)), n = params.n === 'tout' ? pool.length : Math.min(pool.length, +(params.n || 10));
      oq = { key: key, scope: s, list: pool.slice(0, n), i: 0, shown: false, ans: '', res: [] };
    }
    if (!oq || !s || !go) return ouvConfig(params);
    renderOuv();
  }
  function ouvConfig(params) {
    var learnedN = learnedFiches().length, errN = ouvPool('erreurs').length;
    var h = '<div class="page"><h1 class="title">Questions ouvertes</h1><p class="lede">' + plural(D.ouvertes.length, 'question') + ' à réponse rédigée : courtes (une ligne), moyennes (un paragraphe) et longues (une mini-rédaction). Répondez par écrit ou à voix haute, puis comparez à la réponse attendue : les points clés que vous avez cités sont cochés automatiquement.</p>';
    h += '<div class="panel"><div class="grid2"><label class="field"><b>Sur quoi ?</b>' + scopeSelect('os', params.s || (learnedN ? 'apprises' : 'tout')) + '</label>' +
      '<label class="field"><b>Longueur</b><select class="field-in" id="ot"><option value="toutes">Toutes</option><option value="courte">Courtes</option><option value="moyenne">Moyennes</option><option value="longue">Longues</option></select></label>' +
      '<label class="field"><b>Combien ?</b><select class="field-in" id="on"><option>5</option><option selected>10</option><option>20</option><option value="tout">Tout</option></select></label></div>';
    h += '<div class="row" style="margin-top:14px"><button class="btn primary" id="ogo">Commencer</button><button class="btn" id="olisten">Mode écoute</button><span class="muted small" id="ocount"></span></div>';
    h += '<p class="small muted" style="margin:8px 0 0">Mode écoute : le site lit la question, vous laisse le temps de répondre dans votre tête, puis lit la réponse attendue. Pratique dans les transports.</p></div>';
    if (errN) h += '<div class="row" style="margin-top:14px"><a class="btn" href="#/ouvertes?s=erreurs&n=tout&go=1">Refaire mes ' + plural(errN, 'question ratée', 'questions ratées') + ' (moins de 60 %)</a></div>';
    h += '<h2 class="sec">Par thème</h2><table class="plain"><thead><tr><th>Thème</th><th class="n">Questions</th><th class="n">Faites</th><th class="n">Score moyen</th><th></th></tr></thead><tbody>';
    D.cats.forEach(function (c) {
      c.themes.forEach(function (t) {
        var ids = ouvPool('t:' + t.id); if (!ids.length) return;
        var done = ids.filter(function (id) { return mem.ouv[id]; }), avg = done.length ? Math.round(100 * done.reduce(function (a, id) { return a + mem.ouv[id].last; }, 0) / done.length) + ' %' : '–';
        h += '<tr><td>' + esc(t.name) + '</td><td class="n">' + ids.length + '</td><td class="n">' + done.length + '</td><td class="n">' + avg + '</td><td><a href="#/ouvertes?s=t:' + t.id + '&n=10&go=1">10 questions</a></td></tr>';
      });
    });
    main.innerHTML = h + '</tbody></table></div>';
    function upd() { $('#ocount').textContent = plural(ouvPool($('#os').value, $('#ot').value).length, 'question disponible', 'questions disponibles') + '.'; }
    ['os', 'ot'].forEach(function (id) { $('#' + id).addEventListener('change', upd); }); upd();
    $('#ogo').addEventListener('click', function () { oq = null; location.hash = '#/ouvertes?s=' + encodeURIComponent($('#os').value) + '&t=' + $('#ot').value + '&n=' + $('#on').value + '&go=1'; });
    $('#olisten').addEventListener('click', function () {
      var ids = shuffle(ouvPool($('#os').value, $('#ot').value)); var n = $('#on').value === 'tout' ? ids.length : +$('#on').value;
      ttsOpen(qaBlocks(ids.slice(0, n).map(function (id) { var o = OUV[id]; return { q: o.q, a: o.reponse, wait: Math.min(20, 4 + 2 * (o.duree || 2)), label: TYPEL[o.type] + ' : ' + F[o.f].title }; })), 'Mode écoute : questions ouvertes');
    });
  }
  function renderOuv() {
    var z = oq, h = '<div class="page"><h1 class="title">Questions ouvertes : ' + esc(scopeLabel(z.scope)) + '</h1>';
    if (!z.list.length) { main.innerHTML = h + '<div class="empty">Aucune question ouverte dans cette sélection pour l’instant. <a href="#/ouvertes">Choisir une autre sélection</a></div></div>'; return; }
    if (z.i >= z.list.length) return ouvEnd();
    var o = OUV[z.list[z.i]];
    h += '<div class="muted small">' + (z.i + 1) + ' sur ' + z.list.length + (z.res.length ? ', score moyen ' + Math.round(100 * z.res.reduce(function (a, b) { return a + b; }, 0) / z.res.length) + ' %' : '') + '</div><div class="progress"><span style="width:' + Math.round(100 * z.i / z.list.length) + '%"></span></div>';
    h += '<div class="card ouv"><div class="src"><a href="' + link(o.f) + '">' + F[o.f].th + '</a><span class="muted">, ' + TYPEL[o.type].toLowerCase() + ', environ ' + plural(o.duree || 2, 'minute') + '</span></div>';
    h += '<div class="q">' + qt(o.q) + '</div>';
    if (!z.shown) {
      h += '<textarea class="draft" id="oans" placeholder="Votre réponse, écrite ou dictée…">' + esc(z.ans) + '</textarea>';
      h += '<div class="row"><button class="btn" id="odict">Dicter ma réponse</button><button class="btn" id="oread">Écouter la question</button><span class="status" id="odst"></span></div>';
      h += '<div class="row actions"><button class="btn primary" id="oshow">Voir la réponse attendue</button><button class="btn" id="oskip">Passer</button></div>';
    } else {
      var ans = normAns(z.ans), hits = o.points.map(function (pt) { return pointHit(ans, pt); });
      if (z.ans.trim()) h += '<div class="oyours"><b>Votre réponse</b><p>' + esc(z.ans).replace(/\n/g, '<br>') + '</p></div>';
      h += '<div class="omodel"><div class="ohd"><b>Réponse attendue</b><button class="linkbtn" id="oreadans">Écouter</button></div>' + fmtAnswer(o.reponse) + '</div>';
      h += '<div class="opoints"><b>Points clés</b> <span class="muted small" id="oscore"></span><p class="small muted">' + (z.ans.trim() ? 'Cochés automatiquement quand vos mots les citent : corrigez si besoin.' : 'Cochez ceux que vous aviez en tête.') + '</p><ul>' +
        o.points.map(function (pt, i) { return '<li><label><input type="checkbox" data-i="' + i + '"' + (hits[i] ? ' checked' : '') + '> ' + qt(pt.p) + '</label></li>'; }).join('') + '</ul></div>';
      h += '<div class="row actions"><button class="btn primary" id="onext">' + (z.i + 1 < z.list.length ? 'Question suivante' : 'Terminer') + '</button></div>';
    }
    main.innerHTML = h + '</div></div>';
    if (!z.shown) {
      var ta = $('#oans'); ta.addEventListener('input', function () { z.ans = ta.value; });
      var stopD = attachDictation(ta, $('#odict'), $('#odst'));
      $('#oread').addEventListener('click', function () { ttsOpen([{ text: o.q }], 'Question'); });
      $('#oshow').addEventListener('click', function () { if (stopD) stopD(); z.ans = ta.value; z.shown = true; renderOuv(); });
      $('#oskip').addEventListener('click', function () { if (stopD) stopD(); z.i++; z.ans = ''; z.shown = false; renderOuv(); });
      ta.focus();
    } else {
      var upd = function () { var c = $$('.opoints input:checked').length; $('#oscore').textContent = c + ' sur ' + o.points.length + ' (' + Math.round(100 * c / o.points.length) + ' %)'; };
      $$('.opoints input').forEach(function (cb) { cb.addEventListener('change', upd); }); upd();
      $('#oreadans').addEventListener('click', function () { ttsOpen([{ text: 'Réponse attendue. ' + o.reponse }], 'Réponse attendue'); });
      $('#onext').addEventListener('click', function () {
        var sc = $$('.opoints input:checked').length / o.points.length, k = mem.ouv[o.id] || { n: 0, best: 0 };
        k.n++; k.last = sc; k.best = Math.max(k.best, sc); k.d = today(); mem.ouv[o.id] = k; logToday('ouv'); save();
        z.res.push(sc); z.i++; z.ans = ''; z.shown = false; ttsStop(); renderOuv(); window.scrollTo(0, 0);
      });
    }
  }
  function ouvEnd() {
    var z = oq, avg = z.res.length ? Math.round(100 * z.res.reduce(function (a, b) { return a + b; }, 0) / z.res.length) : 0;
    var h = '<div class="page"><h1 class="title">Questions ouvertes : bilan</h1><p class="lede">' + plural(z.res.length, 'question corrigée', 'questions corrigées') + (z.res.length ? ', ' + avg + ' % des points clés retrouvés en moyenne.' : '.') + '</p>';
    h += '<div class="list">' + z.list.map(function (id, i) { var o = OUV[id], sc = (mem.ouv[id] || {}).last; return '<div class="it"><span class="num small">' + (sc === undefined ? '–' : Math.round(100 * sc) + ' %') + '</span><div><span class="ttl">' + qt(o.q) + '</span><div class="small muted">' + F[o.f].title + '</div></div></div>'; }).join('') + '</div>';
    h += '<div class="row" style="margin-top:16px"><a class="btn primary" href="#/ouvertes">Nouvelle série</a>' + (ouvPool('erreurs').length ? '<a class="btn" href="#/ouvertes?s=erreurs&n=tout&go=1">Refaire les questions sous 60 %</a>' : '') + '</div>';
    main.innerHTML = h + '</div>'; oq = null;
  }

  /* ------------------------------------------------------------------ dictée vocale (reconnaissance intégrée au navigateur) */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function attachDictation(ta, btn, st) {
    if (!btn) return null;
    if (!SR) { btn.disabled = true; btn.title = 'Dictée indisponible dans ce navigateur'; if (st) st.textContent = 'Dictée vocale : utilisez Chrome, Edge ou Safari.'; return null; }
    var rec = null, on = false, base = '', label = btn.textContent;
    btn.addEventListener('click', function () {
      if (on) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'fr-FR'; rec.continuous = true; rec.interimResults = true;
      base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
      rec.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; ta.value = base + t; ta.dispatchEvent(new Event('input')); ta.scrollTop = ta.scrollHeight; };
      rec.onerror = function (e) { if (st) st.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Micro refusé : autorisez-le dans le navigateur.' : e.error === 'network' ? 'La dictée a besoin d’une connexion internet.' : e.error === 'no-speech' ? 'Aucune parole détectée.' : 'Dictée interrompue.'; };
      rec.onend = function () { on = false; btn.textContent = label; btn.classList.remove('on'); if (st && st.textContent === 'Je vous écoute… parlez normalement.') st.textContent = ''; };
      try { rec.start(); } catch (err) { if (st) st.textContent = 'Dictée impossible ici.'; return; }
      on = true; btn.textContent = 'Arrêter la dictée'; btn.classList.add('on'); if (st) st.textContent = 'Je vous écoute… parlez normalement.';
    });
    return function () { if (on && rec) rec.stop(); };
  }

  /* ------------------------------------------------------------------ lecture à voix haute (synthèse vocale du navigateur, hors ligne) */
  var SYN = window.speechSynthesis, tts = null, ttsVoices = [];
  var ELEM = { Tc: 'technétium', F: 'fluor', I: 'iode', In: 'indium', Tl: 'thallium', Ga: 'gallium', Ge: 'germanium', Lu: 'lutécium', Y: 'yttrium', Ra: 'radium', Sm: 'samarium', Sr: 'strontium', Cr: 'chrome', Kr: 'krypton', Xe: 'xénon', C: 'carbone', N: 'azote', O: 'oxygène', Rb: 'rubidium', Cu: 'cuivre', Ac: 'actinium', Tb: 'terbium', Pb: 'plomb', Re: 'rhénium', Ho: 'holmium', Er: 'erbium', P: 'phosphore', Mo: 'molybdène', Zr: 'zirconium', Bi: 'bismuth', At: 'astate', Co: 'cobalt', Se: 'sélénium', Fe: 'fer', Na: 'sodium', K: 'potassium', Ba: 'baryum', Cs: 'césium', Gd: 'gadolinium', Te: 'tellure', Zn: 'zinc', Br: 'brome', Yb: 'ytterbium', Dy: 'dysprosium', Ca: 'calcium', Sn: 'étain', Ru: 'ruthénium', Rh: 'rhodium', U: 'uranium' };
  var UNITS = [[/MBq\s*\/\s*kg/g, 'mégabecquerels par kilo'], [/GBq/g, 'gigabecquerels'], [/MBq/g, 'mégabecquerels'], [/kBq/g, 'kilobecquerels'], [/mCi/g, 'millicuries'], [/µCi/g, 'microcuries'],
    [/keV/g, 'kilo-électronvolts'], [/MeV/g, 'méga-électronvolts'], [/µSv\s*\/\s*MBq/g, 'microsieverts par mégabecquerel'], [/mSv/g, 'millisieverts'], [/µSv/g, 'microsieverts'], [/mGy/g, 'milligrays'],
    [/mg\s*\/\s*kg/g, 'milligrammes par kilo'], [/ml\s*\/\s*min\s*\/\s*1[,.]73\s*m[²2]/gi, 'millilitres par minute pour 1,73 mètre carré'], [/ml\s*\/\s*min/gi, 'millilitres par minute'], [/ml\s*\/\s*kg/gi, 'millilitres par kilo'],
    [/(\d)\s*ml\b/gi, '$1 millilitres'], [/(\d)\s*mg\b/g, '$1 milligrammes'], [/(\d)\s*µg\b/g, '$1 microgrammes'], [/(\d)\s*kg\b/g, '$1 kilos'], [/(\d)\s*cm\b/g, '$1 centimètres'], [/(\d)\s*mm\b/g, '$1 millimètres'],
    [/(\d)\s*Gy\b/g, '$1 grays'], [/(\d)\s*(min|mn)\b\.?/g, '$1 minutes'], [/(\d)\s*h\b/g, '$1 heures'], [/(\d)\s*j\b/g, '$1 jours'], [/(\d)\s*s\b/g, '$1 secondes'], [/(\d)\s*°C/g, '$1 degrés'],
    [/T\s*½|T1\/2/g, 'demi-vie'], [/½/g, 'demi'], [/×/g, ' fois '], [/[→⇒➔⟶]/g, ', '], [/≥/g, ' supérieur ou égal à '], [/≤/g, ' inférieur ou égal à '], [/>/g, ' supérieur à '], [/</g, ' inférieur à '],
    [/±/g, ' plus ou moins '], [/[≈~]/g, ' environ '], [/↑/g, ' augmenté '], [/↓/g, ' diminué '], [/\+\+\+?/g, ''], [/β\s*[-−⁻]/g, 'bêta moins'], [/β\s*\+|β⁺/g, 'bêta plus'], [/β/g, 'bêta'], [/α/g, 'alpha'], [/γ/g, 'gamma'],
[/²/g, ' au carré'], [/³/g, ' cube'], [/(\d)\s*[–-]\s*(\d)/g, '$1 à $2'], [/\bmin\.\s/g, 'minimum '], [/\bmax\.\s/g, 'maximum '], [/\bcf\.\s/g, 'voir '],
        [/\bet\s*\/\s*ou\b/g, 'et ou'], [/\bvs\.?\b/g, 'versus'], [/\bcf\.?\s/g, 'voir '], [/\bréf\.\s*$/g, '']];
  var ISO_RX = /\b(\d{1,3})(m?)(Tc|In|Ga|Ge|Lu|Tl|Xe|Kr|Rb|Sr|Sm|Re|Ra|Ac|Bi|Er|Cr|Co|Cu|Zr|Mo|Te|Tb|At|Ho|Cs|Ba|Gd|Se|Fe|Na|Ca|Br|Zn|Ru|Rh|Pb|Sn|Yb|Dy|Y|I|F|C|N|O|P|K|U)(?![a-z])/g;
  function speakable(t) {
    t = String(t).replace(/\s+/g, ' ').replace(/^\s*([IVX]+|[A-H]|\d+)\s*[.)]\s+/, '');
    t = t.replace(ISO_RX, function (_, n, m, el) { return (ELEM[el] || el) + ' ' + n + (m ? ' m ' : ' '); });
    UNITS.forEach(function (u) { t = t.replace(u[0], u[1]); });
    return t.replace(/\s+/g, ' ').trim();
  }
  function chunks(t) { // morceaux courts : Chrome coupe les énoncés trop longs
    var out = [], parts = t.match(/[^.;:!?]+[.;:!?]*\s*/g) || [t], cur = '';
    parts.forEach(function (p) { if ((cur + p).length > 220 && cur) { out.push(cur); cur = ''; } cur += p; });
    if (cur.trim()) out.push(cur); return out;
  }
  function loadVoices() { if (!SYN) return; ttsVoices = SYN.getVoices().filter(function (v) { return /^fr/i.test(v.lang); }); }
  if (SYN) { loadVoices(); if (SYN.addEventListener) SYN.addEventListener('voiceschanged', function () { loadVoices(); var sel = $('#pvoice'); if (sel && tts) sel.innerHTML = voiceOptions(); }); }
  function bestVoice() {
    var want = (mem && mem.voice) || '', v = ttsVoices.filter(function (x) { return x.name === want; })[0];
    if (v) return v;
    var pref = [/natural|online|neural/i, /google/i, /amélie|amelie|thomas|denise|henri|audrey|marie/i];
    for (var i = 0; i < pref.length; i++) { var m = ttsVoices.filter(function (x) { return pref[i].test(x.name) && /fr-FR/i.test(x.lang); })[0]; if (m) return m; }
    return ttsVoices.filter(function (x) { return /fr-FR/i.test(x.lang); })[0] || ttsVoices[0] || null;
  }
  function voiceOptions() { var b = bestVoice(); return ttsVoices.map(function (v) { return '<option' + (b && v.name === b.name ? ' selected' : '') + '>' + esc(v.name) + '</option>'; }).join('') || '<option>Voix française du système</option>'; }
  // blocs lisibles d'une fiche : titres, paragraphes, éléments de liste, lignes de tableau (hors « Testez-vous » et sources)
  function articleBlocks(art, only) {
    var out = [];
    $$('h2, h3, h4, p, li, tr', art).forEach(function (el) {
      if (el.closest('.autotest') || el.closest('figure') || el.classList.contains('sources')) return;
      if (only === 'cle' && !el.closest('.cle')) return;
      if (el.tagName === 'LI' && el.querySelector('li')) { var c = el.cloneNode(true); $$('ul, ol', c).forEach(function (x) { x.remove(); }); if (c.textContent.trim()) out.push({ el: el, text: c.textContent }); return; }
      if (el.tagName === 'P' && el.closest('li, td, th')) return;
      if (el.tagName === 'TR') {
        var tb = el.closest('table'), hd = $$('thead th', tb).map(function (x) { return x.textContent.trim(); }), cells = $$('td, th', el).map(function (x) { return x.textContent.trim(); });
        if (el.parentNode.tagName === 'THEAD') return out.push({ el: el, text: 'Tableau : ' + cells.join(', ') + '.' });
        return out.push({ el: el, text: cells.map(function (c, i) { return i && hd[i] && hd.length === cells.length ? hd[i] + ' : ' + c : c; }).join('. ') });
      }
      var txt = el.textContent; if (el.querySelector && el.querySelector('.chk')) txt = txt.replace(/^/, '');
      if (txt.trim()) out.push({ el: el, text: txt });
    });
    return out;
  }
  function qaBlocks(list) { var out = []; list.forEach(function (x, i) { out.push({ text: 'Question ' + (i + 1) + '. ' + x.q, label: x.label, wait: x.wait || 6 }); out.push({ text: 'Réponse. ' + x.a, label: x.label }); }); return out; }
  function ttsOpen(blocks, title, start) {
    if (!SYN || !window.SpeechSynthesisUtterance) { alertBar('La lecture à voix haute n’est pas disponible dans ce navigateur.'); return; }
    ttsStop(true);
    tts = { blocks: blocks, i: start || 0, title: title, playing: true, token: 0, rate: (mem && mem.rate) || 1 };
    var bar = $('#player');
    bar.innerHTML = '<button class="btn primary" id="pplay">Pause</button><button class="btn" id="pprev" aria-label="Passage précédent">Précédent</button><button class="btn" id="pnext" aria-label="Passage suivant">Suivant</button>' +
      '<span class="pinfo"><b id="ptitle"></b><span id="ppos" class="num"></span></span>' +
      '<label class="psel">Vitesse <select id="prate">' + [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6].map(function (r) { return '<option value="' + r + '"' + (r === tts.rate ? ' selected' : '') + '>' + String(r).replace('.', ',') + '×</option>'; }).join('') + '</select></label>' +
      '<label class="psel">Voix <select id="pvoice">' + voiceOptions() + '</select></label><button class="btn" id="pclose">Fermer</button>';
    bar.hidden = false; document.body.classList.add('playing');
    $('#pplay').onclick = function () { if (!tts) return; if (tts.playing) { tts.playing = false; tts.token++; SYN.cancel(); this.textContent = 'Lire'; } else { tts.playing = true; this.textContent = 'Pause'; ttsSpeak(tts.i); } };
    $('#pprev').onclick = function () { if (tts) ttsJump(Math.max(0, tts.i - 1)); };
    $('#pnext').onclick = function () { if (tts) ttsJump(Math.min(tts.blocks.length - 1, tts.i + 1)); };
    $('#prate').onchange = function () { tts.rate = +this.value; if (mem) { mem.rate = tts.rate; save(); } if (tts.playing) ttsSpeak(tts.i); };
    $('#pvoice').onchange = function () { if (mem) { mem.voice = this.value; save(); } if (tts.playing) ttsSpeak(tts.i); };
    $('#pclose').onclick = function () { ttsStop(); };
    ttsSpeak(tts.i);
  }
  function ttsJump(i) { if (!tts) return; tts.playing = true; $('#pplay').textContent = 'Pause'; ttsSpeak(i); }
  function ttsSpeak(i) {
    if (!tts) return;
    SYN.cancel(); var my = ++tts.token;
    $$('.speaking').forEach(function (e) { e.classList.remove('speaking'); });
    if (i >= tts.blocks.length) { tts.playing = false; $('#pplay').textContent = 'Lire'; tts.i = 0; $('#ppos').textContent = 'terminé'; return; }
    tts.i = i; var b = tts.blocks[i];
    $('#ptitle').textContent = b.label || tts.title || ''; $('#ppos').textContent = (i + 1) + ' / ' + tts.blocks.length;
    if (b.el) { b.el.classList.add('speaking'); var r = b.el.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 90) b.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    var parts = chunks(speakable(b.text)), k = 0, v = bestVoice();
    function next() {
      if (!tts || my !== tts.token) return;
      if (k >= parts.length) { if (b.wait) setTimeout(function () { if (tts && my === tts.token) ttsSpeak(i + 1); }, b.wait * 1000); else ttsSpeak(i + 1); return; }
      var u = new SpeechSynthesisUtterance(parts[k++]); u.lang = v ? v.lang : 'fr-FR'; if (v) u.voice = v; u.rate = tts.rate;
      u.onend = next; u.onerror = function (e) { if (e.error !== 'interrupted' && e.error !== 'canceled') next(); };
      SYN.speak(u);
    }
    next();
  }
  function ttsStop(keep) { if (SYN) SYN.cancel(); if (tts) tts.token++; tts = null; $$('.speaking').forEach(function (e) { e.classList.remove('speaking'); }); if (!keep) { var bar = $('#player'); if (bar) { bar.hidden = true; bar.innerHTML = ''; } document.body.classList.remove('playing'); } }
  function alertBar(t) { var bar = $('#player'); bar.innerHTML = '<span class="pinfo">' + esc(t) + '</span><button class="btn" id="pclose">Fermer</button>'; bar.hidden = false; $('#pclose').onclick = function () { bar.hidden = true; }; }
  // lecture d'une fiche : toute la fiche, l'encadré « À retenir » seul, ou les questions-réponses
  function ficheAudio(fid, mode, art) {
    var f = F[fid];
    if (mode === 'qr') {
      var list = F[fid].cards.map(function (cid) { return { q: strip(CARD[cid].q), a: strip(CARD[cid].a), label: f.title, wait: 6 }; })
        .concat((OBYF[fid] || []).map(function (id) { var o = OUV[id]; return { q: o.q, a: o.reponse, label: f.title, wait: Math.min(20, 4 + 2 * (o.duree || 2)) }; }));
      return ttsOpen(qaBlocks(list), f.title + ' : questions');
    }
    var bl = articleBlocks(art, mode); bl.unshift({ text: (mode === 'cle' ? 'À retenir. ' : '') + strip(f.th) + '.' });
    ttsOpen(bl, f.title);
  }
  // playlist : les encadrés « À retenir » de plusieurs fiches (programme du jour)
  function cleBlocks(fids) {
    var out = [], tmp = document.createElement('div');
    fids.forEach(function (fid) {
      tmp.innerHTML = F[fid].html; var cle = $('.cle', tmp); if (!cle) return;
      out.push({ text: 'Fiche : ' + strip(F[fid].th) + '.', label: F[fid].title });
      $$('li', cle).forEach(function (li) { if (!li.querySelector('li')) out.push({ text: li.textContent, label: F[fid].title }); });
    });
    return out;
  }


  /* ================================================================== CAS CLINIQUES PROGRESSIFS */
  var CAS = {}; (D.cas || []).forEach(function (c) { CAS[c.id] = c; });
  function indexerExercices() {
    QCM = {}; QBYF = {}; SUJ = {}; SBYF = {}; OUV = {}; OBYF = {}; CAS = {}; ZB = null; PARUNITE = null;
    D.qcm.forEach(function (q) { QCM[q.id] = q; (QBYF[q.f] = QBYF[q.f] || []).push(q.id); });
    D.sujets.forEach(function (s) { SUJ[s.id] = s; (SBYF[s.f] = SBYF[s.f] || []).push(s.id); });
    D.ouvertes.forEach(function (o) { OUV[o.id] = o; (OBYF[o.f] = OBYF[o.f] || []).push(o.id); });
    D.cas.forEach(function (c) { CAS[c.id] = c; });
  }
  // pages qui attendent les exercices ; pages redessinées à leur arrivée (compteurs, liens)
  var EXO_ATTENTE = { qcm: 1, examen: 1, sujets: 1, sujet: 1, erreurs: 1, stats: 1, chiffres: 1, ouvertes: 1, cas: 1, defi: 1, oral: 1, programme: 1 };
  var EXO_REDESSIN = { '': 1, theme: 1, section: 1, banque: 1, donnees: 1, planning: 1, priorites: 1, annales: 1 }, exEchec = false, exEnCours = false;
  function exercicesArrives() {
    var X = window.DEMS_EX; if (!X) return;
    EXO.forEach(function (k) { D[k] = X[k] || []; }); EX_OK = true; indexerExercices();
    if (!mem || locked()) return;
    var r = parseRoute();
    if (EXO_ATTENTE[r.name]) route();
    else if (EXO_REDESSIN[r.name]) { var y = window.scrollY; route(); window.scrollTo(0, y); }
    else renderSide(r);
  }
  function chargerExercices() {
    if (EX_OK || exEnCours) return;
    if (window.DEMS_EX) { exercicesArrives(); return; }
    exEnCours = true;
    var s0 = document.querySelector('script[src*="donnees.js"]'), s = document.createElement('script');
    s.src = ((s0 && s0.getAttribute('src')) || 'fichiers/donnees.js').replace('donnees.js', 'exercices.js'); s.async = true;
    s.onload = function () { exEnCours = false; exercicesArrives(); };
    s.onerror = function () { exEnCours = false; s.remove(); exEchec = true; if (mem && !locked() && EXO_ATTENTE[parseRoute().name]) route(); };
    document.head.appendChild(s);
  }
  window.addEventListener('online', function () { if (!EX_OK) { exEchec = false; chargerExercices(); } });
  function pageAttenteExercices() {
    main.innerHTML = '<div class="page"><h1 class="title">Un instant…</h1>' + (exEchec
      ? '<p class="lede">Les exercices n’ont pas pu être chargés. Connectez-vous à internet, puis <button class="linkbtn" id="exre">réessayez</button>. Les cours restent disponibles.</p>'
      : '<p class="lede">Chargement des exercices (QCM, questions, cas cliniques)…</p><div class="attente" aria-hidden="true"><i></i></div>') + '</div>';
    var b = $('#exre'); if (b) b.addEventListener('click', function () { exEchec = false; chargerExercices(); route(); });
  }
  var cst = null; // cas en cours
  function casFor(fids) { return (D.cas || []).filter(function (c) { return c.fids.some(function (f) { return fids.indexOf(f) >= 0; }); }); }
  function themeOfCas(c) { var f = F[c.fids[0]]; return f ? THEMES[f.theme] : null; }
  function pageCasList(params) {
    mem.cas = mem.cas || {};
    var list = D.cas || [], fil = params.t || '';
    if (params.p) { var pp = parseP('p:' + params.p); if (pp.p) { var fids = []; progItems(pp.p, pp.d).forEach(function (it) { fids.push(it.f); }); list = casFor(fids); } }
    else if (fil) list = list.filter(function (c) { return c.theme === fil; });
    var themes = {}; (D.cas || []).forEach(function (c) { themes[c.theme] = (themes[c.theme] || 0) + 1; });
    var h = '<div class="page"><h1 class="title">Cas cliniques</h1><p class="lede">' + plural((D.cas || []).length, 'cas progressif', 'cas progressifs') + ' tirés de vos fiches. Le dossier se dévoile étape par étape : répondez à chaque question avant de voir la suite, comme à l’examen.</p>';
    if (!(D.cas || []).length) return (main.innerHTML = h + '<div class="empty">Les cas cliniques sont en cours de rédaction.</div></div>');
    h += '<div class="tabs"><a class="btn' + (!fil && !params.p ? ' on' : '') + '" href="#/cas">Tous</a>' + Object.keys(themes).map(function (t) { var th = THEMES[t]; return '<a class="btn' + (fil === t ? ' on' : '') + '" href="#/cas?t=' + t + '">' + esc(th ? th.short : t) + ' (' + themes[t] + ')</a>'; }).join('') + '</div>';
    h += '<div class="list">' + list.map(function (c) {
      var st = mem.cas[c.id];
      return '<div class="it"><span class="num small">' + (st ? Math.round(100 * st.best) + ' %' : '–') + '</span><div><a class="ttl" href="#/cas/' + c.id + '">' + qt(c.titre) + '</a><div class="small muted">' + plural(c.etapes.length, 'étape') + ', niveau ' + c.niveau + ', ' + c.fids.slice(0, 3).map(function (f) { return F[f].title; }).join(' ; ') + '</div></div></div>';
    }).join('') + '</div></div>';
    main.innerHTML = h;
  }
  function pageCas(id) {
    var c = CAS[id]; if (!c) return pageCasList({});
    mem.cas = mem.cas || {};
    if (!cst || cst.id !== id) cst = { id: id, i: 0, done: false, sel: [], ans: '', res: [], hist: [] };
    var z = cst, h = '<div class="page"><div class="crumbs"><a href="#/cas">Cas cliniques</a>' + (themeOfCas(c) ? ' / ' + esc(themeOfCas(c).short) : '') + '</div><h1 class="title">' + qt(c.titre) + '</h1>';
    h += '<div class="muted small">Étape ' + Math.min(z.i + 1, c.etapes.length) + ' sur ' + c.etapes.length + '</div><div class="progress"><span style="width:' + Math.round(100 * z.i / c.etapes.length) + '%"></span></div>';
    // dossier déjà dévoilé
    h += '<div class="dossier">' + z.hist.map(function (x, k) { var e = c.etapes[k]; return '<div class="dstep"><p>' + qt(e.texte) + '</p><p class="dq"><b>' + qt(e.q) + '</b></p><p class="dres ' + (x.sc >= .99 ? 'good' : x.sc > 0 ? 'half' : 'bad') + '">' + x.txt + '</p></div>'; }).join('') + '</div>';
    if (z.i >= c.etapes.length) {
      var avg = z.res.reduce(function (a, b) { return a + b; }, 0) / z.res.length;
      h += '<div class="card"><h2 style="margin:0 0 6px">Ce qu’il fallait retenir</h2><div class="omodel">' + fmtAnswer(c.synthese) + '</div><p><b>Score : ' + Math.round(100 * avg) + ' %</b></p>' +
        '<div class="row">' + c.fids.map(function (f) { return '<a class="btn" href="' + link(f) + '">' + esc(F[f].title.length > 50 ? F[f].title.slice(0, 48) + '…' : F[f].title) + '</a>'; }).join('') + '</div>' +
        '<div class="row" style="margin-top:12px"><button class="btn primary" id="cagain">Refaire ce cas</button><a class="btn" href="#/cas' + (c.theme ? '?t=' + c.theme : '') + '">Autres cas</a></div></div>';
      main.innerHTML = h + '</div>';
      if (!z.done) { z.done = true; var k = mem.cas[id] || { n: 0, best: 0 }; k.n++; k.last = avg; k.best = Math.max(k.best, avg); k.d = today(); mem.cas[id] = k; logToday('cas'); save(); }
      $('#cagain').addEventListener('click', function () { cst = null; pageCas(id); });
      return;
    }
    var e = c.etapes[z.i];
    h += '<div class="card cas"><div class="newinfo">' + qt(e.texte) + '</div><div class="q">' + qt(e.q) + '</div>';
    if (e.type === 'qcm') {
      var fb = z.shown;
      h += '<div class="muted small">' + (e.bonnes.length > 1 ? 'Plusieurs réponses possibles' : 'Une seule réponse') + '</div><ol class="opts">' + e.choix.map(function (ch, i) {
        var on = z.sel.indexOf(i) >= 0, cls = on ? ' on' : '';
        if (fb) { var good = e.bonnes.indexOf(i) >= 0; cls += good ? (on ? ' ok' : ' miss') : (on ? ' ko' : ''); }
        return '<li><button class="opt' + cls + '" data-o="' + i + '"' + (fb ? ' disabled' : '') + '><span class="let">' + LET[i] + '</span><span>' + qt(ch) + '</span></button></li>';
      }).join('') + '</ol>';
      if (fb) h += '<div class="expl">' + qt(e.explication || '') + '</div>';
    } else {
      if (!z.shown) h += '<textarea class="draft" id="cans" placeholder="Votre réponse, écrite ou dictée…">' + esc(z.ans) + '</textarea><div class="row"><button class="btn" id="cdict">Dicter</button><span class="status" id="cdst"></span></div>';
      else {
        var an = normAns(z.ans), hit = e.points.map(function (pt) { return pointHit(an, pt); });
        if (z.ans.trim()) h += '<div class="oyours"><b>Votre réponse</b><p>' + esc(z.ans).replace(/\n/g, '<br>') + '</p></div>';
        h += '<div class="omodel"><div class="ohd"><b>Réponse attendue</b></div>' + fmtAnswer(e.reponse) + '</div><div class="opoints"><b>Points clés</b> <span class="muted small" id="cscore"></span><ul>' +
          e.points.map(function (pt, i) { return '<li><label><input type="checkbox" data-i="' + i + '"' + (hit[i] ? ' checked' : '') + '> ' + qt(pt.p) + '</label></li>'; }).join('') + '</ul></div>';
      }
    }
    h += '<div class="row actions">' + (z.shown ? '<button class="btn primary" id="cnext">' + (z.i + 1 < c.etapes.length ? 'Étape suivante' : 'Voir la synthèse') + '</button>' : '<button class="btn primary" id="ccheck">Valider</button>') + '</div></div>';
    main.innerHTML = h + '</div>';
    $$('.card.cas button.opt').forEach(function (b) { b.addEventListener('click', function () { var o = +b.dataset.o; if (e.bonnes.length > 1) { var k = z.sel.indexOf(o); if (k >= 0) z.sel.splice(k, 1); else z.sel.push(o); } else z.sel = [o]; pageCas(id); }); });
    var ta = $('#cans'), stopD = null; if (ta) { ta.addEventListener('input', function () { z.ans = ta.value; }); stopD = attachDictation(ta, $('#cdict'), $('#cdst')); }
    var cc = $('#ccheck'); if (cc) cc.addEventListener('click', function () { if (stopD) stopD(); if (ta) z.ans = ta.value; if (e.type === 'qcm' && !z.sel.length) return; z.shown = true; pageCas(id); });
    var up = function () { var n = $$('.opoints input:checked').length, el = $('#cscore'); if (el) el.textContent = n + ' sur ' + e.points.length; };
    $$('.opoints input').forEach(function (cb) { cb.addEventListener('change', up); }); up();
    var cn = $('#cnext'); if (cn) cn.addEventListener('click', function () {
      var sc, txt;
      if (e.type === 'qcm') { sc = scoreQ({ bonnes: e.bonnes, choix: e.choix, type: e.bonnes.length > 1 ? 'multiple' : 'unique' }, z.sel); txt = (sc >= 1 ? 'Juste' : sc > 0 ? 'Presque' : 'Faux') + ' : ' + e.bonnes.map(function (b) { return qt(e.choix[b]); }).join(' ; ') + '.'; }
      else { var n = $$('.opoints input:checked').length; sc = n / e.points.length; txt = n + ' point' + (n > 1 ? 's' : '') + ' clé' + (n > 1 ? 's' : '') + ' sur ' + e.points.length + '.'; }
      z.res.push(sc); z.hist.push({ sc: sc, txt: txt }); z.i++; z.sel = []; z.ans = ''; z.shown = false; pageCas(id); window.scrollTo(0, 0);
    });
  }

  /* ================================================================== DÉFI DU JOUR (15 questions mélangées sur ce qui a été vu) */
  function seeded(seed) { var s = 0; for (var i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function sshuffle(a, rnd) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function defiBuild() {
    var t = today(), rnd = seeded(t + (me ? me.id : '')), seen = learnedFiches();
    if (seen.length < 3) { var fp = featuredProg(); seen = fp ? progItems(fp.p).map(function (it) { return it.f; }) : ORDER.slice(0, 12); }
    var q = [], z = [], o = [];
    seen.forEach(function (f) { (QBYF[f] || []).forEach(function (id) { q.push(id); }); (OBYF[f] || []).forEach(function (id) { if (OUV[id].type === 'courte') o.push(id); }); });
    D.clozes.forEach(function (c) { if (seen.indexOf(c.f) >= 0) z.push(c.id); });
    var err = q.filter(function (id) { return mem.qcm[id] && mem.qcm[id].lastOk === false; }), fresh = q.filter(function (id) { return !mem.qcm[id]; }), old = q.filter(function (id) { return mem.qcm[id] && mem.qcm[id].lastOk; });
    var pick = sshuffle(err, rnd).slice(0, 4); pick = pick.concat(sshuffle(fresh, rnd).slice(0, 8 - pick.length)); if (pick.length < 8) pick = pick.concat(sshuffle(old, rnd).slice(0, 8 - pick.length));
    var list = pick.map(function (id) { return { k: 'q', id: id }; }).concat(sshuffle(z, rnd).slice(0, 4).map(function (id) { return { k: 'z', id: id }; }), sshuffle(o.filter(function (id) { return !(mem.ouv || {})[id] || mem.ouv[id].last < 1; }), rnd).slice(0, 3).map(function (id) { return { k: 'o', id: id }; }));
    return { date: t, list: sshuffle(list, rnd), i: 0, res: [], sel: [], shown: false, ans: '' };
  }
  var ZB = null; function clozeById(id) { if (!ZB) { ZB = {}; D.clozes.forEach(function (c) { ZB[c.id] = c; }); } return ZB[id]; }
  function defiStreak() { var n = 0, d = today(); mem.defi = mem.defi || {}; if (!mem.defi[d]) d = addDays(d, -1); while (mem.defi[d]) { n++; d = addDays(d, -1); } return n; }
  function pageDefi() {
    mem.defi = mem.defi || {};
    if (!mem.defiCur || mem.defiCur.date !== today()) { mem.defiCur = defiBuild(); save(); }
    var z = mem.defiCur, h = '<div class="page"><h1 class="title">Défi du jour</h1>';
    if (!z.list.length) return (main.innerHTML = h + '<div class="empty">Apprenez quelques fiches pour débloquer le défi du jour.</div></div>');
    if (z.i >= z.list.length) {
      var tot = z.res.reduce(function (a, b) { return a + b; }, 0), sc = Math.round(10 * 20 * tot / z.list.length) / 10;
      if (!mem.defi[z.date]) { mem.defi[z.date] = { s: tot, n: z.list.length }; logToday('defi'); save(); }
      var st = defiStreak();
      h += '<div class="card"><div class="big num" style="font-family:var(--read);font-size:3rem;font-weight:600">' + String(sc).replace('.', ',') + ' / 20</div><p>' + (st > 1 ? 'Série en cours : <b>' + st + ' jours</b> d’affilée. ' : '') + 'Revenez demain pour un nouveau défi : il mélange vos erreurs, des questions jamais vues et des chiffres des fiches déjà apprises.</p><div class="row"><a class="btn primary" href="#/">Retour à l’accueil</a><a class="btn" href="#/qcm?s=erreurs&n=tout&go=1">Refaire mes erreurs</a></div></div>';
      return (main.innerHTML = h + '</div>');
    }
    var it = z.list[z.i];
    h += '<div class="muted small">' + (z.i + 1) + ' sur ' + z.list.length + (defiStreak() ? ', série de ' + plural(defiStreak(), 'jour') : '') + '</div><div class="progress"><span style="width:' + Math.round(100 * z.i / z.list.length) + '%"></span></div>';
    var nextBtn = '<div class="row actions"><button class="btn primary" id="dnext">' + (z.i + 1 < z.list.length ? 'Question suivante' : 'Voir mon score') + '</button></div>';
    if (it.k === 'q') {
      var q = QCM[it.id];
      h += qcmCard(q, z, { feedback: z.shown }).replace(/<\/div>\s*$/, '');
      h += z.shown ? '<div class="expl">' + qt(q.explication || '') + '</div>' + nextBtn + '</div>' : '<div class="row actions"><button class="btn primary" id="dcheck">Valider</button></div></div>';
    } else if (it.k === 'z') {
      var c = clozeById(it.id);
      h += '<div class="card cloze"><div class="src"><a href="' + link(c.f) + '">' + F[c.f].th + '</a>' + (c.h ? '<span class="muted">, ' + esc(c.h) + '</span>' : '') + '</div><div class="text">' + qt(c.b) + ' <span class="blank">' + (z.shown ? qt(c.v) : '?') + '</span> ' + qt(c.a) + '</div>';
      h += z.shown ? '<div class="row actions"><button class="btn" data-g="0">Je ne savais pas</button><button class="btn primary" data-g="1">Je savais</button></div></div>' : '<div class="row actions"><button class="btn primary" id="dshow">Afficher la valeur</button></div></div>';
    } else {
      var o = OUV[it.id];
      h += '<div class="card ouv"><div class="src"><a href="' + link(o.f) + '">' + F[o.f].th + '</a><span class="muted">, question courte</span></div><div class="q">' + qt(o.q) + '</div>';
      if (!z.shown) h += '<textarea class="draft" id="dans" placeholder="Votre réponse, écrite ou dictée…">' + esc(z.ans || '') + '</textarea><div class="row"><button class="btn" id="ddict">Dicter</button><span class="status" id="ddst"></span></div><div class="row actions"><button class="btn primary" id="dshow">Voir la réponse</button></div></div>';
      else {
        var an = normAns(z.ans || ''), hit = o.points.map(function (pt) { return pointHit(an, pt); });
        h += '<div class="omodel">' + fmtAnswer(o.reponse) + '</div><div class="opoints"><b>Points clés</b><ul>' + o.points.map(function (pt, i) { return '<li><label><input type="checkbox" data-i="' + i + '"' + (hit[i] ? ' checked' : '') + '> ' + qt(pt.p) + '</label></li>'; }).join('') + '</ul></div>' + nextBtn + '</div>';
      }
    }
    main.innerHTML = h + '</div>';
    function adv(sc) { z.res.push(sc); z.i++; z.sel = []; z.shown = false; z.ans = ''; save(); pageDefi(); window.scrollTo(0, 0); }
    if (it.k === 'q') {
      var q2 = QCM[it.id];
      $$('button.opt').forEach(function (b) { b.addEventListener('click', function () { var o2 = +b.dataset.o; if (q2.type === 'multiple') { var k = z.sel.indexOf(o2); if (k >= 0) z.sel.splice(k, 1); else z.sel.push(o2); } else z.sel = [o2]; pageDefi(); }); });
      var dc = $('#dcheck'); if (dc) dc.addEventListener('click', function () { if (!z.sel.length) return; z.shown = true; z.sc = scoreQ(q2, z.sel); recordQ(it.id, z.sc); save(); pageDefi(); });
      var dn = $('#dnext'); if (dn) dn.addEventListener('click', function () { adv(z.sc || 0); });
    } else if (it.k === 'z') {
      var ds = $('#dshow'); if (ds) ds.addEventListener('click', function () { z.shown = true; pageDefi(); });
      $$('[data-g]').forEach(function (b) { b.addEventListener('click', function () { adv(+b.dataset.g); }); });
    } else {
      var ta = $('#dans'), stopD = null; if (ta) { ta.addEventListener('input', function () { z.ans = ta.value; }); stopD = attachDictation(ta, $('#ddict'), $('#ddst')); }
      var ds2 = $('#dshow'); if (ds2) ds2.addEventListener('click', function () { if (stopD) stopD(); if (ta) z.ans = ta.value; z.shown = true; pageDefi(); });
      var dn2 = $('#dnext'); if (dn2) dn2.addEventListener('click', function () { var o3 = OUV[it.id], sc = $$('.opoints input:checked').length / o3.points.length; mem.ouv = mem.ouv || {}; var k = mem.ouv[o3.id] || { n: 0, best: 0 }; k.n++; k.last = sc; k.best = Math.max(k.best, sc); k.d = today(); mem.ouv[o3.id] = k; adv(sc); });
    }
  }

  /* ================================================================== ORAL BLANC */
  var oral = null;
  function pageOral(params) {
    if (!oral || !params.go) return oralConfig(params);
    oralRender();
  }
  function oralConfig(params) {
    var learnedN = learnedFiches().length;
    var h = '<div class="page"><h1 class="title">Oral blanc</h1><p class="lede">Le site lit la question à voix haute, vous laisse un temps de préparation, puis vous répondez à l’oral, en temps limité. Votre réponse est transcrite ; à la fin, la réponse attendue s’affiche avec les points clés que vous avez cités déjà cochés.</p>';
    h += '<div class="panel"><div class="grid2"><label class="field"><b>Sur quoi ?</b>' + scopeSelect('ors', params.s || (learnedN ? 'apprises' : 'tout')) + '</label>' +
      '<label class="field"><b>Questions</b><select class="field-in" id="orn"><option>3</option><option selected>5</option><option>8</option></select></label>' +
      '<label class="field"><b>Préparation</b><select class="field-in" id="orp"><option value="0">Aucune</option><option value="30">30 secondes</option><option value="60" selected>1 minute</option><option value="120">2 minutes</option></select></label>' +
      '<label class="field"><b>Type</b><select class="field-in" id="ort"><option value="mix">Moyennes et longues</option><option value="moyenne">Moyennes (3 à 6 min)</option><option value="longue">Longues (10 à 20 min)</option><option value="courte">Courtes (1 à 2 min)</option></select></label></div>';
    h += '<div class="row" style="margin-top:14px"><button class="btn primary" id="orgo">Commencer l’oral</button><span class="muted small" id="orcount"></span></div>';
    if (!SR) h += '<p class="small muted">Ce navigateur ne sait pas transcrire la voix : vous pourrez répondre à l’oral, puis cocher vous-même les points clés. Pour la transcription, utilisez Chrome, Edge ou Safari.</p>';
    main.innerHTML = h + '</div></div>';
    function pool() { var t = $('#ort').value; return ouvPool($('#ors').value).filter(function (id) { var ty = OUV[id].type; return t === 'mix' ? ty !== 'courte' : ty === t; }); }
    function upd() { $('#orcount').textContent = plural(pool().length, 'question disponible', 'questions disponibles') + '.'; }
    ['ors', 'ort'].forEach(function (id) { $('#' + id).addEventListener('change', upd); }); upd();
    $('#orgo').addEventListener('click', function () {
      var l = shuffle(pool()).slice(0, +$('#orn').value); if (!l.length) return;
      oral = { list: l, i: 0, prep: +$('#orp').value, phase: 'lecture', txt: '', res: [], spoke: 0 };
      location.hash = '#/oral?go=1';
    });
  }
  var oralTimer = null, oralRec = null;
  function oralStopRec() { if (oralRec) { oralRec.keep = false; try { oralRec.r.stop(); } catch (e) { /* rien */ } } oralRec = null; }
  function oralRender() {
    var z = oral; clearInterval(oralTimer);
    var h = '<div class="page"><h1 class="title">Oral blanc</h1>';
    if (z.i >= z.list.length) {
      oralStopRec(); ttsStop();
      var avg = z.res.length ? Math.round(100 * z.res.reduce(function (a, b) { return a + b; }, 0) / z.res.length) : 0;
      h += '<p class="lede">' + plural(z.res.length, 'question', 'questions') + ', ' + avg + ' % des points clés cités en moyenne, ' + Math.round(z.spoke / 60) + ' min de parole.</p><div class="list">' + z.list.map(function (id, i) { var o = OUV[id]; return '<div class="it"><span class="num small">' + (z.res[i] === undefined ? '–' : Math.round(100 * z.res[i]) + ' %') + '</span><div><span class="ttl">' + qt(o.q) + '</span><div class="small muted">' + F[o.f].title + '</div></div></div>'; }).join('') + '</div><div class="row" style="margin-top:16px"><a class="btn primary" href="#/oral">Nouvel oral</a></div>';
      return (main.innerHTML = h + '</div>');
    }
    var o = OUV[z.list[z.i]], limit = Math.max(60, Math.round((o.duree || 3) * 60));
    h += '<div class="muted small">Question ' + (z.i + 1) + ' sur ' + z.list.length + '</div><div class="progress"><span style="width:' + Math.round(100 * z.i / z.list.length) + '%"></span></div>';
    h += '<div class="card oral"><div class="src"><a href="' + link(o.f) + '">' + F[o.f].th + '</a><span class="muted">, ' + TYPEL[o.type].toLowerCase() + '</span></div><div class="q">' + qt(o.q) + '</div>';
    if (z.phase === 'lecture' || z.phase === 'prep') {
      h += '<div class="orbig"><span class="timer num" id="ortime"></span><span id="orlab"></span></div><div class="row actions"><button class="btn primary" id="orstart">Commencer à parler</button><button class="btn" id="orskip">Passer</button></div>';
    } else if (z.phase === 'parle') {
      h += '<div class="orbig"><span class="timer num" id="ortime"></span><span id="orlab">' + (SR ? 'Parlez : votre réponse s’écrit ci-dessous.' : 'Répondez à voix haute.') + '</span></div><div class="transcript" id="ortx">' + esc(z.txt) + '</div><div class="row actions"><button class="btn primary" id="ordone">J’ai fini</button></div>';
    } else {
      var an = normAns(z.txt), hit = o.points.map(function (pt) { return pointHit(an, pt); });
      if (z.txt.trim()) h += '<div class="oyours"><b>Ce que vous avez dit</b><p>' + esc(z.txt) + '</p></div>';
      h += '<div class="omodel"><div class="ohd"><b>Réponse attendue</b></div>' + fmtAnswer(o.reponse) + '</div><div class="opoints"><b>Points clés</b> <span class="muted small" id="orsc"></span><ul>' + o.points.map(function (pt, i) { return '<li><label><input type="checkbox" data-i="' + i + '"' + (hit[i] ? ' checked' : '') + '> ' + qt(pt.p) + '</label></li>'; }).join('') + '</ul></div><div class="row actions"><button class="btn primary" id="ornext">' + (z.i + 1 < z.list.length ? 'Question suivante' : 'Bilan de l’oral') + '</button></div>';
    }
    main.innerHTML = h + '</div></div>';
    var tEl = $('#ortime');
    function countdown(sec, lab, done) {
      var end = Date.now() + sec * 1000; $('#orlab').textContent = lab;
      var tick = function () { var l = Math.max(0, Math.round((end - Date.now()) / 1000)); if (!$('#ortime')) { clearInterval(oralTimer); return; } $('#ortime').textContent = mmss(l); if (!l) { clearInterval(oralTimer); done(); } };
      tick(); oralTimer = setInterval(tick, 500);
    }
    function startTalk() { clearInterval(oralTimer); ttsStop(); z.phase = 'parle'; z.t0 = Date.now(); oralRender(); }
    if (z.phase === 'lecture') {
      tEl.textContent = '';
      $('#orlab').textContent = 'Écoutez la question…';
      ttsOpen([{ text: 'Question ' + (z.i + 1) + '. ' + o.q }], 'Oral blanc');
      var waitEnd = setInterval(function () { if (!tts || !tts.playing || tts.i >= tts.blocks.length || (window.speechSynthesis && !speechSynthesis.speaking)) { clearInterval(waitEnd); if (z.phase !== 'lecture' || !$('#ortime')) return; ttsStop(); z.phase = 'prep'; if (z.prep) countdown(z.prep, 'Préparation : organisez votre plan dans votre tête.', startTalk); else startTalk(); } }, 400);
    } else if (z.phase === 'prep') countdown(z.prep, 'Préparation : organisez votre plan dans votre tête.', startTalk);
    else if (z.phase === 'parle') {
      countdown(limit, '', function () { finishTalk(); });
      $('#orlab').textContent = SR ? 'Parlez : votre réponse s’écrit ci-dessous.' : 'Répondez à voix haute.';
      if (SR && !oralRec) {
        oralRec = { keep: true, base: z.txt };
        var go = function () {
          if (!oralRec || !oralRec.keep) return;
          var r = new SR(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true; oralRec.r = r; var base = z.txt ? z.txt.replace(/\s*$/, ' ') : '';
          r.onresult = function (ev) { var t = ''; for (var i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript; z.txt = base + t; var el = $('#ortx'); if (el) { el.textContent = z.txt; el.scrollTop = el.scrollHeight; } };
          r.onerror = function (ev) { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { oralRec.keep = false; $('#orlab').textContent = 'Micro refusé : répondez à voix haute, puis cochez vous-même les points clés.'; } };
          r.onend = function () { if (oralRec && oralRec.keep) setTimeout(go, 200); }; // la reconnaissance s'arrête après un silence : on la relance
          try { r.start(); } catch (e) { /* rien */ }
        };
        go();
      }
    }
    function finishTalk() { clearInterval(oralTimer); oralStopRec(); z.spoke += Math.round((Date.now() - (z.t0 || Date.now())) / 1000); z.phase = 'correction'; oralRender(); }
    var bs = $('#orstart'); if (bs) bs.addEventListener('click', startTalk);
    var bk = $('#orskip'); if (bk) bk.addEventListener('click', function () { clearInterval(oralTimer); ttsStop(); z.res.push(0); z.i++; z.phase = 'lecture'; z.txt = ''; oralRender(); });
    var bd = $('#ordone'); if (bd) bd.addEventListener('click', finishTalk);
    var up = function () { var n = $$('.opoints input:checked').length, el = $('#orsc'); if (el) el.textContent = n + ' sur ' + o.points.length; };
    $$('.opoints input').forEach(function (cb) { cb.addEventListener('change', up); }); up();
    var bn = $('#ornext'); if (bn) bn.addEventListener('click', function () {
      var sc = $$('.opoints input:checked').length / o.points.length; mem.ouv = mem.ouv || {}; var k = mem.ouv[o.id] || { n: 0, best: 0 }; k.n++; k.last = sc; k.best = Math.max(k.best, sc); k.d = today(); mem.ouv[o.id] = k; logToday('oral'); save();
      z.res.push(sc); z.i++; z.phase = 'lecture'; z.txt = ''; oralRender(); window.scrollTo(0, 0);
    });
  }

  /* ================================================================== CARTES MENTALES (arbre cliquable du thème) */
  var mapOpen = {};
  function headTree(fid) {
    var tmp = document.createElement('div'); tmp.innerHTML = F[fid].html; var out = [], cur = null;
    $$('h2, h3', tmp).forEach(function (h) {
      if (h.closest('.cle, .autotest, .plan')) return;
      var t = h.textContent.trim(); if (!t) return;
      if (h.tagName === 'H2') { cur = { t: t, kids: [] }; out.push(cur); } else if (cur) cur.kids.push({ t: t });
    });
    return out;
  }
  function pageCarte(tid) {
    var th = THEMES[tid];
    if (!th) {
      var h0 = '<div class="page"><h1 class="title">Cartes mentales</h1><p class="lede">Une carte par thème : les fiches, puis leurs parties. Cliquez sur une fiche pour l’ouvrir dans la carte, sur une partie pour y aller directement.</p><div class="pthemes">';
      D.cats.forEach(function (c) { c.themes.forEach(function (t) { h0 += '<a href="#/carte/' + t.id + '">' + esc(t.name) + '</a>'; }); });
      return (main.innerHTML = h0 + '</div></div>');
    }
    mapOpen[tid] = mapOpen[tid] || {};
    var root = { t: th.name, kind: 'root', kids: [] };
    th.groups.forEach(function (g) {
      var parent = root;
      if (g.name && th.groups.length > 1) { parent = { t: g.name, kind: 'grp', kids: [] }; root.kids.push(parent); }
      g.fiches.forEach(function (fid) {
        var n = { t: strip(F[fid].th), kind: 'fiche', fid: fid, kids: [] };
        if (mapOpen[tid][fid]) headTree(fid).forEach(function (h2) { var hn = { t: h2.t, kind: 'sec', fid: fid, kids: [] }; if (mapOpen[tid][fid + '|' + h2.t]) hn.kids = h2.kids.map(function (h3) { return { t: h3.t, kind: 'sub', fid: fid, kids: [] }; }); hn.more = h2.kids.length; n.kids.push(hn); });
        parent.kids.push(n);
      });
    });
    // mise en page : profondeur → colonne, feuilles → lignes
    var COLW = [210, 190, 250, 250, 240], ROWH = 30, PAD = 14, rows = 0, maxd = 0, nodes = [], edges = [];
    function wrap(t, w) { var max = Math.floor(w / 7.2), words = t.split(' '), lines = [''], k = 0; words.forEach(function (wd) { if ((lines[k] + ' ' + wd).trim().length > max && lines[k]) { if (lines.length === 2) { lines[1] = lines[1].replace(/.{0,2}$/, '…'); return; } lines.push(''); k++; } lines[k] = (lines[k] + ' ' + wd).trim(); }); return lines; }
    function lay(n, d, x) {
      n.d = d; n.x = x; maxd = Math.max(maxd, d); var w = (COLW[d] || 230) - 24; n.lines = wrap(n.t, w); n.w = w;
      if (!n.kids.length) { n.y = PAD + rows * ROWH + (n.lines.length - 1) * 7; rows += n.lines.length > 1 ? 1.5 : 1; }
      else { n.kids.forEach(function (k) { lay(k, d + 1, x + (COLW[d] || 230)); }); n.y = (n.kids[0].y + n.kids[n.kids.length - 1].y) / 2; }
      nodes.push(n); n.kids.forEach(function (k) { edges.push([n, k]); });
    }
    lay(root, 0, PAD);
    var W = PAD * 2 + COLW.slice(0, maxd + 1).reduce(function (a, b) { return a + b; }, 0), H = PAD * 2 + rows * ROWH;
    var svg = '<svg class="mindmap" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Carte mentale : ' + esc(th.name) + '">';
    edges.forEach(function (e) { var a = e[0], b = e[1], x1 = a.x + a.w + 6, x2 = b.x - 4, mx = (x1 + x2) / 2; svg += '<path class="edge" d="M' + x1 + ' ' + a.y + ' C' + mx + ' ' + a.y + ' ' + mx + ' ' + b.y + ' ' + x2 + ' ' + b.y + '"/>'; });
    nodes.forEach(function (n) {
      var col = n.kind === 'fiche' ? dotColor(n.fid) : '', act = n.kind === 'fiche' ? 'data-tog="' + n.fid + '"' : n.kind === 'sec' ? 'data-sec="' + esc(n.t) + '" data-f="' + n.fid + '"' + (n.more ? ' data-sub="' + esc(n.fid + '|' + n.t) + '"' : '') : n.kind === 'sub' ? 'data-sec="' + esc(n.t) + '" data-f="' + n.fid + '"' : '';
      svg += '<g class="node ' + n.kind + (n.kind === 'fiche' && mapOpen[tid][n.fid] ? ' open' : '') + '" ' + act + ' tabindex="' + (act ? 0 : -1) + '">';
      if (n.kind === 'fiche') svg += '<rect class="dotm" x="' + (n.x - 2) + '" y="' + (n.y - 5) + '" width="10" height="10" rx="2"' + (col ? ' style="fill:' + col + '"' : '') + '/>';
      if (act) { var hh = Math.max(24, n.lines.length * 15 + 8); svg += '<rect class="hit" x="' + (n.x - 6) + '" y="' + (n.y - hh / 2) + '" width="' + (n.w + (n.kind === 'sec' && n.more && !n.kids.length ? 44 : 12)) + '" height="' + hh + '" rx="5"/>'; }
      var tx = n.kind === 'fiche' ? n.x + 14 : n.x;
      n.lines.forEach(function (l, i) { svg += '<text x="' + tx + '" y="' + (n.y + 4 + (i - (n.lines.length - 1) / 2) * 15) + '">' + esc(l) + '</text>'; });
      if (n.kind === 'sec' && n.more && !n.kids.length) svg += '<text class="more" x="' + (n.x + n.w + 10) + '" y="' + (n.y + 4) + '">+' + n.more + '</text>';
      svg += '</g>';
    });
    svg += '</svg>';
    var h = '<div class="page wide"><div class="crumbs"><a href="#/carte">Cartes mentales</a> / <a href="#/theme/' + tid + '">' + esc(th.short) + '</a></div><h1 class="title">' + esc(th.name) + '</h1>';
    h += '<p class="lede">Cliquez sur une fiche pour déplier ses parties, sur une partie pour l’ouvrir. Les carrés reprennent la couleur de la carte de fixation.</p><div class="row"><button class="btn" id="mall">Tout déplier</button><button class="btn" id="mnone">Tout replier</button><a class="btn" href="#/theme/' + tid + '">Liste des fiches</a></div>';
    main.innerHTML = h + '<div class="mapwrap">' + svg + '</div></div>';
    $$('.mindmap [data-tog]').forEach(function (g) { var f = g.getAttribute('data-tog'); var tg = function () { mapOpen[tid][f] = !mapOpen[tid][f]; pageCarte(tid); }; g.addEventListener('click', tg); g.addEventListener('keydown', function (e) { if (e.key === 'Enter') tg(); }); });
    $$('.mindmap [data-sec]').forEach(function (g) {
      var go = function (e) { var sub = g.getAttribute('data-sub'); if (sub && e && e.target && e.target.classList.contains('more')) { mapOpen[tid][sub] = true; pageCarte(tid); return; } location.hash = '#/fiche/' + g.getAttribute('data-f') + '?sec=' + encodeURIComponent(g.getAttribute('data-sec')); };
      g.addEventListener('click', go); g.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    });
    $('#mall').addEventListener('click', function () { th.all.forEach(function (f) { mapOpen[tid][f] = true; }); pageCarte(tid); });
    $('#mnone').addEventListener('click', function () { mapOpen[tid] = {}; pageCarte(tid); });
  }

  /* ------------------------------------------------------------------ comptes en ligne (serveur PocketBase à la même adresse, sous /api/) */
  // Un compte = un profil local dont l'identifiant commence par « c » et qui porte pr.compte = { id, email, jeton, progId, syncAt }.
  // La progression reste enregistrée dans ce navigateur (l'appli marche hors ligne) et part vers le serveur quelques
  // secondes après chaque changement ; à l'ouverture, la version la plus récente (serveur ou appareil) l'emporte.
  var API = '/api/', compteDispo = null, syncT = null, syncEtat = '';
  function api(meth, chemin, corps, jeton) {
    var ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    var hd = { 'Content-Type': 'application/json' }; if (jeton) hd.Authorization = jeton;
    return fetch(API + chemin, { method: meth, headers: hd, body: corps ? JSON.stringify(corps) : undefined, signal: ctl ? ctl.signal : undefined, credentials: 'omit', cache: 'no-store' })
      .then(function (rep) {
        if (tm) clearTimeout(tm);
        return rep.text().then(function (txt) { var j = {}; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { j = {}; }
          if (!rep.ok) { var er = new Error(msgCompte(j, rep.status, chemin)); er.status = rep.status; throw er; } return j; });
      }, function () { if (tm) clearTimeout(tm); var er = new Error('Pas de connexion au serveur : réessayez quand vous aurez internet.'); er.status = 0; throw er; });
  }
  function msgCompte(j, st, chemin) {
    var d = (j && j.data) || {};
    if (st === 429) return 'Trop de tentatives : patientez une minute, puis réessayez.';
    if (d.email && /not_unique/.test(d.email.code || '')) return 'Un compte existe déjà avec cette adresse : connectez-vous.';
    if (d.email) return 'Adresse électronique invalide.';
    if (d.password) return 'Mot de passe refusé : 8 caractères au moins.';
    if (d.passwordConfirm) return 'Les deux mots de passe sont différents.';
    if (d.oldPassword) return 'Le mot de passe actuel est incorrect.';
    if (/auth-with-password/.test(chemin)) return 'Adresse ou mot de passe incorrect.';
    if (st === 401 || st === 403) return 'Session expirée : reconnectez-vous.';
    return 'Le serveur des comptes a répondu par une erreur (' + st + ').';
  }
  function sonderComptes() {
    if (compteDispo !== null) return Promise.resolve(compteDispo);
    if (!/^https:$/.test(location.protocol)) { compteDispo = false; return Promise.resolve(false); }
    return fetch(API + 'health', { credentials: 'omit', cache: 'no-store' }).then(function (rep) { compteDispo = rep.ok; return rep.ok; }, function () { compteDispo = false; return false; });
  }
  function profilCompte(rec, jeton, mdp) { // crée ou met à jour le profil local d'un compte
    var id = 'c' + rec.id, pr = profById(id);
    if (!pr) { pr = { id: id, nom: rec.name || rec.email, created: today(), last: today() }; profils.list.push(pr); }
    pr.nom = rec.name || pr.nom; pr.compte = Object.assign(pr.compte || {}, { id: rec.id, email: rec.email, jeton: jeton });
    pr.salt = rndHex(12); // empreinte locale du mot de passe : permet d'ouvrir le profil sans internet
    return hashPwd(pr.salt, mdp).then(function (hh) { pr.hash = hh; saveProfils(); return pr; });
  }
  function compteConnecter(email, mdp) {
    return api('POST', 'collections/users/auth-with-password', { identity: email, password: mdp }).then(function (j) { return profilCompte(j.record, j.token, mdp); });
  }
  function compteCreer(nom, email, mdp) {
    return api('POST', 'collections/users/records', { name: nom, email: email, password: mdp, passwordConfirm: mdp, emailVisibility: false })
      .then(function () { return compteConnecter(email, mdp); });
  }
  function majSync() { var el = $('#syncetat'); if (el) el.textContent = etatSync(); }
  function etatSync() {
    if (!me || !me.compte) return '';
    if (syncEtat === 'reconnexion' || !me.compte.jeton) return 'Synchronisation suspendue : reconnectez-vous à votre compte.';
    if (syncEtat === 'erreur') return 'Dernière synchronisation en échec ; nouvel essai au prochain changement.';
    if (navigator.onLine === false) return 'Hors ligne : la progression partira dès le retour d’internet.';
    return me.compte.syncAt ? 'Progression enregistrée sur le serveur ' + (new Date(me.compte.syncAt).toDateString() === new Date().toDateString() ? 'aujourd’hui à ' + new Date(me.compte.syncAt).toTimeString().slice(0, 5) : 'le ' + fdate(iso(new Date(me.compte.syncAt)))) + '.' : 'Pas encore synchronisée.';
  }
  function syncPousser(immediat) {
    if (!me || !me.compte || !me.compte.jeton || !mem) return;
    clearTimeout(syncT);
    syncT = setTimeout(function () {
      if (navigator.onLine === false) { majSync(); return; }
      var c = me.compte, corps = { data: mem, savedAt: mem.savedAt || Date.now() };
      (c.progId ? api('PATCH', 'collections/progressions/records/' + c.progId, corps, c.jeton)
                : api('POST', 'collections/progressions/records', Object.assign({ user: c.id }, corps), c.jeton))
        .then(function (rec) { c.progId = rec.id; c.syncAt = Date.now(); saveProfils(); syncEtat = 'ok'; majSync(); },
              function (e) { if (e.status === 404 && c.progId) { c.progId = ''; saveProfils(); syncPousser(true); return; } syncEtat = e.status === 401 || e.status === 403 ? 'reconnexion' : 'erreur'; if (syncEtat === 'reconnexion') rafraichirJeton(); majSync(); });
    }, immediat ? 0 : 4000);
  }
  function syncTirer() { // au démarrage : garder la plus récente des deux progressions
    if (!me || !me.compte || !me.compte.jeton || navigator.onLine === false) return;
    var c = me.compte;
    api('GET', 'collections/progressions/records?perPage=1&filter=' + encodeURIComponent('user="' + c.id + '"'), null, c.jeton).then(function (j) {
      var rec = j.items && j.items[0];
      if (!rec) { syncPousser(true); return; }
      c.progId = rec.id; saveProfils();
      if ((rec.savedAt || 0) > (mem.savedAt || 0) && rec.data && rec.data.v === 1) {
        mem = normMem(rec.data); lsSet(memKey(), JSON.stringify(mem)); c.syncAt = Date.now(); saveProfils(); setTheme(); appliquerPrefs(); route();
      } else if ((mem.savedAt || 0) > (rec.savedAt || 0)) syncPousser(true);
      else { c.syncAt = Date.now(); saveProfils(); }
      majSync();
    }, function (e) { if (e.status === 401 || e.status === 403) rafraichirJeton(); });
  }
  function rafraichirJeton() {
    if (!me || !me.compte || !me.compte.jeton) return;
    api('POST', 'collections/users/auth-refresh', null, me.compte.jeton).then(function (j) { me.compte.jeton = j.token; syncEtat = ''; saveProfils(); syncPousser(true); },
      function (e) { if (e.status === 401 || e.status === 403) { me.compte.jeton = ''; saveProfils(); syncEtat = 'reconnexion'; majSync(); } });
  }
  window.addEventListener('online', function () { syncPousser(true); majSync(); });

  /* ------------------------------------------------------------------ options du profil (enregistrées avec la progression) */
  function prefs() { mem.prefs = mem.prefs || {}; return mem.prefs; }
  function appliquerPrefs() { if (!mem) return; var tx = (mem.prefs || {}).texte || 'normal'; document.documentElement.setAttribute('data-texte', tx); }

  /* ------------------------------------------------------------------ écran de connexion et d'inscription */
  var authBox = $('#auth');
  function lastTxt(pr) { return pr.last ? (pr.last === today() ? 'dernière séance aujourd’hui' : 'dernière séance le ' + fdate(pr.last).replace(/\.$/, '')) : 'jamais ouvert'; }
  function showAuth(mode, arg, msg) {
    document.body.classList.add('locked'); authBox.hidden = false;
    var h = '<div class="auth-card"><div class="auth-brand"><svg class="mark"><use href="#mark"/></svg><span><b>Révision d’examen</b><small>Médecine nucléaire</small></span></div>';
    mode = mode || (profils.list.length ? 'choose' : compteDispo ? 'compte' : 'create');
    if (mode === 'choose') {
      h += '<h1>Qui révise ?</h1><p class="lede">Chaque profil garde ses fiches apprises, ses QCM, son carnet d’erreurs et ses statistiques.</p><ul class="who">' +
        profils.list.slice().sort(function (a, b) { return (b.last || '') < (a.last || '') ? -1 : 1; }).map(function (pr) {
          return '<li><button data-id="' + pr.id + '"><span class="ini">' + esc(initials(pr.nom)) + '</span><span><b>' + esc(pr.nom) + '</b><small>' + lastTxt(pr) + '</small></span></button></li>';
        }).join('') + '</ul><div class="row">' + (compteDispo ? '<button class="btn primary" id="acpt">Se connecter à un compte</button>' : '') + '<button class="btn" id="anew">Profil sur cet appareil</button><label class="btn" for="aimp">Importer un profil</label><input type="file" id="aimp" accept=".json,application/json" hidden></div>';
    } else if (mode === 'compte' || mode === 'inscription') {
      var insc = mode === 'inscription', locaux = profils.list.filter(function (x) { return !x.compte; });
      h += '<h1>' + (insc ? 'Créer un compte' : 'Connexion') + '</h1><p class="lede">' + (insc ? 'Un compte garde votre progression et vos options sur le serveur : vous la retrouvez sur tous vos appareils.' : 'Retrouvez votre progression et vos options sur tous vos appareils.') + '</p>' +
        '<form id="aform" class="aform" autocomplete="on">' +
        (insc ? '<label class="field"><b>Votre nom</b><input class="field-in" id="anom" maxlength="60" autocomplete="name" placeholder="Prénom et nom" required></label>' : '') +
        '<label class="field"><b>Adresse électronique</b><input class="field-in" type="email" id="amail" autocomplete="username email" required></label>' +
        '<label class="field"><b>Mot de passe</b><input class="field-in" type="password" id="apwd" autocomplete="' + (insc ? 'new-password' : 'current-password') + '" minlength="' + (insc ? 8 : 1) + '" required>' + (insc ? '<small class="muted">8 caractères au moins.</small>' : '') + '</label>' +
        (insc ? '<label class="field"><b>Confirmez le mot de passe</b><input class="field-in" type="password" id="apwd2" autocomplete="new-password" required></label>' : '') +
        (locaux.length ? '<label class="field"><b>Progression à rattacher au compte</b><select class="field-in" id="arat"><option value="">Aucune' + (insc ? ' (compte neuf)' : ' (garder celle du compte)') + '</option>' + locaux.map(function (x) { return '<option value="' + x.id + '">Profil « ' + esc(x.nom) + ' » de cet appareil</option>'; }).join('') + '</select></label>' : '') +
        (insc ? '<p class="small muted">Données gardées : votre nom, votre adresse et votre progression, sur le serveur du site (en France), sans usage commercial ni publicité. Vous pouvez les exporter ou supprimer votre compte à tout moment (Réglages et sauvegarde). Mesure d’audience : ce site mesure sa fréquentation avec Umami, un outil hébergé sur nos propres serveurs, qui n’utilise aucun cookie et ne conserve pas votre adresse IP : seules des données agrégées (pages vues, provenance, type d’appareil) sont gardées.</p>' : '') +
        '<div class="row"><button class="btn primary" type="submit">' + (insc ? 'Créer mon compte' : 'Se connecter') + '</button>' +
        (insc ? '<button class="btn" type="button" id="acpt">J’ai déjà un compte</button>' : '<button class="btn" type="button" id="ains">Créer un compte</button>') + '</div>' +
        '<div class="row"><button class="linkbtn" type="button" id="aloc">Utiliser sans compte, sur cet appareil seulement</button>' + (profils.list.length ? '<button class="linkbtn" type="button" id="aback">Retour aux profils</button>' : '') + '</div></form>';
    } else if (mode === 'login') {
      var pr = profById(arg);
      h += '<h1>Bonjour, ' + esc(pr.nom.split(/\s+/)[0]) + '</h1><p class="lede">' + esc(pr.nom) + ', ' + lastTxt(pr) + '.</p>' +
        '<form id="aform" class="aform" autocomplete="on"><input type="text" name="username" value="' + esc(pr.nom) + '" autocomplete="username" hidden>' +
        '<label class="field"><b>Mot de passe</b><input class="field-in" type="password" id="apwd" autocomplete="current-password" required></label>' +
        '<div class="row"><button class="btn primary" type="submit">Se connecter</button><button class="btn" type="button" id="aback">Ce n’est pas moi</button><button class="linkbtn" type="button" id="aforgot">Mot de passe oublié ?</button></div></form>';
    } else if (mode === 'create') {
      var leg = legacyInfo();
      h += '<h1>' + (profils.list.length ? 'Nouveau profil' : 'Créez votre profil') + '</h1><p class="lede">Votre progression (fiches apprises, QCM, erreurs, statistiques) sera rangée sous votre nom.</p>' +
        '<form id="aform" class="aform" autocomplete="on">' +
        '<label class="field"><b>Votre nom</b><input class="field-in" id="anom" maxlength="40" autocomplete="username" placeholder="Prénom et nom" required></label>' +
        '<label class="field"><b>Mot de passe</b><input class="field-in" type="password" id="apwd" autocomplete="new-password" minlength="4" required><small class="muted">4 caractères au moins.</small></label>' +
        '<label class="field"><b>Confirmez le mot de passe</b><input class="field-in" type="password" id="apwd2" autocomplete="new-password" required></label>' +
        (leg ? '<label class="field check"><input type="checkbox" id="aleg"' + (profils.list.length ? '' : ' checked') + '> Reprendre la progression déjà enregistrée sur cet appareil (' + leg.txt + ')</label>' : '') +
        '<div class="row"><button class="btn primary" type="submit">Créer mon profil</button>' + (profils.list.length ? '<button class="btn" type="button" id="aback">Retour</button>' : '<label class="btn" for="aimp">Importer un profil</label><input type="file" id="aimp" accept=".json,application/json" hidden>') + '</div></form>';
    } else if (mode === 'forgot' && profById(arg) && profById(arg).compte) {
      h += '<h1>Mot de passe oublié</h1><p class="lede">L’envoi de courriels n’est pas encore en place sur ce site : la réinitialisation se fait par l’administrateur. En attendant, sur cet appareil, votre progression reste accessible si vous retrouvez le mot de passe.</p><div class="row"><button class="btn" type="button" id="aback">Retour</button></div>';
    } else if (mode === 'forgot') {
      var pf = profById(arg);
      h += '<h1>Nouveau mot de passe</h1><p class="lede">Les profils sont rangés sur cet appareil, sans serveur : aucun courriel ne peut être envoyé. Pour choisir un nouveau mot de passe, tapez le nom du profil exactement comme il est écrit.</p>' +
        '<form id="aform" class="aform"><label class="field"><b>Nom du profil</b><input class="field-in" id="anom" required></label>' +
        '<label class="field"><b>Nouveau mot de passe</b><input class="field-in" type="password" id="apwd" autocomplete="new-password" minlength="4" required></label>' +
        '<div class="row"><button class="btn primary" type="submit">Enregistrer et me connecter</button><button class="btn" type="button" id="aback">Retour</button></div></form>';
      arg = pf.id;
    }
    h += '<p class="amsg" id="amsg" role="status">' + (msg ? esc(msg) : '') + '</p>';
    if (mode !== 'compte' && mode !== 'inscription') h += '<p class="small muted anote">Les profils sans compte sont enregistrés dans ce navigateur seulement. Avec un compte, la progression vous suit sur tous vos appareils.</p>';
    h += '</div>';
    authBox.innerHTML = h + '<footer class="credit auth-credit">' + CREDIT + '</footer>';
    var am = $('#amsg'), say = function (t) { am.textContent = t; };
    $$('.who button', authBox).forEach(function (b) { b.addEventListener('click', function () { showAuth('login', b.dataset.id); }); });
    var bn = $('#anew'); if (bn) bn.addEventListener('click', function () { showAuth('create'); });
    var bc = $('#acpt'); if (bc) bc.addEventListener('click', function () { showAuth('compte'); });
    var bi = $('#ains'); if (bi) bi.addEventListener('click', function () { showAuth('inscription'); });
    var bl = $('#aloc'); if (bl) bl.addEventListener('click', function () { showAuth('create'); });
    var bb = $('#aback'); if (bb) bb.addEventListener('click', function () { showAuth('choose'); });
    var bf = $('#aforgot'); if (bf) bf.addEventListener('click', function () { showAuth('forgot', arg); });
    var fi = $('#aimp'); if (fi) fi.addEventListener('change', function () { importProfil(this.files[0], function (t, id) { showAuth(id ? 'login' : profils.list.length ? 'choose' : 'create', id, t); }); });
    var fm = $('#aform');
    if (fm) fm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (mode === 'compte' || mode === 'inscription') {
        var insc2 = mode === 'inscription', mail = $('#amail').value.trim().toLowerCase(), m1 = $('#apwd').value, rat = $('#arat') ? $('#arat').value : '';
        if (insc2) {
          var nomc = $('#anom').value.trim().replace(/\s+/g, ' ');
          if (nomc.length < 2) return say('Indiquez votre nom.');
          if (m1.length < 8) return say('Le mot de passe doit faire 8 caractères au moins.');
          if (m1 !== $('#apwd2').value) return say('Les deux mots de passe sont différents.');
        }
        var bsub = $('button[type=submit]', fm); bsub.disabled = true; say(insc2 ? 'Création du compte…' : 'Connexion…');
        sonderComptes().then(function (ok) {
          if (!ok) throw new Error('Le serveur des comptes est injoignable (pas d’internet, ou site ouvert hors de examen.nucleatlas.org).');
          return insc2 ? compteCreer(nomc, mail, m1) : compteConnecter(mail, m1);
        }).then(function (pr) {
          var src = rat && profById(rat);
          if (src) { var mm = lsGet(memKey(src.id)); if (mm) { var o = null; try { o = JSON.parse(mm); } catch (er) { o = null; } if (o) { o.savedAt = Date.now(); lsSet(memKey(pr.id), JSON.stringify(o)); } } }
          enter(pr);
          if (src) syncPousser(true);
        }).catch(function (er) { bsub.disabled = false; say(er.message); });
      } else if (mode === 'login') {
        var pr = profById(arg), mdp = $('#apwd').value;
        if (pr.compte && navigator.onLine !== false) {
          sonderComptes().then(function (ok) {
            if (!ok) return hashPwd(pr.salt, mdp).then(function (hh) { if (hh !== pr.hash) throw new Error('Mot de passe incorrect.'); return pr; });
            return compteConnecter(pr.compte.email, mdp);
          }).then(function (p2) { enter(p2); }, function (er) { say(er.message); $('#apwd').select(); });
          return;
        }
        hashPwd(pr.salt, mdp).then(function (hh) { if (hh !== pr.hash) { say('Mot de passe incorrect.'); $('#apwd').select(); return; } enter(pr); });
      } else if (mode === 'create') {
        var nom = $('#anom').value.trim().replace(/\s+/g, ' '), p1 = $('#apwd').value, p2 = $('#apwd2').value;
        if (nom.length < 2) return say('Indiquez votre nom.');
        if (profByName(nom)) return say('Un profil porte déjà ce nom sur cet appareil. Choisissez-le dans la liste, ou ajoutez votre initiale.');
        if (p1.length < 4) return say('Le mot de passe doit faire 4 caractères au moins.');
        if (p1 !== p2) return say('Les deux mots de passe sont différents.');
        var pr2 = { id: 'p' + rndHex(6), nom: nom, salt: rndHex(12), created: today(), last: today() };
        hashPwd(pr2.salt, p1).then(function (hh) {
          pr2.hash = hh;
          var leg = legacyInfo(), take = leg && $('#aleg') && $('#aleg').checked;
          if (!lsSet(memKey(pr2.id), JSON.stringify(take ? leg.mem : blank()))) return say('Ce navigateur refuse l’enregistrement : libérez de la place ou utilisez Chrome, Edge ou Firefox.');
          if (take) lsDel(KEY);
          profils.list.push(pr2); saveProfils(); enter(pr2);
        });
      } else if (mode === 'forgot') {
        var pf = profById(arg), p3 = $('#apwd').value;
        if (normalize($('#anom').value.trim().replace(/\s+/g, ' ')) !== normalize(pf.nom)) return say('Ce n’est pas le nom exact du profil.');
        if (p3.length < 4) return say('Le mot de passe doit faire 4 caractères au moins.');
        pf.salt = rndHex(12); hashPwd(pf.salt, p3).then(function (hh) { pf.hash = hh; saveProfils(); enter(pf); });
      }
    });
    var first = $('input:not([hidden]):not([type=file])', authBox) || $('.who button', authBox); if (first) first.focus();
  }
  function enter(pr) {
    me = pr; profils.current = pr.id; me.last = today(); saveProfils();
    document.body.classList.remove('locked'); authBox.hidden = true; authBox.innerHTML = '';
    boot();
  }
  function logout() { if (mem) save(); profils.current = null; saveProfils(); location.hash = '#/'; location.reload(); }
  function profilFile() { return { type: 'revision-dems-profil', v: 1, profil: { id: me.id, nom: me.nom, salt: me.salt, hash: me.hash, created: me.created }, mem: mem }; }
  // importe un fichier « profil » (ou une ancienne sauvegarde) ; garde la version la plus récente si le profil existe déjà ici
  function importProfil(file, done) {
    if (!file) return; var r = new FileReader();
    r.onload = function () {
      var o = null; try { o = JSON.parse(r.result); } catch (e) { o = null; }
      if (!o || o.type !== 'revision-dems-profil' || !o.profil || !o.mem) return done(o && o.v === 1 ? 'Ce fichier est une ancienne sauvegarde sans profil : créez d’abord votre profil, puis importez-le dans Réglages et sauvegarde.' : 'Ce fichier n’est pas un profil de Révision d’examen.');
      var pr = profById(o.profil.id), msg;
      if (pr) {
        var cur = null; try { cur = JSON.parse(lsGet(memKey(pr.id)) || 'null'); } catch (e) { cur = null; }
        if (cur && (cur.savedAt || 0) > (o.mem.savedAt || 0)) msg = 'Ce profil existe déjà ici avec une progression plus récente : elle a été gardée.';
        else { lsSet(memKey(pr.id), JSON.stringify(o.mem)); msg = 'Progression du profil mise à jour avec le fichier.'; }
        pr.salt = o.profil.salt; pr.hash = o.profil.hash;
      } else {
        if (profByName(o.profil.nom)) return done('Un autre profil porte déjà le nom « ' + o.profil.nom + ' » sur cet appareil.');
        pr = { id: o.profil.id, nom: o.profil.nom, salt: o.profil.salt, hash: o.profil.hash, created: o.profil.created || today(), last: today() };
        if (!lsSet(memKey(pr.id), JSON.stringify(o.mem))) return done('Ce navigateur refuse l’enregistrement.');
        profils.list.push(pr); msg = 'Profil importé. Connectez-vous avec le mot de passe habituel.';
      }
      saveProfils(); done(msg, pr.id);
    };
    r.readAsText(file);
  }

  /* ------------------------------------------------------------------ appli installable et hors ligne */
  var pwa = { prompt: null, media: null, est: null };
  var ONLINE_SITE = /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function pdfUrls() { // tous les PDF cités par le site (fiches, thèmes, programme, sections), sans doublon
    var seen = {}, out = [];
    function add(u) { if (typeof u === 'string' && /\.pdf$/i.test(u) && !seen[u]) { seen[u] = 1; out.push(u); } }
    function walk(o) { if (!o) return; if (typeof o === 'string') add(o); else if (Array.isArray(o)) o.forEach(walk); else if (typeof o === 'object') Object.keys(o).forEach(function (k) { walk(o[k]); }); }
    walk(D.pdf); walk(MP.pdfs); walk(MP.jours); walk(SEC); ORDER.forEach(function (fid) { add(F[fid].pdf); });
    return out;
  }
  if (ONLINE_SITE) {
    var hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(function () { /* hors ligne indisponible */ });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadCtl) showUpdate(); hadCtl = true; renderOffline(); });
    navigator.serviceWorker.addEventListener('message', function (e) { var d = e.data || {}; if (d.type === 'cache-media') { pwa.media = d; if (d.fin) pwa.est = null; renderOffline(); } });
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); pwa.prompt = e; renderInstall(); renderOffline(); });
  window.addEventListener('appinstalled', function () { pwa.prompt = null; renderInstall(); renderOffline(); });
  function showUpdate() {
    if ($('#upd')) return; var d = document.createElement('div'); d.className = 'toast'; d.id = 'upd'; d.setAttribute('role', 'status');
    d.innerHTML = '<span>Nouvelle version du site installée.</span><button class="btn primary" id="updgo">Recharger</button><button class="btn" id="updno">Plus tard</button>';
    document.body.appendChild(d); $('#updgo').onclick = function () { location.reload(); }; $('#updno').onclick = function () { d.remove(); };
  }
  function doInstall() { if (!pwa.prompt) return; var pr = pwa.prompt; pr.prompt(); (pr.userChoice || Promise.resolve()).then(function () { pwa.prompt = null; renderInstall(); renderOffline(); }); }
  function renderInstall() {
    var el = $('#instl'); if (!el) return;
    var show = ONLINE_SITE && !standalone() && (pwa.prompt || IOS);
    el.hidden = !show; if (!show) return;
    el.innerHTML = pwa.prompt ? '<button class="linkbtn" id="binst">Installer l’appli sur cet appareil</button>' : '<a href="#/donnees?appli=1">Installer l’appli sur l’iPhone</a>';
    var b = $('#binst'); if (b) b.onclick = doInstall;
  }
  function renderOffline() {
    var el = $('#offline'); if (!el) return;
    var h = '';
    if (!ONLINE_SITE) {
      h = '<p class="small">Vous utilisez la copie enregistrée sur l’ordinateur : elle marche déjà sans internet. Pour installer l’appli sur un téléphone, ouvrez le site en ligne (examen.nucleatlas.org) sur le téléphone.</p>';
      return (el.innerHTML = h);
    }
    var ready = !!navigator.serviceWorker.controller;
    h += '<p class="small">' + (standalone() ? 'Vous utilisez l’appli installée. ' : '') + (ready ? '<b>Hors ligne : prêt.</b> Fiches, questions, cas et réglages s’ouvrent sans connexion sur cet appareil.' : 'Préparation du mode hors ligne… Il sera prêt à la prochaine ouverture du site.') + '</p>';
    if (!standalone()) {
      if (pwa.prompt) h += '<div class="row"><button class="btn primary" id="binst2">Installer l’appli</button></div>';
      else if (IOS) h += '<ol class="small steps"><li>Ouvrez ce site dans <b>Safari</b>.</li><li>Touchez le bouton <b>Partager</b> (carré avec une flèche vers le haut).</li><li>Choisissez <b>« Sur l’écran d’accueil »</b>, puis <b>Ajouter</b>.</li></ol>';
      else h += '<p class="small muted">Pour l’installer : menu du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</p>';
    }
    if (IOS) h += '<p class="small muted">Sur iPhone et iPad, l’appli installée garde ses données à part de Safari : avant de passer à l’appli, faites « Transférer mon profil » ici, puis « Importer un profil » sur l’écran de connexion de l’appli.</p>';
    var urls = pdfUrls(), m = pwa.media;
    h += '<p class="small">Les PDF déjà ouverts restent disponibles hors ligne. Vous pouvez aussi télécharger d’un coup tous les PDF du site.</p>';
    h += '<div class="row"><button class="btn" id="bmedia"' + (!ready || (m && !m.fin) ? ' disabled' : '') + '>' + (m && !m.fin ? 'Téléchargement : ' + (m.done + m.fail) + ' / ' + m.total : m && m.fin ? 'PDF téléchargés' + (m.fail ? ' (' + m.fail + ' échecs : relancez)' : '') : 'Télécharger les ' + urls.length + ' PDF') + '</button><span class="small muted" id="est"></span></div>';
    h += '<p class="small muted">La dictée vocale a besoin d’internet. La lecture à voix haute marche hors ligne si une voix française est installée sur l’appareil.</p>';
    el.innerHTML = h;
    var b2 = $('#binst2'); if (b2) b2.onclick = doInstall;
    var bm = $('#bmedia'); if (bm) bm.onclick = function () {
      if (!navigator.serviceWorker.controller) return;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      pwa.media = { done: 0, fail: 0, total: urls.length, fin: false }; renderOffline();
      navigator.serviceWorker.controller.postMessage({ type: 'cache-media', urls: urls });
    };
    if (navigator.storage && navigator.storage.estimate) {
      if (pwa.est !== null) $('#est').textContent = pwa.est;
      else navigator.storage.estimate().then(function (e) { pwa.est = 'Espace utilisé : ' + Math.round((e.usage || 0) / 1e6) + ' Mo'; var x = $('#est'); if (x) x.textContent = pwa.est; });
    }
  }

  /* ------------------------------------------------------------------ changement d'adresse : dems → examen */
  /* ------------------------------------------------------------------ démarrage */
  function locked() { return document.body.classList.contains('locked'); }
  var booted = false;
  function boot() {
    load(); setTheme(); appliquerPrefs();
    if (!booted) { booted = true; renderPomo(); renderInstall(); }
    route();
    if (me && me.compte) syncTirer();
    majReglages(); majResponsable(); viderSignalements();
  }
  window.addEventListener('hashchange', function () { if (!locked()) route(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cle]'); if (!b) return;
    var a = b.dataset.cle.split(':'), p = progById(a[0]); if (!p) return;
    var fids = []; progItems(p, +a[1]).forEach(function (it) { if (!it.partiel && fids.indexOf(it.f) < 0) fids.push(it.f); });
    ttsOpen(cleBlocks(fids), 'À retenir : ' + (p.court || p.titre));
  });
  var sform = $('#sform'), sinput = $('#q');
  sform.addEventListener('submit', function (e) { e.preventDefault(); location.hash = '#/recherche?q=' + encodeURIComponent(sinput.value); });
  $('#bmenu').addEventListener('click', function () { app.classList.toggle('menu'); });
  var bbm = $('#bbmenu'); if (bbm) bbm.addEventListener('click', function () { app.classList.toggle('menu'); });
  document.addEventListener('keydown', function (e) {
    if (locked()) return;
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    var r = parseRoute();
    if (r.name === 'revision' && session) {
      if (e.key === ' ' && !session.shown) { e.preventDefault(); show(); }
      else if (session.shown && /^[1-4]$/.test(e.key)) grade(+e.key);
    } else if (r.name === 'chiffres' && drill && drill.i < drill.list.length) {
      if (drill.mode === 'qcm') {
        var kz = 'abcd'.indexOf(e.key.toLowerCase()); if (kz < 0 && /^[1-4]$/.test(e.key)) kz = +e.key - 1;
        if (!drill.shown && kz >= 0) zpick(kz, r.params);
        else if (drill.shown && e.key === 'Enter') { e.preventDefault(); drill.i++; drill.shown = false; drill.pick = null; pageChiffres(r.params); }
      }
      else if (e.key === ' ' && !drill.shown) { e.preventDefault(); drill.shown = true; pageChiffres(r.params); }
      else if (drill.shown && (e.key === '1' || e.key === '2')) zgrade(e.key === '2' ? 1 : 0, r.params);
    } else if (r.name === 'qcm' && quiz && quiz.q && quiz.i < quiz.list.length) {
      var ki = 'abcde'.indexOf(e.key.toLowerCase()); if (ki < 0 && /^[1-5]$/.test(e.key)) ki = +e.key - 1;
      if (e.key === 'Enter') { e.preventDefault(); if (quiz.checked) quizNext(); else quizCheck(); }
      else if (ki >= 0 && !quiz.checked && ki < quiz.q.choix.length) { var b = $('button.opt[data-o="' + ki + '"]'); if (b) b.click(); }
    } else if (r.name === 'examen' && exam && !exam.done && r.params.go) {
      var kj = 'abcde'.indexOf(e.key.toLowerCase()); if (kj < 0 && /^[1-5]$/.test(e.key)) kj = +e.key - 1;
      if (e.key === 'Enter') { e.preventDefault(); examNext(); }
      else if (kj >= 0) { var b2 = $('button.opt[data-o="' + kj + '"]'); if (b2) b2.click(); }
    } else if (e.key === '/') { e.preventDefault(); sinput.focus(); }
  });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { lutRGB = null; if (!locked()) route(); });
  loadProfils();
  setTimeout(chargerExercices, 300); // exercices : juste après le premier affichage, même sur l'écran de connexion
  if (!canStore) boot(); // stockage bloqué : pas de profils possibles, avertissement sur la page d'accueil
  else if (profils.current && profById(profils.current)) { me = profById(profils.current); boot(); }
  else sonderComptes().then(function () { showAuth(); });
})();
