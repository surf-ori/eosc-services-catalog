// Embed mode: the catalogue inside SPII's one app (the 1B page), window.CATALOGUE.embed. The app owns the address bar,
// so opening, editing or saving a service never touches location.hash; the app hears back through the callbacks and
// drives the catalogue through the api it gets (list, form, bundle, show).
//
//   node test/test-embed.mjs      (Playwright with Chromium; the page's own files are served from this checkout)
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "https://surf-ori.github.io/eosc-services-catalog/", HOST = "https://surf-ori.github.io/embed-test/";
let failures = 0;
const check = (name, ok, detail = "") => { if (!ok) failures++; console.log((ok ? "PASS  " : "FAIL  ") + name + (ok ? "" : "  -> " + detail)); };
const JACKET = `<!doctype html><meta charset="utf-8"><title>Embed test</title>
<link rel="stylesheet" href="${SITE}app/catalogue.css">
<script src="https://surf-ori.github.io/spii-design-system/spii-wheel.js"></script>
<p><button class="info-i" id="own-info">i</button></p>
<div id="catalogue-app"></div>
<script>
  window.calls = [];
  window.CATALOGUE = { embed: {
    ready: (api) => { window.api = api; calls.push(["ready"]); },
    open: (b, step) => calls.push(["open", b.id, step]), saved: (b) => calls.push(["saved", b.id, b.service.name]),
    next: (step) => calls.push(["next", step]), add: () => calls.push(["add"]), opened: () => false,
    status: (id) => /data-archive$/.test(id) ? { described: true, assessments: [
      { step: "principles", title: "Principles alignment, <b>POSI</b>", deliverable: "1b", pct: 80, answered: 23, total: 23, complete: true },
      { step: "interop", title: "Interoperability", deliverable: "3b", pct: 40, answered: 10, total: 36, complete: false },
      { step: "fw:fair", title: "FAIR v1.0", deliverable: "1b", pct: null, answered: 1, total: 15, complete: false }] } : null } };
</script>
<script src="${SITE}app/catalogue.js"></script>`;

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", (route) => {
  const u = route.request().url();
  if (u.startsWith(HOST)) return route.fulfill({ contentType: "text/html", body: JACKET });
  if (u.startsWith(SITE)) {
    const path = ROOT + decodeURIComponent(new URL(u).pathname.slice("/eosc-services-catalog/".length));
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(path), contentType: path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : "application/json" });
  }
  if (/^https:\/\/surf-ori\.github\.io\/(spii-design-system|spii-2a-landscape-researcher-journey|spii-3b-toolbox-shared-tools)\//.test(u)) return route.continue();
  return route.abort();
});
await page.goto(HOST + "#mine");
await page.waitForFunction(() => window.api, null, { timeout: 20000 });
await page.waitForSelector("#cards article");
const hash = () => page.evaluate(() => location.hash);
check("ready: the app gets the api once the catalogue is loaded", (await page.evaluate(() => calls.filter((c) => c[0] === "ready").length)) === 1);
check("the address bar is the app's: its hash is left alone", (await hash()) === "#mine" && await page.locator("#view-catalogue").isVisible());
await page.locator("#cards article").first().click(); await page.waitForSelector("#detail[open]");
check("opening a service: no hash written", (await hash()) === "#mine");
await page.click('#detail [data-act="journey"]');
let calls = await page.evaluate(() => calls);
check("Assess this infrastructure: open(service, 'assess')", calls.some((c) => c[0] === "open" && /^surf-node:servicebundle:/.test(c[1]) && c[2] === "assess"), JSON.stringify(calls));
await page.locator("#cards article").nth(1).click(); await page.waitForSelector("#detail[open]");
await page.click('#detail [data-act="edit"]');
calls = await page.evaluate(() => calls);
check("Edit: open(service, 'describe') and the form shows, the hash unchanged", calls.some((c) => c[0] === "open" && c[2] === "describe") && await page.locator("#view-add").isVisible() && (await hash()) === "#mine", JSON.stringify(calls.slice(-2)));
await page.evaluate(() => api.list());
check("api.list() shows the list again", await page.locator("#view-catalogue").isVisible() && await page.locator("#view-add").isHidden());
await page.evaluate(() => api.form({ service: { name: "Embedded <b>one</b>", description: "From the app", languageAvailabilities: ["EN"] } }));
check("api.form(bundle) fills the form and shows it", (await page.inputValue("#a-name")) === "Embedded <b>one</b>" && await page.locator("#view-add").isVisible());
await page.click("#a-save"); await page.waitForSelector('#a-next [data-next="principles"]');
calls = await page.evaluate(() => calls);
check("Save: saved(service) with its new id, the next steps as buttons of the app", calls.some((c) => c[0] === "saved" && /^surf-node:servicebundle:/.test(c[1]) && c[2] === "Embedded <b>one</b>") && (await page.locator("#a-next a").count()) === 0, JSON.stringify(calls.slice(-1)));
await page.click('#a-next [data-next="interop"]');
check("a next step: next('interop')", (await page.evaluate(() => calls.slice(-1)[0])).join() === "next,interop");
const id = calls.find((c) => c[0] === "saved")[1];
check("api.bundle(id) gives the saved service", (await page.evaluate((x) => api.bundle(x) && api.bundle(x).service.name, id)) === "Embedded <b>one</b>");
await page.evaluate((x) => { const l = JSON.parse(localStorage.getItem("eosc-catalogue.mine.v1")); l.find((b) => b.id === x).service.description = "Changed by the app"; localStorage.setItem("eosc-catalogue.mine.v1", JSON.stringify(l)); api.reload(); }, id);
check("api.reload() takes this browser's own services again", (await page.evaluate((x) => api.bundle(x).service.description, id)) === "Changed by the app");
// the assessments of a service: a row each, with this browser's result (status) and a button that opens the step
await page.evaluate(() => api.detail("surf-node:servicebundle:data-archive"));
await page.waitForSelector("#detail[open]");
const rows = await page.locator("#d-assess .as-row").allInnerTexts();
check("api.detail(id) opens a service; its assessments are rows: principles, interoperability, the added ones", rows.length === 3 && /Principles alignment/.test(rows[0]) && /80%, 23 of 23 answered \(in this browser\)/.test(rows[0]) && /Complete/.test(rows[0]) && /Interoperability/.test(rows[1]) && /FAIR v1\.0/.test(rows[2]), JSON.stringify(rows));
check("the rows show the app's titles as text", (await page.locator("#d-assess b b").count()) === 0 && rows[0].includes("<b>POSI</b>"));
await page.click('#d-assess [data-assess="fw:fair"]');
check("a row's button: open(service, its step)", (await page.evaluate(() => calls.slice(-1)[0])).join() === "open,surf-node:servicebundle:data-archive,fw:fair");
check("the card shows the achievements as badges (described, principles complete)", (await page.locator('#cards article[data-id="data-archive"] .badges img').count()) === 2);
// propose: the form's service as an issue; who filled it in comes from the app when the form has no name
await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
await page.evaluate(() => { api.form({ service: { name: "To propose", description: "x", webpage: "https://example.org/", languageAvailabilities: ["EN"] } }); });
await page.evaluate(() => api.propose({ filledInBy: "A. Provider" }));
check("api.propose({ filledInBy }) fills in who, when empty", (await page.inputValue('[name="catalogue.filledInBy"]')) === "A. Provider");
await page.click("#own-info");
check("the jacket's own (i) is not the catalogue's", await page.locator("#cat-info-pop").isHidden());
check("no hash written at all", (await hash()) === "#mine");
check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? failures + " FAILED" : "all passed");
process.exit(failures ? 1 : 0);
