"""The members of SURF (surf.nl, "Overzicht leden van SURF") by sector, with their ROR id where ROR is sure.

The "Add your tool" form offers this list for the provider. SURF itself comes first. The ROR id is taken from
KNOWN, else from ROR's affiliation matching when it marks one organisation as `chosen`, else from a Dutch
organisation with exactly this name or acronym; otherwise it is left out. Run it again when the members change:

    python tools/surf_members.py > surf-members.json
"""

import html
import json
import re
import urllib.parse
import urllib.request

PAGE = "https://www.surf.nl/over/overzicht-leden-van-surf"
SECTORS = {"Universiteiten": "University", "Hogescholen": "University of applied sciences", "Mbo": "Vocational education (mbo)",
           "Umc's": "University medical centre", "Research": "Research institute", "Overig": "Other"}


# checked by hand in ROR (11 Dec 2026): names that the automatic matching misses
KNOWN = {"SURF": "009vhk114", "Erasmus Universitair Medisch Centrum": "018906e22", "Rijksdienst voor het Cultureel Erfgoed": "01rxwr703",
         "Nationaal Archief": "0546dmt59", "Hogeschool KPZ": "05nrjb178", "Driestar hogeschool": "05jext738",
         "ROC Alfa-college": "030ms0k96", "STC-Group": "02r6y1x03"}


def read(url: str) -> str:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "eosc-services-catalog"}), timeout=30) as r:
        return r.read().decode("utf-8")


def members(page: str) -> list[dict]:
    """[{name, sector}] from the sector headings and the lists that follow them."""
    text = lambda s: html.unescape(" ".join(re.sub(r"<[^>]+>", " ", s).split()))  # noqa: E731
    return [{"name": text(li), "sector": SECTORS[sector]}
            for sector, ul in re.findall(r"(" + "|".join(map(re.escape, SECTORS)) + r")</span>.*?<ul>(.*?)</ul>", page.replace("&#039;", "'"), re.S)
            for li in re.findall(r"<li>(.*?)</li>", ul, re.S)]


def ror(name: str) -> str | None:
    """By hand, else ROR's `chosen` affiliation match, else a Dutch organisation with exactly this name or acronym."""
    if name in KNOWN:
        return "https://ror.org/" + KNOWN[name]
    found = json.loads(read("https://api.ror.org/v2/organizations?affiliation=" + urllib.parse.quote(name)))
    chosen = next((i["organization"]["id"] for i in found.get("items", []) if i.get("chosen")), None)
    if chosen:
        return chosen
    found = json.loads(read("https://api.ror.org/v2/organizations?filter=country.country_code:NL&query=" + urllib.parse.quote(name)))
    return next((o["id"] for o in found.get("items", []) if name.casefold() in {n["value"].casefold() for n in o["names"]}), None)


if __name__ == "__main__":
    out = [{"name": "SURF", "sector": "Other"}] + members(read(PAGE))
    for m in out:
        m["ror"] = ror(m["name"])
    print(json.dumps([{k: v for k, v in m.items() if v} for m in out], indent=1, ensure_ascii=False))
