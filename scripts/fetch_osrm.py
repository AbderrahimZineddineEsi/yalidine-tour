"""Fetch full NxN road distance and duration matrices from public OSRM server.

Usage:
  uv run python scripts/fetch_osrm.py
"""

from __future__ import annotations

import csv
import json
import math
import time
from pathlib import Path

import numpy as np
import requests

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
AGENCIES_PATH = DATA_DIR / "agencies.csv"
CACHE_DIR = DATA_DIR / "cache" / "osrm"

DIST_OUT = DATA_DIR / "osrm_distance_km.npy"
DUR_OUT = DATA_DIR / "osrm_duration_s.npy"
FAILED_OUT = DATA_DIR / "osrm_failed_pairs.csv"
SNAP_OUT = DATA_DIR / "osrm_snap_m.csv"

OSRM_URL = "https://router.project-osrm.org/table/v1/driving/{coords}"
BLOCK_SIZE = 50  # 50 sources + 50 destinations <= 100 coordinates per request
SLEEP_SECONDS = 1.0
MAX_RETRIES = 6
SNAP_WARN_M = 2000.0


def load_agencies() -> list[dict[str, str]]:
    """Load agencies sorted by integer id (0..N-1)."""
    with AGENCIES_PATH.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: int(r["id"]))
    for expected_id, row in enumerate(rows):
        if int(row["id"]) != expected_id:
            raise ValueError(f"Expected id={expected_id}, got {row['id']}")
    return rows


def fetch_block(
    agencies: list[dict[str, str]],
    src_indices: list[int],
    dst_indices: list[int],
    cache_path: Path,
) -> tuple[dict, bool]:
    """Return OSRM JSON response for a block, using cache if available.

    Returns (payload, fetched_from_network).
    """
    if cache_path.exists():
        with cache_path.open(encoding="utf-8") as f:
            return json.load(f), False

    # Deduplicate coordinates so total coords <= 100 (and <= 50 on diagonal blocks)
    unique_indices = list(dict.fromkeys(src_indices + dst_indices))
    if len(unique_indices) < 2:
        # 1x1 diagonal block (i == j): OSRM requires >= 2 coordinates; distance/duration are 0
        return {
            "code": "Ok",
            "distances": [[0.0]],
            "durations": [[0.0]],
            "sources": [],
            "destinations": [],
        }, False
    if len(unique_indices) > 100:
        raise ValueError(f"Too many coordinates in block: {len(unique_indices)} > 100")

    idx_to_pos = {idx: pos for pos, idx in enumerate(unique_indices)}
    coord_str = ";".join(
        f"{float(agencies[idx]['lon']):.6f},{float(agencies[idx]['lat']):.6f}"
        for idx in unique_indices
    )
    url = OSRM_URL.format(coords=coord_str)
    params = {
        "sources": ";".join(str(idx_to_pos[i]) for i in src_indices),
        "destinations": ";".join(str(idx_to_pos[j]) for j in dst_indices),
        "annotations": "distance,duration",
    }
    headers = {"User-Agent": "ga-tsp-student-project/0.1"}

    last_err: str | None = None
    for attempt in range(MAX_RETRIES):
        try:
            resp = requests.get(url, params=params, headers=headers, timeout=60)
            if resp.status_code == 200:
                data = resp.json()
                if data.get("code") == "Ok":
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    tmp_path = cache_path.with_suffix(".tmp")
                    with tmp_path.open("w", encoding="utf-8") as f:
                        json.dump(data, f)
                    tmp_path.replace(cache_path)
                    return data, True
                last_err = f"OSRM code={data.get('code')}: {data.get('message', '')}"
            elif resp.status_code in (429, 500, 502, 503, 504):
                last_err = f"HTTP {resp.status_code}"
                retry_after = resp.headers.get("Retry-After")
                wait_s = (
                    float(retry_after)
                    if retry_after and retry_after.replace(".", "", 1).isdigit()
                    else 2.0 ** attempt
                )
                time.sleep(max(wait_s, 1.0))
                continue
            else:
                raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")
        except requests.RequestException as exc:
            last_err = str(exc)

        time.sleep(2.0 ** attempt)

    raise RuntimeError(f"OSRM request failed after {MAX_RETRIES} attempts: {last_err}")


def main() -> None:
    agencies = load_agencies()
    n = len(agencies)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    dist_km = np.full((n, n), np.nan, dtype=np.float64)
    dur_s = np.full((n, n), np.nan, dtype=np.float64)
    snap_m: dict[int, float] = {}

    blocks = [
        (a, min(a + BLOCK_SIZE, n))
        for a in range(0, n, BLOCK_SIZE)
    ]
    total_blocks = len(blocks) * len(blocks)
    done_blocks = 0
    network_calls = 0

    for a_idx, (a0, a1) in enumerate(blocks):
        src_indices = list(range(a0, a1))
        for b_idx, (b0, b1) in enumerate(blocks):
            dst_indices = list(range(b0, b1))
            cache_path = CACHE_DIR / f"block_{a0}_{a1}_{b0}_{b1}.json"
            data, from_net = fetch_block(agencies, src_indices, dst_indices, cache_path)
            done_blocks += 1
            if from_net:
                network_calls += 1

            for r, wp in enumerate(data.get("sources", [])):
                i = src_indices[r]
                if i not in snap_m and wp is not None and "distance" in wp:
                    snap_m[i] = float(wp["distance"])
            for c, wp in enumerate(data.get("destinations", [])):
                j = dst_indices[c]
                if j not in snap_m and wp is not None and "distance" in wp:
                    snap_m[j] = float(wp["distance"])

            distances = data["distances"]
            durations = data["durations"]
            for r, i in enumerate(src_indices):
                for c, j in enumerate(dst_indices):
                    d_val = distances[r][c]
                    t_val = durations[r][c]
                    if d_val is not None:
                        dist_km[i, j] = float(d_val) / 1000.0
                    if t_val is not None:
                        dur_s[i, j] = float(t_val)

            src_tag = "net" if from_net else "cache"
            print(
                f"[{done_blocks}/{total_blocks}] block ({a0}:{a1}, {b0}:{b1}) [{src_tag}]",
                flush=True,
            )
            if from_net and done_blocks < total_blocks:
                time.sleep(SLEEP_SECONDS)

    # Diagonal is explicitly 0
    np.fill_diagonal(dist_km, 0.0)
    np.fill_diagonal(dur_s, 0.0)

    np.save(DIST_OUT, dist_km)
    np.save(DUR_OUT, dur_s)

    failed_rows: list[list[object]] = []
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            d_nan = math.isnan(dist_km[i, j])
            t_nan = math.isnan(dur_s[i, j])
            if d_nan or t_nan:
                failed_rows.append([
                    i,
                    j,
                    agencies[i]["name"],
                    agencies[j]["name"],
                    d_nan,
                    t_nan,
                ])

    with FAILED_OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["i", "j", "origin_name", "dest_name", "distance_null", "duration_null"])
        w.writerows(failed_rows)

    with SNAP_OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "wilaya_code", "wilaya_name", "lat", "lon", "snap_distance_m"])
        for i in range(n):
            row = agencies[i]
            s_val = snap_m.get(i, float("nan"))
            w.writerow([
                i,
                row["name"],
                row["wilaya_code"],
                row["wilaya_name"],
                row["lat"],
                row["lon"],
                f"{s_val:.2f}" if not math.isnan(s_val) else "",
            ])

    print(f"\nDone. Network requests: {network_calls}, cached blocks: {total_blocks - network_calls}")
    print(f"Matrix shape: {dist_km.shape}, failed off-diagonal pairs: {len(failed_rows)}")

    snapped_far = [(i, snap_m[i]) for i in range(n) if i in snap_m and snap_m[i] > SNAP_WARN_M]
    print(f"Agencies snapped > {SNAP_WARN_M:.0f} m away: {len(snapped_far)}")
    for i, dist_val in sorted(snapped_far, key=lambda x: -x[1]):
        r = agencies[i]
        print(f"  id={i} [{r['wilaya_code']} {r['wilaya_name']} / {r['commune']}] {r['name']}: {dist_val:.1f} m")


if __name__ == "__main__":
    main()
