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
