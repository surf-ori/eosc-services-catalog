"""PIDs for services (api/pid.py, tools/mint_pid.py): the handle record, minting once, and who may mint.

A fake Handle REST API on localhost stands in for the PID service: it answers PUT ...?overwrite=false with
201 the first time and 409 when the handle exists, as a Handle server does.
"""

import base64
import json
import shutil
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import unquote, urlsplit

import pytest
from fastapi.testclient import TestClient

from api import pid
from api.app.main import CATALOGUE_FILE, SERVICES_DIR, app
from tools import mint_pid

PREFIX, USER, PASSWORD, TOKEN = "21.T12345", "300:21.T12345/USER01", "s3cret", "operators-token"


class FakeHandles(BaseHTTPRequestHandler):
    seen: list = []
    handles: dict = {}
    fail = 0

    def do_PUT(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        u = urlsplit(self.path)
        handle = unquote(u.path.split("/api/handles/", 1)[1])
        FakeHandles.seen.append({"path": u.path, "query": u.query, "auth": self.headers.get("Authorization"), "body": body, "handle": handle})
        if FakeHandles.fail:
            self.send_response(FakeHandles.fail); self.end_headers(); return
        if handle in FakeHandles.handles and "overwrite=false" in u.query:
            self.send_response(409); self.end_headers(); return
        FakeHandles.handles[handle] = body
        out = json.dumps({"responseCode": 1, "handle": handle}).encode()
        self.send_response(201); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(out))); self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass


@pytest.fixture()
def handles(monkeypatch):
    FakeHandles.seen, FakeHandles.handles, FakeHandles.fail = [], {}, 0
    srv = HTTPServer(("127.0.0.1", 0), FakeHandles)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    for k, v in {"PID_API": f"http://127.0.0.1:{srv.server_port}/api/handles/", "PID_PREFIX": PREFIX, "PID_USER": USER,
                 "PID_PASSWORD": PASSWORD, "PID_MINT_TOKEN": TOKEN}.items():
        monkeypatch.setenv(k, v)
    yield FakeHandles
    srv.shutdown()


def bundle(slug="research-drive"):
    return json.loads((SERVICES_DIR / f"{slug}.json").read_text(encoding="utf-8"))


def test_the_record_follows_pidinst_read_for_services():
    b = bundle()
    b["catalogue"]["providerRor"] = "https://ror.org/009vhk114"
    r = pid.record(b, PREFIX + "/SVC-RESEARCH-DRIVE", "https://example.org/landing")
    assert list(r) == ["Identifier", "SchemaVersion", "LandingPage", "Name", "Owner", "Description", "ServiceType", "RelatedIdentifier", "AlternateIdentifier"]
    assert r["Identifier"] == {"identifierValue": PREFIX + "/SVC-RESEARCH-DRIVE", "identifierType": "Handle"}
    assert r["Name"] == b["service"]["name"] and r["Owner"][0]["ownerIdentifier"]["ownerIdentifierType"] == "ROR"
    assert all(t["serviceTypeIdentifier"].startswith("service_classification-") for t in r["ServiceType"])
    assert {x["relationType"] for x in r["RelatedIdentifier"]} <= {"IsDescribedBy", "HasMetadata"}
    assert r["AlternateIdentifier"][0]["alternateIdentifier"] == b["id"]


def test_mint_puts_one_handle_record_with_url_pidinst_and_admin(handles):
    got = pid.mint(bundle(), pid.Config.from_env())
    assert got == {"pid": PREFIX + "/SVC-RESEARCH-DRIVE", "url": "https://hdl.handle.net/" + PREFIX + "/SVC-RESEARCH-DRIVE", "created": True}
    (req,) = handles.seen
    assert req["path"] == "/api/handles/" + PREFIX + "/SVC-RESEARCH-DRIVE" and req["query"] == "overwrite=false"  # never overwrites
    assert base64.b64decode(req["auth"].split()[1]).decode() == "300%3A21.T12345%2FUSER01:" + PASSWORD
    v = {x["type"]: x for x in req["body"]["values"]}
    assert v["URL"]["data"]["value"] == "https://surf-ori.github.io/eosc-services-catalog/#research-drive"
    assert json.loads(v["PIDINST_SERVICE"]["data"]["value"])["Name"] == "Research Drive"
    assert v["HS_ADMIN"]["data"]["value"] == {"handle": "21.T12345/USER01", "index": 300, "permissions": "011111110011"}


def test_asking_twice_gives_the_same_handle(handles):
    cfg = pid.Config.from_env()
    first, again = pid.mint(bundle(), cfg), pid.mint(bundle(), cfg)
    assert first["created"] and not again["created"] and again["pid"] == first["pid"]


def test_a_service_with_a_pid_keeps_it_and_nothing_is_minted(handles):
    b = pid.with_pid(bundle(), "10.1234/example.svc")
    got = pid.mint(b, pid.Config.from_env())
    assert got == {"pid": "10.1234/example.svc", "url": "https://doi.org/10.1234/example.svc", "created": False} and handles.seen == []


def test_an_error_of_the_pid_service_is_reported(handles):
    handles.fail = 500
    with pytest.raises(pid.PidError, match="HTTP 500"):
        pid.mint(bundle(), pid.Config.from_env())


def test_the_api_says_whether_it_mints(monkeypatch):
    for k in ("PID_API", "PID_PREFIX", "PID_MINT_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    c = TestClient(app)
    assert c.get("/api/pid").json()["minting"] is False
    assert c.post("/api/services/research-drive/pid", headers={"Authorization": "Bearer x"}).status_code == 503


def test_only_the_operators_mint_and_only_for_a_service_in_the_catalogue(handles):
    c = TestClient(app)
    assert c.get("/api/pid").json() == {"minting": True, "kind": "Handle (PIDINST record, read for services)", "prefix": PREFIX, "provider": "SURF PID service (Handle, ePIC)"}
    assert c.post("/api/services/research-drive/pid").status_code == 401
    assert c.post("/api/services/research-drive/pid", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert handles.seen == []
    assert c.post("/api/services/no-such-service/pid", headers={"Authorization": "Bearer " + TOKEN}).status_code == 404
    r = c.post("/api/services/research-drive/pid", headers={"Authorization": "Bearer " + TOKEN})
    assert r.status_code == 200 and r.json()["pid"] == PREFIX + "/SVC-RESEARCH-DRIVE"
    assert any(b["id"].endswith(":research-drive") for b in json.loads(CATALOGUE_FILE.read_text(encoding="utf-8")))


def test_the_mint_endpoint_is_not_open_to_other_sites():
    # CORS lets no Authorization header through, so a page elsewhere cannot send the operators' token
    r = TestClient(app).options("/api/services/research-drive/pid", headers={"Origin": "https://example.org", "Access-Control-Request-Method": "POST",
                                                                             "Access-Control-Request-Headers": "authorization"})
    assert "authorization" not in r.headers.get("access-control-allow-headers", "").lower()


def test_the_tool_writes_the_pid_into_the_service_file(handles, tmp_path):
    shutil.copy(SERVICES_DIR / "research-drive.json", tmp_path)
    shutil.copy(SERVICES_DIR / "dcache.json", tmp_path)
    b = json.loads((tmp_path / "dcache.json").read_text(encoding="utf-8")); b["catalogue"]["requestPid"] = True
    (tmp_path / "dcache.json").write_text(json.dumps(b), encoding="utf-8")
    assert mint_pid.main(["--requested"], services=tmp_path) == 0
    d = json.loads((tmp_path / "dcache.json").read_text(encoding="utf-8"))
    assert {"type": "handle", "value": PREFIX + "/SVC-DCACHE"} in d["service"]["alternativeIdentifiers"] and "requestPid" not in d["catalogue"]
    assert "alternativeIdentifiers" not in json.loads((tmp_path / "research-drive.json").read_text(encoding="utf-8"))["service"]  # not asked for
    assert mint_pid.main(["research-drive"], services=tmp_path) == 0
    assert pid.existing(json.loads((tmp_path / "research-drive.json").read_text(encoding="utf-8"))) == PREFIX + "/SVC-RESEARCH-DRIVE"
    assert mint_pid.main(["no-such-service"], services=tmp_path) == 1
    assert mint_pid.main(["../research-drive"], services=tmp_path) == 2 and mint_pid.main(["--requested", "x"], services=tmp_path) == 2
