// The wheel's views and filters on two levels: the principles alignment (catalogue.principles, from SPII 1B) and
// the interoperability (the share of SPII 3B's automatic checks found valid, from its weekly index); and the form's
// part that takes the alignment from 1B in this browser, or from an imported joint summary.
//
//   node test/test-levels.mjs      (Playwright with Chromium; the page's own files are served from this checkout)
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "https://surf-ori.github.io/eosc-services-catalog/";
let failures = 0;
const check = (name, ok, detail = "") => { if (!ok) failures++; console.log((ok ? "PASS  " : "FAIL  ") + name + (ok ? "" : "  -> " + detail)); };

const published = JSON.parse(readFileSync(ROOT + "catalogue.json", "utf8"));
const slugOf = (b) => b.id.split(":").pop();
const [A, B, C] = published.slice(0, 3).map(slugOf); // interoperability: high, medium, low; the rest: not assessed
published.find((b) => slugOf(b) === A).catalogue.principles = { framework: "posi", title: "POSI v2.0", score: 80, answered: 23, total: 23, assessedOn: "2026-12-16" };
published.find((b) => slugOf(b) === B).catalogue.principles = { framework: "posi", title: '<img src=x onerror="window.__x=1">', score: "<b>99</b>" }; // not a score: not assessed
const index = { services: [
  { slug: A, name: "A", score: { valid: 16, checked: 20 } }, { slug: B, name: "B", score: { valid: 12, checked: 20 } },
  { slug: C, name: "C", score: { valid: 3, checked: 20 } }, { slug: "<img src=x onerror=window.__x=2>", score: { valid: "x" } }] };

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", (route) => {
  const u = route.request().url();
  if (u === "https://surf-ori.github.io/spii-3b-toolbox-shared-tools/reports/index.json") return route.fulfill({ contentType: "application/json", body: JSON.stringify(index) });
  if (u.startsWith(SITE)) {
    const path = ROOT + (decodeURIComponent(new URL(u).pathname.slice("/eosc-services-catalog/".length)) || "index.html");
    if (path.endsWith("/catalogue.json")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(published) });
    if (!existsSync(path)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(path), contentType: path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "application/json" });
  }
  if (/^https:\/\/surf-ori\.github\.io\/(surf-design-system|spii-design-system|spii-2a-landscape-researcher-journey)\//.test(u)) return route.continue();
  return route.abort();
});
await page.goto(SITE, { waitUntil: "networkidle" });
await page.waitForSelector("#wheel .w-slice");
const cards = () => page.locator("#cards article").evaluateAll((a) => a.map((x) => x.dataset.id));
const badges = () => page.evaluate(() => [...document.querySelectorAll("#wheel .w-slice")].map((g) => ({ id: g.dataset.id, b: [...g.querySelectorAll(".w-badge")].map((x) => [x.dataset.vocab, +x.querySelector("text").textContent]) })));

check("the wheel starts on Services, without a legend", (await page.locator('[data-wview="services"]').getAttribute("aria-pressed")) === "true" && await page.locator("#wheel-legend").isHidden());
const perStage = Object.fromEntries((await badges()).map((s) => [s.id, s.b.reduce((n, x) => n + x[1], 0)]));
await page.click('[data-wview="interop"]');
let w = await badges();
check("Interoperability: per stage a badge per level, adding up to the services of that stage", w.every((s) => s.b.every((x) => /^lvl-(high|medium|low|none)$/.test(x[0])) && s.b.reduce((n, x) => n + x[1], 0) === (perStage[s.id] || 0)), JSON.stringify(w).slice(0, 300));
const has = (lv) => w.some((s) => s.b.some((x) => x[0] === "lvl-" + lv));
check("Interoperability: high, medium, low and not assessed all appear", ["high", "medium", "low", "none"].every(has));
check("the legend explains the levels and where they come from", await page.locator("#wheel-legend").isVisible() && /SPII 3B/.test(await page.locator("#wheel-legend").innerText()) && (await page.locator('[data-wview="interop"]').getAttribute("aria-pressed")) === "true");
check("the cards show the level", (await page.locator(`#cards article[data-id="${A}"] .tag.lvl-high`).innerText()) === "Interoperability: high (80%)");
await page.selectOption("#f-interop", "high");
check("filter Interoperability: high gives the one service at 80%", JSON.stringify(await cards()) === JSON.stringify([A]), JSON.stringify(await cards()));
await page.selectOption("#f-interop", "medium"); check("…medium the one at 60%", JSON.stringify(await cards()) === JSON.stringify([B]));
await page.selectOption("#f-interop", "none"); check("…not assessed the others", (await cards()).length === published.length - 3 && !(await cards()).some((x) => [A, B, C].includes(x)));
await page.selectOption("#f-interop", "");
await page.click('[data-wview="principles"]');
w = await badges();
check("Principles alignment: one service high, the rest not assessed (a score that is no number counts as none)", w.reduce((n, s) => n + (s.b.find((x) => x[0] === "lvl-high") || [0, 0])[1], 0) === published.find((b) => slugOf(b) === A).catalogue.landscape.length && !has("medium") && !has("low"), JSON.stringify(w).slice(0, 300));
await page.selectOption("#f-align", "high"); check("filter Principles: high", JSON.stringify(await cards()) === JSON.stringify([A]));
await page.selectOption("#f-align", "");
await page.goto(SITE + "#" + A); await page.waitForSelector("#d-body dd");
check("the detail shows the alignment", /POSI v2\.0: 80% \(23 of 23 principles answered\), 2026-12-16/.test(await page.locator("#d-body").innerText()));
await page.evaluate(() => document.querySelector("#detail").close());

// the form: take the alignment from 1B in this browser (its part of the joint summary), import one, remove it
const sid = "surf-node:servicebundle:" + C;
await page.evaluate((sid) => localStorage.setItem("spii-dossier.parts.v1", JSON.stringify({ [sid]: { principles: { report: { assessedOn: "2026-12-15" }, frameworks: [
  { id: "spii-interop", title: "SPII Interop", score: 10, answered: 1, total: 36 }, { id: "gorc", title: "GORC", score: 40, answered: 5, total: 55 },
  { id: "posi", title: "POSI v2.0", score: 47.83, answered: 23, total: 23, sections: [{ rows: [{ note: "my private answer" }] }] }] } } })), sid);
await page.goto(SITE + "#" + C); await page.waitForSelector('#d-body [data-act="edit"]'); await page.click('#d-body [data-act="edit"]');
await page.click("#a-pr-take");
let rec = JSON.parse(await page.locator("#json-out").textContent());
check("Take it from 1B: POSI's score, answered and date go into the record, not the answers", JSON.stringify(rec.catalogue.principles) === '{"framework":"posi","title":"POSI v2.0","score":47.8,"answered":23,"total":23,"assessedOn":"2026-12-15"}', JSON.stringify(rec.catalogue.principles));
check("…and the form says where it lands on the wheel", /low \(under 50%\)/.test(await page.locator("#a-pr-now").innerText()));
await page.click("#a-pr-drop");
check("Remove it: gone from the record", !("principles" in JSON.parse(await page.locator("#json-out").textContent()).catalogue));
const file = os.tmpdir() + "/spii-summary-levels.json";
writeFileSync(file, JSON.stringify({ format: "spii-dossier/1", service: { id: sid, name: "C" }, principles: { report: { assessedOn: "2026-12-14" }, frameworks: [{ id: "posi", title: "POSI v2.0", score: 91, answered: 20, total: 23 }] } }));
await page.setInputFiles("#a-pr-file", file);
await page.waitForFunction(() => /"score": 91/.test(document.querySelector("#json-out").textContent));
check("Import a joint summary: its POSI score goes into the record", JSON.parse(await page.locator("#json-out").textContent()).catalogue.principles.score === 91);
writeFileSync(file, JSON.stringify({ format: "spii-dossier/1", service: { id: sid }, principles: { frameworks: [{ id: "posi", score: 500 }] } }));
await page.setInputFiles("#a-pr-file", file); await page.waitForTimeout(300);
check("an impossible score is refused, the record keeps the earlier one", JSON.parse(await page.locator("#json-out").textContent()).catalogue.principles.score === 91 && /holds no principles alignment/.test(await page.locator("#a-msg").innerText()));
check("hostile values: nothing runs", (await page.evaluate(() => window.__x)) === undefined);
check("no page errors", errors.length === 0, errors.join(" | "));
if (process.env.SHOT) { await page.goto(SITE, { waitUntil: "networkidle" }); await page.click('[data-wview="interop"]'); await page.locator("#view-catalogue section").first().screenshot({ path: process.env.SHOT }); }
await browser.close();
console.log(failures ? failures + " FAILED" : "all passed");
process.exit(failures ? 1 : 0);
