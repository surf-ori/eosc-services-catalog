// The description form's part "For machines": the PID field, the request for a PID (only when the API mints),
// the interfaces, and the files for the provider's server (/.well-known/api-catalog, the description, security.txt).
//
//   node test/test-wellknown.mjs           (Playwright with Chromium; the page's own files are served from this checkout)
//   OUT=dir node test/test-wellknown.mjs   (also writes the downloaded files to dir, e.g. to run the SPII 3B check on them)
import { readFileSync, existsSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "https://surf-ori.github.io/eosc-services-catalog/";
const SPECS = "https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0";
let failures = 0;
const check = (name, ok, detail = "") => { if (!ok) failures++; console.log((ok ? "PASS  " : "FAIL  ") + name + (ok ? "" : "  -> " + detail)); };

const browser = await chromium.launch();
const page = await browser.newPage({ acceptDownloads: true });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", (route) => {
  const u = route.request().url();
  if (u === "https://services.eosc.nl/api/pid") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ minting: true, prefix: "21.T12345" }) });
  if (u.startsWith(SITE)) {
    const path = ROOT + (decodeURIComponent(new URL(u).pathname.slice("/eosc-services-catalog/".length)) || "index.html");
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(path), contentType: path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "application/json" });
  }
  if (/^https:\/\/surf-ori\.github\.io\/(surf-design-system|spii-design-system|spii-2a-landscape-researcher-journey)\//.test(u)) return route.continue();
  return route.abort();
});
await page.goto(SITE + "#add", { waitUntil: "networkidle" });
await page.waitForSelector("#a-name");
const set = (sel, v) => page.evaluate(([s, v]) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
const record = async () => JSON.parse(await page.locator("#json-out").textContent());

await set("#a-name", "Example Tool"); await set("#a-desc", "A tool."); await set("#a-web", "https://tool.example.org/about");
await set("#a-sec", "security@tool.example.org");
check("asking for a PID is offered when the API mints", await page.locator("#a-pid-ask").isVisible());

// the PID: a pasted link becomes the bare DOI, the kind follows, the record gets it as an alternative identifier
await set("#a-pid", "https://doi.org/10.1234/EXAMPLE");
let r = await record();
check("PID: a DOI link becomes the DOI, of kind doi, in the record", (await page.locator("#a-pid-type").inputValue()) === "doi" && JSON.stringify(r.service.alternativeIdentifiers) === '[{"type":"doi","value":"10.1234/EXAMPLE"}]', JSON.stringify(r.service.alternativeIdentifiers));
check("PID: the form shows where it resolves", (await page.locator("#a-pid-msg a").getAttribute("href")) === "https://doi.org/10.1234/EXAMPLE");
await page.selectOption("#a-pid-type", "handle"); await set("#a-pid", "not a pid");
check("PID: a value that is no Handle is refused", (await page.locator("#a-pid").evaluate((i) => i.validationMessage)).length > 0);
await set("#a-pid", "");
await page.locator('input[name="catalogue.requestPid"]').check(); await page.locator('input[name="catalogue.requestPid"]').dispatchEvent("input");
check("asking for a PID goes into the record (for the maintainers' workflow)", (await record()).catalogue.requestPid === true);
await set("#a-pid", "21.T12345/SVC-EXAMPLE-TOOL");
r = await record();
check("with a PID given, the request is dropped and no longer offered", !(await page.locator("#a-pid-ask").isVisible()) && !r.catalogue.requestPid && r.service.alternativeIdentifiers[0].type === "handle", JSON.stringify([r.catalogue.requestPid, r.service.alternativeIdentifiers]));

// the interfaces and the files
await page.click("#a-iface-add");
const row = page.locator("#a-ifaces [data-iface]").last();
for (const [k, v] of [["href", "https://tool.example.org/api/"], ["serviceDesc", "https://tool.example.org/api/openapi.json"], ["serviceDoc", "https://tool.example.org/api/docs"], ["title", "Search API"]])
  await row.locator(`[data-k="${k}"]`).evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }, v);
await set("#a-contracts", "https://tool.example.org/contracts/records.odcs.yaml");
r = await record();
check("the interfaces go into the record (G2.4), with the API catalogue's address", r.catalogue.interfaces.apis[0].serviceDesc === "https://tool.example.org/api/openapi.json" && r.catalogue.interfaces.apiCatalog === "https://tool.example.org/.well-known/api-catalog" && r.catalogue.interfaces.contracts.length === 1, JSON.stringify(r.catalogue.interfaces));
const names = await page.locator("#a-wellknown .wk-file b").allInnerTexts();
check("four files and the lines for the home page", JSON.stringify(names) === '["api-catalog","eosc-service.json","records.odcs.yaml","security.txt","On your home page"]', JSON.stringify(names));
check("the files are help apart from the form, with the guidelines they meet", (await page.locator("#add-form > fieldset #a-wellknown").count()) === 0 && (await page.locator("#a-helpbox #a-wellknown").count()) === 1 && /\(G3\.1, G3\.2\)/.test(await page.locator("#a-wellknown").innerText()));
const got = {};
for (const i of [0, 1, 2, 3]) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(`[data-wk="${i}"]`).click()]);
  got[dl.suggestedFilename()] = readFileSync(await dl.path(), "utf8");
}
const cat = JSON.parse(got["api-catalog"]), top = cat.linkset[0], api = cat.linkset[1];
check("api-catalog: a Link Set anchored at the tool's /.well-known/api-catalog (RFC 9727)", top.anchor === "https://tool.example.org/.well-known/api-catalog" && top.item.some((x) => x.href === "https://tool.example.org/api/"));
check("api-catalog: the interface with its OpenAPI description and documentation (G1.1)", api.anchor === "https://tool.example.org/api/" && api["service-desc"][0].type === "application/vnd.oai.openapi+json" && api["service-doc"][0].href === "https://tool.example.org/api/docs");
check("api-catalog: the description with the EOSC profile (G1.2) and the data contract (G1.4)", top.describedby[0].href === "https://tool.example.org/eosc-service.json" && top.describedby[0].profile === SPECS && /open-data-contract-standard/.test(top.describedby[1].profile));
const desc = JSON.parse(got["eosc-service.json"]);
check("the description: the service with its PID and its interfaces", desc.service.name === "Example Tool" && desc.service.alternativeIdentifiers[0].value === "21.T12345/SVC-EXAMPLE-TOOL" && desc.catalogue.interfaces.apiCatalog === top.anchor);
// the first data contract (G3.1, G3.2): ODCS v3.2.0, at the address given, with the service's interface as its server
const odcs = got["records.odcs.yaml"] || "";
check("data contract: ODCS v3.2.0, its id from the address given, the interface as server", /^apiVersion: v3\.2\.0$/m.test(odcs) && /^kind: DataContract$/m.test(odcs) && /^id: "https:\/\/tool\.example\.org\/contracts\/records"$/m.test(odcs) && /location: "https:\/\/tool\.example\.org\/api\/"/.test(odcs), odcs.slice(0, 600));
check("data contract: the FAIR minimum of the guidelines required when nothing is answered", ["identifier", "type", "title", "creator", "created", "available", "version", "accessRights", "license"].every((n) => new RegExp("- name: " + n + "\\n\\s+logicalType: \\w+\\n\\s+required: true").test(odcs)) && /- name: publisher\n\s+logicalType: string\n\s+required: false/.test(odcs), odcs);
{ // valid against the JSON Schema of ODCS v3.2.0 (Python with pyyaml and jsonschema, as in the workflow)
  const dir = mkdtempSync(tmpdir() + "/odcs-"); writeFileSync(dir + "/c.yaml", odcs);
  const v = spawnSync(process.env.PYTHON || "python3", [ROOT + "test/validate_odcs.py", dir + "/c.yaml"], { encoding: "utf8" });
  if (v.error || /No module named/.test(v.stderr || "")) console.log("SKIP  data contract against the ODCS JSON Schema: no Python with pyyaml and jsonschema");
  else check("data contract: valid against the JSON Schema of ODCS v3.2.0", v.status === 0, (v.stdout || "") + (v.stderr || ""));
}
{ // G3.2 (draft 0.5): the contract follows the sections of ODCS, each filled from the description where it can
  const sec = ["# Fundamentals", "# Terms of use", "# Schema", "# Data quality", "# Team", "# Support & communication channels", "# Service-level agreement", "# Infrastructure & servers", "# AI context", "# Custom properties"];
  const at = sec.map((s) => odcs.indexOf(s));
  check("data contract: the sections of ODCS, in order", at.every((i, k) => i >= 0 && (k === 0 || i > at[k - 1])), JSON.stringify(at));
  check("data contract: the core sections filled in (purpose, usage, team, support from the security contact, the SPII terms)", /^ {2}purpose: /m.test(odcs) && /^ {2}usage: /m.test(odcs) && /^team:\n {2}name: /m.test(odcs) && /^support:\n {2}- channel: security\n {4}tool: email\n {4}url: "mailto:security@tool\.example\.org"/m.test(odcs) && /spiiResearchObjectType/.test(odcs) && /spiiInteractionType/.test(odcs) && /spiiResearchActivities/.test(odcs), odcs.slice(0, 200));
  check("data contract: the FAIR fields with their allowed values (ORCID pattern, COAR access rights), a quality rule and an AI context", /pattern: "\^https:\/\/orcid/.test(odcs) && /value: http:\/\/purl\.org\/coar\/access_right\/c_abf2/.test(odcs) && /metric: nullValues/.test(odcs) && /^context:\n {2}instructions: /m.test(odcs));
}
const sec = got["security.txt"];
const exp = /Expires: (\S+)/.exec(sec);
check("security.txt (RFC 9116): contact and an expiry in the future", /^Contact: mailto:security@tool\.example\.org$/m.test(sec) && exp && new Date(exp[1]) > new Date(), sec);
// 3B looks at the web page (with a path): the form offers the tool's root instead
check("the form says where the SPII check looks, and offers the root", /looks for these files at https:\/\/tool\.example\.org\/about/.test(await page.locator("#a-wellknown").innerText()));
await page.click("[data-use-root]");
check("…and then checks the root", (await page.locator("#a-check").inputValue()) === "https://tool.example.org/" && !(await page.locator("[data-use-root]").count()));
if (process.env.SHOT) { await page.setViewportSize({ width: 1100, height: 900 }); await page.locator("#a-wellknown details").first().evaluate((d) => { d.open = true; }); await page.locator("#a-helpbox").screenshot({ path: process.env.SHOT }); }
if (process.env.OUT) { mkdirSync(process.env.OUT + "/.well-known", { recursive: true }); writeFileSync(process.env.OUT + "/.well-known/api-catalog", got["api-catalog"]); writeFileSync(process.env.OUT + "/eosc-service.json", got["eosc-service.json"]); writeFileSync(process.env.OUT + "/.well-known/security.txt", sec); }

// saved in this browser: the card's detail shows the PID as a link
await page.evaluate(() => { const i = document.querySelector("#a-pid"); i.value = "https://doi.org/10.1234/EXAMPLE"; i.dispatchEvent(new Event("input", { bubbles: true })); });
await page.click("#a-save");
await page.goto(SITE + "#example-tool", { waitUntil: "networkidle" });
await page.waitForSelector("#d-body dd a[href='https://doi.org/10.1234/EXAMPLE']", { timeout: 8000 }).catch(() => {});
check("the detail shows the PID, linked to its resolver", (await page.locator("#d-body dd a[href='https://doi.org/10.1234/EXAMPLE']").count()) === 1);
// reading another page while changing a service starts a new one: its id, PID and interfaces do not carry over
await page.locator('#d-body [data-act="edit"]').click(); await page.waitForTimeout(300);
check("Edit: the form has the service with its PID", JSON.parse(await page.locator("#json-out").textContent()).id === "surf-node:servicebundle:example-tool");
await page.evaluate(() => { const i = document.querySelector("#a-url"); i.value = "https://another-tool.example.org/"; document.querySelector("#a-scrape").click(); });
await page.waitForTimeout(800);
const other = JSON.parse(await page.locator("#json-out").textContent());
check("another page: a new service, not a change of the one being edited (no id, PID or interfaces carried over)", other.id !== "surf-node:servicebundle:example-tool" && !other.service.alternativeIdentifiers && !(other.catalogue.interfaces || {}).apis && other.service.webpage === "https://another-tool.example.org/", JSON.stringify(other).slice(0, 300));
check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? failures + " FAILED" : "all passed");
process.exit(failures ? 1 : 0);
