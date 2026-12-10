"""SURF EOSC Node service catalogue API, as the EEN asks in Guidelines V7.2 (Appendix A and B)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, Query
from fastapi.responses import RedirectResponse

from api.eosc_model import PagingServiceBundle, ServiceBundle

SERVICES_DIR = Path(__file__).resolve().parents[2] / "services"


def load_bundles(directory: Path = SERVICES_DIR) -> list[ServiceBundle]:
    """The services marked for the EOSC Exchange. A file that does not fit the EEN model stops the start."""
    files = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(directory.glob("*.json"))]
    return [ServiceBundle.model_validate(f) for f in files if f.get("catalogue", {}).get("eoscExchange")]


BUNDLES = load_bundles()

app = FastAPI(
    title="SURF EOSC Node service catalogue",
    version="4.0.0",
    description="The service catalogue of the SURF EOSC Node, harvested by the EOSC EU Node "
    "(EEN Guidelines V7.2: `GET /services` with the service bundle of Appendix B).",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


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


@app.get("/healthz", include_in_schema=False)
def health() -> dict:
    return {"status": "ok"}


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("/api/docs")
