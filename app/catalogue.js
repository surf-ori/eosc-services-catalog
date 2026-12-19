/* The SURF EOSC Node service catalogue as an app: one code, two jackets.

   A jacket is a page that loads the design system of its choice, app/catalogue.css and this script, and
   sets window.CATALOGUE before it:
     - https://surf-ori.github.io/eosc-services-catalog/ (index.html): SURF, the EOSC Node catalogue;
     - https://surf-ori.github.io/spii-2b-infrastructure-mapping/: SPII 2B, mapping infrastructures on the landscape.
   window.CATALOGUE = { texts: { <data-text key>: "<html>" } } replaces texts of app/catalogue.html (the jacket's
   own code, so trusted). The data are one: services, members, vocabularies and the issue form are always those
   of this repository, wherever the jacket is; both jackets share this browser's drafts and own services.
   Put into the element #catalogue-app.
   Embedded in SPII's one app (the 1B page): window.CATALOGUE.embed = { open(bundle, step), saved(bundle), next(step), ready(api) }.
   The app then owns the address bar: no hash routing here; it shows the list or the form through api (list(), form(bundle),
   bundle(id), show("list"|"add"), reload(), detail(id), propose({ filledInBy }), mode()) and hears back; status(id) tells it what was
   assessed in this browser (the rows of a service's Assessments, and the badges on its card) when a provider opens, saves or goes on with a service. */
(function () {
  "use strict";
  var script = document.currentScript;
  var BASE = new URL("..", script.src).href; // the catalogue's own site: the data and the markup come from there
  var CFG = window.CATALOGUE || {};
  var mount = document.getElementById("catalogue-app");
  fetch(BASE + "app/catalogue.html").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (html) {
    mount.innerHTML = html; // this repository's own markup
    var texts = CFG.texts || {};
    mount.querySelectorAll("[data-text]").forEach(function (el) { if (texts[el.dataset.text] != null) el.innerHTML = texts[el.dataset.text]; });
    app();
  }).catch(function (e) { mount.textContent = "The catalogue could not be loaded (" + e.message + ")."; });

  function app() {
  var REPO = "https://github.com/surf-ori/eosc-services-catalog", DRAFT = "eosc-catalogue.add.v1", MINE = "eosc-catalogue.mine.v1";
  // The services come from the catalogue API; ?api=<base> points to an API on this computer (e.g. http://127.0.0.1:8000/api),
  // never to another site: a link must not make this page show someone else's "services" under its name.
  // While the API is not online yet (develop mode), the static copy next to this page is the fallback.
  var API = new URLSearchParams(location.search).get("api") || "";
  if (!/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API)) API = "https://services.eosc.nl/api";
  API = API.replace(/\/$/, "");
  // JSON from a URL; an error carries the API's own message (detail) when there is one, and none when the API is unreachable
  function get(u, ms) {
    var ctl = new AbortController(), t = ms && setTimeout(function () { ctl.abort(); }, ms);
    return fetch(u, { signal: ctl.signal }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw Object.assign(new Error(r.status), { detail: d.detail }); return d; });
    }).finally(function () { clearTimeout(t); });
  }
  // minting: only shown when the catalogue API mints PIDs (GET /api/pid)
  var minting = false;
  get(API + "/pid", 4000).then(function (d) { minting = !!(d && d.minting === true); $("a-pid-ask").hidden = !minting || !!pidValue(); }).catch(function () {});
  function loadServices() {
    return get(API + "/catalogue", 4000).then(function (d) { $("source").textContent = "Services from the catalogue API (" + API + ")."; return d; })
      .catch(function () { $("source").textContent = "Develop mode: the catalogue API is not reachable, so the services come from the static copy on the catalogue's site."; return get(BASE + "catalogue.json"); });
  }
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var url = function (u) { return /^https?:\/\//.test(u || "") ? u : ""; };
  var term = function (v) { return String(v || "").split("-").slice(1).join("-").replace(/_/g, " "); };
  var $ = function (id) { return document.getElementById(id); };
  var state = { stage: "", phase: "", practice: "", view: "services" }, services = [], fromApi = [], model = null, practices = {};
  // services saved in this browser only (Save), shown with the API's; one with an API service's id is an edit of it
  var mine = function () { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch (e) { return []; } };
  var keepMine = function (list) { try { localStorage.setItem(MINE, JSON.stringify(list)); } catch (e) { /* private mode */ } };
  var LOCAL = { edited: "Edited in this browser", "new": "Only in this browser" };
  var LOCAL_TIP = function (k) { return LOCAL[k] + ": only you see " + (k === "edited" ? "your changes" : "this service") + ", nobody else. Open it and choose “Propose for the catalogue” to send it to a maintainer."; };
  var LAPTOP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>';
  var TIPS = { SaaS: "Software as a service: a ready-to-use application", PaaS: "Platform as a service: an environment in which you build or run your own work", IaaS: "Infrastructure as a service: compute, storage or network capacity" };
  var localTag = function (k) { return '<span class="tag local" role="img" aria-label="' + esc(LOCAL_TIP(k)) + '" title="' + esc(LOCAL_TIP(k)) + '">' + LAPTOP + "</span>"; };
  function merge() {
    var own = mine(), ids = own.map(function (b) { return b.id; });
    services = fromApi.filter(function (b) { return ids.indexOf(b.id) < 0; }).concat(own.map(function (b) {
      b.service.categories = b.service.categories || [];
      b.catalogue.landscape = b.catalogue.landscape || Array.from(new Set(b.service.categories.reduce(function (a, c) { return a.concat(walk[c.category] || []); }, [])));
      b._local = fromApi.some(function (x) { return x.id === b.id; }) ? "edited" : "new"; return b;
    })).sort(function (a, b) { return a.service.name.localeCompare(b.service.name); });
  }
  var slug = function (b) { return b.id.split(":").pop(); };
  var EMB = CFG.embed || null, mode = "list"; // embedded: the app's own view state, not the address
  var isAdd = function () { return EMB ? mode === "add" : location.hash === "#add" || location.hash === "#add-map"; };
  function show(m) { mode = m === "add" ? "add" : "list"; route(); }

  // ---------- the SPII assessment journey (spii-journey.js, in a jacket that loads it: SPII 2B) ----------
  // One service through Describe, Map (here), Principles (1B) and Interoperability (3B). Without the script, nothing of it shows.
  var J = window.SPIIJourney || null, X = window.SPIIExport || null; // the journey bar and the shared export (SPII jacket only)
  var notify = function (msg) { if (window.ot && ot.toast) ot.toast(msg); else say(msg); };
  function journeyService(b) { return { id: b.id, name: b.service.name, description: b.service.description, webpage: b.service.webpage, address: addressFor(b), landscape: (b.catalogue || {}).landscape || [] }; }
  function addressFor(b) { // as SPII 3B checks it: catalogue.checkAddress, else the origin of launchUrl, else the web page
    var c = b.catalogue || {};
    if (url(c.checkAddress)) return c.checkAddress;
    if (url(c.launchUrl)) { try { return new URL(c.launchUrl).origin + "/"; } catch (e) {} }
    return url(b.service.webpage);
  }
  function journey(b) {
    if (!J || !b || !b.id) return null;
    var st = J.start(journeyService(b));
    if (st) {
      J.mark("describe", !!(b.service.name && b.service.description && url(b.service.webpage))); // describing includes its place on the landscape
    }
    return st;
  }
  var stageLabel = function (id) { return model && model.byId[id] ? model.byId[id].label : id; };
  var chosenStages = function () { return state.stage ? [state.stage] : state.phase ? model.phases.filter(function (p) { return p.id === state.phase; })[0].items : null; };
  // open science practices per stage, from the SPII 2A taxonomy (Bosman et al., 2026)
  var stagePractices = function (stages) { return Object.keys(practices).filter(function (id) { return stages.indexOf(practices[id].stage) >= 0; }); };
  // a service helps with a practice when it says so; without a list of its own, when it covers the practice's stage
  var supports = function (c, pid) { return (c.practices || []).length ? c.practices.indexOf(pid) >= 0 : c.landscape.indexOf(practices[pid].stage) >= 0; };

  // ---------- catalogue ----------
  // ---------- levels: the principles alignment (catalogue.principles, from SPII 1B) and the interoperability (SPII 3B's weekly check) ----------
  // high: 75% or more, medium: 50-74%, low: under 50%; none: not assessed (yet)
  var LEVELS = [["high", "High (75% or more)", '<path d="M5 12.5l4.5 4.5L19 7.5"/>'], ["medium", "Medium (50–74%)", '<path d="M6 12h12"/>'],
    ["low", "Low (under 50%)", '<path d="M7 7l10 10M17 7L7 17"/>'], ["none", "Not assessed", '<circle cx="12" cy="12" r="2.5" fill="currentColor"/>']];
  var VIEWS = { principles: "Principles alignment", interop: "Interoperability" };
  var interopBy = {}; // slug -> { pct, valid, checked, checkedOn }, from SPII 3B's index
  function band(pct) { return typeof pct !== "number" || !isFinite(pct) ? "none" : pct >= 75 ? "high" : pct >= 50 ? "medium" : "low"; }
  function alignOf(b) { var p = b.catalogue.principles; return p && typeof p === "object" && typeof p.score === "number" && p.score >= 0 && p.score <= 100 ? p : null; }
  function pctOf(b, view) { if (view === "principles") { var p = alignOf(b); return p ? p.score : null; } var a = interopBy[slug(b)]; return a ? a.pct : null; }
  function levelOf(b, view) { return band(pctOf(b, view)); }
  function levelLabel(k) { return (LEVELS.filter(function (l) { return l[0] === k; })[0] || LEVELS[3])[1]; }
  function levelTag(b, view) {
    var k = levelOf(b, view), pct = pctOf(b, view);
    return '<span class="tag lvl lvl-' + k + '" title="' + esc(VIEWS[view] + ": " + levelLabel(k) + (view === "principles" && alignOf(b) ? ", " + (alignOf(b).title || alignOf(b).framework) + " in SPII 1B" : view === "interop" && k !== "none" ? ", the share of SPII 3B's automatic checks found valid" : "")) + '">' +
      esc((view === "principles" ? "Principles" : "Interoperability") + ": " + (k === "none" ? "not assessed" : k + " (" + Math.round(pct) + "%)")) + "</span>";
  }
  function assessIndex() { return assessIdx || (assessIdx = fetch(ASSESS_URL, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })); }
  function loadInterop() {
    assessIndex().then(function (idx) {
      (idx && Array.isArray(idx.services) ? idx.services : []).forEach(function (a) {
        if (!a || typeof a.slug !== "string") return;
        var sc = a.score || {}, v = Number(sc.valid) || 0, c = Number(sc.checked) || 0;
        interopBy[a.slug] = c > 0 ? { pct: 100 * Math.min(v, c) / c, valid: v, checked: c, checkedOn: String(a.checkedOn || "").slice(0, 10) } : null;
      });
      render();
    }).catch(function () { assessIdx = null; });
  }
  function legend() {
    var box = $("wheel-legend"), v = state.view;
    document.querySelectorAll("#wheel-views [data-wview]").forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.wview === v)); });
    box.hidden = v === "services"; if (v === "services") return;
    box.innerHTML = LEVELS.map(function (l) { return '<span class="lvl-key lvl-' + l[0] + '"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">' + l[2] + "</svg>" + esc(l[1]) + "</span>"; }).join("") +
      '<span class="hint">' + (v === "principles" ? "The alignment score from SPII 1B, as published with the service." : "The share of SPII 3B's automatic checks found valid, from its weekly check.") + " Each badge counts the services of that stage at that level.</span>";
  }
  function matches(b) {
    var c = b.catalogue, s = b.service, q = $("q").value.trim().toLowerCase(), stages = model ? chosenStages() : null;
    return (!stages || c.landscape.some(function (x) { return stages.indexOf(x) >= 0; })) &&
      (!state.practice || supports(c, state.practice)) &&
      (!$("f-model").value || c.serviceModel === $("f-model").value) &&
      (!$("f-persp").value || c.perspective === $("f-persp").value) &&
      (!$("f-provider").value || c.provider === $("f-provider").value) &&
      (!$("f-align").value || levelOf(b, "principles") === $("f-align").value) &&
      (!$("f-interop").value || levelOf(b, "interop") === $("f-interop").value) &&
      (!q || [s.name, s.tagline, s.description].concat(s.tags || [], s.categories.map(function (x) { return term(x.category); })).join(" ").toLowerCase().indexOf(q) >= 0);
  }
  function render() {
    var hits = services.filter(matches), own = services.filter(function (b) { return b._local; }).length;
    $("count").textContent = hits.length + " of " + services.length + " services" + (state.stage ? " for " + stageLabel(state.stage) : "") +
      (state.practice ? " · practice: " + practices[state.practice].label : "") + (own ? " · " + own + " saved in this browser only" : "");
    $("cards").innerHTML = hits.map(function (b) {
      var s = b.service, c = b.catalogue;
      return '<article class="card' + (b._local ? " local" : "") + '" tabindex="0" data-id="' + esc(slug(b)) + '">' + picture(b) + "<h3>" + esc(s.name) + badges(b) + "</h3><p>" + esc(s.tagline || "") + '</p><div class="tags">' +
        c.landscape.map(function (x) { return '<span class="tag stage" title="' + esc("Research lifecycle stage. " + ((model && model.byId[x] && model.byId[x].def) || "")) + '">' + esc(stageLabel(x)) + "</span>"; }).join("") +
        '<span class="tag" title="' + esc(TIPS[c.serviceModel] || "Service model") + '">' + esc(c.serviceModel) + '</span><span class="tag" title="Provider: the organisation that runs the service">' + esc(c.provider) + "</span>" +
        (c.eoscExchange ? '<span class="tag" title="In the EOSC Exchange: researchers all over Europe can find it through the EOSC EU Node">EOSC</span>' : "") + (b._local ? localTag(b._local) : "") +
        (state.view === "principles" || $("f-align").value ? levelTag(b, "principles") : "") + (state.view === "interop" || $("f-interop").value ? levelTag(b, "interop") : "") + "</div></article>";
    }).join("") || '<p class="muted">No services match. Try another stage or practice, or clear the search. Missing a tool? <a href="#add">Add your tool</a>.</p>';
    if (model) { drawWheel(); practiceButtons(); }
  }
  // the card picture (catalogue.image, from og:image), or the service's initials when there is none or it fails to load
  var initials = function (name) { return esc(String(name).replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 3).toUpperCase()); };
  function picture(b) {
    var u = url(b.catalogue.image);
    return u ? '<img class="card-img" src="' + esc(u) + '" alt="" loading="lazy" data-initials="' + initials(b.service.name) + '">' : '<div class="card-img ph" aria-hidden="true">' + initials(b.service.name) + "</div>";
  }
  // a logo or symbol (not a wide photo) is shown whole instead of cropped
  document.addEventListener("load", function (e) {
    var i = e.target; if (i.classList && i.classList.contains("card-img") && i.naturalWidth / i.naturalHeight < 1.4) i.classList.add("whole");
  }, true);
  document.addEventListener("error", function (e) {
    var i = e.target; if (i.classList && i.classList.contains("card-img")) i.outerHTML = '<div class="card-img ph" aria-hidden="true">' + i.dataset.initials + "</div>";
  }, true);
  function practiceButtons() {
    var stages = chosenStages(), box = $("practices");
    if (!stages) { box.innerHTML = '<p class="hint">Choose a phase or a stage to see its open science practices.</p>'; return; }
    var ids = stagePractices(stages);
    box.innerHTML = '<p class="label">Open science practices' + (state.stage ? " at " + esc(stageLabel(state.stage)) : "") + " (" + ids.length + ")</p>" +
      (ids.length ? '<div class="chips">' + ids.map(function (id) {
        return '<button type="button" class="outline small" data-practice="' + id + '" aria-pressed="' + (state.practice === id) + '">' + esc(practices[id].label) + "</button>";
      }).join("") + "</div>" : '<p class="hint">No practices are placed at this stage yet.</p>') +
      '<p class="hint">From <a href="https://doi.org/10.53962/m4v0-4jt6" target="_blank" rel="noopener">Bosman et al. (2026)</a>, placed on the lifecycle by the SPII research landscape.</p>';
  }
  function drawWheel() {
    var counts = {};
    services.forEach(function (b) { b.catalogue.landscape.forEach(function (x) { counts[x] = (counts[x] || 0) + 1; }); });
    var badges = {}, per = {}, v = state.view;
    if (v === "services") Object.keys(counts).forEach(function (k) { badges[k] = [{ svg: '<rect x="3" y="3" width="18" height="18" rx="3"/>', count: counts[k], label: "Services" }]; });
    else { // per stage, a badge for each level: how many of its services are at that level
      services.forEach(function (b) { var lv = levelOf(b, v); b.catalogue.landscape.forEach(function (x) { per[x] = per[x] || {}; per[x][lv] = (per[x][lv] || 0) + 1; }); });
      Object.keys(per).forEach(function (k) { badges[k] = LEVELS.filter(function (l) { return per[k][l[0]]; }).map(function (l) { return { id: "lvl-" + l[0], svg: l[2], count: per[k][l[0]], label: VIEWS[v] + ", " + l[1] }; }); });
    }
    legend();
    $("wheel").innerHTML = SPIIWheel.draw(model, { r0: 150, r1: 380, badges: badges });
    var WHEEL = "The research lifecycle: the stages of research, before, during and after. Click a stage to see the services and open science practices for it; click it again to see everything.";
    $("wheel").insertAdjacentHTML("afterbegin", "<title>" + esc(WHEEL) + "</title>");
    $("wheel").querySelectorAll(".w-slice").forEach(function (g) {
      var id = g.dataset.id, n = counts[id] || 0, def = model.byId[id] && model.byId[id].def;
      var lv = v !== "services" && per[id] ? "\n" + VIEWS[v] + ": " + LEVELS.filter(function (l) { return per[id][l[0]]; }).map(function (l) { return per[id][l[0]] + " " + l[1].toLowerCase(); }).join(", ") + ". " : "";
      g.insertAdjacentHTML("afterbegin", "<title>" + esc(stageLabel(id) + (def ? ": " + def : "") + "\n\n" + (n ? n + " service" + (n > 1 ? "s" : "") + " for this stage. " : "No services for this stage yet. ") + lv +
        (id === state.stage ? "Click to show all services again." : "Click to show the services and open science practices for this stage.")) + "</title>");
      g.classList.toggle("is-selected", g.dataset.id === state.stage);
      g.classList.toggle("is-empty", !counts[g.dataset.id]);
    });
  }
  function keepPractice() { var st = chosenStages(); if (state.practice && (!st || st.indexOf(practices[state.practice].stage) < 0)) state.practice = ""; }
  function pick(stage) { state.stage = state.stage === stage ? "" : stage; state.phase = ""; keepPractice(); phaseButtons(); render(); }
  function phaseButtons() {
    if (!model) return;
    $("phases").innerHTML = [{ id: "", label: "Anywhere" }].concat(model.phases).map(function (p) {
      return '<button type="button" class="outline small" data-phase="' + esc(p.id) + '" aria-pressed="' + (!state.stage && state.phase === p.id) + '">' + esc(p.label) + "</button>";
    }).join("");
  }
  function open(id) {
    var b = services.filter(function (x) { return slug(x) === id; })[0]; if (!b) return;
    var s = b.service, c = b.catalogue, link = function (label, u) { return url(u) ? '<a href="' + esc(url(u)) + '" target="_blank" rel="noopener">' + esc(label) + "</a>" : ""; };
    // each value with its definition behind an (i): the stage from the taxonomy, a term from its EEN vocabulary
    var vals = function (list, sep) { return list.map(function (v) { return esc(term(v)) + vocBtn(v); }).join(sep || ", "); };
    var rows = [ // [label, value as HTML, key of the field's (i)]
      ["Stages", c.landscape.map(function (x) { return esc(stageLabel(x)) + stageBtn(x); }).join(", "), "landscape"],
      ["Open science practices", esc((c.practices || []).map(function (p) { return practices[p] ? practices[p].label : p; }).join("; ")), "practices"],
      ["Perspective", esc(c.perspective)],
      // where the walk (tools/walk.py) found it, or what it updated: the curator and the visitor see the source
      ["Found by the walk", c.discovered ? esc("via " + (c.discovered.via || "") + ", " + (c.discovered.on || "")) + (url(c.discovered.from) ? ' · <a href="' + esc(url(c.discovered.from)) + '" target="_blank" rel="noopener">source</a>' : "") : ""],
      ["Updated by the walk", c.updatedByWalk ? esc((c.updatedByWalk.fields || []).join(", ") + ", " + (c.updatedByWalk.on || "")) + (url(c.updatedByWalk.from) ? ' · <a href="' + esc(url(c.updatedByWalk.from)) + '" target="_blank" rel="noopener">source</a>' : "") : ""], ["Service model", c.serviceModel ? esc(c.serviceModel + " · " + (TIPS[c.serviceModel] || "").split(": ").pop()) : "", "serviceModel"], ["Provider", esc(c.provider), "provider"],
      ["Categories", vals(s.categories.map(function (x) { return x.category; })), "categories"], ["Scientific domains", vals((s.scientificDomains || []).map(function (x) { return x.scientificDomain; })), "scientificDomains"],
      ["For", vals(s.targetUsers || []), "targetUsers"], ["Access", vals((s.accessModes || []).concat(s.orderType ? [s.orderType] : []), " · "), "orderType"],
      ["Principles alignment", alignOf(b) ? esc((alignOf(b).title || alignOf(b).framework || "") + ": " + Math.round(alignOf(b).score) + "%" + (alignOf(b).total ? " (" + (Number(alignOf(b).answered) || 0) + " of " + (Number(alignOf(b).total) || 0) + " principles answered)" : "") + (alignOf(b).assessedOn ? ", " + alignOf(b).assessedOn : "")) : "", "alignment"],
      ["Persistent identifier", (s.alternativeIdentifiers || []).filter(isPid).map(function (a) { return '<a href="' + esc(pidHref(a)) + '" target="_blank" rel="noopener">' + esc(a.value) + "</a>"; }).join(", "), "pid"],
      ["Languages", esc((s.languageAvailabilities || []).join(", ")), "languages"], ["EOSC Exchange", c.eoscExchange ? "Yes, shared with EOSC" : "Not (yet) shared with EOSC", "eoscExchange"]
    ];
    var infoBtn = function (k) { return k ? ' <button type="button" class="info-i" data-info="' + k + '" aria-label="About: ' + esc(INFO[k][0]) + '" title="What is this, and why does it matter?">i</button>' : ""; };
    $("d-title").textContent = s.name;
    $("d-body").innerHTML = picture(b) + "<p>" + esc(s.description) + "</p><dl>" +
      rows.filter(function (r) { return r[1]; }).map(function (r) { return "<dt>" + esc(r[0]) + infoBtn(r[2]) + "</dt><dd>" + r[1] + "</dd>"; }).join("") + "</dl><p>" +
      [link("Website", s.webpage), link("User manual", s.userManual), link("Terms of use", s.termsOfUse), link("Access policy", s.accessPolicy),
       /^[^\s@:/?#]+@[^\s@:/?#]+$/.test(s.helpdeskEmail || "") ? '<a href="mailto:' + esc(s.helpdeskEmail) + '">Helpdesk</a>' : ""].filter(Boolean).join(" · ") + "</p>" +
      (url(c.launchUrl) ? '<p><a class="button" href="' + esc(url(c.launchUrl)) + '" target="_blank" rel="noopener">Open ' + esc(s.name) + "</a></p>" : "") +
      '<section class="assess" id="d-assess" aria-label="SPII assessments"></section>' +
      '<div class="actions">' + (X ? '<button type="button" class="outline small" data-act="export">Export the summary</button>' : "") + (J || EMB ? '<button type="button" class="small" data-act="journey">' + (EMB && EMB.opened && EMB.opened(b.id) || J && J.get() && J.get().service.id === b.id ? "Continue assessing it" : "Assess this infrastructure") + "</button>" : "") +
      (b._local ? localTag(b._local) + '<button type="button" class="small" data-act="send">Propose for the catalogue</button>' : "") +
      '<button type="button" class="outline small" data-act="edit">Edit</button><button type="button" class="outline small" data-act="copy">Duplicate</button>' +
      (b._local ? '<button type="button" class="ghost small" data-act="drop">' + (b._local === "edited" ? "Undo my changes" : "Remove from this browser") + "</button>" : "") + "</div>";
    $("d-body").dataset.id = b.id;
    if (EMB) { // in SPII's app the catalogue is for researchers: no assessments or provider actions here; Edit a copy starts one
      var acts = $("d-body").querySelector(".actions"); if (acts) acts.remove();
      var as = $("d-assess"); if (as) as.remove();
      $("d-copy").hidden = !EMB.open;
    } else assessments(id, b);
    $("d-visit").hidden = !url(s.webpage); $("d-visit").href = url(s.webpage) || "#";
    if (!EMB) history.replaceState(null, "", "#" + id);
    if (!$("detail").open) $("detail").showModal();
  }

  // ---------- SPII assessments (step 3: the reports of SPII 3B and 1B come back to the catalogue) ----------
  var ASSESS_URL = "https://surf-ori.github.io/spii-3b-toolbox-shared-tools/reports/index.json", assessIdx = null;
  // One row per assessment, the same in every jacket: what it is, its result, one button to open it in SPII's one app.
  // Embedded in that app, the rows also show what was assessed in this browser (EMB.status) and the buttons open the step.
  var T1B = "https://surf-ori.github.io/spii-1b-principles-alignment-tool/", T3B = "https://surf-ori.github.io/spii-3b-toolbox-shared-tools/", HEX = "https://surf-ori.github.io/spii-design-system/assets/hex/";
  function status(b) { var st = EMB && EMB.status ? EMB.status(b.id) : null; return st && typeof st === "object" ? st : { described: false, assessments: [] }; }
  function badges(b) { // the achievements of this service in this browser (the one app): a pictogram per completed step
    var st = status(b), list = (st.described ? [{ deliverable: "2b", label: "Described" }] : []).concat((st.assessments || []).filter(function (a) { return a.complete; }).map(function (a) { return { deliverable: a.deliverable, label: a.title + " complete" }; }));
    if (!list.length) return "";
    var names = list.map(function (x) { return x.label; }).join(", ");
    return '<span class="badges" role="img" aria-label="' + esc("Achievements in this browser: " + names) + '" title="' + esc("Achievements in this browser: " + names) + '">' +
      list.map(function (x) { return '<img src="' + HEX + (/^(1b|2b|3b)$/.test(x.deliverable) ? x.deliverable : "1b") + '.svg" alt="" width="14" height="19">'; }).join("") + "</span>";
  }
  function assessments(id, b) {
    var box = $("d-assess"); if (!box) return;
    var head = '<h3>Assessments <button type="button" class="info-i" data-info="assessment" aria-label="About: the SPII assessments" title="What is this?">i</button></h3>';
    var st = status(b), own = st.assessments || [], c = b.catalogue || {};
    var mineOf = function (step) { return own.filter(function (a) { return a.step === step && a.answered > 0; })[0]; };
    var result = function (a) { return esc(a.title) + ": " + (a.pct == null ? "–" : a.pct + "%") + ", " + a.answered + " of " + a.total + " answered (in this browser)" + (a.complete ? ' <span class="tag done">✓ Complete</span>' : ""); };
    var button = function (step, label, href) {
      if (EMB) return '<button type="button" class="small" data-assess="' + esc(step) + '">' + esc(label) + "</button>";
      return url(href) ? '<a class="button small" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + "</a>" : "";
    };
    var row = function (d, title, tool, body, action) {
      return '<div class="as-row"><img src="' + HEX + d + '.svg" alt="" width="22" height="30"><div class="as-main"><b>' + esc(title) + '</b> <span class="muted small">' + esc(tool) + "</span>" + body + '</div><div class="as-act">' + action + "</div></div>";
    };
    // principles: this browser's, else the published record's (catalogue.principles), else none yet
    var pm = mineOf("principles"), pp = c.principles && typeof c.principles === "object" && typeof c.principles.score === "number" ? c.principles : null;
    var pText = pm ? result(pm) : pp ? esc(pp.title || pp.framework || "Principles") + ": " + Math.round(pp.score) + "% aligned" + (pp.total ? ", " + (Number(pp.answered) || 0) + " of " + (Number(pp.total) || 0) + " answered" : "") + (pp.assessedOn ? ", " + esc(String(pp.assessedOn).slice(0, 10)) : "") : "Not assessed yet.";
    var J1 = J ? J.links(journeyService(b)) : {};
    var html = row("1b", "Principles alignment", "SPII 1B", '<p class="small">' + pText + "</p>", button("principles", pm || pp ? "Open the principles alignment" : "Align to the principles", J1.align || T1B));
    // interoperability: this browser's answers, and the weekly automatic check
    var im = mineOf("interop");
    html += row("3b", "Interoperability", "SPII 3B", (im ? '<p class="small">' + result(im) + "</p>" : "") + '<div class="small" id="as-weekly">' + (b._local && b._local !== "edited" ? '<p class="muted">The weekly automatic check runs once the service is in the catalogue.</p>' : '<p class="muted">Loading the weekly automatic check…</p>') + "</div>",
      button("interop", im ? "Open the interoperability assessment" : "Assess interoperability", T3B + "#check=" + encodeURIComponent(addressFor(b) || "") + "&service=" + encodeURIComponent(slug(b))));
    // more assessments added in this browser (FAIR, GORC, CARE, …)
    own.filter(function (a) { return /^fw:/.test(a.step); }).forEach(function (a) { html += row(a.deliverable === "3b" ? "3b" : "1b", a.title, "added assessment", '<p class="small">' + result(a) + "</p>", button(a.step, "Open this assessment")); });
    box.innerHTML = head + html;
    if (b._local && b._local !== "edited") return;
    assessIndex()
      .then(function (idx) {
        var w = $("as-weekly"); if (!w || $("d-body").dataset.id !== b.id) return;
        var a = idx.services.filter(function (x) { return x.slug === id; })[0];
        if (!a) { w.innerHTML = '<p class="muted">Not checked yet: the weekly automatic check runs for the services of this catalogue.</p>'; return; }
        // the index is another site's file: numbers as numbers, links only http(s)
        var num = function (x) { return Number(x) || 0; }, sc = {}, sm = {};
        Object.keys(a.score || {}).forEach(function (k) { sc[k] = num(a.score[k]); });
        Object.keys(a.summary || {}).forEach(function (k) { sm[k] = num(a.summary[k]); });
        var tot = sc.automatic || 1;
        var bar = '<span class="as-bar" role="img" aria-label="' + esc(sm.valid + " valid, " + sm.invalid + " not valid, " + sm["not-found"] + " not found, " + (sm["not-checked"] || 0) + " not checked, " + sm["not-applicable"] + " not applicable") + '">' +
          ["valid", "invalid", "not-found", "not-checked", "not-applicable"].map(function (k) { return '<span class="as-' + k + '" style="width:' + (100 * (sm[k] || 0) / tot).toFixed(1) + '%"></span>'; }).join("") + "</span>";
        w.innerHTML = "<p>Weekly automatic check of " + esc(String(a.checkedOn || "").slice(0, 10)) + ": " + sc.valid + " of " + sc.checked + " recommendations found and valid (critical: " + sc.criticalValid + " of " + sc.critical + ")" +
          (a.reachable === false ? "; the site refused the checker (HTTP " + esc(a.homeStatus) + "), so part of it could not be checked" : "") + ". " + sc.manual + " more are for a person to answer in the assessment.</p>" + bar +
          (url(a.assessment) ? '<p><a href="' + esc(url(a.assessment)) + '" target="_blank" rel="noopener">The weekly check in detail</a></p>' : "");
      })
      .catch(function () { assessIdx = null; var w = $("as-weekly"); if (w) w.innerHTML = '<p class="muted">The weekly check could not be loaded.</p>'; });
  }

  // ---------- add your tool ----------
  var VOCAB = {
    "service.categories": ["service_classification-", "publishing_discovery research_assessment_monitoring data_management_curation data_processing_analysis compute_services storage_services networking_services science_gateways instrumentation_physical_resources research_support_collaboration training_skills_development infrastructure_operations_services persistent_identifiers other", "category"],
    "service.scientificDomains": ["scientific_domain-", "generic agricultural_sciences engineering_and_technology humanities medical_and_health_sciences natural_sciences social_sciences other", "scientificDomain"],
    "service.targetUsers": ["target_user-", "researchers research_groups research_projects research_communities research_organisations research_managers research_infrastructure_managers research_networks students publishers funders policy_makers innovators businesses providers resource_managers resource_provider_managers eu_node_users other"],
    "service.accessModes": ["access_mode-", "free free_conditionally paid peer_reviewed other"],
    "service.trl": ["trl-", "1 2 3 4 5 6 7 8 9"],
    "service.orderType": ["order_type-", "fully_open_access open_access order_required other"],
    // ISO 639-1, the EU's official languages; the first six are shown, the rest under "More languages"
    "service.languageAvailabilities": ["", "EN NL DE FR ES IT BG CS DA EL ET FI GA HR HU LT LV MT PL PT RO SK SL SV"]
  };
  var LISTS = { "service.tags": 1 };
  var form = $("add-form"), touched = false, editing = "", members = [], catLabels = {}, walk = {}, VOC = {};
  var langName = function (c) { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(c.toLowerCase()); } catch (e) { return c; } };
  var nice = function (v) {
    if (/^[A-Z]{2}$/.test(v)) return langName(v) + " (" + v + ")";
    var t = VOC[v] ? VOC[v].name.replace(/^(\d) - /, "TRL $1 – ") : catLabels[v] || term(v); return t.charAt(0).toUpperCase() + t.slice(1);
  };
  // (i): the explanation of an option comes from the EEN vocabulary (vocabularies/*.json)
  var vocBtn = function (v) { return VOC[v] && VOC[v].description ? ' <button type="button" class="info-i" data-voc="' + esc(v) + '" aria-label="About: ' + esc(VOC[v].name) + '" title="More information">i</button>' : ""; };
  var stageBtn = function (id) { return model && model.byId[id] && model.byId[id].def ? ' <button type="button" class="info-i" data-stage="' + esc(id) + '" aria-label="About: ' + esc(stageLabel(id)) + '" title="More information">i</button>' : ""; };
  function checks(name, values, checked) {
    return values.map(function (v) { return '<label><input type="checkbox" name="' + name + '" value="' + esc(v) + '"' + (checked && checked.indexOf(v) >= 0 ? " checked" : "") + "> " + esc(name === "catalogue.landscape" ? stageLabel(v) : name === "catalogue.practices" ? practices[v].label : nice(v)) + (name === "catalogue.landscape" ? stageBtn(v) : vocBtn(v)) + "</label>"; }).join("");
  }
  function buildForm() {
    Object.keys(VOCAB).forEach(function (path) {
      var values = VOCAB[path][1].split(" ").map(function (v) { return VOCAB[path][0] + v; }), sel = form.querySelector('select[name="' + path + '"]');
      if (sel) sel.insertAdjacentHTML("beforeend", values.map(function (v) { return '<option value="' + esc(v) + '">' + esc(nice(v)) + "</option>"; }).join(""));
      else if (path === "service.languageAvailabilities") form.querySelector('[data-group="' + path + '"]').insertAdjacentHTML("beforeend", '<div class="checks">' + checks(path, values.slice(0, 6)) + '</div><details><summary>More languages</summary><div class="checks">' + checks(path, values.slice(6)) + "</div></details>");
      else form.querySelector('[data-group="' + path + '"]').insertAdjacentHTML("beforeend", '<div class="checks">' + checks(path, values) + "</div>");
    });
    form.querySelectorAll("[data-info]").forEach(function (el) { el.insertAdjacentHTML("beforeend", (INFO[el.dataset.info][2] === "een" ? '<span class="eosc" role="img" aria-label="EOSC field" title="Expected by the EOSC service catalogue (EEN V7.2)"></span>' : "") + ' <button type="button" class="info-i" data-info="' + el.dataset.info + '" aria-label="About: ' + esc(INFO[el.dataset.info][0]) + '" title="More information">i</button>'); });
  }
  // ---------- (i) explanations, as in the SPII 1B principles alignment tool ----------
  // Each text names its source. Quoted text is verbatim from that source; "In this form" notes are written for this page.
  var SRC = {
    een: 'EEN Guidelines V7.2, Appendix B: the field’s description in the service bundle',
    hb: 'EOSC Federation Handbook V2 (30 January 2026), Annex 2 – Definitions',
    tax: '<a href="https://surf-ori.github.io/spii-2a-landscape-researcher-journey/taxonomy/" target="_blank" rel="noopener">SPII 2A research landscape taxonomy</a>',
    own: 'written for this form'
  };
  var q = function (t) { return "“" + t + "”"; };
  var form_ = function (t) { return "<br><br>In this form: " + t; };
  var VOCNAME = { service_classification: "SERVICE_CLASSIFICATION", scientific_domain: "SCIENTIFIC_DOMAIN", target_user: "TARGET_USER", access_mode: "ACCESS_MODE", trl: "TRL", order_type: "ORDER_TYPE" };
  var vocSrc = function (id) { return "EEN vocabulary " + VOCNAME[id.split("-")[0]] + " (Guidelines V7.2)"; };
  var vocList = function (prefix) { return "<dl>" + Object.keys(VOC).filter(function (k) { return k.indexOf(prefix) === 0; }).map(function (k) { return "<dt>" + esc(nice(k)) + "</dt><dd>" + esc(VOC[k].description || "") + "</dd>"; }).join("") + "</dl>"; };
  var INFO = {
    wheel: ["The research lifecycle wheel", "The stages of research, from conceptualising and planning to sharing, preserving and assessment, grouped as before, during and after research (the MaLDReTH research data lifecycle, extended in the SPII 2A research landscape).<br><br>Click a stage to see only the services for it, and the open science practices at that stage under “What do you want to do?”. Click it again, or choose “Anywhere”, to see all services. The buttons above the wheel choose a whole phase. The number on a stage is how many services there are for it. Hover over a stage for its definition.", "tax"],
    service: ["The service", "What the service is and where to find it. Name, description and web page are required by the EOSC EU Node.", "own"],
    filledInBy: ["Filled in by", "Your name, so a maintainer can come back to you. It is published with the service, like “Assessed by” in the SPII principles alignment tool.", "own"],
    filledInOn: ["Date", "The day the description was made: today, unless you change it. Like “Date” in the SPII principles alignment tool.", "own"],
    name: ["Name", q("Full name of the service.") + " Required.", "een"],
    abbreviation: ["Abbreviation", q("Abbreviation of the service’s name.") + " Optional.", "een"],
    tagline: ["Tagline", q("Short tagline summarizing the service.") + " At most 80 characters. Optional." + form_("it is shown on the card."), "een"],
    description: ["Description", q("An abstract with a detailed description of the service.") + " Required.", "een"],
    webpage: ["Web page", q("URL of the service’s webpage.") + " Required.", "een"],
    levels: ["The levels on the wheel", "Principles alignment: the score a provider got in the SPII Principles Alignment Self-Assessment Tool (1B, POSI with the SPII principles), published with the service. Interoperability: the share of the automatic checks of the SPII Interoperability Assessment Tool (3B) that found something valid, from its weekly check. High is 75% or more, medium 50 to 74%, low under 50%. A service without a published alignment, or not checked yet, counts as not assessed. Both are self-assessments and automatic checks: a start for a conversation, not a verdict.", "own"],
    alignment: ["Principles alignment", "The score of the service in the SPII Principles Alignment Self-Assessment Tool (1B): POSI with the SPII principles. Take it from 1B in this browser, or import the joint summary a 1B user exported. Only the score, the number of principles answered and the date go into the record; the answers stay with you. Optional.", "own"],
    machines: ["For machines", "What another tool, a catalogue or an agent needs to find and use your service without a person: its persistent identifier, its machine interfaces, and the files to put on your web server under /.well-known/ (SPII Interoperability Guidelines, Part C: G1 and G2).", "own"],
    pid: ["Persistent identifier (PID)", q("Alternative identifiers of the service.") + " A Handle or DOI that keeps pointing to the service, also when its web address changes; it goes in the EEN record as an alternative identifier. The record behind it follows PIDINST (RDA), read for services. Optional.", "een"],
    requestPid: ["Ask for a PID", "SURF's PID service mints a Handle for the service once it is in the catalogue: a PID is permanent, so it is minted after a maintainer has checked the description, not from this form. The Handle then appears here and on the card.", "own"],
    interfaces: ["Machine interfaces", "Each API of the tool: its address, its OpenAPI description (machine-readable) and its documentation (for people). They go into your API catalogue (/.well-known/api-catalog, SPII G1.1) and into the description (G2.4). Optional, but without at least one, the API catalogue has nothing to list.", "own"],
    mcp: ["MCP server", "The address of the tool's MCP server, if it has one, so that AI agents find the entrance meant for them (SPII G4.2). Optional.", "own"],
    contracts: ["Data contracts", "The addresses of the tool's data contracts (ODCS YAML files), one per exchange it offers (SPII G3). They are listed in the API catalogue (G1.4). Optional.", "own"],
    descUrl: ["Where the description goes", "The address where you will publish the service description (the JSON file below). The API catalogue points to it. Default: eosc-service.json at the root of your tool.", "own"],
    launchUrl: ["Start the tool at", "Where a user starts working with the tool, if that is not the web page, for example a login page. It becomes the “Open” button in the catalogue. Optional; not part of the EEN record.", "own"],
    checkAddress: ["Address to check", "The address of the tool itself, where its machine interfaces are: the SPII Interoperability Assessment Tool (3B) looks up the API catalogue and the other well-known addresses relative to it. Without it, 3B checks the root of “Start the tool at”, or else the web page. Optional; not part of the EEN record.", "own"],
    provider: ["Provider", "The organisation that runs the service. Type to search the members of SURF (universities, universities of applied sciences, mbo, umc’s, research institutes and others, as listed on surf.nl); for a member the record also gets its ROR id (catalogue.providerRor). Another organisation can be typed in. Not part of the EEN service record (there, the provider is the catalogue).", "own"],
    serviceModel: ["Service model", "The EEN guidelines and the SPII taxonomy do not define these; the usual reference is NIST SP 800-145.<dl><dt>SaaS (software as a service)</dt><dd>A ready-to-use application, for example Research Drive or SURFfilesender.</dd><dt>PaaS (platform as a service)</dt><dd>An environment in which you build or run your own work, for example SURF Research Cloud.</dd><dt>IaaS (infrastructure as a service)</dt><dd>Compute, storage or network capacity, for example Snellius.</dd></dl>", "own"],
    image: ["Picture for the card", "The picture at the top of the service’s card. When you fill in from a web page, the page’s own sharing picture (og:image) is taken. Without one, the card shows the service’s initials. Not part of the EEN record.", "own"],
    logo: ["Logo", q("URL of the service’s logo.") + " Optional.", "een"],
    tags: ["Tags", q("Tags associated with the service.") + " Optional." + form_("separate them with commas."), "een"],
    categories: ["EOSC category", q("Categories of the service, i.e., type of service.") + " Required; values from the vocabulary SERVICE_CLASSIFICATION, whose examples are under the (i) at each option." + form_("the stages below are suggested from it."), "een"],
    landscape: ["Research lifecycle stages", "Where in the research lifecycle the service is used: the stages of the MaLDReTH lifecycle plus Assessment. Each stage’s (i) gives its definition. They are suggested from the EOSC category through the taxonomy’s crosswalk; change them if they don’t fit. They place the service on the catalogue’s wheel. Not part of the EEN record.", "tax"],
    practices: ["Open science practices", q("237 open science practices in eight groups along the research workflow, from the collection by Bosman, Yi, Coombs, Konstantinidis, Smal and Kramer (ResearchEquals, version 0.1.0, 2 April 2026, CC0), which extends the Open Science practices of Kramer & Bosman (figshare, 2017).") + " (<a href=\"https://doi.org/10.53962/m4v0-4jt6\" target=\"_blank\" rel=\"noopener\">source</a>)" + form_("tick the practices at the chosen stages that the service helps with. Optional; without them, the catalogue links a practice to every service at its stage."), "tax"],
    who: ["Who and how", "For whom the service is, in which languages, how mature it is and how users get access. All from the EEN vocabularies.", "own"],
    scientificDomains: ["Scientific domains", q("List of scientific domains related to the service.") + " Required; values from the vocabulary SCIENTIFIC_DOMAIN.", "een"],
    targetUsers: ["Target users", q("List of target users for the service.") + " Required; values from the vocabulary TARGET_USER.", "een"],
    languages: ["Languages", q("List of language availabilities of the service (ISO 639-1 Code).") + " Required.", "een"],
    trl: ["Technology readiness", function () { return q("Technology Readiness Level of the service.") + " Required. The levels, from the vocabulary TRL:" + vocList("trl-"); }, "een"],
    orderType: ["Access", function () { return q("Service access modality.") + " Required. The options, from the vocabulary ORDER_TYPE:" + vocList("order_type-"); }, "een"],
    accessModes: ["Access modes", function () { return q("Types of access provided by the service.") + " Optional. The options, from the vocabulary ACCESS_MODE:" + vocList("access_mode-"); }, "een"],
    support: ["Support and policies", "Contact addresses and the service’s policies. Optional, but they help users and the EOSC EU Node.", "own"],
    helpdeskEmail: ["Helpdesk email", q("Email address for the service’s helpdesk.") + form_("use a role address, not a person’s own."), "een"],
    securityContactEmail: ["Security contact email", q("Email address for security contact."), "een"],
    userManual: ["User manual", q("URL of the user manual."), "een"],
    termsOfUse: ["Terms of use", q("URL of the terms of use."), "een"],
    privacyPolicy: ["Privacy policy", q("URL of the privacy policy."), "een"],
    accessPolicy: ["Access policy", q("URL of the access policy."), "een"],
    eoscExchange: ["EOSC Exchange", q("The EOSC Exchange is the set of services, datasets and other research products collectively provided by EOSC Nodes and made accessible through the EOSC Federation.") + form_("only services in the Exchange are shared with the EOSC EU Node through the catalogue API. A maintainer checks this before the service is accepted."), "hb"],
    assessment: ["Assessments", "Each service can be assessed in <a href=\"https://surf-ori.github.io/spii-1b-principles-alignment-tool/\" target=\"_blank\" rel=\"noopener\">SPII's assessment app</a> (also at the addresses of SPII 1B and 3B): its <b>principles alignment</b> (POSI with the complementary SPII principles, SPII 1B) and its <b>interoperability</b> against the <a href=\"https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/\" target=\"_blank\" rel=\"noopener\">SPII Interoperability Guidelines</a> (SPII 3B), and with other frameworks (FAIR, GORC, CARE, …). For interoperability, a weekly automatic check looks at what machines can see from the service's address (“Address to check”, else “Start the tool at”, else the web page); its result fills in those answers when the assessment is opened, and a person answers the rest. A proof of concept: the checks are automatic and can be wrong.", "own"],
  };
  // why each field helps a researcher find (or choose) the service: how this catalogue and the EOSC portals use it
  var WHY = {
    wheel: "Researchers think in what they are doing now, not in types of services. Starting from their stage leads them to the services that fit that moment, and to the open science practices that belong to it.",
    name: "Researchers search by name, and it is the title of the card here and in the EOSC EU Node.",
    tagline: "The card shows it, so researchers can tell in one line whether the service is what they need. The search looks in it too.",
    description: "The search looks in it, and the service’s page shows it. Mention the tasks and data types it handles, in the words researchers use.",
    webpage: "Where researchers read more and decide. Every service in the catalogue needs a page to link to.",
    launchUrl: "Researchers who chose the service can start right away from the “Open” button.",
    checkAddress: "The assessment of how well the service works together with other tools, shown with the service, is then about the tool itself and not about its web page.",
    provider: "Researchers filter on provider, and often prefer a service of their own institution or of SURF. The ROR id lets other catalogues recognise the organisation.",
    serviceModel: "Researchers filter on it: SaaS is ready to use, while PaaS and IaaS need more technical skill or support.",
    image: "A recognisable picture makes the service easier to spot in the list of cards.",
    tags: "The search looks in the tags, so add the words researchers would type, such as “survey” or “GPU”.",
    categories: "The EOSC EU Node and other EOSC portals filter on it, the search here looks in it, and it suggests where the service sits in the research lifecycle.",
    landscape: "The catalogue starts with the question “Where are you in your research?”: researchers click a stage on the wheel and see the services for it.",
    practices: "After choosing a stage, researchers pick what they want to do, such as preregistering a study, sharing data or publishing open access. Those are the open science practices. A service that names the practices it supports appears for exactly those; without them it appears for every practice at its stages, which is less precise. It also shows researchers, and their funders, how the service helps them work openly.",
    scientificDomains: "Researchers look for tools that are used in their own field; the EOSC portals filter on domain.",
    targetUsers: "Tells researchers whether the service is meant for them, or for example for research managers or students.",
    languages: "Researchers can see whether they and their team can use it.",
    trl: "Researchers planning a project of several years want to know whether the service is mature or still experimental.",
    orderType: "Researchers see whether they can start right away or have to order or apply first.",
    accessModes: "Researchers see on what terms they get access, for example free or through a peer-reviewed application.",
    helpdeskEmail: "Researchers know where to go with questions before and while they use it.",
    userManual: "Researchers can check how the service works before they choose it.",
    termsOfUse: "Researchers and their institutions check the terms before they put research data in.",
    privacyPolicy: "Needed before researchers work with personal data in the service.",
    accessPolicy: "Shows researchers who may use the service and how to get access.",
    eoscExchange: "Services in the Exchange can be found by researchers all over Europe, through the EOSC EU Node.",
    filledInOn: "Researchers and maintainers can see how recent the description is."
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".info-i"); if (!b || !mount.contains(b)) return; // only the catalogue's own (a jacket may have others)
    e.preventDefault(); e.stopPropagation();
    var pop = $("cat-info-pop"), title, html, src;
    if (b.dataset.voc) { title = nice(b.dataset.voc); html = esc(VOC[b.dataset.voc].description); src = vocSrc(b.dataset.voc); }
    else if (b.dataset.stage) { var c = model.byId[b.dataset.stage]; title = c.label; html = esc(c.def); src = SRC.tax + " (skos:definition, after MaLDReTH)"; }
    else { var it = INFO[b.dataset.info]; title = it[0]; html = typeof it[1] === "function" ? it[1]() : it[1];
      if (b.closest("#detail")) html = html.replace(/<br><br>In this form:[\s\S]*$/, "").replace(/ (Required|Optional)[^.]*\./g, ""); // in the catalogue: only what it means
      src = SRC[it[2]] + (/form_|In this form/.test(html) && it[2] !== "own" ? "; “In this form”: " + SRC.own : ""); }
    var why = WHY[b.dataset.info];
    pop.innerHTML = "<b>" + esc(title) + "</b><div>" + html + "</div>" + (why ? "<p><strong>Why it helps researchers:</strong> " + esc(why) + "</p>" : "") +
      '<p class="hint">Source: ' + (!why ? src : src.indexOf("“In this form”") >= 0 ? src.replace("“In this form”", "“In this form” and “Why it helps”") : src + "; “Why it helps”: " + SRC.own) + "</p>";
    pop.showPopover();
    var r = b.getBoundingClientRect();
    pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + "px";
    pop.style.left = Math.max(8, Math.min(r.left - 12, innerWidth - pop.offsetWidth - 8)) + "px";
  });
  var checked = function (name) { return Array.from(form.querySelectorAll('input[name="' + name + '"]:checked')).map(function (i) { return i.value; }); };
  var suggested = function () { return Array.from(new Set(checked("service.categories").reduce(function (a, c) { return a.concat(walk[c] || []); }, []))); };
  function renderStages(stages) {
    if (!model) { $("f-stages").hidden = $("f-practices").hidden = true; return; }
    var keep = checked("catalogue.practices"), sug = suggested();
    if (!touched) stages = sug;
    $("a-stages").innerHTML = checks("catalogue.landscape", model.slices.map(function (s) { return s.id; }), stages);
    $("a-stages").querySelectorAll("input").forEach(function (i) { if (sug.indexOf(i.value) >= 0) i.parentNode.insertAdjacentHTML("beforeend", ' <span class="hint">suggested</span>'); });
    $("a-practices").innerHTML = stages.map(function (st) {
      var ids = stagePractices([st]); if (!ids.length) return "";
      var n = ids.filter(function (id) { return keep.indexOf(id) >= 0; }).length;
      return "<details" + (n ? " open" : "") + "><summary>" + esc(stageLabel(st)) + " (" + ids.length + ")</summary><div class=\"checks\">" + checks("catalogue.practices", ids, keep) + "</div></details>";
    }).join("") || '<p class="hint">Choose a stage first.</p>';
  }
  // ---------- for machines: the PID, the interfaces and the files for /.well-known/ (SPII 3A G1, G2, G4.2) ----------
  var SPECS = "https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0", ODCS = "https://github.com/bitol-io/open-data-contract-standard";
  var PID_RE = { handle: /^\d+(\.[A-Za-z0-9]+)*\/\S+$/, doi: /^10\.\d{4,9}\/\S+$/ };
  var otherIds = [], keepIfaces = {};
  function isPid(a) { return a && (a.type === "handle" || a.type === "doi") && PID_RE[a.type].test(String(a.value || "")); }
  function pidHref(a) { return (a.type === "doi" ? "https://doi.org/" : "https://hdl.handle.net/") + encodeURI(a.value); }
  function pidValue() { // as typed, or pasted as a link: https://hdl.handle.net/…, https://doi.org/…, doi:…
    return $("a-pid").value.trim().replace(/^https?:\/\/(hdl\.handle\.net|(dx\.)?doi\.org)\//i, "").replace(/^(hdl|doi):\s*/i, "");
  }
  function pidCheck() {
    var v = pidValue(), t = $("a-pid-type");
    if (PID_RE.doi.test(v)) t.value = "doi"; else if (PID_RE.handle.test(v)) t.value = "handle"; // the kind follows the value (a DOI is also a Handle in form)
    var ok = !v || PID_RE[t.value].test(v);
    $("a-pid-ask").hidden = !minting || !!v; // a service with a PID needs no new one
    $("a-pid").setCustomValidity(ok ? "" : t.value === "doi" ? "A DOI starts with 10. and a slash, e.g. 10.1234/abc" : "A Handle is a prefix, a slash and a suffix, e.g. 21.12345/SVC-MY-TOOL");
    $("a-pid-msg").innerHTML = v && ok ? 'Resolves at <a href="' + esc(pidHref({ type: t.value, value: v })) + '" target="_blank" rel="noopener">' + esc(pidHref({ type: t.value, value: v })) + "</a>" : v ? esc($("a-pid").validationMessage) : "";
    return ok;
  }
  function ifaceRow(a) {
    a = a || {};
    var f = function (k, label, ph, type) { return '<label>' + label + '<input data-k="' + k + '"' + (type ? ' type="' + type + '"' : "") + ' placeholder="' + ph + '" value="' + esc(a[k] || "") + '"></label>'; };
    return '<div class="iface two" data-iface>' + f("href", "API address", "https://your-tool.example.org/api/", "url") + f("serviceDesc", "OpenAPI description", "https://…/openapi.json", "url") +
      f("serviceDoc", "Documentation", "https://…/docs", "url") + f("title", "Name", "e.g. Search API") + '<p><button type="button" class="ghost small" data-iface-drop>Remove</button></p></div>';
  }
  function readIfaces() {
    return Array.from($("a-ifaces").querySelectorAll("[data-iface]")).map(function (r) {
      var o = {}; r.querySelectorAll("[data-k]").forEach(function (i) { var v = i.value.trim(); if (v && (i.dataset.k === "title" || url(v))) o[i.dataset.k] = v; }); return o;
    }).filter(function (o) { return o.href; });
  }
  function rootOf(b) { var c = b.catalogue || {}, u = url(c.checkAddress) || url(c.launchUrl) || url((b.service || {}).webpage); try { return u ? new URL(u).origin : ""; } catch (e) { return ""; } }
  // the files a provider puts on the server of the tool: the API catalogue (RFC 9727), the description it points to, security.txt
  function wellKnown(b) {
    var ifc = b.catalogue.interfaces || {}, root = rootOf(b);
    try { if (url(ifc.apiCatalog)) root = new URL(ifc.apiCatalog).origin; } catch (e) {} // an API catalogue elsewhere stays where it is
    if (!root) return null;
    var s = b.service, cat = root + "/.well-known/api-catalog", desc = url(ifc.description) || root + "/eosc-service.json";
    var top = { anchor: cat }, items = (ifc.apis || []).map(function (a) { return { href: a.href, title: a.title }; });
    if (url(ifc.mcp)) items.push({ href: ifc.mcp, title: "MCP server" });
    if (items.length) top.item = items;
    top.describedby = [{ href: desc, type: "application/json", profile: SPECS, title: "Service description (EOSC service bundle)" }]
      .concat((ifc.contracts || []).filter(url).map(function (u) { return { href: u, type: "application/yaml", profile: ODCS, title: "Data contract (ODCS)" }; }));
    if (url(s.webpage)) top["service-doc"] = [{ href: s.webpage, type: "text/html", title: s.name }];
    var linkset = [top].concat((ifc.apis || []).filter(function (a) { return a.serviceDesc || a.serviceDoc; }).map(function (a) {
      var e = { anchor: a.href };
      if (a.serviceDesc) e["service-desc"] = [{ href: a.serviceDesc, type: "application/vnd.oai.openapi+json" }];
      if (a.serviceDoc) e["service-doc"] = [{ href: a.serviceDoc, type: "text/html" }];
      return e;
    }));
    var bundle = JSON.parse(JSON.stringify(b));
    bundle.catalogue.interfaces = Object.assign({}, ifc, { apiCatalog: cat, description: desc });
    var files = [{ name: "api-catalog", where: cat, type: "application/linkset+json", text: JSON.stringify({ linkset: linkset }, null, 2) + "\n" },
      { name: desc.split("/").pop().split(/[?#]/)[0] || "eosc-service.json", where: desc, type: "application/json", text: JSON.stringify(bundle, null, 2) + "\n" }];
    files[0].g = "G1.1"; files[1].g = "G1.2, G2.1";
    files.push(contract(b, root, ifc));
    var mail = String(s.securityContactEmail || "").replace(/[\r\n\s]/g, "");
    if (mail) files.push({ name: "security.txt", where: root + "/.well-known/security.txt", type: "text/plain",
      text: "Contact: mailto:" + mail + "\nExpires: " + new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 19) + "Z\nPreferred-Languages: en\nCanonical: " + root + "/.well-known/security.txt\n" });
    return { root: root, files: files, apis: linkset.length - 1, head: '<link rel="describedby" href="' + desc + '" type="application/json" profile="' + SPECS + '">\n<link rel="api-catalog" href="/.well-known/api-catalog">' };
  }
  // A first data contract (ODCS v3.2.0, guidelines G3.1 and G3.2) for the metadata of the research objects in the service,
  // after the example in the guidelines. A property is required where the records have it, as the interoperability
  // step's Part B questions say (EMB.fair, in SPII's one app); with nothing answered yet, the guidelines' minimum.
  var GUIDE = "https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/";
  function yq(v) { return JSON.stringify(String(v)); } // a double-quoted YAML scalar: JSON strings are valid YAML
  function contract(b, root, ifc) {
    // A first data contract, section by section as in ODCS v3.2.0 and SPII 3A G3.2: each section reuses what the
    // Describe step and the interoperability answers (EMB.fair, Part B) already say; what is not known yet is a comment.
    var s = b.service, c = b.catalogue || {}, name = String(s.name || "").trim() || "the service", fair = {};
    try { fair = (EMB && EMB.fair && EMB.fair()) || {}; } catch (e) { fair = {}; }
    var has = function (g, pre) { var x = fair[g]; return Array.isArray(x) ? x.some(function (y) { return String(y).indexOf(pre) === 0; }) : null; };
    var one = function (v) { return String(v || "").replace(/[\r\n]+/g, " ").trim(); };
    var where = (ifc.contracts || []).filter(url)[0] || root + "/contracts/metadata.odcs.yaml";
    var L = ["# A first data contract for the metadata of the research objects in " + one(name) + ",",
      "# made by the SPII service description form, section by section as in ODCS v3.2.0 (" + GUIDE + "#g3-open-data-contracts).",
      "# Complete it before you publish it: the lines with # say what is still yours to fill in.",
      "", "# Fundamentals",
      "apiVersion: v3.2.0", "kind: DataContract", "id: " + yq(where.replace(/\.odcs\.ya?ml$|\.ya?ml$/i, "")),
      "name: " + yq("Metadata of the research objects in " + name), "version: 0.1.0", "status: draft",
      "dataProduct: " + yq("Research object metadata of " + name)];
    // Terms of use (Part B IR2, IR3; the terms of use, access policy and privacy policy of the description)
    var lic = has("IR2", "the-licence"), odrl = has("IR3", "machine-readable");
    L.push("", "# Terms of use (IR2, IR3)", "description:",
      "  purpose: " + yq("The metadata of the research objects in " + name + ", for catalogues and for the next tool in the researcher's journey."),
      "  usage: " + yq((lic === false ? "" : "Each record states the access status and the licence of its object. ") + "Metadata licence: to fill in (for example CC0 1.0)."),
      "  limitations: " + yq(odrl ? "Restricted objects link an ODRL policy with the conditions for access." : "Restricted objects state their conditions for access (IR3)."));
    var terms = [["termsOfUse", "Terms of use"], ["accessPolicy", "Access policy"], ["privacyPolicy", "Privacy policy"]].filter(function (t) { return url(s[t[0]]); });
    if (terms.length) { L.push("  authoritativeDefinitions:"); terms.forEach(function (t) { L.push("    - type: businessDefinition", "      url: " + yq(s[t[0]]), "      description: " + yq(t[1])); }); }
    // Schema: the community metadata schema (F3), with the FAIR fields (F1, F2, IR1, IR2, IR4) and their allowed values
    var json = has("F3", "json-ld");
    L.push("", "# Schema (F3): the community metadata schema, with the FAIR fields and their allowed values (G3.3)",
      "schema:", "  - name: record", "    logicalType: object", "    physicalType: " + yq(json === false ? "metadata record" : "JSON-LD record"),
      "    description: " + yq("One research object in " + name + ", with its FAIR metadata (SPII guidelines, Part B)."),
      "    # authoritativeDefinitions: link the schema you use (DCAT, CodeMeta, the OpenAIRE profile, DataCite, RO-Crate)",
      "    properties:");
    var COAR_AR = [["http://purl.org/coar/access_right/c_abf2", "open access"], ["http://purl.org/coar/access_right/c_f1cf", "embargoed access"], ["http://purl.org/coar/access_right/c_16ec", "restricted access"], ["http://purl.org/coar/access_right/c_14cb", "metadata only access"]];
    // [name, logical type, description, guideline, choice id prefixes (null: never required), taxonomy, extra lines]
    [["identifier", "string", "F1: the persistent identifier of the object (a DOI, Handle or SWHID), as a resolvable IRI", "F1", ["publications-and-datasets", "software"]],
      ["type", "string", "F2, IR1: the resource type, a COAR Resource Types IRI", "F2", ["resource-type"], "https://vocabularies.coar-repositories.org/resource_types/"],
      ["title", "string", "F2: the name or title", "F2", ["name-or-title"]],
      ["creator", "array", "F1, F2: the creators, each with an ORCID IRI", "F2", ["creator"], null,
        ["        items:", "          logicalType: string", "          logicalTypeOptions:", "            pattern: " + yq("^https://orcid\\.org/\\d{4}-\\d{4}-\\d{4}-\\d{3}[\\dX]$")]],
      ["created", "date", "F2: the creation date", "F2", ["creation-date"]],
      ["available", "date", "F2: the date of open availability", "F2", ["date-of-open-availability"]],
      ["version", "string", "F2, IR4: the version", "F2", ["version"]],
      ["publisher", "string", "F2: the publisher, if applicable", "F2", null],
      ["accessRights", "string", "IR2: the access status, a COAR Access Rights IRI", "IR2", ["the-access-status"], "https://vocabularies.coar-repositories.org/access_rights/",
        ["        enum:"].concat([].concat.apply([], COAR_AR.map(function (v) { return ["          - value: " + v[0], "            label: " + v[1]]; })))],
      ["license", "string", "IR2: the licence, an SPDX or Creative Commons IRI", "IR2", ["the-licence"]],
      ["isNewVersionOf", "string", "IR4: the PID of the previous version", "IR4", null]].forEach(function (r) {
      var h = r[4] ? r[4].map(function (pre) { return has(r[3], pre); }) : [false], known = h.some(function (x) { return x !== null; });
      var req = r[4] ? (known ? h.some(function (x) { return x === true; }) : true) : false;
      L.push("      - name: " + r[0], "        logicalType: " + r[1], "        required: " + req,
        "        description: " + yq(r[2] + (r[4] && known && !req ? " (not yet in your records, so not required here: see " + r[3] + ")" : "")));
      if (r[6]) L.push.apply(L, r[6]); else if (r[1] === "array") L.push("        items:", "          logicalType: string");
      if (r[5]) L.push("        authoritativeDefinitions:", "          - type: taxonomy", "            url: " + yq(r[5]));
    });
    // Data quality (recommended): rules a machine runs on every delivery
    L.push("", "# Data quality (recommended): rules a machine runs on every delivery (G3.3)",
      "    quality:", "      - id: every_record_has_a_title", "        metric: nullValues", "        mustBe: 0", "        description: " + yq("F2: every record has a title."));
    // Team and support (the provider, the helpdesk and the security contact of the description)
    var help = String(s.helpdeskEmail || "").replace(/[\r\n\s]/g, ""), sec = String(s.securityContactEmail || "").replace(/[\r\n\s]/g, "");
    L.push("", "# Team", "team:", "  name: " + yq(one(c.provider) || name), "  members:",
      "    - username: " + yq(help || "owner"), "      role: owner", "    # add the data steward of these records, with role: data steward");
    L.push("", "# Support & communication channels");
    if (help || sec || url(s.userManual)) {
      L.push("support:");
      if (help) L.push("  - channel: helpdesk", "    tool: email", "    url: " + yq("mailto:" + help), "    scope: issues");
      if (sec) L.push("  - channel: security", "    tool: email", "    url: " + yq("mailto:" + sec), "    scope: issues");
      if (url(s.userManual)) L.push("  - channel: documentation", "    tool: other", "    url: " + yq(s.userManual), "    scope: interactive");
    } else L.push("# support: the helpdesk e-mail of your description goes here");
    // SLA (recommended): left to the provider, with the principles they come from
    L.push("", "# Service-level agreement (recommended), for example:",
      "# slaProperties:", "#   - property: frequency      # how often new records come", "#     value: 1", "#     unit: d",
      "#   - property: retention      # the principle Available and preserved", "#     value: 10", "#     unit: y");
    // Servers: the endpoint and the protocol, one per route (A1)
    var apis = (ifc.apis || []).filter(function (a) { return url(a.href); });
    L.push("", "# Infrastructure & servers (A1): the endpoint and the protocol, one server per route", "servers:");
    (apis.length ? apis : [{ href: root, title: "production" }]).forEach(function (a, i) {
      L.push("  - server: " + yq(String(a.title || "").trim() || "api-" + (i + 1)), "    type: api", "    environment: production", "    location: " + yq(a.href));
    });
    if (url(ifc.mcp)) L.push("  - server: mcp", "    type: api", "    environment: production", "    location: " + yq(ifc.mcp), "    description: " + yq("MCP server for AI agents (G4)."));
    [["oai-pmh", "OAI-PMH", "oai-pmh"], ["a-sparql", "SPARQL", "sparql"], ["coar-notify", "COAR Notify (G3.4)", "ldn"], ["a-bulk", "a bulk download (Parquet)", "https"]].forEach(function (r) {
      if (has("A1", r[0])) L.push("  # " + r[1] + " (your answer at A1): add it, for example", "  # - server: " + r[2], "  #   type: custom", "  #   location: https://...", "  #   customProperties:", "  #     - property: protocol", "  #       value: " + r[2]);
    });
    // AI context (recommended; G4, G4.5)
    L.push("", "# AI context (recommended): how AI agents may use these records (G4, G4.5)", "context:",
      "  instructions: " + yq("Cite a research object by its persistent identifier, and check its access status and licence before you offer or reuse it."),
      "  constraints:", "    - id: respect-access-status", "      constraint: " + yq("Do not use the files of restricted or embargoed objects without permission."));
    // Custom properties: the SPII terms
    var stages = (Array.isArray(c.landscape) ? c.landscape : []).filter(function (x) { return /^[a-z-]{2,30}$/.test(String(x)); });
    L.push("", "# Custom properties: the SPII terms", "customProperties:",
      "  - property: spiiResearchObjectType", "    value: " + yq("to fill in (publication, dataset, software, ...)"),
      "  - property: spiiInteractionType", "    value: metadata exchange",
      "  - property: spiiResearchActivities", "    value: " + (stages.length ? "[" + stages.join(", ") + "]" : "[]"));
    return { name: where.split("/").pop().split(/[?#]/)[0] || "metadata.odcs.yaml", where: where, type: "application/yaml", g: "G3.1, G3.2", text: L.join("\n") + "\n" };
  }
  function renderWellKnown(b) {
    var w = wellKnown(b), box = $("a-wellknown"); wkFiles = w ? w.files : [];
    $("a-descurl").placeholder = w ? w.root + "/eosc-service.json" : "https://your-tool.example.org/eosc-service.json";
    if (!w) { box.innerHTML = '<p class="hint">Fill in the web page (or the address to check) first: the files are made for the server of your tool.</p>'; return; }
    var checks = addressFor(b), notes = [];
    if (!w.apis) notes.push("Add at least one interface with its OpenAPI description or documentation: otherwise the API catalogue lists no interface, and the SPII check (3B) marks G1.1 as not valid.");
    if (checks.replace(/\/+$/, "") !== w.root) notes.push('The SPII check (3B) looks for these files at ' + esc(checks) + '. <button type="button" class="ghost small" data-use-root>Check ' + esc(w.root) + "/ instead</button>");
    box.innerHTML = '<p class="label">Files for your web server</p><p class="hint">Put each file at the address shown, on the server of ' + esc(w.root) + '. Serve the API catalogue with the content type <code>application/linkset+json</code>, and all of them with <code>Access-Control-Allow-Origin: *</code> so that tools in a browser can read them (G1.8).</p>' +
      notes.map(function (n) { return '<p class="note">' + n + "</p>"; }).join("") +
      w.files.map(function (f, i) { return '<div class="wk-file"><div><b>' + esc(f.name) + '</b>' + (f.g ? ' <span class="g">(' + esc(f.g) + ')</span>' : "") + ' → <code>' + esc(f.where) + '</code></div><button type="button" class="outline small" data-wk="' + i + '">Download</button><details><summary>Show</summary><pre>' + esc(f.text) + "</pre></details></div>"; }).join("") +
      '<div class="wk-file"><div><b>On your home page</b>, in <code>&lt;head&gt;</code></div><details><summary>Show</summary><pre>' + esc(w.head) + "</pre></details></div>" +
      '<details><summary>Server settings (Apache, nginx)</summary><pre>' + esc('# Apache (.htaccess or the site configuration)\n<Files "api-catalog">\n  ForceType application/linkset+json\n</Files>\n<IfModule mod_headers.c>\n  <FilesMatch "^(api-catalog|security\\.txt|eosc-service\\.json)$">\n    Header set Access-Control-Allow-Origin "*"\n  </FilesMatch>\n</IfModule>\n\n# nginx\nlocation = /.well-known/api-catalog {\n  default_type application/linkset+json;\n  add_header Access-Control-Allow-Origin *;\n}\nlocation ~ ^/(\\.well-known/security\\.txt|eosc-service\\.json)$ {\n  add_header Access-Control-Allow-Origin *;\n}') + "</pre></details>";
  }
  var wkFiles = [];
  // the principles alignment of the service: from 1B's part of the joint summary (this browser) or an imported summary
  var principlesVal = null;
  function cleanAlign(f, on) { // only what goes into the record: the score, what was answered, the framework, the date
    if (!f || typeof f !== "object" || typeof f.score !== "number" || !isFinite(f.score) || f.score < 0 || f.score > 100) return null;
    var o = { framework: /^[a-z0-9][a-z0-9-]{0,40}$/.test(String(f.id || f.framework || "")) ? String(f.id || f.framework) : "posi", title: String(f.title || "").slice(0, 120), score: Math.round(f.score * 10) / 10 };
    var a = parseInt(f.answered, 10), t = parseInt(f.total, 10); if (t > 0 && a >= 0 && a <= t) { o.answered = a; o.total = t; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(on || f.assessedOn || ""))) o.assessedOn = String(on || f.assessedOn);
    return o;
  }
  function alignFrom(part) { // POSI (with the SPII principles) first, else the first principles framework with a score
    var fws = part && Array.isArray(part.frameworks) ? part.frameworks.filter(function (f) { return f && !/^spii-interop/.test(String(f.id)); }) : [];
    var f = fws.filter(function (x) { return x.id === "posi"; })[0] || fws.filter(function (x) { return typeof x.score === "number"; })[0];
    return cleanAlign(f, part && part.report && part.report.assessedOn);
  }
  function showAlign() {
    var p = principlesVal;
    $("a-pr-now").textContent = p ? "In the record: " + (p.title || p.framework) + ", " + Math.round(p.score) + "%" + (p.total ? " (" + p.answered + " of " + p.total + " principles answered)" : "") + (p.assessedOn ? ", " + p.assessedOn : "") + ". On the wheel: " + levelLabel(band(p.score)).toLowerCase() + "." : "No principles alignment in the record yet.";
    $("a-pr-drop").hidden = !p;
  }
  function toBundle() {
    var b = { service: {}, catalogue: {} };
    Array.from(form.elements).forEach(function (el) {
      var p = el.name, part = p.split("."), t = b[part[0]], k = part[1], wrap = VOCAB[p] && VOCAB[p][2];
      if (!t) return;
      if (el.type === "checkbox") {
        if (el.value === "on") t[k] = el.checked;
        else if (el.checked) (t[k] = t[k] || []).push(wrap ? (function (o) { o[wrap] = el.value; return o; })({}) : el.value);
        return;
      }
      var v = el.value.trim(); if (v) t[k] = LISTS[p] ? v.split(/\s*[,;]\s*/).filter(Boolean) : v;
    });
    if (!b.catalogue.requestPid) delete b.catalogue.requestPid;
    if (principlesVal) b.catalogue.principles = principlesVal; else delete b.catalogue.principles;
    var pv = pidValue(), ids = otherIds.filter(function (x) { return !(pv && x && x.value === pv); });
    if (pv) ids = ids.concat([{ type: $("a-pid-type").value, value: pv }]);
    if (ids.length) b.service.alternativeIdentifiers = ids;
    if (pv) delete b.catalogue.requestPid; // it has one
    var apis = readIfaces(), mcp = url($("a-mcp").value.trim()), contracts = $("a-contracts").value.split(/[\s,;]+/).filter(url), d = url($("a-descurl").value.trim());
    var ifc = Object.assign({}, keepIfaces);
    [["apis", apis.length ? apis : null], ["mcp", mcp], ["contracts", contracts.length ? contracts : null], ["description", d]].forEach(function (x) { if (x[1]) ifc[x[0]] = x[1]; else delete ifc[x[0]]; });
    if ((apis.length || mcp || contracts.length) && !ifc.apiCatalog && rootOf(b)) ifc.apiCatalog = rootOf(b) + "/.well-known/api-catalog";
    if (Object.keys(ifc).length) b.catalogue.interfaces = ifc;
    var m = members.filter(function (x) { return x.name === b.catalogue.provider; })[0];
    if (m && m.ror) b.catalogue.providerRor = m.ror;
    var st = b.catalogue.landscape || [];
    if (!touched || st.slice().sort().join() === suggested().sort().join()) delete b.catalogue.landscape; // the crosswalk gives these already
    var id = editing || "surf-node:servicebundle:" + (b.service.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    b.service = Object.assign({ id: id }, b.service);
    return { id: id, service: b.service, catalogue: b.catalogue };
  }
  function fill(b) {
    if ($("a-next")) $("a-next").hidden = true; // the next steps belong to a saved description
    var start = [$("a-pick").value, $("a-url").value];
    form.reset(); $("a-pick").value = start[0]; $("a-url").value = start[1]; b = b || {}; var s = b.service || {}, c = b.catalogue || {};
    editing = services.some(function (x) { return x.id === b.id; }) ? b.id : ""; // an existing service keeps its id, also when renamed
    Array.from(form.elements).forEach(function (el) {
      var part = el.name.split("."), src = part[0] === "service" ? s : part[0] === "catalogue" ? c : null; if (!src) return;
      var v = src[part[1]], wrap = VOCAB[el.name] && VOCAB[el.name][2];
      if (el.type === "checkbox") el.checked = el.value === "on" ? !!v : (v || []).some(function (x) { return String(wrap ? x[wrap] : x).toUpperCase() === el.value.toUpperCase(); });
      else if (v != null) el.value = Array.isArray(v) ? v.join(", ") : v;
    });
    principlesVal = cleanAlign(c.principles && { id: c.principles.framework, title: c.principles.title, score: c.principles.score, answered: c.principles.answered, total: c.principles.total, assessedOn: c.principles.assessedOn });
    showAlign();
    var pids = (s.alternativeIdentifiers || []).filter(isPid), mine1 = pids[pids.length - 1];
    otherIds = (s.alternativeIdentifiers || []).filter(function (a) { return a !== mine1; });
    $("a-pid-type").value = mine1 ? mine1.type : "handle"; $("a-pid").value = mine1 ? mine1.value : "";
    var ifc = c.interfaces && typeof c.interfaces === "object" ? c.interfaces : {};
    keepIfaces = JSON.parse(JSON.stringify(ifc));
    $("a-ifaces").innerHTML = (Array.isArray(ifc.apis) && ifc.apis.length ? ifc.apis : [{}]).map(ifaceRow).join("");
    $("a-mcp").value = url(ifc.mcp) || ""; $("a-contracts").value = (Array.isArray(ifc.contracts) ? ifc.contracts.filter(url) : []).join(", "); $("a-descurl").value = url(ifc.description) || "";
    pidCheck();
    if (!c.filledInOn) $("a-date").value = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    touched = !!c.landscape;
    renderStages(c.landscape || []);
    (c.practices || []).forEach(function (p) { var i = form.querySelector('input[name="catalogue.practices"][value="' + CSS.escape(String(p)) + '"]'); if (i) i.checked = true; });
    renderStages(checked("catalogue.landscape"));
    update();
  }
  // the required fields and groups that are still empty, highlighted once a page was read or a send failed
  function todo() {
    var missing = [];
    form.querySelectorAll("[data-field]").forEach(function (f) {
      var c = f.querySelector("[required]"), empty = !!c && !c.value.trim();
      f.toggleAttribute("data-todo", empty); if (empty) missing.push(f.querySelector("label").firstChild.textContent.trim());
    });
    form.querySelectorAll("[data-required]").forEach(function (g) {
      var empty = !g.querySelector("input:checked");
      g.toggleAttribute("data-todo", empty); if (empty) missing.push(g.dataset.name);
    });
    $("a-todo").textContent = !form.dataset.check ? "" : missing.length ? "Still to fill in (highlighted): " + missing.join(", ") + "." : "All required fields are filled in. Check them, then send.";
    var total = form.querySelectorAll("[data-field] [required]").length + form.querySelectorAll("[data-required]").length;
    return { done: total - missing.length, total: total, missing: missing };
  }
  function update() {
    var b = toBundle(), was = services.filter(function (x) { return x.id === editing; })[0], req = todo();
    $("a-editing").hidden = !was;
    if (was) $("a-editing").textContent = "You are changing " + was.service.name + (was._local ? " (" + LOCAL[was._local].toLowerCase() + ")" : " from the catalogue") + ". Save keeps your changes in this browser; send them as a GitHub issue to propose them. Clear the form to start a new service.";
    $("json-out").textContent = JSON.stringify(b, null, 2);
    renderWellKnown(b);
    try { localStorage.setItem(DRAFT, JSON.stringify(b)); } catch (e) { /* private mode */ }
    if (EMB && EMB.changed) EMB.changed({ name: b.service.name, description: b.service.description, webpage: b.service.webpage, filledInBy: b.catalogue.filledInBy, filledInOn: b.catalogue.filledInOn, required: req });
    return b;
  }
  function valid() {
    form.querySelectorAll("[data-required]").forEach(function (g) {
      var first = g.querySelector("input"); first.setCustomValidity(g.querySelector("input:checked") ? "" : "Choose at least one.");
    });
    var bad = form.querySelector(":invalid");
    if (bad) { var d = bad.closest("details"); if (d) d.open = true; bad.reportValidity(); }
    return !bad;
  }
  var say = function (t) { $("a-msg").textContent = t; };
  function download() {
    var b = update(), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: "application/json" }));
    a.download = (slug(b) || "service") + ".json"; a.click(); URL.revokeObjectURL(a.href);
  }

  $("a-pr-take").addEventListener("click", function () {
    var id = toBundle().id, part = null;
    try { part = ((JSON.parse(localStorage.getItem("spii-dossier.parts.v1")) || {})[id] || {}).principles; } catch (e) {}
    var got = alignFrom(part);
    if (!got) { say("No principles alignment for this service in this browser. Assess it in SPII 1B first (it keeps its result here), or import a joint summary."); return; }
    principlesVal = got; showAlign(); update(); say("The principles alignment from 1B is in the record.");
  });
  $("a-pr-import").addEventListener("click", function () { $("a-pr-file").click(); });
  $("a-pr-file").addEventListener("change", function () {
    var f = this.files[0]; this.value = ""; if (!f) return;
    f.text().then(JSON.parse).then(function (d) {
      var list = [].concat(d || []), id = toBundle().id;
      var one = list.filter(function (x) { return x && x.service && x.service.id === id; })[0] || list[0];
      var got = one && one.format === "spii-dossier/1" ? alignFrom(one.principles) : null;
      if (!got) throw new Error("no alignment");
      principlesVal = got; showAlign(); update(); say("The principles alignment from " + f.name + " is in the record.");
    }).catch(function () { say(f.name + " holds no principles alignment: export the joint summary as JSON from SPII 1B, 2B or 3B."); });
  });
  $("a-pr-drop").addEventListener("click", function () { principlesVal = null; showAlign(); update(); });
  $("a-iface-add").addEventListener("click", function () { $("a-ifaces").insertAdjacentHTML("beforeend", ifaceRow()); update(); });
  $("a-pid-type").addEventListener("change", function () { pidCheck(); update(); });
  form.addEventListener("click", function (e) {
    var dr = e.target.closest("[data-iface-drop]"); if (dr) { dr.closest("[data-iface]").remove(); update(); return; }
    var w = e.target.closest("[data-wk]"); if (w) { var f = wkFiles[+w.dataset.wk]; if (!f) return; var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([f.text], { type: f.type })); a.download = f.name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); return; }
    if (e.target.closest("[data-use-root]")) { var r = rootOf(toBundle()); if (r) { $("a-check").value = r + "/"; update(); } }
  });
  form.addEventListener("input", function (e) {
    if (EMB && EMB.named && e.target.id === "a-name") EMB.named(e.target.value);
    if (e.target.id === "a-pid") pidCheck();
    if (e.target.name === "catalogue.landscape") { touched = true; renderStages(checked("catalogue.landscape")); }
    else if (e.target.name === "service.categories") renderStages(checked("catalogue.landscape"));
    if (e.target.type === "checkbox") e.target.setCustomValidity("");
    update();
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault(); form.dataset.check = "1"; todo(); if (!valid()) return;
    var b = update(), json = JSON.stringify(b, null, 2), base = REPO + "/issues/new?template=add-service.yml&title=" + encodeURIComponent((fromApi.some(function (x) { return x.id === b.id; }) ? "Update" : "Add") + " service: " + b.service.name);
    var link = base + "&service=" + encodeURIComponent(json);
    if (link.length > 7500) { // too long for a link: the JSON goes on the clipboard and as a file
      link = base; download();
      if (navigator.clipboard) navigator.clipboard.writeText(json).catch(function () {});
      say("The record is long, so it is not in the link. It is on your clipboard and downloaded: paste it under 'Service (JSON)' in the issue.");
    } else say("The issue opens in a new tab. Check it and press Create.");
    window.open(link, "_blank", "noopener");
  });
  // read a page: through the API, or in develop mode from the stored copy of SURF's own pages (surf-services.json)
  var surfPages = {};
  function readPage(u) {
    if (!/^https?:\/\//.test(u)) { say(""); $("a-todo").textContent = "Give an address that starts with http:// or https://."; return; }
    $("a-todo").textContent = "Reading " + u + " …";
    // another page than that of the service being changed starts a new service: only the classification carries over,
    // never its id, PID, principles alignment, interfaces or addresses (else one service would get another's identity)
    var was = editing && services.filter(function (x) { return x.id === editing; })[0], other = !!(was && url(was.service.webpage) !== u);
    var fresh = function (b) {
      if (!other) return b;
      var keep = function (o, ks) { var r = {}; ks.split(" ").forEach(function (k) { if (o[k] != null) r[k] = o[k]; }); return r; };
      return { service: keep(b.service, "categories scientificDomains targetUsers trl orderType languageAvailabilities accessModes"),
               catalogue: keep(b.catalogue, "landscape practices serviceModel filledInBy filledInOn") };
    };
    var apply = function (d, how) {
      // a new page replaces what the previous page said; the classification stays
      var b = fresh(toBundle()), s = d.service || {}, page = "name abbreviation tagline description webpage logo tags helpdeskEmail securityContactEmail userManual termsOfUse privacyPolicy accessPolicy".split(" ");
      page.forEach(function (k) { delete b.service[k]; });
      Object.keys(s).forEach(function (k) { b.service[k] = s[k]; });
      var c = d.catalogue || {};
      if (c.provider) b.catalogue.provider = c.provider;
      if (c.image) b.catalogue.image = c.image; else delete b.catalogue.image;
      fill(b); form.dataset.check = "1"; todo();
      $("a-todo").textContent = (other ? "A new service (" + was.service.name + " stays as it was). " : "") + (Object.keys(s).length + (c.image ? 1 : 0)) + " fields filled in " + how + ". " + $("a-todo").textContent;
    };
    get(API + "/scrape?url=" + encodeURIComponent(u), 20000).then(function (d) { apply(d, "from the page"); }).catch(function (e) {
      if (e.detail) { $("a-todo").textContent = e.detail; return; }
      if (surfPages[u]) apply(surfPages[u], "from the stored copy of SURF's page (develop mode: the API is not online yet)");
      else { var b = fresh(toBundle()); b.service.webpage = u; fill(b); form.dataset.check = "1"; todo(); $("a-todo").textContent = "Develop mode: the API that reads pages is not online yet, so only the SURF services in the list can be filled in. " + $("a-todo").textContent; }
    });
  }
  $("a-pick").addEventListener("change", function () { if (this.value) { $("a-url").value = this.value; readPage(this.value); } });
  $("a-scrape").addEventListener("click", function () { readPage($("a-url").value.trim()); });
  $("a-url").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); readPage(this.value.trim()); } });
  // the members of SURF by sector, with their ROR id (tools/surf_members.py)
  get(BASE + "surf-members.json").then(function (list) {
    members = list;
    $("a-members").innerHTML = list.map(function (m) { return '<option value="' + esc(m.name) + '">' + esc(m.sector) + "</option>"; }).join("");
  }).catch(function () {});
  get(BASE + "surf-services.json").then(function (tree) {
    $("a-pick").insertAdjacentHTML("beforeend", tree.map(function (g) {
      return '<optgroup label="' + esc(g.group) + '">' + g.items.map(function (i) { surfPages[i.url] = i.prefill; return '<option value="' + esc(i.url) + '">' + esc(i.name) + "</option>"; }).join("") + "</optgroup>";
    }).join(""));
  }).catch(function () { $("a-pick").closest("div").hidden = true; });
  $("a-download").addEventListener("click", download);
  $("a-save").addEventListener("click", function () {
    var name = $("a-name"); if (!name.value.trim()) { name.reportValidity(); return; }
    var b = update(); keepMine(mine().filter(function (x) { return x.id !== b.id; }).concat([b])); merge(); render(); fill(b);
    var shown = services.filter(function (x) { return x.id === b.id; })[0] || b; // with its stages (from the categories when not chosen)
    journey(shown); // in the SPII jacket: this is the infrastructure being assessed
    var t = "It is in the catalogue for you only (" + LOCAL[services.filter(function (x) { return x.id === b.id; })[0]._local].toLowerCase() + "). Send it as a GitHub issue to share it.";
    say("Saved in this browser. " + t); if (window.ot && ot.toast) ot.toast(t, "Saved in this browser", { variant: "success" });
    nextSteps(shown);
    if (EMB && EMB.saved) EMB.saved(JSON.parse(JSON.stringify(shown)));
  });
  // in the SPII jacket, after saving: the next steps of the providers' route, for this infrastructure
  function nextSteps(b) {
    var box = $("a-next"); if (!box) return;
    if (EMB) { // in the one app: the next steps are tabs of the same infrastructure
      box.hidden = false;
      box.innerHTML = '<p><b>Next, for ' + esc(b.service.name) + ':</b> the other two steps. Your description stays here.</p><div class="next-row">' +
        '<button type="button" data-next="principles">2. Align it to the principles →</button><button type="button" data-next="interop">3. Assess its interoperability →</button></div>';
      return;
    }
    var to = J ? J.links(journeyService(b)) : {}, done = (J && J.get() && J.get().done) || {};
    box.hidden = !(to.align && to.check);
    if (box.hidden) return;
    var step = function (k, n, label, tool) { return '<a class="button"' + (done[k] ? ' data-variant="secondary"' : '') + ' href="' + esc(to[k]) + '">' + (done[k] ? "✓ " : "") + n + ". " + esc(label) + " (" + tool + ") →</a>"; };
    box.innerHTML = '<p><b>Next, for ' + esc(b.service.name) + ':</b> the other two steps of the route. Your description stays here.</p><div class="next-row">' +
      step("align", 2, "Align it to the principles", "1B") + step("check", 3, "Assess its interoperability", "3B") + "</div>";
  }
  // Edit, Duplicate and Remove in a service's dialog
  $("d-copy").addEventListener("click", function () { // Edit a copy (the app): "Copy of …" as a new service, in the Describe step
    var src = services.filter(function (x) { return x.id === $("d-body").dataset.id; })[0]; if (!src || !EMB || !EMB.open) return;
    var b = clean(src); b.id = b.service.id = ""; b.service.name = "Copy of " + b.service.name;
    $("detail").close(); delete form.dataset.check; say(""); fill(b); show("add"); window.scrollTo(0, 0);
    EMB.open(JSON.parse(JSON.stringify(b)), "describe");
  });
  $("d-body").addEventListener("click", function (e) {
    var as = e.target.closest("[data-assess]");
    if (as && EMB && EMB.open) { var ab = services.filter(function (x) { return x.id === $("d-body").dataset.id; })[0]; if (ab) { $("detail").close(); EMB.open(clean(ab), as.dataset.assess); } return; }
    var act = (e.target.closest("[data-act]") || {}).dataset; if (!act) return;
    var id = $("d-body").dataset.id, b = JSON.parse(JSON.stringify(services.filter(function (x) { return x.id === id; })[0]));
    if (act.act === "journey") { if (J) journey(b); $("detail").close(); window.scrollTo(0, 0); if (EMB && EMB.open) EMB.open(clean(b), "assess"); return; }
    if (act.act === "export") { X.exportMenu(e.target.closest("[data-act]"), journeyService(b), null, notify); return; }
    b = clean(b);
    if (act.act === "drop") { keepMine(mine().filter(function (x) { return x.id !== id; })); merge(); render(); $("detail").close(); return; }
    if (act.act === "copy") { b.id = b.service.id = ""; b.service.name = "Copy of " + b.service.name; }
    if (act.act === "send") b.catalogue.filledInOn = undefined;
    $("detail").close(); delete form.dataset.check; say(""); fill(b); window.scrollTo(0, 0);
    if (EMB) { if (EMB.open) EMB.open(JSON.parse(JSON.stringify(b)), "describe"); show("add"); } else location.hash = "#add";
    if (act.act === "send") form.requestSubmit(); // checks the form, then opens the GitHub issue
  });
  $("a-import").addEventListener("click", function () { $("a-file").click(); });
  $("a-file").addEventListener("change", function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(JSON.parse).then(function (b) { fill(b); say("Imported " + f.name + "."); }).catch(function () { say(f.name + " is not a service record (JSON)."); });
    this.value = "";
  });
  $("a-clear").addEventListener("click", function () { try { localStorage.removeItem(DRAFT); } catch (e) {} delete form.dataset.check; $("a-pick").value = $("a-url").value = ""; fill({ service: { languageAvailabilities: ["EN"] } }); say(""); });

  // ---------- views ----------
  function clean(b) { b = JSON.parse(JSON.stringify(b)); delete b._local; if (b.catalogue) { delete b.catalogue.filledInBy; delete b.catalogue.filledInOn; } return b; }
  function route() {
    if (EMB) { $("view-catalogue").hidden = mode === "add"; $("view-add").hidden = mode !== "add"; return; }
    // #edit=<slug> and #map=<slug> (the journey's Describe and Map): the service in the form, then #add or #add-map
    var m = /^#(edit|map)=([A-Za-z0-9._-]+)$/.exec(location.hash);
    if (m) {
      var found = services.filter(function (x) { return slug(x) === m[2]; })[0];
      if (found) { var b = JSON.parse(JSON.stringify(found)); delete b._local; delete b.catalogue.filledInBy; delete b.catalogue.filledInOn; if ($("detail").open) $("detail").close(); delete form.dataset.check; say(""); fill(b); }
      history.replaceState(null, "", location.pathname + location.search + (m[1] === "map" ? "#add-map" : "#add"));
    }
    var add = isAdd();
    if (location.hash === "#add-map") setTimeout(function () { var f = $("f-stages"); if (f) f.scrollIntoView({ block: "start" }); }, 0);
    $("view-catalogue").hidden = add; $("view-add").hidden = !add;
    document.querySelectorAll("[data-view]").forEach(function (a) { if ((a.dataset.view === "add") === add) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (!add && location.hash.length > 1) open(decodeURIComponent(location.hash.slice(1)));
  }

  $("cards").addEventListener("click", function (e) { var a = e.target.closest("article[data-id]"); if (a) open(a.dataset.id); });
  $("cards").addEventListener("keydown", function (e) { var a = e.target.closest("article[data-id]"); if (a && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(a.dataset.id); } });
  $("wheel").addEventListener("click", function (e) { var g = e.target.closest(".w-slice"); if (g) pick(g.dataset.id); });
  $("wheel").addEventListener("keydown", function (e) { var g = e.target.closest(".w-slice"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(g.dataset.id); } });
  $("phases").addEventListener("click", function (e) { var b = e.target.closest("button[data-phase]"); if (b) { state.phase = b.dataset.phase; state.stage = ""; keepPractice(); phaseButtons(); render(); } });
  $("practices").addEventListener("click", function (e) { var b = e.target.closest("button[data-practice]"); if (b) { state.practice = state.practice === b.dataset.practice ? "" : b.dataset.practice; render(); } });
  ["q", "f-model", "f-persp", "f-provider", "f-align", "f-interop"].forEach(function (id) { $(id).addEventListener("input", render); });
  $("wheel-views").addEventListener("click", function (e) { var b = e.target.closest("[data-wview]"); if (!b) return; state.view = b.dataset.wview; render(); });
  $("detail").addEventListener("close", function () { if (!EMB && !isAdd()) history.replaceState(null, "", location.pathname + location.search); });
  if (EMB) ["wheel-views", "wheel-legend", "f-align", "f-interop"].forEach(function (id) { var el = $(id); if (el) el.style.display = "none"; }); // the app's Overview: no levels (December 2026 feedback)
  if (!EMB) window.addEventListener("hashchange", route);
  else {
    mount.addEventListener("click", function (e) { var a = e.target.closest('a[href="#add"]'); if (a) { e.preventDefault(); if (EMB.add) EMB.add(); else show("add"); } });
  }
  if (EMB) { // in SPII's one app: the form's parts as numbered sections, like the assessments' sections
    form.classList.add("in-app");
    // the app's own bar (Save, What's next) goes between the form and what the form makes (the files, the record):
    // a slot for it; the form's own Save and Send give way to it, Download, Import and Clear go with the record
    // (only when the app says it has one: EMB.bar)
    if (EMB.bar) {
      form.classList.add("app-bar");
      var howTo = $("view-add").querySelector(":scope > p"); if (howTo && /Save it in this browser/.test(howTo.textContent)) howTo.hidden = true; // its buttons are the app's now
      var slot = document.createElement("div"); slot.id = "a-host-bar"; $("a-helpbox").parentNode.insertBefore(slot, $("a-helpbox"));
      var rec = $("json-out").closest("details"), more = document.createElement("div"); more.className = "actions rec-actions";
      ["a-download", "a-import", "a-clear"].forEach(function (id) { more.appendChild($(id)); });
      rec.insertBefore(more, $("json-out"));
    } if (EMB.basic) form.classList.add("app-basic"); // basic: the app shows the basic description itself (api.set)
    var secN = 0;
    form.querySelectorAll(":scope > fieldset").forEach(function (f) { if (f.id === "f-principles" || (EMB.basic && f.id === "f-stages")) return; var lg = f.querySelector(":scope > legend"); if (lg) lg.insertAdjacentHTML("afterbegin", '<span class="sec-n">' + (++secN) + ".</span> "); });
  }
  if (EMB) $("a-next").addEventListener("click", function (e) { var b = e.target.closest("[data-next]"); if (b && EMB.next) EMB.next(b.dataset.next); });

  var VOCS = "SERVICE_CLASSIFICATION SCIENTIFIC_DOMAIN TARGET_USER ACCESS_MODE TRL ORDER_TYPE".split(" ");
  Promise.all([
    loadServices(),
    SPIIWheel.load().catch(function () { return null; })
  ].concat(VOCS.map(function (v) { return get(BASE + "vocabularies/" + v + ".json").catch(function () { return []; }); }))).then(function (res) {
    res.slice(2).forEach(function (list) { list.forEach(function (t) { VOC[t.id] = t; }); });
    fromApi = res[0]; model = res[1];
    if (!model) { $("wheel").outerHTML = '<p class="muted">The research lifecycle could not be loaded. You can still search the services.</p>'; $("phases").hidden = $("practices").hidden = true; }
    else {
      model.slices.forEach(function (s) { (s.classes.filter(function (c) { return c.vocab === "open-science-practices"; })[0] || { items: [] }).items.forEach(function (p) { practices[p.id] = { label: p.label, stage: s.id }; }); });
      ((model.crosswalks["eosc-service-classification"] || {}).items || []).forEach(function (it) {
        var v = "service_classification-" + it.label.replace(" & ", "_").replace(/ /g, "_").toLowerCase();
        catLabels[v] = it.label; walk[v] = it.strong;
      });
    }
    merge();
    // the description of an imported joint summary (spii-export.js): kept as this browser's own, unless it is the published one
    if (X) X.dossier.applier("description", function (part, sid) {
      var b = part && part.bundle;
      if (!b || b.id !== sid || !b.service || typeof b.service.name !== "string" || !b.catalogue) return false;
      b = JSON.parse(JSON.stringify(b)); delete b._local;
      b.service.categories = Array.isArray(b.service.categories) ? b.service.categories : [];
      b.catalogue.landscape = (Array.isArray(b.catalogue.landscape) ? b.catalogue.landscape : []).filter(function (x) { return typeof x === "string"; });
      var pub = fromApi.filter(function (x) { return x.id === sid; })[0];
      if (pub && JSON.stringify(pub) === JSON.stringify(b)) return true;
      keepMine(mine().filter(function (x) { return x.id !== sid; }).concat([b])); merge(); render();
      return true;
    });
    Array.from(new Set(services.map(function (b) { return b.catalogue.provider; }))).sort().forEach(function (p) { $("f-provider").insertAdjacentHTML("beforeend", "<option>" + esc(p) + "</option>"); });
    buildForm();
    var draft = null; try { draft = JSON.parse(localStorage.getItem(DRAFT)); } catch (e) {}
    fill(draft || { service: { languageAvailabilities: ["EN"] } });
    phaseButtons(); render(); route(); loadInterop();
    if (EMB && EMB.ready) EMB.ready({
      list: function () { if ($("detail").open) $("detail").close(); show("list"); },
      form: function (b) { delete form.dataset.check; say(""); fill(b ? clean(b) : { service: { languageAvailabilities: ["EN"] } }); show("add"); },
      bundle: function (id) { var b = services.filter(function (x) { return x.id === id; })[0]; return b ? clean(b) : null; },
      show: show,
      // the app's basic description (its own first card) into the form's hidden fields: { "service.name": "…", "catalogue.landscape": [ids] }
      set: function (p) {
        if (!p || typeof p !== "object") return;
        Object.keys(p).forEach(function (n) {
          if (n === "catalogue.landscape") { if (Array.isArray(p[n])) { touched = true; renderStages(p[n].filter(function (x) { return typeof x === "string"; })); } return; }
          var el = /^(service|catalogue)\.[A-Za-z]+$/.test(n) && form.querySelector('[name="' + n + '"]');
          if (el && el.type !== "checkbox" && p[n] != null) el.value = String(p[n]).slice(0, 4000);
        });
        update();
      },
      reload: function () { merge(); render(); },
      detail: function (sid) { var b = services.filter(function (x) { return x.id === sid; })[0]; if (!b) return false; show("list"); open(slug(b)); return true; },
      propose: function (opt) { // opt.filledInBy: who filled in the assessment, when the form does not say who filled it in
        var by = form.querySelector('[name="catalogue.filledInBy"]');
        if (by && !by.value.trim() && opt && typeof opt.filledInBy === "string" && opt.filledInBy.trim()) { by.value = opt.filledInBy.trim().slice(0, 200); update(); }
        $("a-pr-take").click(); form.requestSubmit();
      }, // the form's service, with the principles alignment of this browser, as a GitHub issue // after the app changed this browser's own services (eosc-catalogue.mine.v1)
      mode: function () { return mode; }
    });
  });
  }
})();
