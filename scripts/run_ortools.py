"""Run Google OR-Tools (Guided Local Search) on the 201-agency asymmetric TSP."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import tour_cost
from tsp.instance import load_instance


def solve_with_ortools(
    matrix: np.ndarray,
    time_limit_s: int = 30,
    scale: int = 10_000,
    first_solution: str = "CHRISTOFIDES",
    display_div: float = 1.0,
) -> tuple[np.ndarray, float, float, list[list[float]], float]:
    """Solve ATSP using OR-Tools GLS; returns (perm, exact_cost, scaled_cost, history, runtime_s)."""
    n = matrix.shape[0]
    scaled = np.rint(matrix * scale).astype(np.int64)
    np.fill_diagonal(scaled, 0)

    manager = pywrapcp.RoutingIndexManager(n, 1, 0)
    routing = pywrapcp.RoutingModel(manager)

    def transit_cb(from_index: int, to_index: int) -> int:
        return int(scaled[manager.IndexToNode(from_index), manager.IndexToNode(to_index)])

    transit_idx = routing.RegisterTransitCallback(transit_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_idx)

    history: list[list[float]] = []
    best_seen = [float("inf")]
    t0 = time.perf_counter()

    def on_solution() -> None:
        cur_scaled = float(routing.CostVar().Max()) / float(scale)
        if cur_scaled < best_seen[0] - 1e-12:
            best_seen[0] = cur_scaled
            history.append([round(time.perf_counter() - t0, 2), round(cur_scaled / display_div, 6)])

    routing.AddAtSolutionCallback(on_solution)

    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = getattr(
        routing_enums_pb2.FirstSolutionStrategy, first_solution
    )
    params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    params.time_limit.seconds = int(time_limit_s)

    t0 = time.perf_counter()
    solution = routing.SolveWithParameters(params)
    runtime_s = time.perf_counter() - t0
    if solution is None:
        raise RuntimeError(
            f"OR-Tools found no solution with first_solution={first_solution}, time_limit={time_limit_s}s"
        )

    perm: list[int] = []
    idx = routing.Start(0)
    while not routing.IsEnd(idx):
        perm.append(manager.IndexToNode(idx))
        idx = solution.Value(routing.NextVar(idx))

    perm_arr = np.asarray(perm, dtype=np.int64)
    if not np.array_equal(np.sort(perm_arr), np.arange(n, dtype=np.int64)):
        raise RuntimeError(f"OR-Tools returned an invalid permutation of length {len(perm_arr)}")

    exact_cost = float(tour_cost(perm_arr, matrix))
    scaled_cost = float(solution.ObjectiveValue()) / float(scale)
    return perm_arr, exact_cost, scaled_cost, history, runtime_s


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run OR-Tools GLS on the 201-agency ATSP.")
    parser.add_argument(
        "--objective",
        choices=("dist", "dur", "both"),
        default="dist",
        help="Objective to solve (default: dist)",
    )
    parser.add_argument("--source", choices=("eta", "osrm"), default="eta", help="Duration matrix source")
    parser.add_argument("--time-limit", type=int, default=30, help="Time limit in seconds (default: 30)")
    parser.add_argument(
        "--first-solution",
        type=str,
        default="CHRISTOFIDES",
        help="OR-Tools FirstSolutionStrategy enum name (default: CHRISTOFIDES)",
    )
    parser.add_argument(
        "--scale",
        type=int,
        default=None,
        help="Integer multiplier (default: 10000 for dist, 1000 for dur)",
    )
    parser.add_argument("--tag", type=str, default="", help="Optional filename suffix (e.g. '10m')")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    inst = load_instance(source=args.source)
    runs_dir = ROOT / "results" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    suffix = f"_{args.tag}" if args.tag else ""

    objectives = ("dist", "dur") if args.objective == "both" else (args.objective,)
    for obj in objectives:
        if obj == "dist":
            scale = args.scale if args.scale is not None else 10_000
            perm, cost_km, scaled_km, history, rt = solve_with_ortools(
                inst.dist,
                time_limit_s=args.time_limit,
                scale=scale,
                first_solution=args.first_solution,
            )
            eta_dur_h = float(tour_cost(perm, inst.dur) / 3600.0)
            payload = {
                "algorithm": f"ortools_gls{suffix}",
                "objective": "dist",
                "unit": "km",
                "first_solution": args.first_solution,
                "scale": scale,
                "time_limit_s": args.time_limit,
                "runtime_s": rt,
                "cost": cost_km,
                "scaled_cost": scaled_km,
                "eta_dur_h": eta_dur_h,
                "history": history,
                "perm": [int(x) for x in perm],
            }
            out_path = runs_dir / f"ortools_dist{suffix}.json"
            out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            print(
                f"OR-Tools ({args.first_solution}+GLS, {args.time_limit}s) dist: "
                f"{cost_km:.4f} km (ETA={eta_dur_h:.2f} h) -> {out_path}"
            )
        else:
            scale = args.scale if args.scale is not None else 1_000
            perm, cost_s, scaled_s, history, rt = solve_with_ortools(
                inst.dur,
                time_limit_s=args.time_limit,
                scale=scale,
                first_solution=args.first_solution,
                display_div=3600.0,
            )
            dur_h = cost_s / 3600.0
            dist_km = float(tour_cost(perm, inst.dist))
            payload = {
                "algorithm": f"ortools_gls{suffix}",
                "objective": "dur",
                "unit": "s",
                "first_solution": args.first_solution,
                "scale": scale,
                "time_limit_s": args.time_limit,
                "runtime_s": rt,
                "cost": cost_s,
                "dur_h": dur_h,
                "dist_km": dist_km,
                "history": history,
                "perm": [int(x) for x in perm],
            }
            out_path = runs_dir / f"ortools_{args.source}_dur{suffix}.json"
            out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            print(
                f"OR-Tools ({args.first_solution}+GLS, {args.time_limit}s) dur ({args.source}): "
                f"{dur_h:.4f} h (dist={dist_km:.2f} km) -> {out_path}"
            )


if __name__ == "__main__":
    main()
