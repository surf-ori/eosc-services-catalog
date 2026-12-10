"""List the SURF services of surf.nl/en/services by group, each with its page read by api/scrape.py.

The "Add your tool" form offers this list to pick a SURF service from, and uses the stored page data
when the API (GET /api/scrape) is not online yet (develop mode). Run it again when SURF's site changes:

    python tools/surf_services.py > surf-services.json
"""

import html
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api import scrape  # noqa: E402

BASE = "https://www.surf.nl"


def services(page: str) -> list[dict]:
    """[{group, items: [{name, url}]}] from the links on the services page: /en/services/<group>[/<service>]."""
    groups, items = {}, {}
    for href, text in re.findall(r'<a[^>]+href="(/en/services/[^"#?]+)"[^>]*>(.*?)</a>', page, re.S):
        name = html.unescape(" ".join(re.sub(r"<[^>]+>", " ", text).split()))
        parts = href.strip("/").split("/")[2:]
        if name and len(parts) == 1:
            groups.setdefault(parts[0], name)
        elif name and len(parts) == 2:
            items.setdefault(BASE + href, (parts[0], name))
    # the site spells some groups two ways (identity-access-management): match on the first word
    label = lambda g: groups.get(g) or next((v for k, v in groups.items() if k.split("-")[0] == g.split("-")[0]), g.replace("-", " ").capitalize())
    out = {}
    for url, (g, name) in items.items():
        out.setdefault(label(g), []).append({"name": name, "url": url})
    return [{"group": g, "items": sorted(v, key=lambda i: i["name"].lower())} for g, v in sorted(out.items())]


def main():
    tree = services(scrape.fetch(BASE + "/en/services"))
    for group in tree:
        for item in group["items"]:
            try:
                item["prefill"] = scrape.scrape(scrape.fetch(item["url"]), item["url"])
            except OSError as e:
                print(f"skipped {item['url']}: {e}", file=sys.stderr)
    json.dump(tree, sys.stdout, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
