"""Step 6: Run 30 independent seeds (0..29) in parallel for GA, GA+2-opt, and NSGA-II."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import BiEvaluator, Evaluator, tour_cost
from tsp.ga import run_ga
from tsp.instance import Instance, load_instance
from tsp.memetic import run_ga_2opt
from tsp.nsga2 import hypervolume_2d, run_memetic_nsga2, run_nsga2

HV_REF_KM = 100_000.0
HV_REF_H = 1_800.0
HV_REF_S = (HV_REF_KM, HV_REF_H * 3600.0)

_WORKER_INST: Instance | None = None


def _init_worker(source: str, ideal_dist: float, ideal_dur_s: float) -> None:
    global _WORKER_INST, _WORKER_IDEAL
    _WORKER_INST = load_instance(source=source)
    _WORKER_IDEAL = (ideal_dist, ideal_dur_s)


_WORKER_IDEAL: tuple[float, float] | None = None


def _compact_history(history: list[tuple[float, float]], step_evals: float = 10_000.0) -> list[list[float]]:
    """Keep initial, every strict improvement, periodic samples, and final point."""
    if not history:
        return []
    out: list[list[float]] = [[float(history[0][0]), float(history[0][1])]]
    best = float(history[0][1])
    next_tick = step_evals
    for ev, c in history[1:-1]:
        ev_f, c_f = float(ev), float(c)
        if c_f < best - 1e-9 or ev_f >= next_tick:
            if c_f < best - 1e-9:
                best = c_f
            while ev_f >= next_tick:
                next_tick += step_evals
            out.append([ev_f, c_f])
    last_ev, last_c = float(history[-1][0]), float(history[-1][1])
    if out[-1][0] != last_ev or out[-1][1] != last_c:
        out.append([last_ev, last_c])
    return out


def _run_one(job: dict[str, Any]) -> dict[str, Any]:
    assert _WORKER_INST is not None
    inst = _WORKER_INST
    method = job["method"]
    seed = int(job["seed"])
    budget = float(job["budget"])
    out_path = Path(job["out_path"])

    if method == "ga":
        ev = Evaluator(inst.dist, budget=budget)
        res = run_ga(
            ev,
            rng_seed=seed,
            pop_size=100,
            tournament_k=3,
            pc=0.9,
            pm=0.3,
            mutation="inversion",
            elitism=2,
            skip_clones=True,
        )
        assert np.array_equal(np.sort(res.best_perm), np.arange(inst.n, dtype=np.int64))
        assert abs(float(tour_cost(res.best_perm, inst.dist)) - res.best_cost) < 1e-6
        assert ev.n_evals <= budget + 1e-9
        payload = {
            "method": "ga",
            "seed": seed,
            "budget": budget,
            "n_evals": float(ev.n_evals),
            "runtime_s": float(res.runtime_s),
            "cost": float(res.best_cost),
            "eta_dur_h": float(tour_cost(res.best_perm, inst.dur) / 3600.0),
            "perm": [int(x) for x in res.best_perm],
            "history": _compact_history(res.history),
        }
    elif method == "ga_2opt":
        ev = Evaluator(inst.dist, budget=budget)
        res = run_ga_2opt(
            ev,
            rng_seed=seed,
            pop_size=30,
            tournament_k=3,
            pc=0.9,
            pm=0.3,
            mutation="inversion",
            elitism=2,
            ls_prob=1.0,
            skip_clones=True,
        )
        assert np.array_equal(np.sort(res.best_perm), np.arange(inst.n, dtype=np.int64))
        assert abs(float(tour_cost(res.best_perm, inst.dist)) - res.best_cost) < 1e-6
        assert ev.n_evals <= budget + 1e-9
        payload = {
            "method": "ga_2opt",
            "seed": seed,
            "budget": budget,
            "n_evals": float(ev.n_evals),
            "runtime_s": float(res.runtime_s),
            "cost": float(res.best_cost),
            "eta_dur_h": float(tour_cost(res.best_perm, inst.dur) / 3600.0),
            "perm": [int(x) for x in res.best_perm],
            "history": _compact_history(res.history),
        }
    elif method in ("nsga2", "memetic_nsga2"):
        ev_bi = BiEvaluator(inst.dist, inst.dur, budget=budget)
        if method == "nsga2":
            res = run_nsga2(
                ev_bi,
                rng_seed=seed,
                pop_size=100,
                pc=0.9,
                pm=0.3,
                mutation="inversion",
                skip_clones=True,
                hv_ref=HV_REF_S,
            )
        else:
            res = run_memetic_nsga2(
                ev_bi,
                rng_seed=seed,
                pop_size=30,
                pc=0.9,
                pm=0.3,
                mutation="inversion",
                n_weights=11,
                ideal=_WORKER_IDEAL,
                skip_clones=True,
                hv_ref=HV_REF_S,
            )
        for k in range(res.pareto_perms.shape[0]):
            p = res.pareto_perms[k]
            assert np.array_equal(np.sort(p), np.arange(inst.n, dtype=np.int64))
            assert abs(float(tour_cost(p, inst.dist)) - res.pareto_objs[k, 0]) < 1e-6
            assert abs(float(tour_cost(p, inst.dur)) - res.pareto_objs[k, 1]) < 1e-3
        assert ev_bi.n_evals <= budget + 1e-9

        hv_raw = hypervolume_2d(res.pareto_objs, HV_REF_S)
        hv_norm = hv_raw / (HV_REF_S[0] * HV_REF_S[1])
        mins = res.pareto_objs.min(axis=0)
        spans = np.maximum(res.pareto_objs.max(axis=0) - mins, 1e-9)
        knee_idx = int(np.argmin(np.linalg.norm((res.pareto_objs - mins) / spans, axis=1)))
        payload = {
            "method": method,
            "seed": seed,
            "budget": budget,
            "n_evals": float(ev_bi.n_evals),
            "runtime_s": float(res.runtime_s),
            "cost": float(res.pareto_objs[knee_idx, 0]),
            "min_dist_km": float(res.pareto_objs[:, 0].min()),
            "max_dist_km": float(res.pareto_objs[:, 0].max()),
            "min_dur_h": float(res.pareto_objs[:, 1].min() / 3600.0),
            "max_dur_h": float(res.pareto_objs[:, 1].max() / 3600.0),
            "front_size": int(res.pareto_perms.shape[0]),
            "hv_km_h": float(hv_raw / 3600.0),
            "hv_norm": float(hv_norm),
            "hv_ref": [HV_REF_KM, HV_REF_H],
            "perm": [int(x) for x in res.pareto_perms[knee_idx]],
            "pareto_front": [
                {
                    "dist_km": float(res.pareto_objs[k, 0]),
                    "dur_s": float(res.pareto_objs[k, 1]),
                    "dur_h": float(res.pareto_objs[k, 1] / 3600.0),
                    "perm": [int(x) for x in res.pareto_perms[k]],
                }
                for k in range(res.pareto_perms.shape[0])
            ],
            "history": [[float(x) for x in row] for row in res.history],
        }
    else:
        raise ValueError(f"Unknown method: {method}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {
        "method": method,
        "budget": budget,
        "seed": seed,
        "cost": float(payload.get("min_dist_km", payload["cost"])),
        "runtime_s": float(payload["runtime_s"]),
        "hv_norm": float(payload.get("hv_norm", 0.0)),
        "front_size": int(payload.get("front_size", 1)),
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run 30-seed parallel experiments.")
    parser.add_argument("--n-seeds", type=int, default=30, help="Number of seeds 0..n-1 (default: 30)")
    parser.add_argument(
        "--budgets",
        type=float,
        nargs="+",
        default=[200_000.0, 2_000_000.0],
        help="Evaluation budgets to run (default: 200000 2000000)",
    )
    parser.add_argument(
        "--methods",
        nargs="+",
        default=["ga", "ga_2opt", "nsga2", "memetic_nsga2"],
        choices=("ga", "ga_2opt", "nsga2", "memetic_nsga2"),
        help="Methods to run",
    )
    parser.add_argument("--source", choices=("eta", "osrm"), default="eta", help="Duration source")
    parser.add_argument("--workers", type=int, default=min(8, os.cpu_count() or 4), help="Worker processes")
    return parser.parse_args()


def main() -> None:
    t0 = time.perf_counter()
    args = parse_args()
    exp_dir = ROOT / "results" / "experiments"
    exp_dir.mkdir(parents=True, exist_ok=True)

    jobs: list[dict[str, Any]] = []
    # Run fastest/smaller budget jobs first or interleave cleanly
    for budget in sorted(args.budgets):
        b_tag = "200k" if budget == 200_000 else ("2m" if budget == 2_000_000 else f"{int(budget)}")
        for method in args.methods:
            for seed in range(args.n_seeds):
                out_path = exp_dir / f"{method}_{b_tag}" / f"seed_{seed:02d}.json"
                jobs.append(
                    {
                        "method": method,
                        "budget": float(budget),
                        "b_tag": b_tag,
                        "seed": seed,
                        "out_path": str(out_path),
                    }
                )

    lkh_dist = json.loads((ROOT / "results" / "runs" / "lkh3_dist.json").read_text(encoding="utf-8"))
    lkh_dur = json.loads((ROOT / "results" / "runs" / f"lkh3_{args.source}_dur.json").read_text(encoding="utf-8"))
    ideal_dist = float(lkh_dist["cost"])
    ideal_dur_s = float(lkh_dur["cost"])

    print(f"Dispatching {len(jobs)} experiment jobs across {args.workers} workers...", flush=True)
    results: list[dict[str, Any]] = []
    with ProcessPoolExecutor(
        max_workers=args.workers,
        initializer=_init_worker,
        initargs=(args.source, ideal_dist, ideal_dur_s),
    ) as pool:
        futs = [pool.submit(_run_one, j) for j in jobs]
        done_cnt = 0
        for fut in as_completed(futs):
            results.append(fut.result())
            done_cnt += 1
            if done_cnt % 30 == 0 or done_cnt == len(jobs):
                print(f"  completed {done_cnt}/{len(jobs)} ({time.perf_counter() - t0:.1f}s)", flush=True)

    # Summarize per (budget, method)
    summary: list[dict[str, Any]] = []
    for budget in sorted(args.budgets):
        for method in args.methods:
            sub = [r for r in results if r["budget"] == budget and r["method"] == method]
            costs = np.array([r["cost"] for r in sub], dtype=np.float64)
            rts = np.array([r["runtime_s"] for r in sub], dtype=np.float64)
            row: dict[str, Any] = {
                "budget": float(budget),
                "method": method,
                "n_runs": len(sub),
                "best_km": float(np.min(costs)),
                "mean_km": float(np.mean(costs)),
                "median_km": float(np.median(costs)),
                "std_km": float(np.std(costs)),
                "worst_km": float(np.max(costs)),
                "mean_runtime_s": float(np.mean(rts)),
                "total_cpu_s": float(np.sum(rts)),
            }
            if method in ("nsga2", "memetic_nsga2"):
                hvs = np.array([r["hv_norm"] for r in sub], dtype=np.float64)
                fsizes = np.array([r["front_size"] for r in sub], dtype=np.float64)
                row["mean_hv_norm"] = float(np.mean(hvs))
                row["std_hv_norm"] = float(np.std(hvs))
                row["mean_front_size"] = float(np.mean(fsizes))
            summary.append(row)

    summary_path = exp_dir / "summary_30runs.json"
    summary_path.write_text(
        json.dumps(
            {
                "n_seeds": args.n_seeds,
                "budgets": [float(b) for b in args.budgets],
                "methods": list(args.methods),
                "source": args.source,
                "wall_clock_s": time.perf_counter() - t0,
                "summary": summary,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    print(f"\n=== 30-Run Experiment Summary (wall time: {time.perf_counter() - t0:.1f}s) ===")
    for s in summary:
        extra = f" | HV={s['mean_hv_norm']:.4f}±{s['std_hv_norm']:.4f} | |F|={s['mean_front_size']:.1f}" if s["method"] in ("nsga2", "memetic_nsga2") else ""
        print(
            f"budget={int(s['budget']):>7d} | {s['method']:7s} | "
            f"best={s['best_km']:8.2f} | mean={s['mean_km']:8.2f} ± {s['std_km']:6.2f} | "
            f"median={s['median_km']:8.2f} | worst={s['worst_km']:8.2f} | "
            f"time={s['mean_runtime_s']:5.2f}s{extra}"
        )
    print(f"Saved summary to {summary_path}")


if __name__ == "__main__":
    main()
