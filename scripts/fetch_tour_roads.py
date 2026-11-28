"""CLI helper to fetch and cache real OSRM road polylines for a saved tour."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.road_geometry import fetch_tour_roads  # noqa: E402
from tsp.web_data import DEFAULT_RUNS_DIR, load_agency_metadata  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Cache real OSRM road polylines for a TSP tour.")
    parser.add_argument("--run", default="ga_seed0.json", help="Run filename in results/runs/")
    args = parser.parse_args()

    run_path = DEFAULT_RUNS_DIR / args.run
    payload = json.loads(run_path.read_text(encoding="utf-8"))
    agencies = load_agency_metadata()
    cache = fetch_tour_roads(payload["perm"], agencies)
    print(f"Cached {len(cache)} road edge geometries for {args.run}.")


if __name__ == "__main__":
    main()
