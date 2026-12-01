#!/usr/bin/env python3
"""Pull public Anker product data into `web/data/models-community.json`.

The shipped registry (`web/src/models.js`) is generated from the *app binary*, so
it only knows the models that existed when that APK was built — one charger
(A2345), everything else power stations. This script adds a second, clearly
labelled layer built from public product data: enough to name a device the APK
registry does not know, and never enough to invent a connector layout.

Sources
-------
`anker-catalogue`
    https://www.anker.com/ — the storefront embeds its whole nav catalogue in
    `__NEXT_DATA__`: every product with its marketing name and handle (the
    handle starts with the SKU, e.g. `/a2687-anker-prime-charger-160w-3-ports`).
    One request, no scraping of individual product pages.
`anker-sitemap`
    https://www.anker.com/server-sitemap-index-products.xml — the full set of
    product SKUs the site publishes. Used to answer "does this SKU exist at all",
    including for SKUs we have no name for yet.
`anker-cloud`
    `web/data/anker-cloud-products.json` — a snapshot of the Anker mobile-cloud
    catalogue (SKU + name + category) taken from the public example payloads in
    github.com/thomluther/anker-solix-api. Works offline.

Usage
-----
    python3 scripts/pull_models.py             # fetch, merge, write data + module
    python3 scripts/pull_models.py --offline   # rebuild from the committed data
    python3 scripts/pull_models.py --check     # fail if the module is stale

Fetching prefers `curl_cffi` (a real browser TLS/HTTP fingerprint) when it is
installed, and falls back to `urllib`. Neither is a hard dependency: `--check`
and `--offline` are pure stdlib, and that is what CI runs.

Nothing here is derived from a device: a name is a name. Port counts are taken
only when the product name states them ("160W, 3 Ports"), and they are stored as
`portCount` — never expanded into a connector layout, because the layout of a
model we cannot read is exactly the thing this project refuses to guess.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = WEB / "data" / "models-community.json"
CLOUD = WEB / "data" / "anker-cloud-products.json"
HINTS = WEB / "data" / "model-hints.json"
MODULE = WEB / "src" / "community-models.js"

CATALOGUE_URL = "https://www.anker.com/"
SITEMAP_URL = "https://www.anker.com/server-sitemap-index-products.xml"
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/158.0.0.0 Safari/537.36"
)

#: `/a2687-anker-prime-charger-160w-3-ports` -> A2687, `/a17a0-...` -> A17A0
SKU_IN_PATH = re.compile(r"/a([0-9a-z]{3,5})(?:[-/?#]|$)", re.IGNORECASE)
TAG_STRIP = re.compile(r"<[^>]+>")
PORT_COUNT = re.compile(r"(\d{1,2})\s*[- ]?\s*ports?\b", re.IGNORECASE)


def fetch(url: str, timeout: int = 40) -> str:
    """GET a URL as a browser would. curl_cffi if present, urllib otherwise."""
    try:
        from curl_cffi import requests as curl_requests  # type: ignore[import-not-found]

        response = curl_requests.get(url, impersonate="chrome", timeout=timeout)
        response.raise_for_status()
        return response.text
    except ImportError:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=timeout) as handle:  # noqa: S310
            return handle.read().decode("utf-8", "replace")


def as_sku(candidate: str) -> str | None:
    """Normalise an SKU candidate, rejecting path words like `anker-prime`.

    Anker SKUs are five or six characters and almost entirely numeric (A2345,
    A17A0, A91B2), which is enough to tell them apart from a slug.
    """
    value = candidate.upper()
    if not 4 <= len(value) <= 5:
        return None
    if sum(char.isdigit() for char in value) < 3:
        return None
    return f"A{value}"


def clean_name(value: str) -> str:
    return TAG_STRIP.sub("", value or "").strip()


def port_count_from_name(name: str) -> int | None:
    """Connector count, only when the marketing name states it."""
    match = PORT_COUNT.search(name or "")
    if not match:
        return None
    count = int(match.group(1))
    return count if 1 <= count <= 12 else None


def parse_catalogue(html: str) -> dict[str, dict]:
    """Every product in the storefront nav payload, keyed by SKU."""
    match = re.search(
        r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html, re.S
    )
    if not match:
        raise SystemExit("anker.com did not return a __NEXT_DATA__ payload (layout changed?)")
    payload = json.loads(match.group(1))
    categories = (
        payload.get("props", {}).get("pageProps", {}).get("navCategories") or []
    )
    found: dict[str, dict] = {}
    for category in categories:
        category_name = category.get("name") or category.get("title")
        for product in category.get("products") or []:
            path = product.get("path") or ""
            sku_match = SKU_IN_PATH.search(path.lower())
            sku = as_sku(sku_match.group(1)) if sku_match else None
            name = clean_name(product.get("name") or "")
            if not sku or not name:
                continue
            entry = found.setdefault(
                sku, {"sku": sku, "name": name, "category": category_name, "handles": []}
            )
            # A product can appear in several nav categories; keep the first name
            # and collect the handles.
            if path and path not in entry["handles"]:
                entry["handles"].append(path)
    return found


def parse_sitemap(xml: str) -> set[str]:
    """SKUs the storefront publishes, regardless of whether we have a name."""
    skus = set()
    for match in re.finditer(r"<loc>\s*([^<\s]+)\s*</loc>", xml):
        sku_match = SKU_IN_PATH.search(match.group(1).lower())
        sku = as_sku(sku_match.group(1)) if sku_match else None
        if sku:
            skus.add(sku)
    return skus


def load_cloud() -> dict[str, dict]:
    if not CLOUD.exists():
        return {}
    payload = json.loads(CLOUD.read_text())
    return {
        item["sku"]: {
            "sku": item["sku"],
            "name": clean_name(item["name"]),
            "category": item.get("category"),
            "handles": [],
        }
        for item in payload.get("products", [])
        if item.get("sku") and item.get("name")
    }


def load_hints() -> dict[str, dict]:
    """Hand-curated serial/name hints, keyed by SKU. Each one must cite a source."""
    if not HINTS.exists():
        return {}
    payload = json.loads(HINTS.read_text())
    hints: dict[str, dict] = {}
    for hint in payload.get("hints", []):
        sku = hint.get("sku")
        if not sku or not hint.get("source"):
            raise SystemExit(f"model-hints.json: entry {sku!r} has no source URL")
        hints[sku] = hint
    return hints


def apply_hints(models: list[dict], hints: dict[str, dict]) -> list[dict]:
    """Attach serial/name hints to the models they identify (never create one)."""
    for model in models:
        hint = hints.get(model["sku"])
        if not hint or not model.get("name"):
            continue
        model["serialPrefixes"] = list(hint.get("serialPrefixes") or [])
        model["hintSource"] = hint["source"]
        model["hintConfidence"] = hint.get("confidence")
        if hint.get("note"):
            model["hintNote"] = hint["note"]
    return models


def merge(*layers: tuple[str, dict[str, dict]]) -> list[dict]:
    """Merge sources by SKU. First source wins for the name, all are recorded."""
    merged: dict[str, dict] = {}
    for source_id, layer in layers:
        for sku, entry in layer.items():
            if sku not in merged:
                merged[sku] = {
                    "sku": sku,
                    "name": entry["name"],
                    "category": entry.get("category"),
                    "portCount": port_count_from_name(entry["name"]),
                    "handles": list(entry.get("handles") or []),
                    "sources": [source_id],
                    "namedBy": source_id,
                }
                continue
            current = merged[sku]
            if source_id not in current["sources"]:
                current["sources"].append(source_id)
            for handle in entry.get("handles") or []:
                if handle not in current["handles"]:
                    current["handles"].append(handle)
            if not current["category"] and entry.get("category"):
                current["category"] = entry["category"]
    return [merged[sku] for sku in sorted(merged)]


def build(offline: bool = False) -> dict:
    """Fetch + merge. `offline` rebuilds from the committed data instead."""
    hints = load_hints()
    if offline:
        if not DATA.exists():
            raise SystemExit("--offline needs a committed models-community.json")
        payload = json.loads(DATA.read_text())
        payload["models"] = apply_hints(payload["models"], hints)
        payload["sources"] = [s for s in payload.get("sources", []) if s.get("id") != "model-hints"]
        if hints:
            payload["sources"].append(
                {
                    "id": "model-hints",
                    "url": HINTS.relative_to(ROOT).as_posix(),
                    "note": "hand-curated serial/name hints, each citing an observed device",
                    "models": len(hints),
                }
            )
        return payload

    cloud = load_cloud()
    snapshot = json.loads(CLOUD.read_text()) if CLOUD.exists() else {}
    sources: list[dict] = []
    if CLOUD.exists():
        sources.append(
            {
                "id": "anker-cloud",
                "url": snapshot.get("source"),
                "note": "Anker mobile-cloud catalogue snapshot (SKU, name, category)",
            }
        )

    catalogue: dict[str, dict] = {}
    sitemap_skus: set[str] = set()
    if not offline:
        print(f"fetch {CATALOGUE_URL}")
        catalogue = parse_catalogue(fetch(CATALOGUE_URL))
        sources.append(
            {
                "id": "anker-catalogue",
                "url": CATALOGUE_URL,
                "note": "storefront nav catalogue (__NEXT_DATA__): SKU, name, handle",
                "products": len(catalogue),
            }
        )
        print(f"fetch {SITEMAP_URL}")
        sitemap_skus = parse_sitemap(fetch(SITEMAP_URL))
        sources.append(
            {
                "id": "anker-sitemap",
                "url": SITEMAP_URL,
                "note": "product sitemap: SKU inventory only, no names",
                "skus": len(sitemap_skus),
            }
        )

    models = merge(("anker-catalogue", catalogue), ("anker-cloud", cloud))

    if sitemap_skus:
        known = {m["sku"] for m in models}
        # SKUs that exist on the storefront but have no name yet: recorded so a
        # device that reports one can say "this model exists, we cannot name it".
        unnamed = sorted(sku for sku in sitemap_skus if sku not in known)
        for sku in unnamed:
            models.append(
                {
                    "sku": sku,
                    "name": None,
                    "category": None,
                    "portCount": None,
                    "handles": [],
                    "sources": ["anker-sitemap"],
                    "namedBy": None,
                }
            )
        models.sort(key=lambda m: m["sku"])
        print(f"sitemap-only SKUs (no name): {len(unnamed)}")

    models = apply_hints(models, hints)
    if hints:
        sources.append(
            {
                "id": "model-hints",
                "url": HINTS.relative_to(ROOT).as_posix(),
                "note": "hand-curated serial/name hints, each citing an observed device",
                "models": len(hints),
            }
        )

    return {
        "_comment": (
            "Community product data pulled from public Anker sources. Generated by "
            "scripts/pull_models.py — do not edit by hand. Names and SKUs are "
            "facts; port layouts are not guessed here."
        ),
        "generated": date.today().isoformat(),
        "sources": sources,
        "models": models,
    }


def render_module(payload: dict) -> str:
    models = [m for m in payload["models"] if m.get("name")]
    lines = [
        "/**",
        " * Community model labels.",
        " *",
        " * GENERATED by `python3 scripts/pull_models.py` — do not edit by hand.",
        " *",
        " * Product names and SKUs pulled from public Anker sources, for models the",
        " * APK registry does not contain. Entries carry their source; none of them",
        " * claims a connector layout, so the UI still follows what the device reports.",
        " */",
        "",
        f'export const COMMUNITY_GENERATED = "{payload["generated"]}";',
        "",
        "export const COMMUNITY_MODELS = " + json.dumps(models, indent=2) + ";",
        "",
        "export default COMMUNITY_MODELS;",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--offline", action="store_true", help="rebuild from committed data")
    parser.add_argument("--check", action="store_true", help="verify the module is current")
    args = parser.parse_args()

    if args.check:
        if not DATA.exists() or not MODULE.exists():
            print("missing data or module; run without --check first", file=sys.stderr)
            return 1
        payload = json.loads(DATA.read_text())
        expected = render_module(payload)
        actual = MODULE.read_text()
        if expected != actual:
            print(
                "src/community-models.js is stale — run: python3 scripts/pull_models.py --offline",
                file=sys.stderr,
            )
            return 1
        named = sum(1 for m in payload["models"] if m.get("name"))
        print(f"community models up to date: {named} named, {len(payload['models'])} known SKUs")
        return 0

    payload = build(offline=args.offline)
    named = [m for m in payload["models"] if m.get("name")]
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    MODULE.write_text(render_module(payload))
    print(f"\nwrote {DATA.relative_to(ROOT)}: {len(named)} named models, "
          f"{len(payload['models']) - len(named)} SKUs without a name")
    print(f"wrote {MODULE.relative_to(ROOT)}")
    with_ports = [m for m in named if m.get("portCount")]
    print(f"port counts stated in the name: {len(with_ports)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
