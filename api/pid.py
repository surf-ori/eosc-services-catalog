"""Persistent identifiers (PIDs) for services: Handles, minted with a Handle service such as SURF's PID service.

SURF's PID service (https://www.surf.nl/en/services/publishing/persistent-identifiers) runs Handles (CNRI's
Handle software, replicated through the ePIC consortium) and offers an HTTPS REST API. This module speaks the
Handle REST API (`PUT <api>/<prefix>/<suffix>`, the API that pyhandle and the PIDINST ePIC cookbook use).

The record follows the PIDINST metadata schema (RDA recommendation, Krahl et al. 2022,
https://doi.org/10.15497/RDA00070), read for a service instead of an instrument: Identifier, SchemaVersion,
LandingPage, Name, Owner (the provider, with its ROR), Description, ServiceType (PIDINST's InstrumentType: the
EOSC service categories), RelatedIdentifier (web page, service description, API catalogue) and
AlternateIdentifier (the service bundle id). It is stored as one JSON value in the handle record, next to the
URL the handle resolves to.

A PID is permanent (production handles cannot be deleted), so minting is never open to anyone: the API only
mints for a service that is in the catalogue (reviewed), for a caller with the operators' token, and the suffix
comes from the service id, so asking twice gives the same handle.

Configuration (environment); without PID_API and PID_PREFIX minting is off:
    PID_API            the Handle REST API, e.g. https://<handle server>:8000/api/handles/
    PID_PREFIX         the prefix SURF gave you, e.g. 21.12345
    PID_USER           the handle admin, e.g. 300:21.12345/USER01 (index:handle)
    PID_PASSWORD       its password
    PID_SUFFIX_PREFIX  put before the service's slug in the suffix (default "SVC-")
    PID_LANDING        the landing page, with {slug} (default the catalogue page of the service)
    PID_METADATA_TYPE  the handle value type of the PIDINST record (default "PIDINST_SERVICE")
    PID_MINT_TOKEN     the token callers of POST /api/services/{slug}/pid send as "Authorization: Bearer ..."
"""

from __future__ import annotations

import base64
import json
import os
import re
from dataclasses import dataclass
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

CATALOGUE_SITE = "https://surf-ori.github.io/eosc-services-catalog/"
RESOLVER = "https://hdl.handle.net/"
SCHEMA_VERSION = "PIDINST 1.0, read for services (SPII)"
SPECS = "https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0"
HANDLE = re.compile(r"^\d+(\.[A-Za-z0-9]+)*/\S+$")  # e.g. 21.12345/X, and test prefixes such as 21.T11998/X
DOI = re.compile(r"^10\.\d{4,9}/\S+$")


class PidError(Exception):
    pass


@dataclass
class Config:
    api: str
    prefix: str
    user: str = ""
    password: str = ""
    suffix_prefix: str = "SVC-"
    landing: str = CATALOGUE_SITE + "#{slug}"
    metadata_type: str = "PIDINST_SERVICE"
    token: str = ""

    @classmethod
    def from_env(cls, env=os.environ) -> "Config | None":
        if not env.get("PID_API") or not env.get("PID_PREFIX"):
            return None
        return cls(api=env["PID_API"].rstrip("/") + "/", prefix=env["PID_PREFIX"].strip("/"), user=env.get("PID_USER", ""),
                   password=env.get("PID_PASSWORD", ""), suffix_prefix=env.get("PID_SUFFIX_PREFIX", "SVC-"),
                   landing=env.get("PID_LANDING") or CATALOGUE_SITE + "#{slug}", metadata_type=env.get("PID_METADATA_TYPE") or "PIDINST_SERVICE",
                   token=env.get("PID_MINT_TOKEN", ""))


def slug_of(bundle: dict) -> str:
    return str(bundle.get("id", "")).split(":")[-1]


def existing(bundle: dict) -> str:
    """The service's PID if it has one: a Handle or DOI among service.alternativeIdentifiers."""
    for a in bundle.get("service", {}).get("alternativeIdentifiers") or []:
        if str(a.get("type", "")).lower() in ("handle", "doi") and (HANDLE.match(str(a.get("value", ""))) or DOI.match(str(a.get("value", "")))):
            return a["value"]
    return ""


def suffix_for(bundle: dict, cfg: Config) -> str:
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", slug_of(bundle)).strip("-").upper()
    if not s:
        raise PidError("the service has no id")
    return cfg.suffix_prefix + s


def record(bundle: dict, handle: str, landing: str) -> dict:
    """The PIDINST metadata of a service (PIDINST 1.0, read for services)."""
    s, c = bundle.get("service", {}), bundle.get("catalogue", {})
    owner = {"ownerName": c.get("provider") or "", "ownerContact": s.get("helpdeskEmail") or ""}
    if c.get("providerRor"):
        owner["ownerIdentifier"] = {"ownerIdentifierValue": c["providerRor"], "ownerIdentifierType": "ROR"}
    related = [{"relatedIdentifier": s["webpage"], "relatedIdentifierType": "URL", "relationType": "IsDescribedBy"}] if s.get("webpage") else []
    related.append({"relatedIdentifier": CATALOGUE_SITE + "services/" + slug_of(bundle) + ".json", "relatedIdentifierType": "URL",
                    "relationType": "HasMetadata", "relatedIdentifierSchema": SPECS})
    api_catalog = (c.get("interfaces") or {}).get("apiCatalog")
    if api_catalog:
        related.append({"relatedIdentifier": api_catalog, "relatedIdentifierType": "URL", "relationType": "HasMetadata"})
    return {
        "Identifier": {"identifierValue": handle, "identifierType": "Handle"},
        "SchemaVersion": SCHEMA_VERSION,
        "LandingPage": landing,
        "Name": s.get("name") or "",
        "Owner": [owner],
        "Description": s.get("description") or "",
        "ServiceType": [{"serviceTypeName": cat.get("category", "").split("-", 1)[-1].replace("_", " "),
                         "serviceTypeIdentifier": cat.get("category", ""), "serviceTypeIdentifierType": "EOSC service classification"}
                        for cat in s.get("categories") or [] if cat.get("category")],
        "RelatedIdentifier": related,
        "AlternateIdentifier": [{"alternateIdentifier": bundle.get("id", ""), "alternateIdentifierType": "EOSC service bundle id"}],
    }


def _auth(cfg: Config) -> str:
    # as pyhandle: the admin handle URL-encoded, then user:password in Basic
    return "Basic " + base64.b64encode(f"{quote(cfg.user, safe='')}:{cfg.password}".encode()).decode()


def mint(bundle: dict, cfg: Config, opener=urlopen) -> dict:
    """Mint the service's handle, or find it if it was minted before. Returns {pid, url, created}."""
    have = existing(bundle)
    if have:
        return {"pid": have, "url": ("https://doi.org/" if DOI.match(have) else RESOLVER) + have, "created": False}
    handle = cfg.prefix + "/" + suffix_for(bundle, cfg)
    landing = cfg.landing.replace("{slug}", slug_of(bundle))
    index, _, admin = cfg.user.partition(":")
    values = [
        {"index": 1, "type": "URL", "data": {"format": "string", "value": landing}},
        {"index": 2, "type": cfg.metadata_type, "data": {"format": "string", "value": json.dumps(record(bundle, handle, landing), ensure_ascii=False)}},
    ]
    if admin:
        values.append({"index": 100, "type": "HS_ADMIN", "data": {"format": "admin", "value": {"handle": admin, "index": int(index) if index.isdigit() else 300, "permissions": "011111110011"}}})
    req = Request(cfg.api + handle + "?overwrite=false", method="PUT", data=json.dumps({"values": values}).encode(),
                  headers={"Content-Type": "application/json", "Accept": "application/json", "Authorization": _auth(cfg)})
    try:
        with opener(req, timeout=30) as r:
            answer = json.loads(r.read() or b"{}")
    except HTTPError as e:
        if e.code == 409:  # minted before (the suffix comes from the service id): the same handle
            return {"pid": handle, "url": RESOLVER + handle, "created": False}
        raise PidError(f"the PID service answered HTTP {e.code}") from None
    except OSError as e:
        raise PidError(f"the PID service could not be reached ({e})") from None
    if answer.get("responseCode") not in (1, None):
        raise PidError(f"the PID service answered responseCode {answer.get('responseCode')}")
    return {"pid": answer.get("handle") or handle, "url": RESOLVER + (answer.get("handle") or handle), "created": True}


def with_pid(bundle: dict, pid: str) -> dict:
    """The bundle with its PID as an alternative identifier (type handle), keeping the others."""
    s = bundle.setdefault("service", {})
    others = [a for a in s.get("alternativeIdentifiers") or [] if a.get("value") != pid]
    s["alternativeIdentifiers"] = others + [{"type": "doi" if DOI.match(pid) else "handle", "value": pid}]
    return bundle
