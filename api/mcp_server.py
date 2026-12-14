"""MCP server of the catalogue (SPII 3A G4.1): AI agents find services the way the catalogue page does.

Streamable HTTP at `/mcp`, stateless, read-only, no sign-in: the same public data as `GET /api/catalogue`.
Every tool names the data contract it delivers under (G4.3) in `_meta`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal, Optional

from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = "https://surf-ori.github.io/eosc-services-catalog/contracts/catalogue-records.odcs.yaml"
META = {"nl.eosc/dataContract": CONTRACT}
READ_ONLY = ToolAnnotations(readOnlyHint=True, openWorldHint=False)
Stage = Literal["conceptualise", "plan", "fund", "collect", "process", "analyse", "store", "publish",
                "preserve", "share", "access", "transform", "assessment"]

server = MCPServer(
    "SURF EOSC Node service catalogue",
    instructions="Find research services of the Dutch EOSC Node for a stage of the research lifecycle "
    "(SPII 2A landscape, MaLDReTH stages), an open science practice (SPII 2A ids such as p103) or a keyword. "
    "find_services gives short records; get_service gives the full EOSC service bundle.",
)


def catalogue() -> list[dict]:
    """Read on every call, so a rebuilt catalogue.json shows without a restart."""
    return json.loads((ROOT / "catalogue.json").read_text(encoding="utf-8"))


def short(b: dict) -> dict:
    s, c = b["service"], b["catalogue"]
    return {"id": b["id"], "name": s["name"], "tagline": s.get("tagline"), "webpage": s["webpage"],
            "launchUrl": c.get("launchUrl"), "stages": c.get("landscape", []), "perspective": c.get("perspective"),
            "practices": c.get("practices", []), "serviceModel": c.get("serviceModel"), "provider": c.get("provider"),
            "eoscExchange": c.get("eoscExchange", False)}


@server.tool(annotations=READ_ONLY, meta=META)
def find_services(keyword: Optional[str] = None, stage: Optional[Stage] = None,
                  practice: Optional[str] = None, limit: int = 10) -> list[dict]:
    """Services that match all given filters: a keyword in name, description, tagline or tags; a lifecycle
    stage; an open science practice id (p001-p237). Without filters, all services. Sorted by name."""
    k = (keyword or "").casefold()
    hits = [b for b in catalogue()
            if (not k or k in " ".join([b["service"]["name"], b["service"]["description"], b["service"].get("tagline") or "",
                                        *b["service"].get("tags", [])]).casefold())
            and (not stage or stage in b["catalogue"].get("landscape", []))
            and (not practice or practice in b["catalogue"].get("practices", []))]
    return [short(b) for b in sorted(hits, key=lambda b: b["service"]["name"].casefold())][:max(1, min(limit, 100))]


@server.tool(annotations=READ_ONLY, meta=META)
def get_service(id: str) -> dict:
    """The full record of one service: its EOSC service bundle and the catalogue block (stages, practices,
    provider). `id` is the bundle id (surf-node:servicebundle:research-drive) or its last part (research-drive)."""
    for b in catalogue():
        if id in (b["id"], b["id"].rsplit(":", 1)[-1]):
            return b
    raise ValueError(f"No service with id {id!r}. find_services lists the ids.")


def http_app():
    """A fresh Starlette app and session manager; the SDK runs a manager once, so build one per app start.
    Origin and Host are not restricted: a public, read-only server without credentials, like the API (CORS *)."""
    return server.streamable_http_app(streamable_http_path="/mcp", stateless_http=True, json_response=True,
                                      transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))
