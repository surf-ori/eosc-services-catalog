// The catalogue page with hostile data: a service whose every field carries HTML, event handlers, javascript:
// links or a quote that tries to leave its attribute, and a hostile SPII 3B assessment index. Nothing may run,
// no element may get an on… attribute, and every link must stay http(s), mailto or on the page.
//
//   node test/test-xss.mjs      (Playwright with Chromium; the page's own files are served from this checkout)
//   JACKET_DIR=../spii-2b-infrastructure-mapping node test/test-xss.mjs   (the same, in the SPII 2B jacket)
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "https://surf-ori.github.io/eosc-services-catalog/";
const JACKET = process.env.JACKET_DIR ? { site: "https://surf-ori.github.io/spii-2b-infrastructure-mapping/", dir: process.env.JACKET_DIR.replace(/\/?$/, "/") } : null;
const START = JACKET ? JACKET.site : SITE;
const X = (n) => `"'><img src=x onerror="window.__xss=${n}"><svg onload="window.__xss=${n}">`;
const JS = (n) => `javascript:window.__xss=${n}`;

const published = JSON.parse(readFileSync(ROOT + "catalogue.json", "utf8")); // as tools/bundle.py publishes them
const base = published.find((b) => b.id.endsWith(":research-drive"));
const evil = structuredClone(base);
evil.id = evil.service.id = "surf-node:servicebundle:evil";
Object.assign(evil.service, {
  name: X(1), description: X(2), tagline: X(3), webpage: JS(4), userManual: JS(5), termsOfUse: "data:text/html,<script>alert(1)</script>",
  accessPolicy: " javascript:window.__xss=6", helpdeskEmail: `x@y.z" onmouseover="window.__xss=7`, logo: JS(8),
  categories: [{ category: X(9), subcategory: X(10) }], scientificDomains: [{ scientificDomain: X(11), scientificSubdomain: X(12) }],
  targetUsers: [X(13)], accessModes: [X(14)], orderType: X(15), languageAvailabilities: [X(16)],
  alternativeIdentifiers: [{ type: "handle", value: '21.1/"><img/src=x/onerror=window.__xss=37>' }, { type: "doi", value: X(38) }],
});
Object.assign(evil.catalogue, {
  launchUrl: JS(17), image: `javascript:window.__xss=18`, provider: X(19), serviceModel: X(20), perspective: X(21),
  landscape: ["store", X(22)], practices: [X(23)],
  principles: { framework: X(46), title: X(47), score: 80, answered: X(48), total: 23, assessedOn: X(49) },
  interfaces: { apiCatalog: JS(39), description: JS(40), mcp: JS(41), contracts: [JS(42)], apis: [{ href: "https://tool.example.org/api/", title: X(43), serviceDesc: JS(44), serviceDoc: "https://tool.example.org/docs" }, { href: JS(45) }] },
});
const index = { services: [{ slug: "evil", name: X(24), address: X(25), checkedOn: X(26), reachable: false, homeStatus: X(27),
  score: { valid: X(28), checked: X(29), automatic: 20, manual: X(30), criticalValid: X(31), critical: X(32) },
  summary: { valid: X(33), invalid: 1, "not-found": 1, "not-applicable": 1 },
  assessment: JS(34), alignmentTool: JS(35), principles: "data:text/html,<script>parent.__xss=36</script>" }] };

const browser = await chromium.launch();
const page = await browser.newPage();
if (process.env.DEBUG) page.on("pageerror", (e) => console.log("pageerror " + e.message));
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL " + m); };
page.on("dialog", (d) => { fail("a dialog opened: " + d.message()); d.dismiss(); });
const asked = [];
await page.route("**/*", (route) => {
  const u = route.request().url(); asked.push(u);
  if (u.startsWith("https://evil.example/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify([evil]) });
  if (u === "https://surf-ori.github.io/spii-3b-toolbox-shared-tools/reports/index.json") return route.fulfill({ contentType: "application/json", body: JSON.stringify(index) });
  if (JACKET && u.startsWith(JACKET.site)) {
    const path = JACKET.dir + (new URL(u).pathname.slice("/spii-2b-infrastructure-mapping/".length) || "index.html");
    return existsSync(path) ? route.fulfill({ body: readFileSync(path), contentType: "text/html" }) : route.fulfill({ status: 404, body: "" });
  }
  if (u.startsWith(SITE)) {
    const path = ROOT + (decodeURIComponent(new URL(u).pathname.slice("/eosc-services-catalog/".length)) || "index.html");
    if (path.endsWith("/catalogue.json")) return route.fulfill({ contentType: "application/json", body: JSON.stringify([base, evil]) });
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(path), contentType: path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".json") ? "application/json" : undefined });
  }
  if (/^https:\/\/surf-ori\.github\.io\/(surf-design-system|spii-design-system|spii-2a-landscape-researcher-journey)\//.test(u)) return route.continue(); // the page's own code and taxonomy
  return route.abort(); // the API (not online yet) and every other site: the page falls back to catalogue.json
});

// ?api= may only name an API on this computer: a link to another site's "API" is ignored
await page.goto(START + "?api=https://evil.example/api#evil", { waitUntil: "networkidle" });
if (asked.some((u) => u.startsWith("https://evil.example/"))) fail("?api= made the page ask another site for its services");
await page.waitForFunction(() => /Interoperability/.test((document.querySelector("#d-assess") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => fail("the detail with the assessment did not open"));
for (const el of await page.locator("#cards article, #d-body dd, #d-body p").all()) await el.hover({ timeout: 500 }).catch(() => {});
await page.waitForTimeout(500);

if (process.env.DEBUG) console.log(await page.evaluate(() => (document.querySelector("#d-assess") || {}).innerHTML + " | open:" + document.querySelector("#detail").open + " | " + location.hash));
const found = await page.evaluate(() => {
  const onAttrs = [...document.querySelectorAll("*")].flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => e.tagName + "[" + a.name + "]"));
  const links = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => !/^(https?:|mailto:|#|blob:)/.test(h) && /^[a-z][a-z0-9+.-]*:/i.test(h.trim()));
  const srcs = [...document.querySelectorAll("[src]")].map((e) => e.getAttribute("src")).filter((s) => /^\s*(javascript|data):/i.test(s));
  return { xss: window.__xss, onAttrs, links, srcs, cards: document.querySelectorAll("#cards article").length, title: document.querySelector("#d-title").textContent };
});
if (found.xss !== undefined) fail("script ran: window.__xss = " + found.xss);
if (found.onAttrs.length) fail("elements with event handler attributes: " + found.onAttrs.join(", "));
if (found.links.length) fail("links that are not http(s), mailto or on the page: " + found.links.join(", "));
if (found.srcs.length) fail("javascript: or data: sources: " + found.srcs.join(", "));
if (found.title !== X(1)) fail("the hostile name is not shown as text: " + found.title);
if (found.cards !== 2) fail("expected 2 cards, found " + found.cards);
// the form, with the hostile record in it (Edit): the PID, the interfaces and the files for /.well-known/ stay text
await page.locator('#d-body [data-act="edit"]').click();
if (!/Fill in the web page/.test(await page.locator("#a-wellknown").innerText())) fail("files were made for a record without an http(s) address");
await page.evaluate(() => { const i = document.querySelector("#a-check"); i.value = "https://tool.example.org/"; i.dispatchEvent(new Event("input", { bubbles: true })); });
await page.waitForSelector("#a-wellknown .wk-file", { timeout: 5000 }).catch(() => fail("the files for /.well-known/ were not made"));
for (const d of await page.locator("#a-wellknown details").all()) await d.evaluate((x) => { x.open = true; });
const form = await page.evaluate(() => {
  const onAttrs = [...document.querySelectorAll("*")].flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => e.tagName + "[" + a.name + "]"));
  const links = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => !/^(https?:|mailto:|#|blob:)/.test(h) && /^[a-z][a-z0-9+.-]*:/i.test(h.trim()));
  const cat = JSON.parse(document.querySelector("#a-wellknown pre").textContent);
  return { xss: window.__xss, onAttrs, links, imgs: document.querySelectorAll("#a-wellknown img, #f-machines img").length, cat };
});
if (form.xss !== undefined) fail("script ran in the form: window.__xss = " + form.xss);
if (form.onAttrs.length || form.links.length || form.imgs) fail("the form shows hostile markup: " + JSON.stringify(form).slice(0, 300));
const hrefs = JSON.stringify(form.cat).match(/"href":"[^"]*"/g) || [];
if (hrefs.some((h) => !/"href":"https?:/.test(h))) fail("the API catalogue made from a hostile record has a link that is not http(s): " + hrefs.join(" "));
await browser.close();
console.log((JACKET ? "[SPII 2B jacket] " : "[SURF jacket] ") + (failures ? `${failures} problem(s)` : "ok: hostile service and assessment shown as text, no script, no event handlers, no javascript: or data: links"));
process.exit(failures ? 1 : 0);
