"""SPII interoperability guidelines (3A draft 0.3) on this catalogue, and that the EOSC interfaces stay as they were.

The checks are those of the SPII 3B Interoperability Assessment Tool (package spii_check, see tools/spii_report.py).
"""

import json

import pytest
from fastapi.testclient import TestClient

from api.app.main import BUNDLES, ROOT, app
from tools import spii_report

client = TestClient(app)
REPORT = spii_report.report()
VERDICTS = {r["guideline"]: r["verdict"] for r in REPORT["results"]}
IMPLEMENTED = ["G1.1", "G1.2", "G1.3", "G1.4", "G1.8", "G2.1", "G2.2", "G2.3", "G2.4", "G2.6", "G3.1", "G3.2", "A1",
               "G1.7 eosc-federation/node", "G4.1", "G4.2", "G4.3", "G4.5"]


@pytest.mark.parametrize("guideline", IMPLEMENTED)
def test_guideline_is_met(guideline):
    assert VERDICTS[guideline] == "valid", next(r for r in REPORT["results"] if r["guideline"] == guideline)


def test_report_is_machine_readable_and_keyed_by_guideline():
    assert len(VERDICTS) == len(REPORT["results"])
    assert set(VERDICTS.values()) <= {"valid", "invalid", "not-found", "not-applicable"}
    assert all({"guideline", "level", "title", "verdict", "url", "observed", "warnings"} <= set(r) for r in REPORT["results"])


def test_published_report_is_up_to_date():
    published = json.loads((ROOT / "docs" / "spii-report.json").read_text(encoding="utf-8"))
    assert published["results"] == REPORT["results"], \
        "run: python tools/spii_report.py > docs/spii-report.json"


def test_api_catalogue_is_served_as_a_linkset_also_at_the_registered_base():
    r = client.get("/.well-known/api-catalog")
    assert r.headers["content-type"].startswith("application/linkset+json")
    assert client.get("/api").json() == r.json()


def test_the_catalogue_itself_stays_out_of_the_eosc_exchange():
    ids = {b["id"] for b in client.get("/api/services", params={"quantity": 1000}).json()["results"]}
    assert "surf-node:servicebundle:eosc-services-catalog" not in ids
    assert ids == {b.id for b in BUNDLES}
