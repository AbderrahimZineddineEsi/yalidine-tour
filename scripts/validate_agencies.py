"""Validate data/agencies.csv and generate results/agencies_map.html."""

from __future__ import annotations

import csv
import html
import math
from collections import Counter, defaultdict
from pathlib import Path

import folium

ROOT = Path(__file__).resolve().parent.parent
AGENCIES_PATH = ROOT / "data" / "agencies.csv"
WILAYAS_PATH = ROOT / "data" / "wilayas.csv"
MAP_PATH = ROOT / "results" / "agencies_map.html"

EXPECTED_COLS = [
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
LAT_MIN, LAT_MAX = 18.9, 37.2
LON_MIN, LON_MAX = -8.7, 12.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def decimal_places(num_str: str) -> int:
    """Return number of digits after the decimal point in a numeric string."""
    return len(num_str.split(".")[1]) if "." in num_str else 0


def main() -> None:
    with WILAYAS_PATH.open(encoding="utf-8", newline="") as f:
        wilayas = {
            int(r["code"]): (r["name"], float(r["lat"]), float(r["lon"]))
            for r in csv.DictReader(f)
        }

    with AGENCIES_PATH.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != EXPECTED_COLS:
            raise SystemExit(
                f"Schema mismatch: got {reader.fieldnames}, expected {EXPECTED_COLS}"
            )
        rows = list(reader)

    print(f"Total rows: {len(rows)}")
    sources = Counter(r["source"] for r in rows)
    print("Sources:", dict(sources))

    ids = [int(r["id"]) for r in rows]
    assert ids == list(range(len(rows))), "IDs are not 0..N-1"

    bad_precision = [
        r["id"]
        for r in rows
        if decimal_places(r["lat"]) < 5 or decimal_places(r["lon"]) < 5
    ]
    print(f"Rows with <5 decimal places: {len(bad_precision)}")

    by_wilaya: dict[int, list[dict[str, str]]] = defaultdict(list)
    out_of_bbox = []
    for r in rows:
        wcode = int(r["wilaya_code"])
        by_wilaya[wcode].append(r)
        lat, lon = float(r["lat"]), float(r["lon"])
        if not (LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX):
            out_of_bbox.append((r["id"], r["name"], lat, lon))

    print("\nCount per wilaya:")
    zero_wilayas = []
    for code in sorted(wilayas):
        wname, _, _ = wilayas[code]
        cnt = len(by_wilaya[code])
        print(f"  {code:02d} {wname}: {cnt}")
        if cnt == 0:
            zero_wilayas.append((code, wname))

    print(f"\nWilayas with zero agencies ({len(zero_wilayas)}):")
    for code, wname in zero_wilayas:
        print(f"  {code:02d} {wname}")

    print(f"\nOutside Algeria bbox ({len(out_of_bbox)}): {out_of_bbox}")

    dups = []
    for i in range(len(rows)):
        lat_i, lon_i = float(rows[i]["lat"]), float(rows[i]["lon"])
        for j in range(i + 1, len(rows)):
            dist_m = haversine_km(lat_i, lon_i, float(rows[j]["lat"]), float(rows[j]["lon"])) * 1000
            if dist_m <= 50.0:
                dups.append((dist_m, rows[i], rows[j]))

    print(f"\nDuplicate coordinates within 50 m ({len(dups)}):")
    for dist_m, a, b in dups:
        print(
            f"  {dist_m:.1f} m: id={a['id']} {a['name']} ({a['wilaya_name']}) "
            f"<-> id={b['id']} {b['name']} ({b['wilaya_name']})"
        )

    far_from_cap = []
    far_from_peers = []
    for r in rows:
        wcode = int(r["wilaya_code"])
        _, cap_lat, cap_lon = wilayas[wcode]
        lat, lon = float(r["lat"]), float(r["lon"])
        cap_dist = haversine_km(lat, lon, cap_lat, cap_lon)
        if cap_dist > 100.0:
            far_from_cap.append((cap_dist, r))

        peers = [p for p in by_wilaya[wcode] if p["id"] != r["id"]]
        if peers:
            min_peer = min(
                haversine_km(lat, lon, float(p["lat"]), float(p["lon"]))
                for p in peers
            )
            if min_peer > 100.0:
                far_from_peers.append((min_peer, r))

    print(f"\nPoints >100 km from wilaya capital ({len(far_from_cap)}):")
    for dist_km, r in far_from_cap:
        print(
            f"  {dist_km:.1f} km: id={r['id']} [{r['wilaya_code']} {r['wilaya_name']} / "
            f"{r['commune']}] {r['name']} ({r['lat']}, {r['lon']})"
        )

    print(f"\nPoints >100 km from nearest agency in same wilaya ({len(far_from_peers)}):")
    for dist_km, r in far_from_peers:
        print(
            f"  {dist_km:.1f} km: id={r['id']} [{r['wilaya_code']} {r['wilaya_name']} / "
            f"{r['commune']}] {r['name']} ({r['lat']}, {r['lon']})"
        )

    MAP_PATH.parent.mkdir(parents=True, exist_ok=True)
    m = folium.Map(location=[32.5, 3.0], zoom_start=5, tiles="OpenStreetMap")
    for r in rows:
        color = "blue" if r["source"] == "yalidine_site" else "red"
        popup_html = (
            f"<b>{html.escape(r['name'])}</b><br>"
            f"Wilaya: {r['wilaya_code']} - {html.escape(r['wilaya_name'])}<br>"
            f"Commune: {html.escape(r['commune'])}<br>"
            f"Address: {html.escape(r['address'])}<br>"
            f"Source: {html.escape(r['source'])}"
        )
        folium.Marker(
            location=[float(r["lat"]), float(r["lon"])],
            popup=folium.Popup(popup_html, max_width=320),
            tooltip=f"{r['name']} ({r['wilaya_name']})",
            icon=folium.Icon(color=color, icon="info-sign"),
        ).add_to(m)

    m.save(str(MAP_PATH))
    print(f"\nWrote map to {MAP_PATH}")


if __name__ == "__main__":
    main()
