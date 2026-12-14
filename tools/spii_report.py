"""This catalogue's own report against the SPII interoperability guidelines (docs/spii-report.json).

The checks are those of the SPII Interoperability Assessment Tool (3B), the package spii_check:

    pip install "spii-check @ git+https://github.com/surf-ori/spii-3b-toolbox-shared-tools.git"
    python tools/spii_report.py > docs/spii-report.json

The catalogue is checked as it will be online: the site from this repository's files (served as GitHub
Pages does), the API hosts in-process, and G2.1 against the EEN model in api/eosc_model.py.
test/test_spii.py fails when docs/spii-report.json is out of date.
"""

import json
import mimetypes
import re
import sys
from pathlib import Path

import spii_check
from spii_check import Response

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://surf-ori.github.io/eosc-services-catalog/"


def local_fetch(site: str = SITE):
    """This repository as it will be online: `site` from the files, the API hosts in-process."""
    sys.path.insert(0, str(ROOT))
    from fastapi.testclient import TestClient
    from api.app.main import app
    client = TestClient(app)
    client.__enter__()  # runs the app's lifespan, which starts the MCP server

    def fetch(url: str, body: dict | None = None, headers: dict | None = None) -> Response:
        if url.startswith(site):
            path = ROOT / (url[len(site):].split("#")[0] or "index.html")
            if not path.is_file():
                return Response(url, 404, cors="*")
            return Response(url, 200, mimetypes.guess_type(path.name)[0] or "application/octet-stream", path.read_text(encoding="utf-8"),
                            "*")  # GitHub Pages sends Access-Control-Allow-Origin: * with every file
        m = re.match(r"https://(services\.eosc\.nl|eosc\.nl)(/.*)", url)
        if m and (m[1] == "services.eosc.nl" or m[2].startswith("/.well-known/eosc-federation/")):
            r = client.post(m[2], json=body, headers=headers) if body is not None else client.get(m[2], headers=headers, follow_redirects=False)
            return Response(url, r.status_code, r.headers.get("content-type", ""), r.text, r.headers.get("access-control-allow-origin", ""))
        return Response(url, 0, text="not fetched in local mode")
    return fetch


def report() -> dict:
    sys.path.insert(0, str(ROOT))
    from api.eosc_model import ServiceBundle
    return spii_check.check(SITE, local_fetch(), ServiceBundle)


if __name__ == "__main__":
    json.dump(report(), sys.stdout, indent=2, ensure_ascii=False)
    print()
