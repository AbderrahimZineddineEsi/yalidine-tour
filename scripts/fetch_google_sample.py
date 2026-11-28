"""Fetch a stratified 90x100 road matrix sample via Google Routes API (hard cap: 9000 elements).

Reuses request logic from scripts/fetch_matrix.py and enforces a persistent
element budget in data/google_usage.json updated BEFORE every HTTP request.

Usage:
  uv run python scripts/fetch_google_sample.py --dry-run
  uv run python scripts/fetch_google_sample.py --test
  uv run python scripts/fetch_google_sample.py --full
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import random
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
AGENCIES_PATH = DATA_DIR / "agencies.csv"
USAGE_PATH = DATA_DIR / "google_usage.json"
SAMPLE_OUT = DATA_DIR / "google_sample.csv"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import fetch_matrix  # noqa: E402

HARD_CAP = 9000
SEED = 42
N_ORIGINS = 90
N_DESTINATIONS = 100
MIN_SOUTH = 15
BLOCK_SIZE = fetch_matrix.B  # 25


def stratum_of(lat: float) -> str:
    """Classify latitude into north (>=35), highlands (32..35), or south (<32)."""
    if lat >= 35.0:
        return "north"
    if lat >= 32.0:
        return "highlands"
    return "south"


def load_agencies() -> list[dict[str, str]]:
    """Load agencies sorted by id (0..N-1)."""
    with AGENCIES_PATH.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: int(r["id"]))
    return rows


def _select_one_set(
    agencies: list[dict[str, str]],
    target_n: int,
    rng: random.Random,
    min_south: int = MIN_SOUTH,
) -> list[int]:
    """Select target_n agency indices stratified by latitude band, maximizing wilaya coverage."""
    by_stratum: dict[str, list[int]] = {"south": [], "highlands": [], "north": []}
    wilaya_strata: dict[int, set[str]] = defaultdict(set)

    for idx, row in enumerate(agencies):
        st = stratum_of(float(row["lat"]))
        by_stratum[st].append(idx)
        wilaya_strata[int(row["wilaya_code"])].add(st)

    total_pop = len(agencies)
    n_south = min(
        len(by_stratum["south"]),
        max(min_south, round(target_n * len(by_stratum["south"]) / total_pop)),
    )
    rem = target_n - n_south
    non_south_pop = len(by_stratum["highlands"]) + len(by_stratum["north"])
    n_highlands = min(
        len(by_stratum["highlands"]),
        round(rem * len(by_stratum["highlands"]) / non_south_pop),
    )
    n_north = target_n - n_south - n_highlands
    quotas = {"south": n_south, "highlands": n_highlands, "north": n_north}

    chosen: list[int] = []
    covered_wilayas: set[int] = set()
    stratum_order = ("south", "highlands", "north")

    for pos, st in enumerate(stratum_order):
        q = quotas[st]
        later_strata = set(stratum_order[pos + 1 :])
        pool = list(by_stratum[st])
        rng.shuffle(pool)

        # First pick one representative per uncovered wilaya, prioritizing wilayas
        # that do not appear in later strata so rare wilayas are never missed.
        exclusive_new: list[int] = []
        shared_new: list[int] = []
        seen_w_here: set[int] = set()
        for idx in pool:
            w = int(agencies[idx]["wilaya_code"])
            if w in covered_wilayas or w in seen_w_here:
                continue
            seen_w_here.add(w)
            if not (wilaya_strata[w] & later_strata):
                exclusive_new.append(idx)
            else:
                shared_new.append(idx)

        picked_here: list[int] = []
        for idx in exclusive_new + shared_new:
            if len(picked_here) >= q:
                break
            picked_here.append(idx)
            covered_wilayas.add(int(agencies[idx]["wilaya_code"]))

        picked_set = set(picked_here)
        for idx in pool:
            if len(picked_here) >= q:
                break
            if idx not in picked_set:
                picked_here.append(idx)
                picked_set.add(idx)

        chosen.extend(picked_here)

    return chosen


def _front_load_strata(
    indices: list[int],
    agencies: list[dict[str, str]],
    avoid: set[int] | None = None,
) -> list[int]:
    """Place one north, one highlands, one south agency at positions 0..2 without changing the set."""
    avoid = avoid or set()
    lead: list[int] = []
    used: set[int] = set()
    for st in ("north", "highlands", "south"):
        pick = next(
            (i for i in indices if i not in used and i not in avoid and stratum_of(float(agencies[i]["lat"])) == st),
            None,
        )
        if pick is None:
            pick = next(
                (i for i in indices if i not in used and stratum_of(float(agencies[i]["lat"])) == st),
                None,
            )
        if pick is not None:
            lead.append(pick)
            used.add(pick)
    rest = sorted(i for i in indices if i not in used)
    return lead + rest


def build_sample_sets(agencies: list[dict[str, str]]) -> tuple[list[int], list[int]]:
    """Return deterministic (origins[90], destinations[100]) using seed=42."""
    rng = random.Random(SEED)
    origins = _select_one_set(agencies, N_ORIGINS, rng)
    destinations = _select_one_set(agencies, N_DESTINATIONS, rng)

    origins = _front_load_strata(origins, agencies)
    destinations = _front_load_strata(destinations, agencies, avoid=set(origins[:3]))
    return origins, destinations


def load_usage() -> dict:
    """Load persistent usage counter from data/google_usage.json."""
    if USAGE_PATH.exists():
        with USAGE_PATH.open(encoding="utf-8") as f:
            data = json.load(f)
        return {
            "elements_used": int(data.get("elements_used", 0)),
            "requests": list(data.get("requests", [])),
        }
    return {"elements_used": 0, "requests": []}


def save_usage(usage: dict) -> None:
    """Atomically persist usage counter to data/google_usage.json."""
    USAGE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = USAGE_PATH.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(usage, f, indent=2)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(USAGE_PATH)


def reserve_budget(
    usage: dict,
    oi: list[int],
    di: list[int],
    mode: str,
    block_label: str,
) -> int:
    """Verify hard budget <= 9000 and record request BEFORE calling the API."""
    elems = len(oi) * len(di)
    used = int(usage["elements_used"])
    if used + elems > HARD_CAP:
        raise SystemExit(
            f"REFUSED: {mode} {block_label} requires {elems} elements, "
            f"which would bring usage from {used} to {used + elems} > {HARD_CAP}."
        )
    usage["elements_used"] = used + elems
    usage["requests"].append({
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "mode": mode,
        "block": block_label,
        "n_origins": len(oi),
        "n_destinations": len(di),
        "elements": elems,
        "origins": oi,
        "destinations": di,
    })
    save_usage(usage)
    return elems


def load_saved_sample() -> dict[tuple[int, int], tuple[str, str, str]]:
    """Load existing rows from data/google_sample.csv keyed by (i, j)."""
    saved: dict[tuple[int, int], tuple[str, str, str]] = {}
    if not SAMPLE_OUT.exists():
        return saved
    with SAMPLE_OUT.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            saved[(int(row["i"]), int(row["j"]))] = (
                row["distance_km"],
                row["duration_s"],
                row["condition"],
            )
    return saved


def write_saved_sample(saved: dict[tuple[int, int], tuple[str, str, str]]) -> None:
    """Atomically write all saved rows to data/google_sample.csv."""
    SAMPLE_OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = SAMPLE_OUT.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["i", "j", "distance_km", "duration_s", "condition"])
        for (i, j) in sorted(saved):
            dist_s, dur_s, cond = saved[(i, j)]
            w.writerow([i, j, dist_s, dur_s, cond])
    tmp.replace(SAMPLE_OUT)


def parse_matrix_response(
    elements: list[dict],
    oi: list[int],
    di: list[int],
    saved: dict[tuple[int, int], tuple[str, str, str]],
) -> tuple[int, int]:
    """Parse Routes API computeRouteMatrix response into saved dict."""
    ok_count = 0
    fail_count = 0
    for e in elements:
        i = oi[e.get("originIndex", 0)]
        j = di[e.get("destinationIndex", 0)]
        cond = e.get("condition", "")
        if i == j:
            dist_km = f"{e.get('distanceMeters', 0) / 1000.0:.6f}"
            dur_raw = e.get("duration", "0s")
            dur_s = f"{float(str(dur_raw).rstrip('s')):.3f}"
            saved[(i, j)] = (dist_km, dur_s, cond or "ROUTE_EXISTS")
            ok_count += 1
        elif "distanceMeters" in e and cond == "ROUTE_EXISTS":
            dist_km = f"{e['distanceMeters'] / 1000.0:.6f}"
            dur_s = f"{float(str(e['duration']).rstrip('s')):.3f}"
            saved[(i, j)] = (dist_km, dur_s, cond)
            ok_count += 1
        else:
            saved[(i, j)] = ("", "", cond or "FAILED")
            fail_count += 1
    return ok_count, fail_count


def decompose_missing_subblocks(
    oi_block: list[int],
    di_block: list[int],
    saved: dict[tuple[int, int], tuple[str, str, str]],
) -> list[tuple[list[int], list[int]]]:
    """Split a sub-block into minimal rectangles of unsaved (i, j) pairs."""
    groups: dict[tuple[int, ...], list[int]] = defaultdict(list)
    for i in oi_block:
        missing_cols = tuple(j for j in di_block if (i, j) not in saved)
        if missing_cols:
            groups[missing_cols].append(i)
    return [(rows, list(cols)) for cols, rows in groups.items()]


def describe_set(name: str, indices: list[int], agencies: list[dict[str, str]]) -> str:
    """Format stratum and wilaya coverage stats for a set."""
    counts = {"north": 0, "highlands": 0, "south": 0}
    wilayas: set[int] = set()
    for i in indices:
        counts[stratum_of(float(agencies[i]["lat"]))] += 1
        wilayas.add(int(agencies[i]["wilaya_code"]))
    return (
        f"{name}: n={len(indices)}, strata={counts}, wilayas_covered={len(wilayas)}"
    )


def run_dry_run(
    agencies: list[dict[str, str]],
    origins: list[int],
    destinations: list[int],
    usage: dict,
    saved: dict[tuple[int, int], tuple[str, str, str]],
) -> None:
    """Print planned sample sets, sub-blocks, and element budget without making requests."""
    planned_total = len(origins) * len(destinations)
    all_pairs = {(i, j) for i in origins for j in destinations}
    already_saved = sum(1 for pair in all_pairs if pair in saved)
    pending_rects: list[tuple[list[int], list[int]]] = []
    for a in range(0, len(origins), BLOCK_SIZE):
        for b in range(0, len(destinations), BLOCK_SIZE):
            pending_rects.extend(
                decompose_missing_subblocks(
                    origins[a : a + BLOCK_SIZE],
                    destinations[b : b + BLOCK_SIZE],
                    saved,
                )
            )
    pending_elems = sum(len(r) * len(c) for r, c in pending_rects)

    print("=== Google Sample Dry Run ===")
    print(describe_set("Origins     ", origins, agencies))
    print(describe_set("Destinations", destinations, agencies))
    print(f"Planned grid: {len(origins)} x {len(destinations)} = {planned_total} elements")
    print(f"Sub-block size: up to {BLOCK_SIZE} x {BLOCK_SIZE}")
    print(f"Budget used so far: {usage['elements_used']} / {HARD_CAP}")
    print(f"Sample pairs already saved: {already_saved} / {planned_total}")
    print(f"Pending requests: {len(pending_rects)} ({pending_elems} elements)")
    print(f"Origin IDs (90): {origins}")
    print(f"Destination IDs (100): {destinations}")


def run_test(
    agencies: list[dict[str, str]],
    origins: list[int],
    destinations: list[int],
    usage: dict,
    saved: dict[tuple[int, int], tuple[str, str, str]],
) -> None:
    """Run exactly one 3x3 request (9 elements), counted in google_usage.json."""
    test_oi = origins[:3]
    test_di = destinations[:3]
    api_key = fetch_matrix.key()

    elems = reserve_budget(usage, test_oi, test_di, mode="test", block_label="test_3x3")
    response = fetch_matrix.call(api_key, agencies, test_oi, test_di)
    ok_count, fail_count = parse_matrix_response(response, test_oi, test_di, saved)
    write_saved_sample(saved)

    print(
        f"Test 3x3 complete: elements={elems}, ok={ok_count}, fail={fail_count}, "
        f"total_used={usage['elements_used']}/{HARD_CAP}"
    )
    print(f"Test origins: {test_oi}, test destinations: {test_di}")


def run_full(
    agencies: list[dict[str, str]],
    origins: list[int],
    destinations: list[int],
    usage: dict,
    saved: dict[tuple[int, int], tuple[str, str, str]],
) -> None:
    """Run all remaining sub-blocks of the 90x100 sample, skipping saved pairs."""
    api_key = fetch_matrix.key()
    requests_sent = 0

    for a in range(0, len(origins), BLOCK_SIZE):
        oi_block = origins[a : a + BLOCK_SIZE]
        for b in range(0, len(destinations), BLOCK_SIZE):
            di_block = destinations[b : b + BLOCK_SIZE]
            rects = decompose_missing_subblocks(oi_block, di_block, saved)
            if not rects:
                print(f"sub-block ({a}:{a + len(oi_block)}, {b}:{b + len(di_block)}) cached -> skip")
                continue

            for sub_idx, (sub_oi, sub_di) in enumerate(rects):
                label = f"{a}:{a + len(oi_block)}_{b}:{b + len(di_block)}_part{sub_idx}"
                elems = reserve_budget(usage, sub_oi, sub_di, mode="full", block_label=label)
                response = fetch_matrix.call(api_key, agencies, sub_oi, sub_di)
                ok_count, fail_count = parse_matrix_response(response, sub_oi, sub_di, saved)
                write_saved_sample(saved)
                requests_sent += 1
                print(
                    f"sub-block {label}: {len(sub_oi)}x{len(sub_di)}={elems} elems, "
                    f"ok={ok_count}, fail={fail_count}, used={usage['elements_used']}/{HARD_CAP}",
                    flush=True,
                )
                time.sleep(0.2)

    print(
        f"Full sample done. New requests: {requests_sent}, "
        f"saved pairs: {len(saved)}, total used: {usage['elements_used']}/{HARD_CAP}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch Google Routes API sample matrix.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--dry-run", action="store_true", help="Print plan without API calls")
    group.add_argument("--test", action="store_true", help="Run one 3x3 (9-element) request")
    group.add_argument("--full", action="store_true", help="Run full 90x100 sample (resumable)")
    args = parser.parse_args()

    agencies = load_agencies()
    origins, destinations = build_sample_sets(agencies)
    usage = load_usage()
    saved = load_saved_sample()

    if args.dry_run:
        run_dry_run(agencies, origins, destinations, usage, saved)
    elif args.test:
        run_test(agencies, origins, destinations, usage, saved)
    elif args.full:
        run_full(agencies, origins, destinations, usage, saved)


if __name__ == "__main__":
    main()
