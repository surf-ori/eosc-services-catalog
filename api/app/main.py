"""SURF EOSC Node service catalogue API, as the EEN asks in Guidelines V7.2 (Appendix A and B)."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

import hmac

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse

from api import mcp_server, pid, scrape
from api.eosc_model import PagingServiceBundle, ServiceBundle

ROOT = Path(__file__).resolve().parents[2]
SERVICES_DIR = ROOT / "services"
NODE_FILE = ROOT / ".well-known" / "eosc-federation" / "node"
API_CATALOG_FILE = ROOT / ".well-known" / "api-catalog"
AGENTS_DIR = ROOT / "agents"
CATALOGUE_FILE = ROOT / "catalogue.json"


def load_bundles(directory: Path = SERVICES_DIR) -> list[ServiceBundle]:
    """The services marked for the EOSC Exchange. A file that does not fit the EEN model stops the start."""
    files = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(directory.glob("*.json"))]
    return [ServiceBundle.model_validate(f) for f in files if f.get("catalogue", {}).get("eoscExchange")]


BUNDLES = load_bundles()


class MCPEndpoint:
    """`/mcp`: the MCP server (api/mcp_server.py) of the current app start, see `lifespan`."""
    app = None

    async def __call__(self, scope, receive, send):
        await self.app(scope, receive, send)


MCP = MCPEndpoint()


@asynccontextmanager
async def lifespan(_):
    MCP.app = mcp_server.http_app()
    async with mcp_server.server.session_manager.run():
        yield


app = FastAPI(
    lifespan=lifespan,
    title="SURF EOSC Node service catalogue",
    version="4.0.0",
    description="The service catalogue of the SURF EOSC Node, harvested by the EOSC EU Node "
    "(EEN Guidelines V7.2: `GET /services` with the service bundle of Appendix B).",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


app.router.add_route("/mcp", MCP, methods=["GET", "POST", "DELETE"], include_in_schema=False)

# A public, read-only API: any page (the catalogue UI on GitHub Pages or eosc.nl, an embed, the SPII 3B check in
# the browser) may read it, and call the MCP server (POST /mcp with its JSON-RPC headers; SPII G1.8). Without
# credentials: no cookies or sign-in ever go along, and nothing here changes data, so another site gains nothing
# that it could not do from a server.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_credentials=False,
                   allow_headers=["Content-Type", "Accept", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Session-Id"], max_age=600)


@app.get("/api/catalogue", tags=["catalogue"], summary="All services with the catalogue block, for the catalogue UI")
def get_catalogue() -> FileResponse:
    """Every service (also those outside the EOSC Exchange) with `catalogue`: stages, perspective, practices
    (`tools/bundle.py`). Not part of the EEN interface; the EEN reads `/api/services`."""
    return FileResponse(CATALOGUE_FILE, media_type="application/json")


@app.get("/api/scrape", tags=["catalogue"], summary="Read a service's web page into a partial service bundle")
def get_scrape(url: str = Query(..., description="The service's web page (http or https, public address)")) -> dict:
    """For the "Add your tool" form: the fields the page gives about itself (`api/scrape.py`)."""
    try:
        return scrape.scrape(scrape.fetch(url), url)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    except OSError as e:
        raise HTTPException(502, f"The page could not be read: {e}") from e


@app.get("/api/pid", tags=["pid"], summary="Whether this API mints PIDs for services, and with which prefix")
def get_pid_service() -> dict:
    cfg = pid.Config.from_env()
    return {"minting": bool(cfg and cfg.token), "kind": "Handle (PIDINST record, read for services)", "prefix": cfg.prefix if cfg else None,
            "provider": "SURF PID service (Handle, ePIC)" if cfg else None}


@app.post("/api/services/{slug}/pid", tags=["pid"], summary="Mint the PID of a service in the catalogue (operators only)")
def mint_pid(slug: str, authorization: str = Header(default="")) -> dict:
    """A PID is permanent, so only the operators mint (Authorization: Bearer PID_MINT_TOKEN), only for a service in
    the catalogue, and asking twice gives the same handle. The caller writes it into the service file."""
    cfg = pid.Config.from_env()
    if not cfg or not cfg.token:
        raise HTTPException(503, "This API does not mint PIDs (no PID service configured).")
    if not hmac.compare_digest(authorization.encode(), ("Bearer " + cfg.token).encode()):
        raise HTTPException(401, "Minting needs the operators' token.")
    bundle = next((b for b in json.loads(CATALOGUE_FILE.read_text(encoding="utf-8")) if pid.slug_of(b) == slug), None)
    if bundle is None:
        raise HTTPException(404, "No service with that id in the catalogue.")
    try:
        return pid.mint(bundle, cfg)
    except pid.PidError as e:
        raise HTTPException(502, str(e)) from None


@app.get("/api/services", response_model=PagingServiceBundle, response_model_exclude_none=True, tags=["services"])
def get_services(
    keyword: Optional[str] = Query(None, description="Keyword in name, description, tagline or tags"),
    from_: int = Query(0, alias="from", ge=0, description="Starting index in the result set"),
    quantity: int = Query(10, ge=1, le=1000, description="Quantity to be fetched"),
    order: Literal["asc", "desc"] = "asc",
    sort: Literal["name", "description", "id"] = "name",
) -> dict:
    hits = BUNDLES
    if keyword:
        k = keyword.casefold()
        hits = [b for b in hits if k in " ".join([b.service.name, b.service.description,
                                                   b.service.tagline or "", *(b.service.tags or [])]).casefold()]
    hits = sorted(hits, key=lambda b: getattr(b.service, sort).casefold(), reverse=order == "desc")
    page = hits[from_:from_ + quantity]
    return {"total": len(hits), "from": from_, "to": from_ + len(page), "results": page}


# Experimental DCAT view, following the EEN-to-DCAT crosswalk of the EOSC catalogue hackathon
# (gitlab.com/aria-php/eosc-node, EENDCATCrosswalk.js), so the hackathon tools can read it.
EEN = "https://open-science-cloud.ec.europa.eu/vocab/een/"
DCAT_CONTEXT = {
    "dcat": "http://www.w3.org/ns/dcat#", "dcterms": "http://purl.org/dc/terms/",
    "foaf": "http://xmlns.com/foaf/0.1/", "schema": "https://schema.org/",
    "eosc": "https://open-science-cloud.ec.europa.eu/ns/eosc#",
    **{f"een-{k}": EEN + v for k, v in {"cat": "category/", "domain": "scientific-domain/", "user": "target-user/",
                                         "trl": "trl/", "order": "order-type/"}.items()},
    **{k: {"@type": "@id"} for k in ["dcat:landingPage", "dcat:theme", "dcterms:type", "dcterms:audience",
                                     "dcterms:language", "eosc:technologyReadinessLevel", "eosc:orderType",
                                     "foaf:homepage", "dcat:endpointURL", "dcat:endpointDescription",
                                     "dcterms:conformsTo"]},
}


def concept(prefix: str, term) -> str:
    """`service_classification-storage_services` → `een-cat:storage_services`."""
    return f"{prefix}:{getattr(term, 'value', term).split('-', 1)[-1]}"


@app.get("/api/dcat", tags=["services"], summary="The catalogue as DCAT JSON-LD (experimental)")
def get_dcat(request: Request) -> JSONResponse:
    base = str(request.base_url)
    resources = [{
        "@id": f"{base}api/services/{s.id}", "@type": ["dcat:Resource", "schema:Service"],
        "dcterms:identifier": s.id, "dcterms:title": s.name, "dcterms:description": s.description,
        "dcat:landingPage": s.webpage,
        "dcat:theme": [concept("een-domain", d.scientificDomain) for d in s.scientificDomains or []],
        "dcterms:type": [concept("een-cat", c.category) for c in s.categories or []],
        "dcterms:audience": [concept("een-user", u) for u in s.targetUsers or []],
        "dcterms:language": [f"http://id.loc.gov/vocabulary/iso639-1/{getattr(l, 'value', l).lower()}" for l in s.languageAvailabilities or []],
        "eosc:technologyReadinessLevel": concept("een-trl", s.trl),
        "eosc:orderType": concept("een-order", s.orderType),
    } for s in (b.service for b in BUNDLES)]
    return JSONResponse({
        "@context": DCAT_CONTEXT, "@id": f"{base}api/dcat", "@type": "dcat:Catalog",
        "dcterms:title": "SURF EOSC Node service catalogue", "foaf:homepage": "https://eosc.nl",
        "dcat:service": {"@type": "dcat:DataService", "dcterms:title": "SURF EOSC Node service catalogue API",
                         "dcat:endpointURL": f"{base}api/services",
                         "dcat:endpointDescription": f"{base}api/openapi.json",
                         "dcterms:conformsTo": "https://doi.org/10.5281/zenodo.17513487"},
        "dcat:resource": resources,
    }, media_type="application/ld+json")


@app.get("/.well-known/eosc-federation/node", include_in_schema=False)
def node() -> FileResponse:
    """The EOSC Node Endpoint (EOSC Beyond D8.2, section 2.2.2), the same file GitHub Pages serves."""
    return FileResponse(NODE_FILE, media_type="application/json")


@app.get("/.well-known/api-catalog", include_in_schema=False)
@app.get("/api", include_in_schema=False)
def api_catalog() -> FileResponse:
    """The API catalogue (RFC 9727, SPII 3A G1.1): this host's interfaces, service description and data contract.
    Also at `/api`, the base URL registered in the EEN and the node file, so that address answers too."""
    return FileResponse(API_CATALOG_FILE, media_type='application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"')


# Agent access (SPII 3A G4): the MCP server card, the ARD manifest, and the terms for AI use (RSL) with robots.txt.
for path, file, kind in [("/mcp/server-card", AGENTS_DIR / "server-card.json", "application/mcp-server-card+json"),
                         ("/.well-known/ard.json", ROOT / ".well-known" / "ard.json", "application/json"),
                         ("/license.xml", ROOT / "license.xml", "application/rsl+xml"),
                         ("/robots.txt", ROOT / "robots.txt", "text/plain")]:
    app.add_api_route(path, lambda file=file, kind=kind: FileResponse(file, media_type=kind), include_in_schema=False)


@app.get("/healthz", include_in_schema=False)
def health() -> dict:
    return {"status": "ok"}


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("/api/docs")
