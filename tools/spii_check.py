"""Check an infrastructure against the SPII interoperability guidelines from its address alone.

Follows section 9 of the SPII 3A guidelines (draft 0.3): start from an address, fetch the API catalogue and
what it links, and report per guideline: `valid` (found and valid), `invalid` (found but not valid),
`not-found` or `not-applicable`, with what was fetched and observed. The report is JSON, keyed by guideline
id, so the Interoperability Assessment Tool (SPII 3B) can read it or take the checks over.

    python tools/spii_check.py https://surf-ori.github.io/eosc-services-catalog/ > report.json
    python tools/spii_check.py --local      # this repository: the site from its files, the API in-process

Well-known addresses are resolved against the address as given (pass the host root for RFC 8615).
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
GUIDELINES = "https://surf-ori.github.io/spii-3a-capabilities-interoperability/guidelines/"
ODCS_SCHEMA = ROOT / "specs" / "odcs" / "odcs-json-schema-v3.2.0.json"
STAGES = {"conceptualise", "plan", "fund", "collect", "process", "analyse", "store", "publish",
          "preserve", "share", "access", "transform", "assessment"}  # SPII 2A: MaLDReTH M01-M12 and S13
EEN_REQUIRED = ["id", "name", "webpage", "description", "scientificDomains", "categories", "targetUsers",
                "languageAvailabilities", "trl", "orderType"]  # SPII 3A G2.1
CONTRACT_FIELDS = {  # SPII 3A G3.2 -> where an ODCS contract says it
    "research object type": lambda c: "spiiResearchObjectType" in custom(c),
    "interaction type": lambda c: "spiiInteractionType" in custom(c),
    "research activities": lambda c: "spiiResearchActivities" in custom(c),
    "format and schema": lambda c: bool(c.get("schema")),
    "endpoint": lambda c: any(s.get("location") for s in c.get("servers", [])),
    "access": lambda c: "access" in custom(c),
    "licence": lambda c: "licence" in custom(c) or "license" in custom(c),
    "quality and freshness": lambda c: bool(c.get("slaProperties")) or any(s.get("quality") for s in c.get("schema", [])),
    "owner and contact": lambda c: bool(c.get("team") or c.get("support")),
    "version and change policy": lambda c: bool(c.get("version")) and "changePolicy" in custom(c),
}


@dataclass
class Response:
    url: str
    status: int  # 0: not reached
    type: str = ""
    text: str = ""

    def json(self):
        return json.loads(self.text)


def http_fetch(url: str) -> Response:
    try:
        with urlopen(Request(url, headers={"User-Agent": "spii-check"}), timeout=10) as r:
            return Response(url, r.status, r.headers.get("content-type", ""), r.read().decode("utf-8", "replace"))
    except HTTPError as e:
        return Response(url, e.code, e.headers.get("content-type", ""))
    except (URLError, OSError, ValueError) as e:
        return Response(url, 0, text=str(e))


def local_fetch(site: str = "https://surf-ori.github.io/eosc-services-catalog/"):
    """This repository as it will be online: `site` from the files (served as GitHub Pages does), the API hosts in-process."""
    import mimetypes

    sys.path.insert(0, str(ROOT))
    from fastapi.testclient import TestClient
    from api.app.main import app
    client = TestClient(app)

    def fetch(url: str) -> Response:
        if url.startswith(site):
            path = ROOT / (url[len(site):].split("#")[0] or "index.html")
            if not path.is_file():
                return Response(url, 404)
            return Response(url, 200, mimetypes.guess_type(path.name)[0] or "application/octet-stream", path.read_text(encoding="utf-8"))
        m = re.match(r"https://(services\.eosc\.nl|eosc\.nl)(/.*)", url)
        if m and (m[1] == "services.eosc.nl" or m[2].startswith("/.well-known/eosc-federation/")):
            r = client.get(m[2], follow_redirects=False)
            return Response(url, r.status_code, r.headers.get("content-type", ""), r.text)
        return Response(url, 0, text="not fetched in local mode")
    return fetch


class Links(HTMLParser):
    """The <link> elements of a page: {rel: [attributes, ...]}."""

    def __init__(self):
        super().__init__()
        self.links: dict[str, list[dict]] = {}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel"):
            for rel in a["rel"].split():
                self.links.setdefault(rel, []).append(a)


def custom(contract: dict) -> dict:
    return {p.get("property"): p.get("value") for p in contract.get("customProperties", [])}


def result(gid, level, title, verdict, url="", observed="", warnings=()):
    return {"guideline": gid, "level": level, "title": title, "verdict": verdict, "url": url,
            "observed": observed, "warnings": list(warnings)}


def check(address: str, fetch=http_fetch) -> dict:
    address = address if address.endswith("/") else address + "/"
    out = []
    home = fetch(address)
    page = Links()
    page.feed(home.text if home.status == 200 else "")
    signposts = {rel: [urljoin(address, a["href"]) for a in v] for rel, v in page.links.items()}

    # G1.1 API catalogue
    cat_url = urljoin(address, ".well-known/api-catalog")
    cat = fetch(cat_url)
    linkset, apis = [], []
    if cat.status != 200:
        out.append(result("G1.1", "critical", "API catalogue", "not-found", cat_url, f"HTTP {cat.status}"))
    else:
        try:
            linkset = cat.json()["linkset"]
            apis = [e for e in linkset if not e["anchor"].endswith("/.well-known/api-catalog")]
            undescribed = [e["anchor"] for e in apis if not (e.get("service-desc") or e.get("service-doc"))]
            warn = [] if "application/linkset+json" in cat.type else [f"served as {cat.type or 'no type'}; RFC 9727 asks application/linkset+json"]
            out.append(result("G1.1", "critical", "API catalogue", "invalid" if undescribed or not apis else "valid", cat_url,
                              f"{len(apis)} interfaces; without service-desc or service-doc: {undescribed or 'none'}", warn))
        except (ValueError, KeyError, TypeError) as e:
            out.append(result("G1.1", "critical", "API catalogue", "invalid", cat_url, f"not a Link Set: {e}"))

    def links(rel, anchor_end=None):
        return [l for e in linkset if anchor_end is None or e["anchor"].endswith(anchor_end) for l in e.get(rel, [])]

    # G1.2 / G2 service description
    described = [l["href"] for l in links("describedby", "/.well-known/api-catalog") if "eosc-service-catalogues-specs" in l.get("profile", "")]
    desc_url = (described or [u for u in signposts.get("describedby", []) if u.endswith(".json")] or [""])[0]
    desc = fetch(desc_url) if desc_url else Response("", 404)
    bundle = None
    if desc.status == 200:
        try:
            bundle = desc.json()
        except ValueError:
            pass
    both = bool(described) and desc_url in signposts.get("describedby", []) + [urljoin(address, u) for u in described]
    out.append(result("G1.2", "critical", "Service description linked", "not-found" if not desc_url else "valid" if bundle and both else "invalid",
                      desc_url, f"from the API catalogue: {bool(described)}; from the home page: {any(u.endswith('.json') for u in signposts.get('describedby', []))}; HTTP {desc.status}"))
    if bundle is None:
        for gid, lvl, t in [("G2.1", "critical", "EOSC service profile"), ("G2.2", "critical", "Service classification"),
                            ("G2.3", "important", "Place on the landscape"), ("G2.4", "important", "Machine interfaces in the description")]:
            out.append(result(gid, lvl, t, "not-found", desc_url))
    else:
        service, own = bundle.get("service", {}), bundle.get("catalogue", {})
        missing = [f for f in EEN_REQUIRED if not service.get(f)]
        observed = f"required fields missing: {missing or 'none'}"
        try:
            sys.path.insert(0, str(ROOT))
            from api.eosc_model import ServiceBundle
            ServiceBundle.model_validate({"id": bundle.get("id"), "service": service})
            observed += "; validates against the EEN model v2.0.0"
        except ImportError:
            observed += "; EEN model not available, required fields only"
        except ValueError as e:
            missing.append(str(e).splitlines()[0])
        out.append(result("G2.1", "critical", "EOSC service profile", "invalid" if missing else "valid", desc_url, observed))
        cats = [c.get("category", "") for c in service.get("categories", [])]
        out.append(result("G2.2", "critical", "Service classification", "valid" if cats and all(c.startswith("service_classification-") for c in cats) else "invalid", desc_url, ", ".join(cats)))
        stages = own.get("landscape", [])
        out.append(result("G2.3", "important", "Place on the landscape", "not-found" if not stages else "valid" if set(stages) <= STAGES else "invalid",
                          desc_url, f"stages: {stages}; research object types: {own.get('researchObjectTypes', 'not given')}"))
        iface = own.get("interfaces", {})
        out.append(result("G2.4", "important", "Machine interfaces in the description", "valid" if iface.get("apiCatalog") else "not-found", desc_url, json.dumps(iface)))

    # G1.3 Signposting on the landing page
    wanted = ["cite-as", "describedby", "item", "license", "type", "author"]
    found = [r for r in wanted if r in signposts]
    out.append(result("G1.3", "important", "Signposting", "valid" if {"describedby", "license"} <= set(found) else "invalid" if found else "not-found",
                      address, f"found: {found}", [f"no {r}" for r in wanted if r not in found]))

    # G1.4, G3.1, G3.2 data contracts
    contract_urls = [l["href"] for l in links("describedby") if "open-data-contract-standard" in l.get("profile", "") or ".odcs." in l["href"]]
    out.append(result("G1.4", "important", "Data contracts listed", "valid" if contract_urls else "not-found", cat_url, f"{len(contract_urls)} contract(s)"))
    for url in contract_urls:
        r = fetch(url)
        try:
            import yaml
            contract = yaml.safe_load(r.text) if r.status == 200 else None
        except Exception as e:  # noqa: BLE001 - any parse failure is the verdict
            contract, r.text = None, str(e)
        if contract is None:
            out.append(result("G3.1", "critical", "Data contract (ODCS)", "invalid" if r.status == 200 else "not-found", url, f"HTTP {r.status}"))
            continue
        try:
            import jsonschema
            schema = json.loads(ODCS_SCHEMA.read_text(encoding="utf-8"))
            errors = [f"{e.json_path}: {e.message}" for e in jsonschema.validators.validator_for(schema)(schema).iter_errors(contract)]
        except ImportError:
            errors = [] if {"apiVersion", "kind", "id", "version"} <= set(contract) else ["apiVersion, kind, id or version missing"]
        out.append(result("G3.1", "critical", "Data contract (ODCS)", "invalid" if errors else "valid", url,
                          f"ODCS {contract.get('apiVersion')}; schema errors: {errors[:3] or 'none'}"))
        gaps = [k for k, ok in CONTRACT_FIELDS.items() if not ok(contract)]
        out.append(result("G3.2", "critical", "Contract contents", "invalid" if gaps else "valid", url, f"missing: {gaps or 'none'}"))

    # A1 and G2.6: the interfaces answer, OpenAPI and DCAT
    descs = sorted({l["href"] for l in links("service-desc")})
    ok = []
    for url in descs:
        r = fetch(url)
        try:
            ok.append(r.status == 200 and "openapi" in r.json())
        except ValueError:
            ok.append(False)
    out.append(result("A1", "critical", "Metadata retrievable through a documented API", "valid" if ok and all(ok) else "invalid" if descs else "not-found",
                      ", ".join(descs), f"OpenAPI documents that parse: {sum(ok)} of {len(descs)}"))
    dcat_note, dcat_ok = "no DCAT catalogue among the interfaces", None
    for e in apis:
        r = fetch(e["anchor"])
        if r.status == 200 and "ld+json" in r.type:
            body = r.json()
            svc = body.get("dcat:service", {})
            dcat_ok = body.get("@type") == "dcat:Catalog" and bool(svc.get("dcat:endpointURL")) and bool(svc.get("dcat:endpointDescription"))
            dcat_note = f"{e['anchor']}: dcat:Catalog with a dcat:DataService, endpoint URL and description: {dcat_ok}"
            break
    code = [l["href"] for l in links("describedby") if "codemeta" in l.get("profile", "")]
    code_ok = bool(code) and fetch(code[0]).status == 200
    out.append(result("G2.6", "important", "DCAT for services, CodeMeta for software",
                      "valid" if dcat_ok and code_ok else "not-found" if dcat_ok is None and not code else "invalid",
                      cat_url, f"{dcat_note}; CodeMeta: {code[0] if code_ok else 'not found'}"))

    # G1.5 inbox, G1.7 registered well-known addresses, EOSC node file, G4 agents
    inbox = signposts.get("http://www.w3.org/ns/ldp#inbox", [])
    out.append(result("G1.5", "important", "An inbox for notifications", "valid" if inbox else "not-found", address, f"ldp:inbox: {inbox or 'none'}"))
    for name, title in [("resourcesync", "ResourceSync"), ("void", "VoID"), ("openid-configuration", "OpenID Connect discovery"),
                        ("oauth-protected-resource", "OAuth protected resource metadata"), ("security.txt", "security.txt")]:
        url = urljoin(address, ".well-known/" + name)
        r = fetch(url)
        valid = r.status == 200 and ("Contact:" in r.text if name == "security.txt" else r.text.strip() != "")
        out.append(result(f"G1.7 {name}", "useful", title, "valid" if valid else "invalid" if r.status == 200 else "not-applicable", url,
                          f"HTTP {r.status} (a 404 means the function is not offered)"))
    url = urljoin(address, ".well-known/eosc-federation/node")
    r = fetch(url)
    if r.status != 200:
        out.append(result("G1.7 eosc-federation/node", "useful", "EOSC Node discovery file", "not-applicable", url, f"HTTP {r.status}: not an EOSC Node"))
    else:
        try:
            node = r.json()
            caps = node.get("capabilities", [])
            bad = [c for c in caps if not {"capability_type", "endpoint", "version"} <= set(c)]
            answers = [f"{c['endpoint']}: HTTP {fetch(c['endpoint']).status}" for c in caps if c.get("endpoint")]
            out.append(result("G1.7 eosc-federation/node", "useful", "EOSC Node discovery file",
                              "valid" if node.get("node_endpoint") and caps and not bad else "invalid", url,
                              f"{len(caps)} capabilities (EOSC Beyond D8.2 fields: {'all' if not bad else 'missing in ' + str(len(bad))})", answers))
        except ValueError as e:
            out.append(result("G1.7 eosc-federation/node", "useful", "EOSC Node discovery file", "invalid", url, str(e)))
    mcp = [l for l in links("service-desc") + links("describedby") if "mcp" in (l.get("type", "") + l["href"]).lower()]
    ard = [u for u in (urljoin(address, ".well-known/" + n) for n in ("ard.json", "agent-card.json")) if fetch(u).status == 200]
    out.append(result("G4.2", "useful", "Agent access pointed to", "valid" if mcp or ard else "not-found", cat_url, f"MCP in the API catalogue: {len(mcp)}; {ard or 'no ard.json or agent-card.json'}"))
    robots = fetch(urljoin(address, "robots.txt"))
    rsl = re.findall(r"(?im)^license:\s*(\S+)", robots.text if robots.status == 200 else "")
    out.append(result("G4.5", "useful", "Terms for AI use (RSL)", "valid" if rsl else "not-found", robots.url, f"License: lines in robots.txt: {rsl or 'none'}"))

    verdicts = [r["verdict"] for r in out]
    return {"subject": address, "guidelines": GUIDELINES, "guidelinesVersion": "draft 0.3",
            "checkedOn": datetime.now(timezone.utc).isoformat(timespec="seconds"), "checker": "tools/spii_check.py",
            "summary": {v: verdicts.count(v) for v in ("valid", "invalid", "not-found", "not-applicable")}, "results": out}


def main(args):
    local = "--local" in args
    args = [a for a in args if a != "--local"]
    address = args[0] if args else "https://surf-ori.github.io/eosc-services-catalog/"
    json.dump(check(address, local_fetch(address) if local else http_fetch), sys.stdout, indent=2, ensure_ascii=False)
    print()


if __name__ == "__main__":
    main(sys.argv[1:])
