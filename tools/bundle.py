"""Bundle services/*.json into one JSON list for the catalogue UI, on stdout.

Each service gets `catalogue.landscape` (MaLDReTH stages, short ids as in SPII 1B) and
`catalogue.perspective` (GORC: researcher-facing or enabling), crosswalked from its EOSC
service classes through the SPII 2A taxonomy, unless the service file sets them itself.

    python tools/bundle.py [taxonomy.jsonld or URL] > site/services.json
"""

import json
import sys
from pathlib import Path
from urllib.request import urlopen

TAXONOMY = "https://surf-ori.github.io/spii-2a-landscape-researcher-journey/taxonomy/research-landscape.jsonld"
SERVICES = Path(__file__).resolve().parents[1] / "services"
VOCAB = "service_classification-"


def ids(node, key):
    v = node.get(key, [])
    return [x["@id"] for x in (v if isinstance(v, list) else [v])]


def short(uri):
    return uri.rsplit("#", 1)[-1]


def crosswalk(taxonomy):
    """EOSC category id -> (stages, enabling?), matched on the class label, e.g. 'Compute Services'."""
    graph = {n["@id"]: n for n in taxonomy["@graph"]}
    out = {}
    for n in graph.values():
        if "/eosc-service-classification#" in n["@id"]:
            label = n["skos:prefLabel"]["@value"].replace(" & ", "_").replace(" ", "_").lower()
            out[VOCAB + label] = (
                [short(i) for i in ids(n, "skos:broadMatch")],
                any(i.endswith("gorc-perspective#enabling") for i in ids(n, "skos:relatedMatch")),
            )
    audience = {short(k): {short(a) for a in ids(n, "dct:audience")} for k, n in graph.items() if "dct:audience" in n}
    return out, audience


def enrich(bundle, walk, audience):
    cat = bundle.setdefault("catalogue", {})
    hits = [walk.get(c["category"], ([], False)) for c in bundle["service"]["categories"]]
    if "landscape" not in cat:
        cat["landscape"] = list(dict.fromkeys(s for stages, _ in hits for s in stages))
    if "perspective" not in cat:  # researcher-facing when a class that is not enabling itself lands on such a stage
        facing = any(not enabling and "researcher-facing" in audience.get(s, ()) for stages, enabling in hits for s in stages)
        cat["perspective"] = "researcher-facing" if facing else "enabling"
    return bundle


def main(source=TAXONOMY):
    with (urlopen(source) if source.startswith("http") else open(source, encoding="utf-8")) as f:
        walk, audience = crosswalk(json.load(f))
    bundles = [enrich(json.loads(p.read_text(encoding="utf-8")), walk, audience) for p in sorted(SERVICES.glob("*.json"))]
    json.dump(bundles, sys.stdout, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    main(*sys.argv[1:])
