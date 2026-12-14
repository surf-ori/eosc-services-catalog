"""The MCP server for AI agents (SPII 3A G4), in both protocol eras, and that it leaves the EOSC interfaces alone."""

import json

import pytest
from fastapi.testclient import TestClient

from api.app.main import AGENTS_DIR, ROOT, app

ACCEPT = {"Accept": "application/json, text/event-stream"}
MODERN = {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # the lifespan starts the MCP server
        yield c


def call(client, method, **params):
    headers = {**ACCEPT, "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": method}
    if "name" in params:
        headers["Mcp-Name"] = params["name"]
    r = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": {**params, "_meta": MODERN}})
    assert r.status_code == 200, r.text
    return r.json()["result"]


def test_discover_and_tools_name_their_data_contract(client):
    assert "2026-07-28" in call(client, "server/discover")["supportedVersions"]
    tools = call(client, "tools/list")["tools"]
    assert [t["name"] for t in tools] == ["find_services", "get_service"]
    assert all(t["_meta"]["nl.eosc/dataContract"].endswith("catalogue-records.odcs.yaml") for t in tools)
    assert all(t["annotations"]["readOnlyHint"] for t in tools)


def test_find_services_filters_like_the_catalogue_page(client):
    hits = call(client, "tools/call", name="find_services", arguments={"stage": "plan"})["structuredContent"]["result"]
    catalogue = json.loads((ROOT / "catalogue.json").read_text(encoding="utf-8"))
    assert {h["id"] for h in hits} == {b["id"] for b in catalogue if "plan" in b["catalogue"]["landscape"]}
    assert call(client, "tools/call", name="find_services", arguments={"keyword": "snellius"})["structuredContent"]["result"][0]["name"] == "Snellius"


def test_get_service_by_short_id_and_unknown_id(client):
    full = json.loads(call(client, "tools/call", name="get_service", arguments={"id": "research-drive"})["content"][0]["text"])
    assert full["id"] == "surf-node:servicebundle:research-drive" and "catalogue" in full
    assert call(client, "tools/call", name="get_service", arguments={"id": "nope"})["isError"]


def test_clients_of_the_2025_11_25_era_still_work(client):
    r = client.post("/mcp", headers=ACCEPT, json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}})
    assert r.json()["result"]["protocolVersion"] == "2025-11-25"


def test_server_card_ard_and_rsl_are_served_with_their_types(client):
    assert client.get("/mcp/server-card").json() == json.loads((AGENTS_DIR / "server-card.json").read_text(encoding="utf-8"))
    assert client.get("/mcp/server-card").headers["content-type"] == "application/mcp-server-card+json"
    assert client.get("/.well-known/ard.json").json()["entries"][0]["url"] == "https://services.eosc.nl/mcp/server-card"
    assert client.get("/license.xml").headers["content-type"].startswith("application/rsl+xml")
    assert "License: " in client.get("/robots.txt").text
