"""The walk: fill the catalogue by following the links that infrastructures publish about themselves.

SPII 3A, Part C: each tool states its own interfaces and exchanges, "so that the network propagates itself, like
DNS on the internet" (G1.1 API catalogue, G1.2 service description, G1.4 interoperability partners, G1.6 routing
tables, G1.7 the EOSC node file). The walk starts at the services of this catalogue and follows:

- the API catalogue (`/.well-known/api-catalog`, RFC 9727) and the home page's Signposting (`api-catalog`,
  `describedby`): to the service's own description and to its partners;
- a service description with the EOSC profile: the service's own bundle. For a service in the catalogue it is an
  update (only the `service` block, which the service itself owns); otherwise a new service;
- data contracts (ODCS): the locations of their servers, the tools at the other end (G1.4);
- the EOSC node file (`/.well-known/eosc-federation/node`): its Service Catalogue capabilities, whose `/services`
  give the bundles of other services.

Nothing enters the catalogue by itself. New services and updates are written as proposals (`services/<slug>.json`)
that the workflow (`.github/workflows/walk.yml`) puts in one pull request for a curator; `docs/walk.json` says what
was walked, what was found and why. New services are kept to the Netherlands (SCOPE below); the others are listed.

Polite and safe: only public http(s) addresses (spii_check.public, also after redirects), robots.txt is followed, a
refusal (401, 403, 429) ends the walk at that host, and there are limits on depth, hosts and requests per host.

    python tools/walk.py            # walk, write docs/walk.json and the proposals, print a summary (Markdown)
    python tools/walk.py --dry-run  # walk and print, write nothing
"""

from __future__ import annotations

import json
import re
import sys
import time
from collections import deque
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
SITE = "https://surf-ori.github.io/eosc-services-catalog/"
EOSC_PROFILE = "eosc-service-catalog"  # describedby profile of an EOSC service bundle (github.com/EOSC-Lot-1/eosc-service-catalog...)
ODCS_PROFILE = "open-data-contract-standard"
REFUSED = (401, 403, 429)
SERVICE_URLS = ["webpage", "logo", "userManual", "termsOfUse", "privacyPolicy", "accessPolicy"]  # as tools/add_service.py
LIMITS = {"depth": 3, "hosts": 60, "per_host": 25, "bundles_per_catalogue": 200, "delay": 0.5}


def SCOPE(bundle: dict, source: dict, members: set[str]) -> str:
    """Why a new service belongs in this catalogue (the Netherlands), or "" when it does not."""
    host = (urlsplit(bundle["service"].get("webpage", "")).hostname or "").lower()
    if host.endswith(".nl"):
        return "web page in .nl"
    if (bundle.get("catalogue", {}).get("provider") or "").strip().lower() in members:
        return "provider is a member of SURF"
    if source.get("country") == "NL":
        return "listed by an EOSC node in the Netherlands"
    return ""


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links: list[dict] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel") and a.get("href"):
            self.links.append(a)


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")[:60] or "service"


def norm_url(u: str) -> str:
    p = urlsplit(u or "")
    return (p.hostname or "").lower().removeprefix("www.") + p.path.rstrip("/")


class Walk:
    def __init__(self, fetch, services: list[dict], members: set[str], limits: dict | None = None, model=None, log=None):
        self.fetch, self.model, self.members = fetch, model, members
        self.limits = {**LIMITS, **(limits or {})}
        self.known = {b["id"]: b for b in services}
        self.by_url = {norm_url(b["service"].get("webpage", "")): b["id"] for b in services if b["service"].get("webpage")}
        self.by_name = {b["service"]["name"].strip().lower(): b["id"] for b in services}
        self.visited, self.hosts, self.robots, self.refused, self.cache = set(), {}, {}, set(), {}
        self.trail: list[dict] = []
        self.new: dict[str, dict] = {}
        self.updates: dict[str, dict] = {}
        self.elsewhere: list[dict] = []
        self.skipped: list[dict] = []
        self.log = log or (lambda *a: None)

    # ---------- polite fetching ----------
    def allowed(self, url: str) -> str:
        """"" when the walk may fetch url, else the reason."""
        p = urlsplit(url)
        host = (p.hostname or "").lower()
        if p.scheme not in ("http", "https") or not host:
            return "not an http(s) address"
        if host in self.refused:
            return "the host refused the walk earlier"
        if self.hosts.get(host, 0) >= self.limits["per_host"]:
            return "enough requests to this host for one walk"
        if host not in self.hosts and len(self.hosts) >= self.limits["hosts"]:
            return "enough hosts for one walk"
        if host not in self.robots:
            r = self.fetch(f"{p.scheme}://{p.netloc}/robots.txt")
            self.hosts[host] = self.hosts.get(host, 0) + 1
            rp = RobotFileParser()
            rp.parse(r.text.splitlines() if r.status == 200 else [])
            self.robots[host] = rp
        return "" if self.robots[host].can_fetch("spii-check", url) else "robots.txt asks not to"

    def get(self, url: str, why: str, origin: str):
        if url in self.cache:  # each address once per walk (many services share a host, and its well-known addresses)
            return self.cache[url]
        reason = self.allowed(url)
        if reason:
            self.trail.append({"url": url, "why": why, "from": origin, "skipped": reason})
            return None
        host = urlsplit(url).hostname.lower()
        if self.hosts.get(host) and self.limits["delay"]:
            time.sleep(self.limits["delay"])
        self.hosts[host] = self.hosts.get(host, 0) + 1
        r = self.fetch(url)
        self.trail.append({"url": url, "why": why, "from": origin, "status": r.status})
        if r.status in REFUSED:
            self.refused.add(host)
        self.cache[url] = r
        return r

    def get_json(self, url, why, origin):
        r = self.get(url, why, origin)
        if not r or r.status != 200:
            return None
        try:
            return json.loads(r.text)
        except ValueError:
            return None

    # ---------- the walk ----------
    def run(self, seeds: list[tuple[str, str]]):
        queue = deque((address, 0, origin) for address, origin in seeds)
        while queue:
            address, depth, origin = queue.popleft()
            key = address.rstrip("/")
            if key in self.visited or depth > self.limits["depth"]:
                continue
            self.visited.add(key)
            for nxt in self.visit(address, origin):
                queue.append((nxt, depth + 1, address))
        return self

    def visit(self, address: str, origin: str) -> list[str]:
        """Read what an address says about itself; return the addresses it points to."""
        out: list[str] = []
        home = self.get(address, "address", origin)
        if not home or home.status in REFUSED:
            return out
        page = Links()
        if home.status == 200 and "html" in (home.type or "html"):
            page.feed(home.text)
        rels = lambda rel: [urljoin(address, a["href"]) for a in page.links if rel in a["rel"].split()]
        cat_urls = list(dict.fromkeys(rels("api-catalog") + [urljoin(address, "/.well-known/api-catalog")]))
        for u in rels("describedby"):
            if u.endswith(".json"):
                self.description(u, address, own=True)
        for cat_url in cat_urls[:2]:
            cat = self.get_json(cat_url, "API catalogue (G1.1)", address)
            if not isinstance(cat, dict) or not isinstance(cat.get("linkset"), list):
                continue
            for entry in cat["linkset"]:
                if not isinstance(entry, dict):
                    continue
                anchor = str(entry.get("anchor", ""))
                if anchor and urlsplit(anchor).hostname and urlsplit(anchor).hostname != urlsplit(address).hostname:
                    out.append(origin_of(anchor))  # an interface on another host
                for rel, links in entry.items():
                    if rel == "anchor" or not isinstance(links, list):
                        continue
                    for link in links:
                        href = urljoin(cat_url, str((link or {}).get("href", ""))) if isinstance(link, dict) else ""
                        profile = str(link.get("profile", "")) if isinstance(link, dict) else ""
                        if not href:
                            continue
                        if rel == "describedby" and EOSC_PROFILE in profile.replace("-catalogues-specs", "-catalog"):
                            self.description(href, address, own=urlsplit(href).hostname in (urlsplit(address).hostname, urlsplit(SITE).hostname))
                        elif rel == "describedby" and (ODCS_PROFILE in profile or ".odcs." in href):
                            out += self.contract(href, address)
                        elif href.endswith("/.well-known/eosc-federation/node"):
                            self.node(href, address)
                        elif href.endswith("/.well-known/api-catalog") or rel in ("related", "item") and urlsplit(href).hostname != urlsplit(address).hostname:
                            out.append(origin_of(href))  # a partner (G1.4) or another catalogue
        node_url = urljoin(address, "/.well-known/eosc-federation/node")
        if node_url.rstrip("/") not in self.visited:
            self.node(node_url, address)
        return [u for u in dict.fromkeys(out) if u.rstrip("/") not in self.visited]

    def contract(self, url: str, origin: str) -> list[str]:
        r = self.get(url, "data contract (G3.1)", origin)
        if not r or r.status != 200:
            return []
        try:
            import yaml
            c = yaml.safe_load(r.text) or {}
        except Exception:  # noqa: BLE001 - a contract that does not parse leads nowhere
            return []
        locs = [s.get("location") for s in c.get("servers", []) if isinstance(s, dict) and isinstance(s.get("location"), str)]
        return [origin_of(u) for u in locs if urlsplit(u).hostname and urlsplit(u).hostname != urlsplit(origin).hostname]

    def node(self, url: str, origin: str):
        key = url.rstrip("/")
        if key in self.visited:
            return
        self.visited.add(key)
        n = self.get_json(url, "EOSC node file (G1.7)", origin)
        if not isinstance(n, dict):
            return
        country = str((n.get("node_details") or {}).get("country", "")).upper()
        name = str((n.get("node_details") or {}).get("name", url))
        for cap in n.get("capabilities") or []:
            if not isinstance(cap, dict) or cap.get("capability_type") != "Service Catalogue" or cap.get("protocol") not in (None, "REST"):
                continue
            ep = str(cap.get("endpoint", "")).rstrip("/")
            if not ep:
                continue
            services_url = (ep if ep.endswith("/services") else ep + "/services") + f"?quantity={self.limits['bundles_per_catalogue']}"
            page = self.get_json(services_url, f"service catalogue of {name} (G1.6)", url)
            for b in (page or {}).get("results", [])[: self.limits["bundles_per_catalogue"]] if isinstance(page, dict) else []:
                self.found(b, {"via": "catalogue", "url": services_url, "catalogue": name, "country": country}, own=False)

    def description(self, url: str, origin: str, own: bool):
        b = self.get_json(url, "service description (G1.2)", origin)
        if isinstance(b, dict):
            self.found(b, {"via": "own description" if own else "description", "url": url}, own=own)

    # ---------- what was found ----------
    def found(self, b: dict, source: dict, own: bool):
        service = b.get("service") if isinstance(b, dict) else None
        if not isinstance(service, dict) or not isinstance(service.get("name"), str) or not service["name"].strip():
            return
        sid = (self.known.get(b.get("id")) and b.get("id")) or self.by_url.get(norm_url(service.get("webpage", ""))) or self.by_name.get(service["name"].strip().lower())
        if sid:
            if not own:  # another catalogue's copy: a routing-table entry, not a reason to change our record (G1.6)
                self.elsewhere.append({"slug": sid.split(":")[-1], "catalogue": source.get("catalogue") or source["url"], "url": source["url"]})
                return
            ours = self.known[sid]["service"]
            changed = {k: v for k, v in service.items() if k != "id" and ours.get(k) != v}
            problem = self.invalid(sid, {**ours, **changed})
            if changed and not problem:
                self.updates[sid] = {"fields": changed, "source": source}
            elif changed:
                self.skipped.append({"name": service["name"], "url": source["url"], "why": "its description is not valid: " + problem})
            return
        reason = SCOPE({"service": service, "catalogue": b.get("catalogue") if isinstance(b.get("catalogue"), dict) else {}}, source, self.members)
        if not reason:
            self.skipped.append({"name": service["name"], "url": source["url"], "why": "outside the Netherlands (scope)"})
            return
        slug = slugify(service["name"])
        while f"surf-node:servicebundle:{slug}" in self.known or (slug in self.new and self.new[slug]["service"]["name"] != service["name"]):
            slug += "-2"
        new_id = f"surf-node:servicebundle:{slug}"
        problem = self.invalid(new_id, service)
        if problem:
            self.skipped.append({"name": service["name"], "url": source["url"], "why": "its description is not valid: " + problem})
            return
        if slug not in self.new or own:  # a service's own description wins over a catalogue's copy
            self.new[slug] = {"service": {**service, "id": new_id}, "source": {**source, "scope": reason}}

    def invalid(self, sid: str, service: dict) -> str:
        """Why a service block cannot be proposed ("" when it can): the EEN model, and links http(s) only."""
        bad = [f for f in SERVICE_URLS if f in service and not re.match(r"https?://", str(service[f]))]
        if bad:
            return "links that are not http(s): " + ", ".join(bad)
        if self.model is not None:
            try:
                self.model.model_validate({"id": sid, "service": {**service, "id": sid}})
            except ValueError as e:
                return str(e).splitlines()[0]
        return ""


def origin_of(url: str) -> str:
    p = urlsplit(url)
    return f"{p.scheme}://{p.netloc}/"


def address_for(b: dict) -> str:
    own = b.get("catalogue", {})
    if own.get("checkAddress"):
        return own["checkAddress"]
    if own.get("launchUrl"):
        return origin_of(own["launchUrl"])
    return b["service"]["webpage"]


def proposals(w: Walk, today: str) -> list[tuple[Path, dict]]:
    """The files a curator reviews: new services (with where they were found) and updated service blocks."""
    out = []
    for slug, n in sorted(w.new.items()):
        host = urlsplit(n["service"].get("webpage", "")).hostname or ""
        out.append((ROOT / "services" / f"{slug}.json", {"id": n["service"]["id"], "service": n["service"], "catalogue": {
            "provider": host.removeprefix("www."), "eoscExchange": False, "filledInBy": "SPII walk (automatic)", "filledInOn": today,
            "discovered": {"via": n["source"]["via"], "from": n["source"]["url"], "scope": n["source"]["scope"], "on": today}}}))
    for sid, u in sorted(w.updates.items()):
        slug = sid.split(":")[-1]
        b = json.loads((ROOT / "services" / f"{slug}.json").read_text(encoding="utf-8"))
        b["service"].update(u["fields"])
        b["catalogue"]["updatedByWalk"] = {"from": u["source"]["url"], "fields": sorted(u["fields"]), "on": today}
        out.append((ROOT / "services" / f"{slug}.json", b))
    return out


def report(w: Walk, today: str) -> dict:
    return {
        "_readme": "The walk of the SURF EOSC Node catalogue (tools/walk.py): from its services along the links they publish (SPII 3A Part C: G1.1, G1.2, G1.4, G1.6, G1.7).",
        "walkedOn": today, "limits": w.limits,
        "new": [{"slug": s, "name": n["service"]["name"], "found": n["source"]} for s, n in sorted(w.new.items())],
        "updates": [{"slug": sid.split(":")[-1], "fields": sorted(u["fields"]), "source": u["source"]} for sid, u in sorted(w.updates.items())],
        "elsewhere": w.elsewhere, "notProposed": w.skipped, "refusedHosts": sorted(w.refused), "trail": w.trail,
    }


def summary(w: Walk) -> str:
    lines = [f"**The walk** followed {len(w.trail)} links on {len(w.hosts)} hosts, from the catalogue's services (SPII 3A Part C).", ""]
    if w.new:
        lines += ["**New services** (check the provider, add the service model, and see whether the stages fit):"] + [
            f"- {n['service']['name']} ({s}): found via {n['source']['via']} at {n['source']['url']}; in scope: {n['source']['scope']}" for s, n in sorted(w.new.items())]
    if w.updates:
        lines += ["", "**Updates from the services' own descriptions:**"] + [
            f"- {sid.split(':')[-1]}: {', '.join(sorted(u['fields']))} (from {u['source']['url']})" for sid, u in sorted(w.updates.items())]
    if w.elsewhere:
        lines += ["", f"**Also listed elsewhere** (routing table, G1.6): {len(w.elsewhere)}"]
    if w.skipped:
        lines += ["", f"**Found, not proposed:** {len(w.skipped)} (see docs/walk.json)"]
    if w.refused:
        lines += ["", "**Hosts that refused the walk** (not tried around): " + ", ".join(sorted(w.refused))]
    if not (w.new or w.updates):
        lines += ["", "Nothing new or changed."]
    return "\n".join(lines) + "\n"


def main(args):
    import spii_check
    from api.eosc_model import ServiceBundle
    services = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((ROOT / "services").glob("*.json"))]
    members = {m["name"].strip().lower() for m in json.loads((ROOT / "surf-members.json").read_text(encoding="utf-8"))}
    seeds = [(SITE, "the catalogue itself")] + [(address_for(b), b["id"]) for b in services]
    w = Walk(spii_check.http_fetch, services, members, model=ServiceBundle).run(seeds)
    today = date.today().isoformat()
    if "--dry-run" not in args:
        for path, b in proposals(w, today):
            path.write_text(json.dumps(b, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (ROOT / "docs" / "walk.json").write_text(json.dumps(report(w, today), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    sys.stdout.write(summary(w))


if __name__ == "__main__":
    main(sys.argv[1:])
