"""The catalogue API against the EEN Guidelines V7.2 (Appendix A and B)."""

import json

import pytest
from fastapi.testclient import TestClient

from api.app.main import SERVICES_DIR, app
from api.eosc_model import ServiceBundle

client = TestClient(app)
FILES = sorted(SERVICES_DIR.glob("*.json"))


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.stem)
def test_every_service_file_fits_the_een_model(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    bundle = ServiceBundle.model_validate(data)
    assert bundle.id == bundle.service.id == data["id"]
    assert path.stem == bundle.id.rsplit(":", 1)[1]


def test_paging_shape_and_only_eosc_exchange_services():
    body = client.get("/api/services", params={"quantity": 2}).json()
    exchange = [p for p in FILES if json.loads(p.read_text())["catalogue"]["eoscExchange"]]
    assert set(body) == {"total", "from", "to", "results"}
    assert (body["total"], body["from"], body["to"]) == (len(exchange), 0, 2)
    assert "catalogue" not in body["results"][0]
    all_ids = {b["id"] for b in client.get("/api/services", params={"quantity": 100}).json()["results"]}
    assert "surf-node:servicebundle:snellius" not in all_ids


def test_keyword_sort_and_order():
    names = [b["service"]["name"] for b in client.get("/api/services", params={"order": "desc"}).json()["results"]]
    assert names == sorted(names, key=str.casefold, reverse=True)
    hits = client.get("/api/services", params={"keyword": "CLOUD"}).json()["results"]
    assert [b["service"]["name"] for b in hits] == ["SURF Research Cloud"]


def test_rejects_unknown_sort_field():
    assert client.get("/api/services", params={"sort": "trl"}).status_code == 422


def test_the_mcp_server_may_be_called_from_another_site():
    """SPII G1.8: the preflight of a browser before POST /mcp is allowed, without credentials."""
    r = client.options("/mcp", headers={"Origin": "https://surf-ori.github.io", "Access-Control-Request-Method": "POST",
                                        "Access-Control-Request-Headers": "content-type, accept, mcp-protocol-version, mcp-method"})
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "*"
    assert "POST" in r.headers["access-control-allow-methods"]
    assert "access-control-allow-credentials" not in r.headers
    assert client.options("/mcp", headers={"Origin": "https://x.example", "Access-Control-Request-Method": "DELETE"}).status_code == 400
