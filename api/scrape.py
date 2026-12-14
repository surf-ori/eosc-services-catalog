"""Read a service's web page into a partial service bundle, to prefill the "Add your tool" form.

Only what a page says about itself: Open Graph and meta tags (og:image is the card picture), the page language, mailto links and
links to a manual, terms of use and a privacy policy. Used by `GET /api/scrape` and by
`tools/surf_services.py`, which stores the result for the SURF services as the develop-mode fallback.
"""

from __future__ import annotations

import ipaddress
import re
import socket
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

LINKS = {  # field -> words in the link text or address, strongest first
    "userManual": [r"manual|handleiding|user guide|documentation", r"\bdocs\b|wiki"],
    "termsOfUse": [r"terms|voorwaarden|conditions"],
    "privacyPolicy": [r"privacy[-_ ]?(statement|policy|notice)|privacyverklaring|privacybeleid", r"privacy"],
}


class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta, self.links, self.lang, self.title, self.icons = {}, [], "", "", []
        self._a = self._in_title = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.lang = a.get("lang") or ""
        elif tag == "meta" and a.get("content"):
            self.meta.setdefault((a.get("property") or a.get("name") or "").lower(), a["content"].strip())
        elif tag == "link" and "icon" in (a.get("rel") or "") and a.get("href"):
            self.icons.append((0 if a["href"].endswith(".svg") else 1 if "apple" in a["rel"] else 2, a["href"]))
        elif tag == "img" and a.get("src") and "logo" in (a["src"] + (a.get("class") or "")).lower():
            self.icons.append((-1, a["src"]))
        elif tag == "a" and a.get("href"):
            self._a = [a["href"], ""]
        elif tag == "title":
            self._in_title = True

    def handle_data(self, data):
        if self._a is not None:
            self._a[1] += data
        if self._in_title:
            self.title += data

    def handle_endtag(self, tag):
        if tag == "a" and self._a is not None:
            self.links.append((self._a[0], " ".join(self._a[1].split())))
            self._a = None
        elif tag == "title":
            self._in_title = False


def scrape(html: str, url: str) -> dict:
    """`{service: {...}, catalogue: {...}}` with only the fields the page gives."""
    p = _Page()
    p.feed(html)
    m, s = p.meta, {}
    s["name"] = m.get("og:title") or re.split(r"\s+[|\-–]\s+", p.title.strip())[0]
    s["description"] = m.get("og:description") or m.get("description")
    s["webpage"] = m.get("og:url") or url
    if p.icons:
        s["logo"] = urljoin(url, min(p.icons, key=lambda i: i[0])[1])
    if p.lang:
        s["languageAvailabilities"] = [p.lang[:2].upper()]
    if m.get("keywords"):
        s["tags"] = [t.strip() for t in m["keywords"].split(",") if t.strip()][:10]
    # only role addresses (servicedesk@, support@ …), never a person's own
    mails = [h[7:].split("?")[0] for h, _ in p.links if re.match(r"mailto:[^@]*(help|service|support|desk|info|contact)[^@]*@", h, re.I)]
    if mails:
        s["helpdeskEmail"] = mails[0]
    for field, patterns in LINKS.items():
        hit = next((h for words in patterns for h, t in p.links if not h.startswith("mailto:") and re.search(words, t + " " + h, re.I)), None)
        if hit:
            s[field] = urljoin(url, hit)
    site = re.sub(r"\.(nl|org|com|eu|net)$", "", m.get("og:site_name", ""), flags=re.I)
    cat = {"provider": site, "image": urljoin(url, m["og:image"]) if m.get("og:image") else ""}
    links = {"webpage", "logo", "image", *LINKS}  # a page may link to javascript: or data:; only http(s) is passed on
    keep = lambda k, v: v and (k not in links or re.match(r"https?://", v))
    return {"service": {k: v for k, v in s.items() if keep(k, v)}, "catalogue": {k: v for k, v in cat.items() if keep(k, v)}}


def _public(url: str) -> str:
    """The url, if it is http(s) on a public address; raises ValueError otherwise (no requests into our own network)."""
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("Give an http(s) address.")
    for info in socket.getaddrinfo(u.hostname, u.port or 443):
        if not ipaddress.ip_address(info[4][0]).is_global:
            raise ValueError("That address is not public.")
    return url


class _Redirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, _public(newurl))


def fetch(url: str, limit: int = 2_000_000) -> str:
    req = Request(_public(url), headers={"User-Agent": "eosc-services-catalog/1.0 (+https://github.com/surf-ori/eosc-services-catalog)"})
    with build_opener(_Redirect).open(req, timeout=10) as r:
        return r.read(limit).decode(r.headers.get_content_charset() or "utf-8", "replace")
