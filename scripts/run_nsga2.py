"""CLI script to run standard NSGA-II (distance vs calibrated ETA duration) on the 201 agencies."""

from __future__ import annotations

import argparse
import html
import json
import os
import sys
import time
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

from tsp.evaluate import BiEvaluator, tour_cost
from tsp.instance import load_instance
from tsp.nsga2 import (
    hypervolume_2d,
    normalized_hypervolume_2d,
    run_memetic_nsga2,
    run_nsga2,
    spread_2d,
)

# Fixed reference point (km, s) above random-tour scale (~97,700 km, ~1,600 h)
DEFAULT_HV_REF_KM = 100_000.0
DEFAULT_HV_REF_H = 1_800.0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run bi-objective NSGA-II on 201 agencies.")
    parser.add_argument("--seed", type=int, default=0, help="Random seed (default: 0)")
    parser.add_argument("--budget", type=float, default=200000, help="Evaluation budget")
    parser.add_argument(
        "--source",
        choices=("eta", "osrm"),
        default="eta",
        help="Duration matrix source (default: eta)",
    )
    parser.add_argument("--pop-size", type=int, default=100, help="Population size")
    parser.add_argument("--pc", type=float, default=0.9, help="Crossover probability")
    parser.add_argument("--pm", type=float, default=0.3, help="Mutation probability")
    parser.add_argument(
        "--mutation",
        choices=("inversion", "swap", "insertion"),
        default="inversion",
        help="Mutation operator",
    )
    parser.add_argument(
        "--memetic",
        action="store_true",
        help="Use memetic NSGA-II (weighted 2-opt on offspring)",
    )
    parser.add_argument("--n-weights", type=int, default=11, help="Weight grid size for memetic NSGA-II")
    parser.add_argument("--tag", type=str, default="", help="Optional filename suffix tag")
    return parser.parse_args()


def _knee_index(objs: np.ndarray) -> int:
    """Pick the compromise (knee) solution closest to normalized ideal (0, 0)."""
    if objs.shape[0] <= 1:
        return 0
    mins = objs.min(axis=0)
    spans = np.maximum(objs.max(axis=0) - mins, 1e-9)
    norm = (objs - mins) / spans
    dists = np.linalg.norm(norm, axis=1)
    return int(np.argmin(dists))


def save_pareto_and_hv_plot(
    pareto_objs: np.ndarray,
    history: list[tuple[float, float, float, int, float]],
    seed: int,
    source: str,
    hv_norm: float,
    out_path: Path,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig, axes = plt.subplots(1, 2, figsize=(12.0, 4.8), dpi=150)

    d_km = pareto_objs[:, 0]
    t_h = pareto_objs[:, 1] / 3600.0
    knee = _knee_index(pareto_objs)

    ax = axes[0]
    ax.plot(d_km, t_h, "-o", color="#1f77b4", markersize=5, linewidth=1.4, label="Pareto front")
    ax.scatter([d_km[knee]], [t_h[knee]], color="#d62728", s=70, zorder=5, label="Compromise (knee)")
    ax.set_xlabel("Total Distance (km)")
    ax.set_ylabel(f"Total Duration ({source.upper()}, hours)")
    ax.set_title(f"NSGA-II Pareto Front (seed={seed}, |F|={len(d_km)}, HV_norm={hv_norm:.4f})")
    ax.grid(True, linestyle="--", alpha=0.45)
    ax.legend()

    ax2 = axes[1]
    evals = [h[0] for h in history]
    hv_ref_area = DEFAULT_HV_REF_KM * (DEFAULT_HV_REF_H * 3600.0)
    hvs_norm = [h[4] / hv_ref_area for h in history]
    ax2.plot(evals, hvs_norm, color="#2ca02c", linewidth=1.8)
    ax2.set_xlabel("Evaluations")
    ax2.set_ylabel("Normalized Hypervolume")
    ax2.set_title("Hypervolume Convergence")
    ax2.grid(True, linestyle="--", alpha=0.45)

    fig.tight_layout()
    fig.savefig(out_path)
    plt.close(fig)


def save_compromise_map(
    perm: list[int],
    names: list[str],
    coords: np.ndarray,
    dist_km: float,
    dur_h: float,
    seed: int,
    out_path: Path,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    m = folium.Map(
        location=[float(coords[:, 0].mean()), float(coords[:, 1].mean())],
        zoom_start=5,
        tiles="OpenStreetMap",
    )
    route_coords = [[float(coords[idx, 0]), float(coords[idx, 1])] for idx in perm]
    if route_coords:
        route_coords.append(route_coords[0])
    folium.PolyLine(
        locations=route_coords,
        color="#9467bd",
        weight=2.3,
        opacity=0.85,
        tooltip=f"NSGA-II Knee Tour: {dist_km:.1f} km, {dur_h:.1f} h",
    ).add_to(m)

    for order_idx, aid in enumerate(perm):
        folium.CircleMarker(
            location=[float(coords[aid, 0]), float(coords[aid, 1])],
            radius=6 if order_idx == 0 else 3.5,
            color="#2ca02c" if order_idx == 0 else "#1f77b4",
            fill=True,
            fill_opacity=0.9,
            tooltip=f"#{order_idx} (id={aid}): {names[aid]}",
            popup=folium.Popup(
                f"<b>Stop #{order_idx}</b><br>ID: {aid}<br>{html.escape(names[aid])}",
                max_width=280,
            ),
        ).add_to(m)
    m.save(str(out_path))


def main() -> None:
    args = parse_args()
    inst = load_instance(source=args.source)
    ref_s = (DEFAULT_HV_REF_KM, DEFAULT_HV_REF_H * 3600.0)
    lkh_dist_path = ROOT / "results" / "runs" / "lkh3_dist.json"
    lkh_dur_path = ROOT / "results" / "runs" / f"lkh3_{args.source}_dur.json"
    ideal_s: tuple[float, float] | None = None
    if lkh_dist_path.exists() and lkh_dur_path.exists():
        ld = json.loads(lkh_dist_path.read_text(encoding="utf-8"))
        lt = json.loads(lkh_dur_path.read_text(encoding="utf-8"))
        ideal_s = (float(ld["cost"]), float(lt["cost"]))

    ev = BiEvaluator(inst.dist, inst.dur, budget=args.budget)
    if args.memetic:
        res = run_memetic_nsga2(
            evaluator=ev,
            rng_seed=args.seed,
            pop_size=args.pop_size,
            pc=args.pc,
            pm=args.pm,
            mutation=args.mutation,
            n_weights=args.n_weights,
            ideal=ideal_s,
            skip_clones=True,
            hv_ref=ref_s,
        )
    else:
        res = run_nsga2(
            evaluator=ev,
            rng_seed=args.seed,
            pop_size=args.pop_size,
            pc=args.pc,
            pm=args.pm,
            mutation=args.mutation,
            skip_clones=True,
            hv_ref=ref_s,
        )

    # Sanity-check every tour on the Pareto front
    for k in range(res.pareto_perms.shape[0]):
        p = res.pareto_perms[k]
        assert np.array_equal(np.sort(p), np.arange(inst.n, dtype=np.int64))
        assert abs(float(tour_cost(p, inst.dist)) - res.pareto_objs[k, 0]) < 1e-6
        assert abs(float(tour_cost(p, inst.dur)) - res.pareto_objs[k, 1]) < 1e-4

    # Recompute normalized HV and spread using fixed ideal & nadir when available
    analysis_path = ROOT / "results" / "analysis_30runs.json"
    if analysis_path.exists():
        an = json.loads(analysis_path.read_text(encoding="utf-8"))
        ideal_s = (float(an["ideal"]["dist_km"]), float(an["ideal"]["dur_s"]))
        nadir_s = (float(an["nadir"]["dist_km"]), float(an["nadir"]["dur_s"]))
    else:
        ideal_s = ideal_s if ideal_s is not None else (float(res.pareto_objs[:, 0].min()), float(res.pareto_objs[:, 1].min()))
        nadir_s = ref_s

    hv_raw_km_s = hypervolume_2d(res.pareto_objs, ref_s)
    hv_raw_km_h = hv_raw_km_s / 3600.0
    hv_norm = normalized_hypervolume_2d(res.pareto_objs, ideal_s, nadir_s)
    ext_dist_s = ideal_s
    ext_dur_s = ideal_s
    if lkh_dist_path.exists() and lkh_dur_path.exists():
        ext_dist_s = (float(ld["cost"]), float(ld["eta_dur_h"]) * 3600.0)
        ext_dur_s = (float(lt["dist_km"]), float(lt["cost"]))
    sp_val = spread_2d(res.pareto_objs, ideal_s, nadir_s, ext_dist_s, ext_dur_s)

    knee_idx = _knee_index(res.pareto_objs)
    knee_perm = [int(x) for x in res.pareto_perms[knee_idx]]
    knee_dist = float(res.pareto_objs[knee_idx, 0])
    knee_dur_s = float(res.pareto_objs[knee_idx, 1])

    prefix = "memetic_nsga2" if args.memetic else "nsga2"
    suffix = f"_{args.tag}" if args.tag else ""
    run_path = ROOT / "results" / "runs" / f"{prefix}_seed{args.seed}{suffix}.json"
    fig_path = ROOT / "results" / "figures" / f"{prefix}_pareto_seed{args.seed}{suffix}.png"
    map_path = ROOT / "results" / "maps" / f"{prefix}_seed{args.seed}{suffix}.html"
    run_path.parent.mkdir(parents=True, exist_ok=True)

    pareto_list = [
        {
            "dist_km": float(res.pareto_objs[k, 0]),
            "dur_s": float(res.pareto_objs[k, 1]),
            "dur_h": float(res.pareto_objs[k, 1] / 3600.0),
            "perm": [int(x) for x in res.pareto_perms[k]],
        }
        for k in range(res.pareto_perms.shape[0])
    ]
    payload = {
        "algorithm": prefix,
        "seed": args.seed,
        "budget": args.budget,
        "source": args.source,
        "objective": "dist_dur",
        "unit": "km",
        "pop_size": args.pop_size,
        "pc": args.pc,
        "pm": args.pm,
        "mutation": args.mutation,
        "n_evals": ev.n_evals,
        "runtime_s": res.runtime_s,
        "cost": knee_dist,
        "knee_dur_s": knee_dur_s,
        "perm": knee_perm,
        "front_size": len(pareto_list),
        "min_dist_km": float(res.pareto_objs[:, 0].min()),
        "max_dist_km": float(res.pareto_objs[:, 0].max()),
        "min_dur_h": float(res.pareto_objs[:, 1].min() / 3600.0),
        "max_dur_h": float(res.pareto_objs[:, 1].max() / 3600.0),
        "hv_ref": [nadir_s[0], nadir_s[1] / 3600.0],
        "hv_ideal": [ideal_s[0], ideal_s[1] / 3600.0],
        "hv_km_h": hv_raw_km_h,
        "hv_norm": hv_norm,
        "spread": sp_val,
        "pareto_front": pareto_list,
        "history": [[float(x) for x in row] for row in res.history],
    }
    run_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    save_pareto_and_hv_plot(res.pareto_objs, res.history, args.seed, args.source, hv_norm, fig_path)
    save_compromise_map(knee_perm, inst.names, inst.coords, knee_dist, knee_dur_s / 3600.0, args.seed, map_path)

    print(
        f"Front |F|={len(pareto_list)} | "
        f"Dist: [{payload['min_dist_km']:.2f}, {payload['max_dist_km']:.2f}] km | "
        f"Dur: [{payload['min_dur_h']:.2f}, {payload['max_dur_h']:.2f}] h | "
        f"HV_norm={hv_norm:.4f} | Spread={sp_val:.4f} | Runtime={res.runtime_s:.2f} s"
    )
    print(f"Saved JSON: {run_path}")
    print(f"Saved figure: {fig_path}")


if __name__ == "__main__":
    main()
