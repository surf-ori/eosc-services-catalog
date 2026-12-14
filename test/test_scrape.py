"""The page reader behind "Add your tool"."""

import pytest
from fastapi.testclient import TestClient

from api import scrape
from api.app.main import app

PAGE = """<html lang="en"><head><title>Research Drive | SURF</title>
<meta property="og:title" content="Research Drive"><meta name="description" content="Store and share data.">
<meta property="og:site_name" content="SURF.nl"><meta property="og:image" content="/pic.jpg"><link rel="icon" href="/favicon.svg"></head><body>
<a href="mailto:servicedesk@surf.nl">Servicedesk</a><a href="https://wiki.example.org/rd">RD User manual</a>
<a href="/en/privacy-statement-surf-bv">Privacy</a><a href="/terms">Terms and conditions</a></body></html>"""


def test_page_becomes_a_partial_bundle():
    b = scrape.scrape(PAGE, "https://www.surf.nl/en/rd")
    assert b["catalogue"] == {"provider": "SURF", "image": "https://www.surf.nl/pic.jpg"}
    assert b["service"] == {
        "name": "Research Drive", "description": "Store and share data.", "webpage": "https://www.surf.nl/en/rd",
        "logo": "https://www.surf.nl/favicon.svg", "languageAvailabilities": ["EN"], "helpdeskEmail": "servicedesk@surf.nl",
        "userManual": "https://wiki.example.org/rd", "termsOfUse": "https://www.surf.nl/terms",
        "privacyPolicy": "https://www.surf.nl/en/privacy-statement-surf-bv"}


@pytest.mark.parametrize("url", ["file:///etc/passwd", "http://127.0.0.1:8000/", "http://localhost/", "http://10.0.0.1/"])
def test_no_requests_into_our_own_network(url):
    r = TestClient(app).get("/api/scrape", params={"url": url})
    assert r.status_code == 400


def test_surf_services_are_grouped_by_their_section():
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
    import surf_services
    page = """<a href="/en/services/identity-and-access-management">Identity &amp; access management</a>
    <a href="/en/services/identity-access-management/surfconext">SURFconext</a>
    <a href="/en/services/identity-and-access-management/eduid">eduID</a>
    <a href="/en/services/publishing/raid"><span>RAiD</span></a>"""
    assert surf_services.services(page) == [
        {"group": "Identity & access management", "items": [
            {"name": "eduID", "url": "https://www.surf.nl/en/services/identity-and-access-management/eduid"},
            {"name": "SURFconext", "url": "https://www.surf.nl/en/services/identity-access-management/surfconext"}]},
        {"group": "Publishing", "items": [{"name": "RAiD", "url": "https://www.surf.nl/en/services/publishing/raid"}]}]


def test_only_http_links_are_passed_on():
    page = ('<html><head><title>Evil</title><meta property="og:image" content="javascript:alert(1)">'
            '<link rel="icon" href="data:image/svg+xml,<svg onload=alert(1)>"></head><body>'
            '<a href="javascript:alert(1)">User manual</a><a href="https://example.org/terms">Terms of use</a></body></html>')
    d = scrape.scrape(page, "https://example.org/")
    assert "userManual" not in d["service"] and "logo" not in d["service"] and "image" not in d["catalogue"]
    assert d["service"]["termsOfUse"] == "https://example.org/terms"
