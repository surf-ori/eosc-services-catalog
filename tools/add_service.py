"""Turn an "Add your tool" issue into services/<slug>.json (used by .github/workflows/add-service.yml).

Reads the issue body from $BODY, takes the first JSON object in it (the form of the catalogue UI puts it
in a ```json block), checks it against the EEN model and the `catalogue` block, and writes the file.
A bundle whose id names an existing services/<slug>.json updates that file (the form's Edit);
otherwise the id comes from the name. Prints `slug=…`, `name=…` and `action=Add|Update` for $GITHUB_OUTPUT. On bad input it prints the reason and exits 1.

    BODY="$(cat issue.md)" python tools/add_service.py
"""

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api.eosc_model import ServiceBundle  # noqa: E402

MODELS = {"IaaS", "PaaS", "SaaS"}


SERVICE_URLS = ["webpage", "logo", "userManual", "termsOfUse", "privacyPolicy", "accessPolicy"]  # links: http(s) only, never javascript:

def parse(body: str) -> dict:
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", body, re.S) or re.search(r"\{.*\}", body, re.S)
    if not m:
        raise ValueError("No JSON found. Paste the JSON of the form under 'Service (JSON)'.")
    return json.loads(m.group(1) if m.groups() else m.group(0))


def check(bundle: dict) -> tuple[str, dict]:
    """The slug and the bundle, with both ids set (kept for an existing service, else from the name). Raises ValueError on bad input."""
    service, cat = bundle.get("service") or {}, bundle.get("catalogue") or {}
    known = re.fullmatch(r"surf-node:servicebundle:([a-z0-9-]+)", str(bundle.get("id", "")))
    slug = known[1] if known and (ROOT / "services" / f"{known[1]}.json").exists() else \
        re.sub(r"[^a-z0-9]+", "-", str(service.get("name", "")).lower()).strip("-")[:60]
    if not slug:
        raise ValueError("The service has no name.")
    service["id"] = bundle["id"] = f"surf-node:servicebundle:{slug}"
    ServiceBundle.model_validate({"id": bundle["id"], "service": service})
    problems = [msg for ok, msg in [
        (cat.get("serviceModel") in MODELS, "catalogue.serviceModel must be IaaS, PaaS or SaaS."),
        (isinstance(cat.get("provider"), str) and cat["provider"].strip(), "catalogue.provider is missing."),
        (isinstance(cat.get("eoscExchange", False), bool), "catalogue.eoscExchange must be true or false."),
        *[(re.match(r"https?://", str(service.get(f, "https://"))), f"service.{f} must start with http(s)://.") for f in SERVICE_URLS],
        *[(re.fullmatch(r"[^\s@:/?#<>\"']+@[^\s@:/?#<>\"']+\.[^\s@:/?#<>\"']+", str(service.get(f, "a@b.c"))), f"service.{f} must be an e-mail address.")
          for f in ("helpdeskEmail", "securityContactEmail")],
        (re.match(r"https?://", cat.get("launchUrl", "https://")), "catalogue.launchUrl must start with http(s)://."),
        (re.match(r"https?://", cat.get("checkAddress", "https://")), "catalogue.checkAddress must start with http(s)://."),
        (re.match(r"https?://", cat.get("image", "https://")), "catalogue.image must start with http(s)://."),
        (re.fullmatch(r"https://ror\.org/0[a-z0-9]{8}", cat.get("providerRor", "https://ror.org/000000000")), "catalogue.providerRor must be a ROR id (https://ror.org/…)."),
        (re.fullmatch(r"\d{4}-\d{2}-\d{2}", cat.get("filledInOn", "2026-01-01")), "catalogue.filledInOn must be a date (YYYY-MM-DD)."),
        (all(isinstance(x, str) for x in cat.get("landscape", [])), "catalogue.landscape must be a list of stage ids."),
        (all(re.fullmatch(r"p\d{3}", str(x)) for x in cat.get("practices", [])), "catalogue.practices must be ids such as p103."),
    ] if not ok]
    if problems:
        raise ValueError(" ".join(problems))
    return slug, {"id": bundle["id"], "service": service, "catalogue": cat}


def main() -> int:
    try:
        slug, bundle = check(parse(os.environ.get("BODY", "")))
    except Exception as e:  # noqa: BLE001 - every problem goes back to the submitter as a comment
        print(f"The service could not be added: {e}", file=sys.stderr)
        return 1
    path = ROOT / "services" / f"{slug}.json"
    action = "Update" if path.exists() else "Add"
    path.write_text(json.dumps(bundle, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"slug={slug}\nname={' '.join(bundle['service']['name'].split())}\naction={action}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
