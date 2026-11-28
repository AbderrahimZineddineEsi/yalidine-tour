"""Collect all Yalidine agencies (stop desks) into data/agencies.csv.

Fetches the public agency directory from yalidine.com/nos-agences/ (cached in
data/cache/nos-agences.html), parses all rows and native Google Maps coordinates,
and falls back to Nominatim geocoding for any missing or clearly corrupted
coordinates.
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import math
import re
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
RAW_HTML_PATH = CACHE_DIR / "nos-agences.html"
NOMINATIM_CACHE_PATH = CACHE_DIR / "nominatim_cache.json"
WILAYAS_PATH = DATA_DIR / "wilayas.csv"
OUT_PATH = DATA_DIR / "agencies.csv"

SOURCE_URL = "https://yalidine.com/nos-agences/"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "ga-tsp-student-project"

LAT_MIN, LAT_MAX = 18.9, 37.2
LON_MIN, LON_MAX = -8.7, 12.0
MAX_CAPITAL_DIST_KM = 500.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def in_algeria_bbox(lat: float, lon: float) -> bool:
    """Return True if (lat, lon) lies inside the Algeria bounding box."""
    return LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX


def load_wilayas() -> dict[int, tuple[str, float, float]]:
    """Load wilaya code -> (name, lat, lon) from data/wilayas.csv."""
    with WILAYAS_PATH.open(encoding="utf-8", newline="") as f:
        return {
            int(row["code"]): (row["name"], float(row["lat"]), float(row["lon"]))
            for row in csv.DictReader(f)
        }


def fetch_html(refresh: bool = False) -> str:
    """Return HTML from cache or download it from Yalidine's nos-agences page."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if RAW_HTML_PATH.exists() and not refresh:
        return RAW_HTML_PATH.read_text(encoding="utf-8")

    resp = requests.get(
        SOURCE_URL,
        headers={"User-Agent": "Mozilla/5.0"},
        timeout=30,
    )
    resp.raise_for_status()
    RAW_HTML_PATH.write_text(resp.text, encoding="utf-8")
    return resp.text


def load_nominatim_cache() -> dict[str, dict | None]:
    """Load cached Nominatim query responses."""
    if NOMINATIM_CACHE_PATH.exists():
        return json.loads(NOMINATIM_CACHE_PATH.read_text(encoding="utf-8"))
    return {}


def save_nominatim_cache(cache: dict[str, dict | None]) -> None:
    """Persist Nominatim query cache."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    NOMINATIM_CACHE_PATH.write_text(
        json.dumps(cache, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def query_nominatim(
    query: str,
    cache: dict[str, dict | None],
    last_call: list[float],
) -> tuple[float, float] | None:
    """Query Nominatim (max 1 req/s, Algeria-restricted) with disk caching."""
    if query in cache:
        hit = cache[query]
        return (float(hit["lat"]), float(hit["lon"])) if hit else None

    elapsed = time.monotonic() - last_call[0]
    if elapsed < 1.1:
        time.sleep(1.1 - elapsed)

    resp = requests.get(
        NOMINATIM_URL,
        params={"q": query, "format": "json", "countrycodes": "dz", "limit": 1},
        headers={"User-Agent": USER_AGENT},
        timeout=30,
    )
    last_call[0] = time.monotonic()
    resp.raise_for_status()
    results = resp.json()
    cache[query] = results[0] if results else None
    save_nominatim_cache(cache)
    if not results:
        return None
    return float(results[0]["lat"]), float(results[0]["lon"])


def clean_address_for_nominatim(address: str) -> str:
    """Strip cadastral tokens (Section, Groupe de propriété) that hurt OSM search."""
    cleaned = re.sub(
        r"\b(Section|Groupe de propriété|Lot|N°|n°)\s*[^,.;]+",
        "",
        address,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\bQuartier\b", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"[,.\s]+$", "", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" ,.")
    return cleaned


def geocode_fallback(
    commune: str,
    wilaya_name: str,
    address: str,
    cap_lat: float,
    cap_lon: float,
    cache: dict[str, dict | None],
    last_call: list[float],
) -> tuple[float, float, str]:
    """Geocode address via Nominatim, falling back to commune centroid."""
    addr_part = clean_address_for_nominatim(address)
    candidates: list[tuple[str, str]] = []
    if addr_part:
        candidates.append((f"{addr_part}, {commune}, Algeria", "nominatim"))
    candidates.append((f"{commune}, {wilaya_name}, Algeria", "nominatim_commune"))

    for query, source_tag in candidates:
        coords = query_nominatim(query, cache, last_call)
        if coords is None:
            continue
        lat, lon = coords
        if in_algeria_bbox(lat, lon) and haversine_km(lat, lon, cap_lat, cap_lon) <= MAX_CAPITAL_DIST_KM:
            return lat, lon, source_tag

    raise RuntimeError(f"Failed to geocode {commune} / {wilaya_name} / {address}")


def parse_agencies(
    page_html: str,
    wilayas: dict[int, tuple[str, float, float]],
) -> list[dict[str, object]]:
    """Parse agency rows from Yalidine's HTML table and repair invalid coords."""
    cache = load_nominatim_cache()
    last_call = [0.0]
    records: list[dict[str, object]] = []

    for tr in re.findall(r"<tr>(.*?)</tr>", page_html, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(tds) != 6:
            continue

        code_s, _raw_wilaya, commune, name, addr, gps_td = [
            re.sub(r"\s+", " ", html.unescape(td)).strip() for td in tds
        ]
        wilaya_code = int(code_s[:-4])
        if wilaya_code not in wilayas:
            raise ValueError(f"Unknown wilaya_code {wilaya_code} for stop desk {code_s}")
        wilaya_name, cap_lat, cap_lon = wilayas[wilaya_code]

        m = re.search(r"q=([-\d.]+),([-\d.]+)", gps_td)
        lat = float(m.group(1)) if m else None
        lon = float(m.group(2)) if m else None
        source = "yalidine_site"

        valid_native = (
            lat is not None
            and lon is not None
            and in_algeria_bbox(lat, lon)
            and haversine_km(lat, lon, cap_lat, cap_lon) <= MAX_CAPITAL_DIST_KM
        )
        if not valid_native:
            print(
                f"Geocoding {code_s} ({name}, {wilaya_name}): "
                f"invalid native coords ({lat}, {lon})"
            )
            lat, lon, source = geocode_fallback(
                commune, wilaya_name, addr, cap_lat, cap_lon, cache, last_call
            )

        records.append(
            {
                "name": name,
                "wilaya_code": wilaya_code,
                "wilaya_name": wilaya_name,
                "commune": commune,
                "address": addr,
                "lat": f"{lat:.6f}",
                "lon": f"{lon:.6f}",
                "source": source,
            }
        )

    records.sort(key=lambda r: (int(r["wilaya_code"]), str(r["name"])))
    for idx, rec in enumerate(records):
        rec["id"] = idx
    return records


def write_csv(records: list[dict[str, object]]) -> None:
    """Write agency records to data/agencies.csv with the required schema."""
    fieldnames = [
        "id",
        "name",
        "wilaya_code",
        "wilaya_name",
        "commune",
        "address",
        "lat",
        "lon",
        "source",
    ]
    with OUT_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(records)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--refresh",
        action="store_true",
        help="Re-download nos-agences.html instead of using cached HTML.",
    )
    args = ap.parse_args()

    wilayas = load_wilayas()
    page_html = fetch_html(refresh=args.refresh)
    records = parse_agencies(page_html, wilayas)
    write_csv(records)
    print(f"Wrote {len(records)} agencies to {OUT_PATH}")


if __name__ == "__main__":
    main()
