# SURF EOSC Node service catalogue

The service catalogue of the SURF EOSC Node ([eosc.nl](https://eosc.nl)): one JSON file per service, an API that the EOSC EU Node (EEN) harvests, and (coming) an open catalogue for researchers. The plan and its cards are in [`docs/plan.md`](docs/plan.md).

## Services

Each service is a file in [`services/`](services/), named after the last part of its id (`surf-node:servicebundle:snellius` → `snellius.json`). It holds the EEN service bundle of [Guidelines V7.2, Appendix B](https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0) (`id`, `service`), plus a block `catalogue` for this catalogue only:

| Field | Meaning |
|---|---|
| `eoscExchange` | `true`: shown in the API, so shared with the EOSC Federation. Only services in the EOSC Exchange. |
| `serviceModel` | `IaaS`, `PaaS` or `SaaS`. |
| `provider` | Who runs it, e.g. `SURF`. |
| `landscape`, `perspective` | Optional. MaLDReTH stages and GORC perspective, to override the crosswalk (below). |
| `practices` | Optional. Open science practices the service helps with, as ids of the SPII 2A taxonomy (`p103` = archiving & sharing data). Without it, the catalogue links a practice to the services at its stage. |
| `launchUrl` | Optional. Where the tool starts. |
| `checkAddress` | Optional. The address of the tool itself, where its machine interfaces are: the SPII Interoperability Assessment Tool (3B) looks up the API catalogue and the other well-known addresses relative to it. Without it, 3B checks the root of `launchUrl`, or else `webpage`. |
| `image` | Optional. The picture on the service's card (http(s)); the form takes the page's `og:image`. Without one the card shows the service's initials. |
| `filledInBy`, `filledInOn` | Who described the service and when (`YYYY-MM-DD`), as "Assessed by" and "Date" in the SPII 1B principles alignment tool. Published with the service. |

`categories` use the EEN vocabulary SERVICE_CLASSIFICATION (`service_classification-…`).

## API

`GET /api/services`, as in Appendix A: `keyword`, `from`, `quantity`, `order` (`asc`/`desc`), `sort` (`name`, `description`, `id`); the answer is `{total, from, to, results}`. The bundles are checked against the EEN's own pydantic model ([`api/eosc_model.py`](api/eosc_model.py), vendored from the specification, Apache 2.0) when the API starts. Docs at `/api/docs`. `GET /api/catalogue` gives all services, also those outside the EOSC Exchange, with their `catalogue` block for the catalogue UI; it is not part of the EEN interface.

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r api/requirements.txt pytest httpx pyyaml jsonschema "spii-check @ git+https://github.com/surf-ori/spii-3b-toolbox-shared-tools.git"
uvicorn api.app.main:app --reload    # http://127.0.0.1:8000/api/services
pytest
node test/test-xss.mjs               # the page with hostile data (Playwright with Chromium)
```

The [tests workflow](.github/workflows/test.yml) runs both on every push and pull request, and weekly (with the latest SPII 3B checks).

**The walk** ([`tools/walk.py`](tools/walk.py), weekly in [`walk.yml`](.github/workflows/walk.yml)) fills the catalogue by following the links that infrastructures publish about themselves, as SPII 3A Part C intends ("so that the network propagates itself"). From each service's address it reads the API catalogue and the home page's Signposting (G1.1), service descriptions with the EOSC profile (G1.2), data contracts with the tools at the other end (G1.4) and EOSC node files with their service catalogues (G1.7, G1.6). A service's own description gives an update of its `service` block; a description or catalogue entry of a service not yet here gives a new service, when it belongs to the Netherlands (a `.nl` web page, a SURF member as provider, or listed by a Dutch EOSC node). Nothing enters the catalogue by itself: the workflow opens one pull request with the proposals for a curator, each record saying where it was found (`catalogue.discovered`, `catalogue.updatedByWalk`; shown in the service's detail), and `docs/walk.json` has the whole route. The walk fetches only public http(s) addresses, follows `robots.txt`, stops at a host that refuses (401, 403, 429) and keeps to limits on depth, hosts and requests per host; `test/test_walk.py` walks a small made-up network. `python tools/walk.py --dry-run` shows what it would propose.

**One code, two jackets.** The catalogue is an app ([`app/`](app/): `catalogue.js`, `catalogue.html`, `catalogue.css`) in a jacket: [`index.html`](index.html) is the SURF jacket (the SURF design system, the EOSC Node name), and [SPII 2B](https://surf-ori.github.io/spii-2b-infrastructure-mapping/) is the SPII jacket ([its `index.html`](https://github.com/surf-ori/spii-2b-infrastructure-mapping/blob/main/index.html): the SPII design system, mapping infrastructures on the research landscape). A jacket loads its design system, `app/catalogue.css` and `app/catalogue.js`, sets `window.CATALOGUE.texts` (the texts in `catalogue.html` marked `data-text`) and gives an element `#catalogue-app`. The data are one: services, members, vocabularies and the issue form are always this repository's, and both jackets share the browser's drafts and own services. The tests run the page test in both jackets. In a jacket that loads the SPII journey bar (`spii-journey.js` of the SPII design system: 2B does, SURF does not), a service's detail has "Assess this infrastructure" and saving a description starts the journey; `#edit=<slug>` and `#map=<slug>` open that service in the form (at the stages for Map). Where `spii-export.js` is loaded too (2B), a service's detail has "Export the summary" (Word, PDF, JSON, Markdown of the joint summary across 2B, 1B and 3B), and the description of an imported summary is kept as one of this browser's own (unless it is the published one).

**Security.** Everything the page shows from data (service files, `catalogue.json`, the SPII 3B assessments, a page read by "Fill in") is escaped, and links are used only when they are http(s). `?api=` accepts only an API on this computer. `tools/add_service.py` refuses links that are not http(s) and e-mail addresses that are not plain. `GET /api/scrape` reads only public addresses (also after redirects) and passes on only http(s) links. CORS is open (`*`, GET and POST, never with credentials): the API is public, read-only and has no sign-in. `test/test-xss.mjs` serves a hostile service and assessment to the page and fails if anything runs.

The EEN registration URL is then `https://<host>/api` (planned: `https://services.eosc.nl/api`).

## Node discovery and DCAT

- [`.well-known/eosc-federation/node`](.well-known/eosc-federation/node): the EOSC Node Endpoint in the format of [EOSC Beyond D8.2, section 2.2.2](https://doi.org/10.5281/zenodo.17357992) (`node_endpoint`, `capabilities` with `capability_type`, `endpoint`, `version`), plus the Node Registry fields under `node_details` and the `api_spec`/`protocol` fields of the 2026 catalogue hackathon. The API serves the same file; it has to be published at `https://eosc.nl/.well-known/eosc-federation/node`.
- `GET /api/dcat` (experimental): the EOSC Exchange services as a `dcat:Catalog` in JSON-LD, following the hackathon's EEN-to-DCAT crosswalk ([aria-php/eosc-node](https://gitlab.com/aria-php/eosc-node)). The `een-*` vocabulary URIs come from that crosswalk and are not official yet.

## Crosswalk to the research landscape

`python tools/bundle.py > catalogue.json` bundles all services (also those outside the EOSC Exchange) for the catalogue UI. It adds `catalogue.landscape` (MaLDReTH stages, the short ids SPII 1B uses) and `catalogue.perspective` (`researcher-facing` or `enabling`) from the [SPII 2A taxonomy](https://surf-ori.github.io/spii-2a-landscape-researcher-journey/taxonomy/): each EOSC service class has `skos:broadMatch` links to stages; a service is researcher-facing when one of its classes that is not marked enabling lands on a researcher-facing stage. Pass a local copy of the taxonomy as the first argument to work offline.

## Catalogue UI

[`index.html`](index.html), live at https://surf-ori.github.io/eosc-services-catalog/: one page without a build step. It loads the services from the API (`GET /api/catalogue`: every service with its `catalogue` block, CORS open; `?api=<base>` picks another API, e.g. `?api=http://127.0.0.1:8000/api`). While the API is not online (develop mode) it falls back to the static `catalogue.json` next to the page (run `tools/bundle.py` again after changing a service). It also reads the SURF Design System and the SPII lifecycle wheel (`spii-wheel.js`, which loads the SPII 2A taxonomy itself). Choose a phase or a stage on the wheel, then one of its open science practices ([Bosman et al., 2026](https://doi.org/10.53962/m4v0-4jt6), placed on the lifecycle by the SPII 2A taxonomy), search, and filter on service model, perspective and provider; a card opens the details. `#<service>` (for example `#research-drive`) opens a service directly, and `?embed` hides the header for embedding. Check it locally with `python3 -m http.server`.

## Add your tool

`#add` on the catalogue page is a form that builds a service file. It can start from a web page: pick a SURF service from the list (grouped as on surf.nl) or give an address, and `GET /api/scrape?url=` ([`api/scrape.py`](api/scrape.py): Open Graph and meta tags, page language, role mail addresses, links to a manual, terms and privacy policy; only public http(s) addresses) fills in what the page says. The required fields still empty are highlighted. While the API is not online (develop mode), the SURF services come from [`surf-services.json`](surf-services.json), the list with each page already read (`python tools/surf_services.py > surf-services.json`, run again when surf.nl changes); other addresses then only fill in the web page. After that: EOSC category first, with stages suggested from the crosswalk and the open science practices of those stages to tick. It keeps a draft in the browser and can import and export the JSON. "Send as GitHub issue" opens the issue form [`add-service.yml`](.github/ISSUE_TEMPLATE/add-service.yml) with the JSON filled in. The workflow [`add-service.yml`](.github/workflows/add-service.yml) runs [`tools/add_service.py`](tools/add_service.py) on such an issue (label `new-service`): it checks the JSON against the EEN model, writes `services/<slug>.json`, rebuilds `catalogue.json` and opens a pull request for a maintainer to review. If the JSON is wrong it comments on the issue. The repository needs Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests".

The provider field suggests the members of SURF while you type, from [`surf-members.json`](surf-members.json): name, sector and, where ROR has it, the ROR id (`python tools/surf_members.py > surf-members.json` reads surf.nl and api.ror.org; run it again when the members change). For a member the record gets `catalogue.providerRor`. Another organisation can still be typed in.

Fields of the EEN service record carry the EOSC infinity symbol (`assets/eosc-mark.svg`, taken as vector from the EOSC Corporate Design Manual v1 (EOSC-A, 2022-09) with its official colours Lively Green #008691 and Mild Pink #ff5b7f; `eosc-mark.png` is a 64 px copy; both also the favicon). The logo belongs to the EOSC Association; it is used here as part of the SURF EOSC Node and not in the design system until EOSC-A supplies the files (logo@eosc.eu). Each (i) gives the official definition with its source and, written for this form, why the field helps researchers find the service.

"Save in this browser" keeps the service in `localStorage` (`eosc-catalogue.mine.v1`) and shows it in the catalogue for that person only, tagged "Only in this browser", or "Edited in this browser" when it has the id of a service from the API. A service's dialog has Edit (the form keeps its id, also when it is renamed), Duplicate ("Copy of …", a new id) and, for local services, Remove or Undo my changes. An issue whose id names an existing `services/<slug>.json` updates that file; the pull request is then titled "Update service".

**For machines.** The last part of the form gives the service a persistent identifier and makes the files for the provider's server. A PID (a Handle or a DOI, also pasted as a link) goes into the EEN record as `service.alternativeIdentifiers` and shows on the card's detail as a link to its resolver. The interfaces (API address, OpenAPI description, documentation), the MCP server and the data contracts go into `catalogue.interfaces` (SPII G2.4). From them the form makes, for the server of the tool: `/.well-known/api-catalog` (a Link Set, RFC 9727: the interfaces with their descriptions, the service description with the EOSC profile, the data contracts; SPII G1.1, G1.2, G1.4), the service description it points to (`eosc-service.json`, or where the provider puts it), `/.well-known/security.txt` (RFC 9116, from the security contact; G1.7), the `<link>` lines for the home page and the server settings for the content type and CORS (G1.8). Checked with the SPII 3B check (`spii_check`) on a test site serving these files: G1.1, G1.2, G1.4, G1.7 (security.txt) and G1.8 come out valid.

**PIDs minted by SURF.** Where the API is configured for a PID service ([`api/pid.py`](api/pid.py): `PID_API`, `PID_PREFIX`, `PID_USER`, `PID_PASSWORD`, `PID_MINT_TOKEN`), `GET /api/pid` says so and the form offers "Ask for one" (`catalogue.requestPid`). A PID is permanent, so nobody mints from the form: once a maintainer has merged the service, the workflow [Mint PIDs](.github/workflows/mint-pid.yml) runs [`tools/mint_pid.py`](tools/mint_pid.py) (`--requested`, or given slugs) and proposes the Handles in a pull request; operators can also call `POST /api/services/{slug}/pid` with `Authorization: Bearer <PID_MINT_TOKEN>` (not reachable from other sites: CORS lets no Authorization header through). It speaks the Handle REST API that SURF's PID service (Handle, ePIC) offers, never overwrites (`?overwrite=false`), and takes the suffix from the service id (`SVC-<SLUG>`), so asking twice gives the same Handle. The handle record holds the URL it resolves to and a metadata record after [PIDINST](https://docs.pidinst.org/) (RDA), read for services: Identifier, SchemaVersion, LandingPage, Name, Owner (provider, ROR), Description, ServiceType (the EOSC categories, as PIDINST's InstrumentType), RelatedIdentifier and AlternateIdentifier. Tested against a fake Handle server ([`test/test_pid.py`](test/test_pid.py)); not yet against SURF's service, which needs a prefix and credentials.

`assets/screenshots/` holds screenshots used as a card picture when a service's page has no good sharing picture (taken at 1280 × 720 with Playwright); `catalogue.image` points to them on GitHub Pages.

## SPII interoperability guidelines

The catalogue is also a worked example of the [SPII interoperability guidelines](https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/) (3A, draft 0.3): an API catalogue at [`.well-known/api-catalog`](.well-known/api-catalog) (RFC 9727, also served by the API at `/.well-known/api-catalog` and `/api`), its own service description [`services/eosc-services-catalog.json`](services/eosc-services-catalog.json) (not in the EOSC Exchange, so not sent to the EEN), a data contract for the exchange with the EEN in [`contracts/`](contracts/) (ODCS v3.2.0), [`codemeta.json`](codemeta.json), and Signposting links in `index.html`. For AI agents (G4): an MCP server at `/mcp` on the API (tools `find_services` and `get_service`, [`api/mcp_server.py`](api/mcp_server.py)), its Server Card ([`agents/server-card.json`](agents/server-card.json), at `/mcp/server-card`), an ARD manifest ([`.well-known/ard.json`](.well-known/ard.json)) and the terms for AI use as RSL ([`license.xml`](license.xml), named in [`robots.txt`](robots.txt)). The checks are those of the [SPII 3B assessment tool](https://github.com/surf-ori/spii-3b-toolbox-shared-tools) (package `spii_check`); [`docs/spii-report.json`](docs/spii-report.json) is this catalogue's report, checked as it will be online (`python tools/spii_report.py > docs/spii-report.json`). Where the catalogue sits on the SPII landscape, what is done and what is not: [`docs/spii-interoperability.md`](docs/spii-interoperability.md).

## SPII assessments

The catalogue is step 1 of three SPII tools that flow into each other:

1. **Describe.** A service is described once, here.
2. **Assess.** The [SPII Interoperability Assessment Tool (3B)](https://surf-ori.github.io/spii-3b-toolbox-shared-tools/), a proof of concept, checks every service each week against the [SPII Interoperability Guidelines](https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/). It takes the service's description from this catalogue (G2) and its address (`checkAddress`, else the root of `launchUrl`, else `webpage`), and runs its checks ([`spii_check`](https://github.com/surf-ori/spii-3b-toolbox-shared-tools/tree/main/spii_check)). It writes each report also in the report format of the [SPII 1B alignment tool](https://surf-ori.github.io/spii-1b-principles-alignment-tool/), with the guidelines as a framework. A person then assesses there what cannot be checked automatically, and the principles.
3. **Feed back.** The service's dialog in the catalogue shows its assessment (section "How it works with other tools"), read from the 3B index (`reports/index.json`), with links to the full report and to 1B.

## Other folders

- `vocabularies/`: the EEN controlled vocabularies (SERVICE_CLASSIFICATION, SCIENTIFIC_DOMAIN, TARGET_USER, ACCESS_MODE, TRL, ORDER_TYPE) as linked from EEN Guidelines V7.2, copied on 10 December 2026 from [EOSC-Lot-1/een-resource-catalogue-docs](https://github.com/EOSC-Lot-1/een-resource-catalogue-docs/tree/eosc/vocabularies) (ORDER_TYPE from [madgeek-arc/resource-catalogue-docs](https://github.com/madgeek-arc/resource-catalogue-docs/tree/master/vocabularies)). The form takes its labels and the (i) explanations from them.

- `scraper/`, `api/data/v3/surf-services-all-v3.json`, `ckanext-scheming/`: the earlier v3 scraper, its output and the CKAN profile. Not yet updated to V7.2 (card 7 of the plan).
- `specs/`: earlier versions of the EEN specification and its vocabularies; `specs/odcs/` the JSON schema of the Open Data Contract Standard v3.2.0 (Apache 2.0, bitol-io); `specs/mcp/` the MCP Server Card schema (Apache 2.0, modelcontextprotocol/experimental-ext-server-card).
- `logo/`: the SURF EOSC Node logo.

## Licence

MIT, see [`LICENSE`](LICENSE). `api/eosc_model.py`: Apache 2.0 (EOSC-Lot-1).
