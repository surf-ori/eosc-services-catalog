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

`categories` use the EEN vocabulary SERVICE_CLASSIFICATION (`service_classification-…`).

## API

`GET /api/services`, as in Appendix A: `keyword`, `from`, `quantity`, `order` (`asc`/`desc`), `sort` (`name`, `description`, `id`); the answer is `{total, from, to, results}`. The bundles are checked against the EEN's own pydantic model ([`api/eosc_model.py`](api/eosc_model.py), vendored from the specification, Apache 2.0) when the API starts. Docs at `/api/docs`.

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r api/requirements.txt pytest httpx
uvicorn api.app.main:app --reload    # http://127.0.0.1:8000/api/services
pytest
```

The EEN registration URL is then `https://<host>/api` (planned: `https://services.eosc.nl/api`).

## Crosswalk to the research landscape

`python tools/bundle.py > site/services.json` bundles all services (also those outside the EOSC Exchange) for the catalogue UI. It adds `catalogue.landscape` (MaLDReTH stages, the short ids SPII 1B uses) and `catalogue.perspective` (`researcher-facing` or `enabling`) from the [SPII 2A taxonomy](https://surf-ori.github.io/spii-2a-landscape-researcher-journey/taxonomy/): each EOSC service class has `skos:broadMatch` links to stages; a service is researcher-facing when one of its classes that is not marked enabling lands on a researcher-facing stage. Pass a local copy of the taxonomy as the first argument to work offline.

## Other folders

- `scraper/`, `api/data/v3/surf-services-all-v3.json`, `ckanext-scheming/`: the earlier v3 scraper, its output and the CKAN profile. Not yet updated to V7.2 (card 7 of the plan).
- `specs/`: earlier versions of the EEN specification and its vocabularies.
- `logo/`: the SURF EOSC Node logo.

## Licence

MIT, see [`LICENSE`](LICENSE). `api/eosc_model.py`: Apache 2.0 (EOSC-Lot-1).
