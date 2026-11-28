"""Compute proven DFJ LP lower bounds, strong ILS reference tours, and multi-budget comparison tables."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

os.environ.setdefault("MPLCONFIGDIR", "/tmp/matplotlib")

import folium
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import tour_cost
from tsp.instance import load_instance
from tsp.reference import compute_dfj_lower_bound, solve_atsp_ils


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run DFJ LP lower bound + ILS reference ATSP solver.")
    parser.add_argument("--time-limit", type=float, default=30.0, help="ILS time limit per objective in seconds")
    parser.add_argument("--seed", type=int, default=42, help="ILS random seed")
    parser.add_argument("--source", choices=("eta", "osrm"), default="eta", help="Duration source")
    return parser.parse_args()


def _save_map(perm: list[int], names: list[str], coords: np.ndarray, title: str, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    m = folium.Map(location=[float(coords[:, 0].mean()), float(coords[:, 1].mean())], zoom_start=5, tiles="OpenStreetMap")
    pts = [[float(coords[i, 0]), float(coords[i, 1])] for i in perm]
    pts.append(pts[0])
    folium.PolyLine(locations=pts, color="#ff7f0e", weight=2.4, opacity=0.88, tooltip=title).add_to(m)
    for idx, aid in enumerate(perm):
        folium.CircleMarker(
            location=[float(coords[aid, 0]), float(coords[aid, 1])],
            radius=6 if idx == 0 else 3.5,
            color="#2ca02c" if idx == 0 else "#1f77b4",
            fill=True,
            fill_opacity=0.9,
            tooltip=f"#{idx} (id={aid}): {names[aid]}",
        ).add_to(m)
    m.save(str(out_path))


def _cost_at_eval(history: list[list[float]], target_eval: float, col_idx: int = 1) -> float:
    val = float(history[0][col_idx])
    for row in history:
        if row[0] <= target_eval + 1e-6:
            val = float(row[col_idx])
        else:
            break
    return val


def _save_budget_plot(rows: list[dict], ref_km: float, lb_km: float, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.8), dpi=150)

    budgets_x = [200_000, 500_000, 1_000_000, 2_000_000]
    labels_x = ["200k", "500k", "1M", "2M"]
    ax = axes[0]
    for r in rows:
        ys = [r["cost_200k_km"], r["cost_500k_km"], r["cost_1m_km"], r["cost_2m_km"]]
        ax.plot(range(4), ys, "-o", linewidth=1.8, markersize=5, label=r["method"])
    ax.axhline(ref_km, color="#ff7f0e", linestyle="--", linewidth=1.4, label=f"ILS Ref ({ref_km:,.1f} km)")
    ax.axhline(lb_km, color="#111827", linestyle=":", linewidth=1.4, label=f"DFJ LP LB ({lb_km:,.1f} km)")
    ax.set_xticks(range(4))
    ax.set_xticklabels(labels_x)
    ax.set_xlabel("Evaluation Budget")
    ax.set_ylabel("Best Tour Distance (km)")
    ax.set_title("Tour Quality Across Evaluation Budgets (seed=0)")
    ax.grid(True, linestyle="--", alpha=0.45)
    ax.legend(fontsize=7.5)

    ax2 = axes[1]
    methods = [r["method"] for r in rows]
    t200 = [r["runtime_200k_s"] for r in rows]
    t2m = [r["runtime_2m_s"] for r in rows]
    y_pos = np.arange(len(methods))
    h = 0.36
    ax2.barh(y_pos - h / 2, t200, height=h, label="200k evals", color="#38bdf8")
    ax2.barh(y_pos + h / 2, t2m, height=h, label="2M evals", color="#1f77b4")
    ax2.set_yticks(y_pos)
    ax2.set_yticklabels(methods, fontsize=8.5)
    ax2.invert_yaxis()
    ax2.set_xlabel("Wall-Clock Runtime (s)")
    ax2.set_title("Runtime Comparison (200k vs 2M)")
    ax2.grid(True, axis="x", linestyle="--", alpha=0.45)
    ax2.legend()

    fig.tight_layout()
    fig.savefig(out_path)
    plt.close(fig)


def main() -> None:
    args = parse_args()
    inst = load_instance(source=args.source)

    print("Computing exact DFJ LP lower bound (distance)...")
    lb_dist = compute_dfj_lower_bound(inst.dist)
    print(f"  DFJ LP LB (dist): {lb_dist.lower_bound:.3f} km ({lb_dist.n_cuts} cuts in {lb_dist.runtime_s:.2f}s)")

    print(f"Running Multi-Start ILS reference solver (dist, {args.time_limit:.0f}s)...")
    res_dist = solve_atsp_ils(inst.dist, time_limit_s=args.time_limit, seed=args.seed)
    assert np.array_equal(np.sort(res_dist.perm), np.arange(inst.n, dtype=np.int64))
    dur_of_dist_tour_h = float(tour_cost(res_dist.perm, inst.dur) / 3600.0)
    print(f"  ILS Ref (dist):   {res_dist.cost:.3f} km (ETA={dur_of_dist_tour_h:.2f} h, {res_dist.iterations} iters in {res_dist.runtime_s:.2f}s)")

    print("Computing exact DFJ LP lower bound (ETA duration)...")
    lb_dur = compute_dfj_lower_bound(inst.dur)
    print(f"  DFJ LP LB (dur):  {lb_dur.lower_bound/3600.0:.3f} h ({lb_dur.n_cuts} cuts in {lb_dur.runtime_s:.2f}s)")

    print(f"Running Multi-Start ILS reference solver (ETA duration, {args.time_limit:.0f}s)...")
    res_dur = solve_atsp_ils(inst.dur, time_limit_s=args.time_limit, seed=args.seed)
    assert np.array_equal(np.sort(res_dur.perm), np.arange(inst.n, dtype=np.int64))
    dist_of_dur_tour_km = float(tour_cost(res_dur.perm, inst.dist))
    print(f"  ILS Ref (dur):    {res_dur.cost/3600.0:.3f} h (dist={dist_of_dur_tour_km:.3f} km, {res_dur.iterations} iters in {res_dur.runtime_s:.2f}s)")

    runs_dir = ROOT / "results" / "runs"
    maps_dir = ROOT / "results" / "maps"
    runs_dir.mkdir(parents=True, exist_ok=True)

    dist_payload = {
        "algorithm": "ils_vnd_ref",
        "objective": "dist",
        "unit": "km",
        "time_limit_s": args.time_limit,
        "runtime_s": res_dist.runtime_s,
        "iterations": res_dist.iterations,
        "cost": res_dist.cost,
        "dfj_lp_lb_km": lb_dist.lower_bound,
        "dfj_lp_runtime_s": lb_dist.runtime_s,
        "gap_to_lb_pct": (res_dist.cost - lb_dist.lower_bound) / lb_dist.lower_bound * 100.0,
        "eta_dur_h": dur_of_dist_tour_h,
        "perm": [int(x) for x in res_dist.perm],
    }
    (runs_dir / "reference_dist.json").write_text(json.dumps(dist_payload, indent=2), encoding="utf-8")
    _save_map(
        dist_payload["perm"],
        inst.names,
        inst.coords,
        f"ILS Reference ({res_dist.cost:.2f} km)",
        maps_dir / "reference_dist.html",
    )

    dur_payload = {
        "algorithm": "ils_vnd_ref",
        "objective": "dur",
        "source": args.source,
        "unit": "s",
        "time_limit_s": args.time_limit,
        "runtime_s": res_dur.runtime_s,
        "iterations": res_dur.iterations,
        "cost": res_dur.cost,
        "dur_h": res_dur.cost / 3600.0,
        "dfj_lp_lb_h": lb_dur.lower_bound / 3600.0,
        "dfj_lp_runtime_s": lb_dur.runtime_s,
        "gap_to_lb_pct": (res_dur.cost - lb_dur.lower_bound) / lb_dur.lower_bound * 100.0,
        "dist_km": dist_of_dur_tour_km,
        "perm": [int(x) for x in res_dur.perm],
    }
    (runs_dir / "reference_eta_dur.json").write_text(json.dumps(dur_payload, indent=2), encoding="utf-8")
    _save_map(
        dur_payload["perm"],
        inst.names,
        inst.coords,
        f"ILS Duration Ref ({res_dur.cost/3600.0:.2f} h)",
        maps_dir / "reference_eta_dur.html",
    )

    ref_km = res_dist.cost
    lb_km = lb_dist.lower_bound
    run_specs = [
        ("Plain GA (baseline, pop100)", "ga_seed0.json", "ga_seed0_2m.json"),
        ("Plain GA (tuned, skip_clones)", "ga_seed0_tuned.json", "ga_seed0_tuned_2m.json"),
        ("GA + 2-opt (pop100)", "ga_2opt_seed0.json", "ga_2opt_seed0_2m.json"),
        ("GA + 2-opt (tuned, pop30)", "ga_2opt_seed0_tuned.json", "ga_2opt_seed0_tuned_2m.json"),
        ("GA + 2-opt + Or-opt (L=1..3)", "ga_2opt_oropt_seed0.json", "ga_2opt_oropt_seed0_2m.json"),
        ("NSGA-II (min dist, pop100)", "nsga2_seed0.json", "nsga2_seed0_2m.json"),
    ]

    comparison_rows = []
    print(f"\n{'Method (seed=0)':31s} | {'200k km (t)':16s} | {'500k km':9s} | {'1M km':9s} | {'2M km (t)':17s} | {'Gap vs Ref':10s} | {'Gap vs LB':9s}")
    print("-" * 118)
    for label, fn_200k, fn_2m in run_specs:
        d200 = json.loads((runs_dir / fn_200k).read_text(encoding="utf-8"))
        d2m = json.loads((runs_dir / fn_2m).read_text(encoding="utf-8"))
        c200 = float(d200.get("min_dist_km", d200["cost"]))
        t200 = float(d200["runtime_s"])
        c500 = _cost_at_eval(d2m["history"], 500_000.0)
        c1m = _cost_at_eval(d2m["history"], 1_000_000.0)
        c2m = float(d2m.get("min_dist_km", d2m["cost"]))
        t2m = float(d2m["runtime_s"])
        gap_ref = (c2m - ref_km) / ref_km * 100.0
        gap_lb = (c2m - lb_km) / lb_km * 100.0
        row = {
            "method": label,
            "cost_200k_km": c200,
            "runtime_200k_s": t200,
            "cost_500k_km": c500,
            "cost_1m_km": c1m,
            "cost_2m_km": c2m,
            "runtime_2m_s": t2m,
            "gap_200k_vs_ref_pct": (c200 - ref_km) / ref_km * 100.0,
            "gap_2m_vs_ref_pct": gap_ref,
            "gap_2m_vs_lb_pct": gap_lb,
        }
        comparison_rows.append(row)
        print(
            f"{label:31s} | {c200:8.2f} ({t200:4.2f}s) | {c500:9.2f} | {c1m:9.2f} | "
            f"{c2m:8.2f} ({t2m:5.2f}s) | {gap_ref:+8.3f}% | {gap_lb:+7.2f}%"
        )

    out_cmp = ROOT / "results" / "reference_comparison.json"
    out_cmp.write_text(
        json.dumps(
            {
                "ils_dist": dist_payload,
                "ils_eta_dur": dur_payload,
                "comparison": comparison_rows,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    _save_budget_plot(
        comparison_rows,
        ref_km,
        lb_km,
        ROOT / "results" / "figures" / "budget_and_runtime_comparison.png",
    )
    print(f"\nSaved {out_cmp} and results/figures/budget_and_runtime_comparison.png")


if __name__ == "__main__":
    main()
