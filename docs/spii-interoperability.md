# The catalogue as an SPII reference implementation

This catalogue follows the [SPII interoperability guidelines](https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/)
(deliverable 3A, draft 0.3, 11 December 2026) as far as they apply to a service catalogue, without changing
what the EOSC EU Node (EEN) harvests. It is meant as a worked example for other Dutch infrastructures.

## Where the catalogue sits on the landscape

On the [SPII 2A landscape](https://surf-ori.github.io/spii-2a-landscape-researcher-journey/taxonomy/), the
catalogue is a **Discover** tool: researchers use it to find services before and while they plan their
research. Its stages are therefore **Conceptualise** (M01) and **Plan** (M02), set in
`services/eosc-services-catalog.json` (`catalogue.landscape`), with the researcher-facing GORC perspective.

- The 2A taxonomy places the tool class *Discover* under Conceptualise and Collect. For a *service*
  catalogue, Plan fits better than Collect: choosing storage, compute and a repository is a planning
  decision, the one a data management plan asks for.
- Its EOSC service class, *Publishing & Discovery*, lists "service catalogues" explicitly, but the
  crosswalk takes that class to Publish and Share. That fits a research product catalogue (such as the
  Netherlands Research Portal), where research outputs are published and shared, not a catalogue of
  services. So the file overrides the crosswalk.
- The catalogue also has an enabling side: its API feeds the EOSC Federation (GORC "workflows and
  middleware"). The `perspective` field holds one value, so the file gives the researcher-facing one.
- It serves no research object type of 2A: services are not a GORC research object. The data contract
  says so (`spiiResearchObjectType: service`).

These three points are proposals for the 2A taxonomy.

## What is implemented, per guideline

| Guideline | Level | In this repository |
|---|---|---|
| G1.1 API catalogue | critical | [`.well-known/api-catalog`](../.well-known/api-catalog), a Link Set (RFC 9727) of the four interfaces, each with its OpenAPI description or documentation. The API serves it as `application/linkset+json` at `/.well-known/api-catalog` and at `/api`, the base URL in the node file. |
| G1.2 Service description | critical | [`services/eosc-services-catalog.json`](../services/eosc-services-catalog.json), linked from the API catalogue and from `index.html` with `describedby`. |
| G1.3 Signposting | important | `index.html` has `api-catalog`, `describedby` (service description, CodeMeta) and `license`. No `cite-as` (no PID yet) and no `item` per service (services have no landing page of their own yet; plan, "Later"). |
| G1.4 Partners | important | The data contract is listed in the API catalogue; it names the EOSC EU Node as the consumer. |
| G1.7 EOSC node file | useful | `.well-known/eosc-federation/node`, unchanged. |
| G2.1, G2.2 EOSC profile and classification | critical | The catalogue describes itself as an EOSC service bundle, class Publishing & Discovery. `eoscExchange` is false, so the API to the EEN does not list it (only EOSC Exchange services). |
| G2.3 Place on the landscape | important | `catalogue.landscape`: conceptualise, plan. |
| G2.4 Machine interfaces | important | `catalogue.interfaces`: the API catalogue and the data contract. |
| G2.6 DCAT, CodeMeta | important | `GET /api/dcat` describes its `dcat:DataService` with `dcat:endpointDescription` (the OpenAPI document); [`codemeta.json`](../codemeta.json) describes the software. |
| G3.1, G3.2 Data contract | critical | [`contracts/een-service-bundles.odcs.yaml`](../contracts/een-service-bundles.odcs.yaml), ODCS v3.2.0, for the one exchange the catalogue offers (service bundles to the EEN), with the G3.2 fields as custom properties (`spiiInteractionType`, `spiiResearchActivities`, `spiiResearchObjectType`, `spiiConsumers`, `licence`, `access`, `changePolicy`). Validated against the ODCS JSON schema, vendored in `specs/odcs/` (Apache 2.0). |
| A1 Retrievable metadata | critical | The OpenAPI document of the API, linked as `service-desc`. |
| G4.1 MCP server | useful | `/mcp` on the API ([`api/mcp_server.py`](../api/mcp_server.py), the official MCP Python SDK): streamable HTTP, stateless, read-only, no sign-in. Tools `find_services` (keyword, stage, practice) and `get_service`. Speaks MCP 2026-07-28 (`server/discover`) and, for older clients, 2025-11-25 (`initialize`). |
| G4.2 Pointers | useful | An MCP Server Card ([`agents/server-card.json`](../agents/server-card.json), served at `/mcp/server-card`, valid against the Server Card schema vendored in `specs/mcp/`, Apache 2.0) linked as `service-desc` of `/mcp` in the API catalogue; an ARD manifest at [`.well-known/ard.json`](../.well-known/ard.json) (ARD v0.91) with `<link rel="ard">` in `index.html`; `catalogue.interfaces.mcp` in the service description. |
| G4.3 Contracts behind the tools | useful | Each tool carries `_meta` `nl.eosc/dataContract`, pointing to the second contract, [`contracts/catalogue-records.odcs.yaml`](../contracts/catalogue-records.odcs.yaml) (`GET /api/catalogue` and the MCP tools). |
| G4.5 Terms for AI use | useful | [`license.xml`](../license.xml) (RSL 1.0): every use permitted, with attribution under the MIT licence; named by `License:` in [`robots.txt`](../robots.txt) and by `<link rel="license" type="application/rsl+xml">`. |

Not done, on purpose or for later:

- **G1.5, G3.6 inbox and notifications:** the catalogue makes no hand-overs by notification. A COAR Notify
  inbox to announce new services could come later.
- **G1.7 security.txt, sign-in (section 7):** the API is public and read-only, so there is no sign-in to
  describe. `security.txt` needs SURF's security contact and belongs on `eosc.nl`; not added.
- **G4.4 OAuth:** not applicable. The MCP server is public and read-only, like the API; nothing to sign in for.
  If load becomes a problem, rate limits belong on the web server in front of it.
- **G4.6 Croissant:** not applicable; the catalogue holds no datasets for machine learning.
- **G4.7 Traceable agent work:** not applicable yet; no agent writes to the catalogue. If agents ever propose
  services through "Add your tool", the issue should record which tool or model filled it in.
- **robots.txt and ard.json on the host root:** on GitHub Pages they sit under `/eosc-services-catalog/`, not at
  the root of `surf-ori.github.io`, so crawlers that only read the root do not see them. The API serves both at
  its own root, so on `services.eosc.nl` they are where they belong.
- **ResourceSync, VoID:** not offered.

## EOSC compatibility

Nothing the EEN reads has changed: `GET /api/services` and `/.well-known/eosc-federation/node` give exactly
the same JSON as before (compared before and after this change), and `test/test_api.py` and
`test/test_federation.py` still pass. `GET /api/dcat` gained one property (`dcat:endpointDescription`);
`GET /api` now answers with the API catalogue instead of a 404. The MCP server and the agent files are new
routes next to these; the EEN does not read them.

## The checks (SPII 3B)

The checks began here and since 14 December 2026 live in the SPII 3B assessment tool, package
[`spii_check`](https://github.com/surf-ori/spii-3b-toolbox-shared-tools/tree/main/spii_check). It checks an
infrastructure from its address, the way section 9 of the guidelines describes: it fetches the home page and
`/.well-known/api-catalog`, follows the links to the service description, contracts, OpenAPI and DCAT, and
tries the registered well-known addresses. [`tools/spii_report.py`](../tools/spii_report.py) runs it on this
catalogue as it will be online (the site from the files, the API in-process, G2.1 against the EEN model):

```bash
pip install "spii-check @ git+https://github.com/surf-ori/spii-3b-toolbox-shared-tools.git"
python -m spii_check https://example.org/ > report.json   # any address
python tools/spii_report.py > docs/spii-report.json      # this repository, as it will be online
```

The report is JSON, one result per guideline id:

```json
{"guideline": "G1.1", "level": "critical", "title": "API catalogue", "verdict": "valid",
 "url": "…/.well-known/api-catalog", "observed": "4 interfaces; …", "warnings": ["served as application/octet-stream; …"]}
```

`verdict` is one of the four outcomes of section 9: `valid` (found and valid), `invalid` (found but not
valid), `not-found` and `not-applicable`. The report has a `summary` count and states the guideline version.
[`spii-report.json`](spii-report.json) is this catalogue's own report, kept with it as section 9 asks;
`test/test_spii.py` fails when it is out of date and requires `valid` for every guideline listed above.

The result fields follow
the EOSC hackathon *Discover* tool (rule, verdict, what was observed); mapping them onto the Data Quality
Vocabulary or FAIR-IF, as the guidelines suggest, is the next step once 3B chooses.

Two findings from running it here: GitHub Pages serves `.well-known/api-catalog` as
`application/octet-stream` (the API serves the right type; on `eosc.nl` the web server needs a setting), and
the guidelines name no link relation for data contracts. The API catalogue uses `describedby` with the ODCS
`profile`, one answer to the open question in G1.

*Written with AI assistance (Claude Code).*
