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
    b["catalogue"].update(catalogue)
    return b


def test_issue_becomes_a_bundle_with_ids_from_the_name():
    slug, b = add_service.check(add_service.parse(issue(example(practices=["p103"]))))
    assert slug == "my-lab-tool"
    assert b["id"] == b["service"]["id"] == "surf-node:servicebundle:my-lab-tool"
    assert b["catalogue"]["practices"] == ["p103"]


@pytest.mark.parametrize("catalogue", [{"serviceModel": "XaaS"}, {"practices": ["sharing"]}, {"launchUrl": "javascript:x"}, {"image": "data:image/png,x"}, {"filledInOn": "10 Dec"}])
def test_bad_catalogue_block_is_refused(catalogue):
    with pytest.raises(ValueError):
        add_service.check(example(**catalogue))


def test_bundle_outside_the_een_model_is_refused():
    b = example()
    del b["service"]["trl"]
    with pytest.raises(Exception):
        add_service.check(b)


def test_existing_service_is_not_overwritten(monkeypatch, capsys):
    b = example()
    b["service"]["name"] = "Research Drive"
    monkeypatch.setenv("BODY", issue(b))
    assert add_service.main() == 1
    assert "already exists" in capsys.readouterr().err
