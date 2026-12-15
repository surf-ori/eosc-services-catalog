"""Mint the PIDs of services and write them into their service files (services/<slug>.json).

For the operators, with the PID service's settings in the environment (see api/pid.py): by hand, or through the
workflow "Mint PIDs" (.github/workflows/mint-pid.yml), which proposes the changed files in a pull request.

    python tools/mint_pid.py research-drive dcache      # these services
    python tools/mint_pid.py --requested                # every service whose provider asked for one (catalogue.requestPid)

A service that has a PID already keeps it; asking twice gives the same handle (the suffix comes from the id).
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api import pid  # noqa: E402

SERVICES = ROOT / "services"


def main(args: list[str], services: Path = SERVICES, opener=None) -> int:
    cfg = pid.Config.from_env()
    if not cfg:
        print("No PID service configured (PID_API and PID_PREFIX, see api/pid.py).", file=sys.stderr)
        return 2
    files = sorted(services.glob("*.json"))
    if args == ["--requested"]:
        chosen = [f for f in files if json.loads(f.read_text(encoding="utf-8")).get("catalogue", {}).get("requestPid")]
    else:
        bad = [a for a in args if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,80}", a)]
        if bad:  # a slug, never a path
            print(f"Not a service slug: {', '.join(bad)}", file=sys.stderr)
            return 2
        chosen = [services / f"{a}.json" for a in args]
    failed = 0
    for f in chosen:
        if not f.exists():
            print(f"- {f.stem}: no such service file", file=sys.stderr); failed += 1; continue
        b = json.loads(f.read_text(encoding="utf-8"))
        try:
            got = pid.mint(b, cfg, **({"opener": opener} if opener else {}))
        except pid.PidError as e:
            print(f"- {f.stem}: {e}", file=sys.stderr); failed += 1; continue
        pid.with_pid(b, got["pid"])
        b.get("catalogue", {}).pop("requestPid", None)
        f.write_text(json.dumps(b, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"- {b['service'].get('name', f.stem)}: {got['url']} ({'minted' if got['created'] else 'had it already'})")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
