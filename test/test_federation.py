"""Node discovery file and the experimental DCAT view (card 2)."""

import json

from fastapi.testclient import TestClient

from api.app.main import BUNDLES, NODE_FILE, app

client = TestClient(app)


def test_node_endpoint_has_the_d82_fields_and_is_served():
    node = json.loads(NODE_FILE.read_text(encoding="utf-8"))
    assert node["node_endpoint"].endswith("/.well-known/eosc-federation/node")
    assert {"name", "url", "logo", "description", "country", "legal_entity", "legal_entity_url"} <= set(node["node_details"])
    assert len(node["node_details"]["description"]) <= 1000
    for c in node["capabilities"]:
        assert {"capability_type", "endpoint", "version"} <= set(c)
    assert client.get("/.well-known/eosc-federation/node").json() == node


def test_dcat_lists_only_the_exchange_services():
    r = client.get("/api/dcat")
    assert r.headers["content-type"] == "application/ld+json"
    body = r.json()
    assert body["@type"] == "dcat:Catalog"
    assert [x["dcterms:identifier"] for x in body["dcat:resource"]] == [b.service.id for b in BUNDLES]
    rd = next(x for x in body["dcat:resource"] if x["dcterms:identifier"].endswith(":research-drive"))
    assert "een-cat:storage_services" in rd["dcterms:type"]
    assert rd["eosc:technologyReadinessLevel"] == "een-trl:8"


def test_catalogue_for_the_ui_has_every_service_and_allows_other_origins():
    r = client.get("/api/catalogue", headers={"Origin": "https://surf-ori.github.io"})
    assert r.headers["access-control-allow-origin"] == "*"
    assert len(r.json()) == len(list((NODE_FILE.parents[2] / "services").glob("*.json")))
    assert all("landscape" in b["catalogue"] for b in r.json())
