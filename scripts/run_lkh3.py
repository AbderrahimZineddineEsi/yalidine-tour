"""Reproduce LKH-3 ATSP benchmarks; download & compile: git clone https://github.com/cerebis/LKH3 /tmp/LKH3 && make -C /tmp/LKH3."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import tour_cost
from tsp.instance import load_instance


def resolve_lkh_binary(cli_path: str | None) -> Path:
    """Resolve the LKH-3 binary path from CLI arg, env var, or PATH."""
    candidates = [
        cli_path,
        os.environ.get("LKH3_BIN"),
        os.environ.get("LKH_BIN"),
        shutil.which("LKH"),
        "/tmp/LKH3/LKH",
    ]
    for cand in candidates:
        if not cand:
            continue
        p = Path(cand).expanduser()
        if p.is_file() and os.access(p, os.X_OK):
            return p
    raise FileNotFoundError(
        "LKH-3 binary not found. Pass --lkh-bin /path/to/LKH or set LKH3_BIN. "
        "Build it with: git clone https://github.com/cerebis/LKH3 /tmp/LKH3 && make -C /tmp/LKH3"
    )


def solve_with_lkh3(
    matrix: np.ndarray,
    lkh_bin: Path,
    name: str,
    scale: int,
    runs: int = 10,
    seed: int = 1,
    precision: int = 100,
) -> tuple[np.ndarray, float, float, str]:
    """Write ATSP + parameter files, run LKH-3, and return (perm, exact_cost, runtime_s, stdout)."""
    n = matrix.shape[0]
    scaled = np.rint(matrix * scale).astype(np.int64)
    np.fill_diagonal(scaled, 0)
    max_allowed = (2**31 - 1) // (2 * max(1, precision))
    if int(scaled.max()) > max_allowed:
        raise ValueError(
            f"Scaled max weight {int(scaled.max())} exceeds LKH-3 limit {max_allowed} "
            f"(scale={scale}, precision={precision}). Lower --scale or --precision."
        )

    with tempfile.TemporaryDirectory(prefix="lkh3_") as tmp_dir:
        tmp = Path(tmp_dir)
        atsp_path = tmp / f"{name}.atsp"
        par_path = tmp / f"{name}.par"
        tour_path = tmp / f"{name}.tour"

        lines = [
            f"NAME : {name}",
            "TYPE : ATSP",
            f"DIMENSION : {n}",
            "EDGE_WEIGHT_TYPE : EXPLICIT",
            "EDGE_WEIGHT_FORMAT : FULL_MATRIX",
            "EDGE_WEIGHT_SECTION",
        ]
        for i in range(n):
            lines.append(" ".join(str(int(v)) for v in scaled[i]))
        lines.append("EOF")
        atsp_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

        par_lines = [
            f"PROBLEM_FILE = {atsp_path}",
            f"RUNS = {runs}",
            f"SEED = {seed}",
            f"PRECISION = {precision}",
            f"TOUR_FILE = {tour_path}",
        ]
        par_path.write_text("\n".join(par_lines) + "\n", encoding="utf-8")

        t0 = time.perf_counter()
        proc = subprocess.run(
            [str(lkh_bin), str(par_path)],
            capture_output=True,
            text=True,
            check=True,
        )
        runtime_s = time.perf_counter() - t0

        tour_lines = tour_path.read_text(encoding="utf-8").splitlines()
        start = tour_lines.index("TOUR_SECTION") + 1
        perm: list[int] = []
        for line in tour_lines[start:]:
            tok = line.strip()
            if not tok or tok == "-1" or tok == "EOF":
                break
            perm.append(int(tok) - 1)

    perm_arr = np.asarray(perm, dtype=np.int64)
    if not np.array_equal(np.sort(perm_arr), np.arange(n, dtype=np.int64)):
        raise RuntimeError(f"LKH-3 returned an invalid permutation of length {len(perm_arr)}")
    exact_cost = float(tour_cost(perm_arr, matrix))
    return perm_arr, exact_cost, runtime_s, proc.stdout


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run LKH-3 on the 201-agency ATSP.")
    parser.add_argument(
        "--objective",
        choices=("dist", "dur", "both"),
        default="both",
        help="Objective to solve (default: both)",
    )
    parser.add_argument("--source", choices=("eta", "osrm"), default="eta", help="Duration matrix source")
    parser.add_argument("--runs", type=int, default=10, help="LKH-3 RUNS parameter (default: 10)")
    parser.add_argument("--seed", type=int, default=1, help="LKH-3 SEED parameter (default: 1)")
    parser.add_argument(
        "--lkh-bin",
        type=str,
        default=None,
        help="Path to LKH-3 binary (or set LKH3_BIN / LKH_BIN env var)",
    )
    parser.add_argument(
        "--dist-scale",
        type=int,
        default=1000,
        help="Integer multiplier for distance km (default: 1000 = meters)",
    )
    parser.add_argument(
        "--dur-scale",
        type=int,
        default=10,
        help="Integer multiplier for duration seconds (default: 10 = 0.1 s)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    lkh_bin = resolve_lkh_binary(args.lkh_bin)
    inst = load_instance(source=args.source)
    runs_dir = ROOT / "results" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)

    objectives = ("dist", "dur") if args.objective == "both" else (args.objective,)
    for obj in objectives:
        if obj == "dist":
            perm, cost_km, rt, _ = solve_with_lkh3(
                inst.dist, lkh_bin, "algeria_201_dist", scale=args.dist_scale, runs=args.runs, seed=args.seed
            )
            eta_dur_h = float(tour_cost(perm, inst.dur) / 3600.0)
            payload = {
                "algorithm": "lkh3",
                "objective": "dist",
                "unit": "km",
                "runs": args.runs,
                "runtime_s": rt,
                "cost": cost_km,
                "eta_dur_h": eta_dur_h,
                "perm": [int(x) for x in perm],
            }
            out_path = runs_dir / "lkh3_dist.json"
            out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            print(f"LKH-3 dist: {cost_km:.6f} km (ETA={eta_dur_h:.4f} h) in {rt:.2f} s -> {out_path}")
        else:
            perm, cost_s, rt, _ = solve_with_lkh3(
                inst.dur, lkh_bin, "algeria_201_dur", scale=args.dur_scale, runs=args.runs, seed=args.seed
            )
            dur_h = cost_s / 3600.0
            dist_km = float(tour_cost(perm, inst.dist))
            payload = {
                "algorithm": "lkh3",
                "objective": "dur",
                "unit": "s",
                "runs": args.runs,
                "runtime_s": rt,
                "cost": cost_s,
                "dur_h": dur_h,
                "dist_km": dist_km,
                "perm": [int(x) for x in perm],
            }
            out_path = runs_dir / f"lkh3_{args.source}_dur.json"
            out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            print(f"LKH-3 dur ({args.source}): {dur_h:.6f} h (dist={dist_km:.3f} km) in {rt:.2f} s -> {out_path}")


if __name__ == "__main__":
    main()
