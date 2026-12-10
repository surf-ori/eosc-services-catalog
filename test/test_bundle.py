"""The crosswalk from EOSC service classes to MaLDReTH stages and GORC perspective."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import bundle  # noqa: E402

T = "https://example.org/rl"
TAXONOMY = {"@graph": [
    {"@id": T + "#analyse", "dct:audience": [{"@id": T + "/gorc-perspective#researcher-facing"}]},
    {"@id": T + "#store", "dct:audience": [{"@id": T + "/gorc-perspective#enabling"}]},
    {"@id": T + "/eosc-service-classification#compute", "skos:prefLabel": {"@value": "Compute Services"},
     "skos:broadMatch": [{"@id": T + "#analyse"}], "skos:relatedMatch": [{"@id": T + "/gorc-perspective#enabling"}]},
    {"@id": T + "/eosc-service-classification#gateways", "skos:prefLabel": {"@value": "Science Gateways"},
     "skos:broadMatch": {"@id": T + "#analyse"}},
]}


def service(*classes, **catalogue):
    return {"service": {"categories": [{"category": "service_classification-" + c} for c in classes]}, "catalogue": catalogue}


def test_crosswalk():
    walk, audience = bundle.crosswalk(TAXONOMY)
    enabling = bundle.enrich(service("compute_services"), walk, audience)["catalogue"]
    assert enabling == {"landscape": ["analyse"], "perspective": "enabling"}
    facing = bundle.enrich(service("compute_services", "science_gateways"), walk, audience)["catalogue"]
    assert facing == {"landscape": ["analyse"], "perspective": "researcher-facing"}
    kept = bundle.enrich(service("compute_services", landscape=["store"], perspective="x"), walk, audience)["catalogue"]
    assert kept == {"landscape": ["store"], "perspective": "x"}
