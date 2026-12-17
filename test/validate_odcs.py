"""Validate a data contract (YAML) against the JSON Schema of ODCS v3.2.0.

    python test/validate_odcs.py contract.odcs.yaml

The schema in test/fixtures/ is the one of the Open Data Contract Standard (bitol-io/open-data-contract-standard,
schema/odcs-json-schema-v3.2.0.json, Apache License 2.0), kept here so that the test runs without a network.
"""
import json
import sys
from pathlib import Path

import jsonschema
import yaml

schema = json.loads((Path(__file__).parent / "fixtures" / "odcs-json-schema-v3.2.0.json").read_text(encoding="utf-8"))
doc = yaml.safe_load(Path(sys.argv[1]).read_text(encoding="utf-8"))
errors = sorted(jsonschema.Draft201909Validator(schema).iter_errors(doc), key=lambda e: list(e.path))
for e in errors:
    print("/".join(map(str, e.path)) or "(root)", e.message[:200])
sys.exit(1 if errors else 0)
