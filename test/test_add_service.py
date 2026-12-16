"""Card 5: an "Add your tool" issue becomes a service file."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import add_service  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def issue(bundle):
    return f"### Service (JSON)\n\n```json\n{json.dumps(bundle, indent=2)}\n```\n\n### Anything else?\n\n_No response_"


def example(**catalogue):
    b = json.loads((ROOT / "services" / "research-drive.json").read_text(encoding="utf-8"))
    b["service"]["name"] = "My Lab Tool!"
    del b["id"]
    b["catalogue"].update(catalogue)
    return b


def test_issue_becomes_a_bundle_with_ids_from_the_name():
    slug, b = add_service.check(add_service.parse(issue(example(practices=["p103"]))))
    assert slug == "my-lab-tool"
    assert b["id"] == b["service"]["id"] == "surf-node:servicebundle:my-lab-tool"
    assert b["catalogue"]["practices"] == ["p103"]


@pytest.mark.parametrize("catalogue", [{"serviceModel": "XaaS"}, {"practices": ["sharing"]}, {"launchUrl": "javascript:x"}, {"launchUrl": "JavaScript:alert(1)"}, {"checkAddress": "ftp://x"}, {"image": "data:image/png,x"}, {"filledInOn": "10 Dec"}, {"providerRor": "SURF"}])
def test_bad_catalogue_block_is_refused(catalogue):
    with pytest.raises(ValueError):
        add_service.check(example(**catalogue))


def test_bundle_outside_the_een_model_is_refused():
    b = example()
    del b["service"]["trl"]
    with pytest.raises(Exception):
        add_service.check(b)


def test_edit_of_an_existing_service_updates_its_file(monkeypatch, tmp_path, capsys):
    (tmp_path / "services").mkdir()
    (tmp_path / "services" / "research-drive.json").write_text("{}")
    monkeypatch.setattr(add_service, "ROOT", tmp_path)
    b = example()
    b["id"] = "surf-node:servicebundle:research-drive"  # the form keeps the id when a service is edited, even when renamed
    monkeypatch.setenv("BODY", issue(b))
    assert add_service.main() == 0
    out = capsys.readouterr().out
    assert "slug=research-drive" in out and "action=Update" in out
    saved = json.loads((tmp_path / "services" / "research-drive.json").read_text())
    assert saved["service"]["name"] == "My Lab Tool!" and saved["id"] == "surf-node:servicebundle:research-drive"


@pytest.mark.parametrize("service", [{"webpage": "javascript:alert(1)"}, {"userManual": "data:text/html,<script>alert(1)</script>"},
                                     {"logo": "javascript:x"}, {"termsOfUse": " javascript:x"}, {"helpdeskEmail": "x@y.z?subject=<script>"},
                                     {"helpdeskEmail": "not an address"}])
def test_links_and_addresses_in_the_service_are_checked(service):
    b = example()
    b["service"].update(service)
    with pytest.raises(ValueError):
        add_service.check(b)


GOOD_IFACES = {"apiCatalog": "https://tool.example.org/.well-known/api-catalog", "description": "https://tool.example.org/eosc-service.json",
               "mcp": "https://tool.example.org/mcp", "contracts": ["https://tool.example.org/c.odcs.yaml"],
               "apis": [{"href": "https://tool.example.org/api/", "serviceDesc": "https://tool.example.org/api/openapi.json", "title": "Search API"}]}


def test_the_part_for_machines_is_kept_when_it_is_sound():
    b = example(requestPid=True, interfaces=GOOD_IFACES)
    b["service"]["alternativeIdentifiers"] = [{"type": "handle", "value": "21.T12345/SVC-X"}, {"type": "doi", "value": "10.1234/abc"}, {"type": "re3data", "value": "r3d100000001"}]
    _, out = add_service.check(add_service.parse(issue(b)))
    assert out["catalogue"]["interfaces"] == GOOD_IFACES and out["catalogue"]["requestPid"] is True and len(out["service"]["alternativeIdentifiers"]) == 3


@pytest.mark.parametrize("change", [
    {"requestPid": "yes"},
    {"interfaces": {"mcp": "javascript:alert(1)"}},
    {"interfaces": {"contracts": ["data:text/html,x"]}},
    {"interfaces": {"apis": [{"href": "https://tool.example.org/api/", "serviceDoc": "javascript:alert(1)"}]}},
    {"interfaces": {"apis": [{"href": "ftp://tool.example.org/"}]}},
    {"interfaces": "https://tool.example.org/"},
    {"pid": "not a handle"},
])
def test_a_bad_part_for_machines_is_refused(change):
    pid_value = change.pop("pid", None)
    b = example(**change)
    if pid_value:
        b["service"]["alternativeIdentifiers"] = [{"type": "handle", "value": pid_value}]
    with pytest.raises(ValueError):
        add_service.check(add_service.parse(issue(b)))


def test_a_principles_alignment_is_kept_when_sound_and_refused_otherwise():
    good = {"framework": "posi", "title": "POSI v2.0", "score": 63.5, "answered": 20, "total": 23, "assessedOn": "2026-12-16"}
    _, out = add_service.check(add_service.parse(issue(example(principles=good))))
    assert out["catalogue"]["principles"] == good
    for bad in [{"score": 120}, {"score": "63"}, {"score": True}, {"score": 50, "answered": 30, "total": 23}, {"score": 50, "framework": "<x>"},
                {"score": 50, "notes": "my answers"}, {"score": 50, "assessedOn": "yesterday"}, "63%"]:
        with pytest.raises(ValueError):
            add_service.check(add_service.parse(issue(example(principles=bad))))
