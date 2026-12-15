"""The walk (tools/walk.py) on a small network of made-up sites: what it follows, proposes, leaves and refuses."""

import copy
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import walk  # noqa: E402
from api.eosc_model import ServiceBundle  # noqa: E402
from spii_check import Response  # noqa: E402

TEMPLATE = json.loads((ROOT / "services" / "research-drive.json").read_text(encoding="utf-8"))
EOSC = "https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0"


def bundle(sid, name, webpage, **service):
    b = copy.deepcopy(TEMPLATE)
    b["id"] = sid
    b["service"].update(id=sid, name=name, webpage=webpage, **service)
    return b


ALPHA = bundle("surf-node:servicebundle:alpha", "Alpha", "https://alpha.example.nl/")
KNOWN = [ALPHA]
alpha_own = copy.deepcopy(ALPHA)["service"] | {"tagline": "Alpha, now with a new tagline"}

SITES = {  # url -> (status, body); everything else is a 404
    "https://alpha.example.nl/": (200, '<link rel="api-catalog" href="/.well-known/api-catalog">'),
    "https://alpha.example.nl/.well-known/api-catalog": (200, json.dumps({"linkset": [
        {"anchor": "https://alpha.example.nl/.well-known/api-catalog",
         "describedby": [{"href": "https://alpha.example.nl/service.json", "profile": EOSC}],
         "item": [{"href": "https://partner.example.nl/.well-known/api-catalog"}, {"href": "http://127.0.0.1/admin"}]},
        {"anchor": "https://alpha.example.nl/api", "describedby": [{"href": "https://alpha.example.nl/c.odcs.yaml", "profile": "https://github.com/bitol-io/open-data-contract-standard"}]},
    ]})),
    "https://alpha.example.nl/service.json": (200, json.dumps({"id": "x", "service": alpha_own})),
    "https://alpha.example.nl/c.odcs.yaml": (200, "apiVersion: v3.2.0\nkind: DataContract\nservers:\n  - server: partner\n    location: https://beta.example.nl/api\n"),
    "https://alpha.example.nl/.well-known/eosc-federation/node": (200, json.dumps({"node_details": {"name": "Example NL node", "country": "NL"}, "capabilities": [
        {"capability_type": "Service Catalogue", "endpoint": "https://node.example.org/api", "protocol": "REST"}]})),
    "https://node.example.org/api/services?quantity=200": (200, json.dumps({"results": [
        bundle("other:alpha", "Alpha", "https://alpha.example.nl/"),                         # ours, listed elsewhere
        bundle("other:gamma", "Gamma Repository", "https://gamma.example.com/"),             # in scope: listed by a Dutch node
        bundle("other:broken", "Broken", "javascript:alert(1)"),                             # not valid
    ]})),
    "https://partner.example.nl/": (200, "<title>Partner</title>"),
    "https://partner.example.nl/.well-known/api-catalog": (200, json.dumps({"linkset": [
        {"anchor": "https://partner.example.nl/.well-known/api-catalog", "describedby": [{"href": "https://partner.example.nl/service.json", "profile": EOSC}],
         "item": [{"href": "https://alpha.example.nl/.well-known/api-catalog"}, {"href": "https://refuser.example.nl/.well-known/api-catalog"},
                  {"href": "https://foreign.example.de/.well-known/api-catalog"}]}]})),
    "https://partner.example.nl/service.json": (200, json.dumps(bundle("p:1", "Partner Tool", "https://partner.example.nl/"))),
    "https://beta.example.nl/robots.txt": (200, "User-agent: *\nDisallow: /\n"),
    "https://refuser.example.nl/": (403, ""),
    "https://foreign.example.de/": (200, ""),
    "https://foreign.example.de/.well-known/api-catalog": (200, json.dumps({"linkset": [
        {"anchor": "https://foreign.example.de/.well-known/api-catalog", "describedby": [{"href": "https://foreign.example.de/s.json", "profile": EOSC}]}]})),
    "https://foreign.example.de/s.json": (200, json.dumps(bundle("f:1", "Foreign Tool", "https://foreign.example.de/"))),
}


def run(**limits):
    asked = []

    def fetch(url, body=None, headers=None):
        asked.append(url)
        if url.startswith("http://127.0.0.1"):
            return Response(url, 0, text="not a public address")
        status, text = SITES.get(url, (404, ""))
        return Response(url, status, "application/json" if text[:1] in "{[" else "text/html", text)

    w = walk.Walk(fetch, KNOWN, members=set(), limits={"delay": 0, **limits}, model=ServiceBundle).run([("https://alpha.example.nl/", "seed")])
    return w, asked


def test_new_services_from_a_partner_and_from_a_dutch_node():
    w, _ = run()
    assert {n["service"]["name"]: n["source"]["scope"] for n in w.new.values()} == {
        "Partner Tool": "web page in .nl", "Gamma Repository": "listed by an EOSC node in the Netherlands"}
    assert w.new["partner-tool"]["source"]["via"] == "own description"


def test_an_update_only_from_the_services_own_description():
    w, _ = run()
    assert list(w.updates) == ["surf-node:servicebundle:alpha"]
    assert w.updates["surf-node:servicebundle:alpha"]["fields"] == {"tagline": "Alpha, now with a new tagline"}
    assert w.elsewhere == [{"slug": "alpha", "catalogue": "Example NL node", "url": "https://node.example.org/api/services?quantity=200"}]


def test_what_is_not_proposed_and_why():
    w, asked = run()
    why = {s["name"]: s["why"] for s in w.skipped}
    assert why["Foreign Tool"] == "outside the Netherlands (scope)"
    assert why["Broken"].startswith("its description is not valid")
    assert "https://beta.example.nl/api" not in asked and any(t.get("skipped") == "robots.txt asks not to" for t in w.trail)  # robots.txt
    assert w.refused == {"refuser.example.nl"} and not any(u.startswith("https://refuser.example.nl/.well-known") for u in asked)
    assert asked.count("https://alpha.example.nl/") == 1  # partner links back: no second visit


def test_limits_hold():
    w, asked = run(hosts=2)
    assert len({walk.urlsplit(u).hostname for u in asked}) <= 2


def test_proposals_keep_the_catalogue_block_and_say_where_they_come_from(monkeypatch, tmp_path):
    (tmp_path / "services").mkdir()
    (tmp_path / "services" / "alpha.json").write_text(json.dumps(ALPHA), encoding="utf-8")
    monkeypatch.setattr(walk, "ROOT", tmp_path)
    w, _ = run()
    files = {p.name: b for p, b in walk.proposals(w, "2026-12-15")}
    assert set(files) == {"alpha.json", "partner-tool.json", "gamma-repository.json"}
    assert files["alpha.json"]["catalogue"] == {**ALPHA["catalogue"], "updatedByWalk": {"from": "https://alpha.example.nl/service.json", "fields": ["tagline"], "on": "2026-12-15"}}
    new = files["partner-tool.json"]
    assert new["id"] == new["service"]["id"] == "surf-node:servicebundle:partner-tool"
    assert new["catalogue"]["discovered"]["from"] == "https://partner.example.nl/service.json" and new["catalogue"]["eoscExchange"] is False
    ServiceBundle.model_validate({"id": new["id"], "service": new["service"]})
    text = walk.summary(w)
    assert "Partner Tool" in text and "alpha: tagline" in text and "refuser.example.nl" in text


@pytest.mark.parametrize("url", ["file:///etc/passwd", "javascript:alert(1)", "ftp://x.example.nl/"])
def test_only_http_addresses(url):
    w, asked = run()
    assert w.allowed(url) == "not an http(s) address"


def test_each_address_once_per_walk():
    w, asked = run()
    assert len(asked) == len(set(asked))
