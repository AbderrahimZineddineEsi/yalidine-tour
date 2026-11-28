"""Step 7: Statistical analysis, convergence plots, boxplots, aggregated Pareto fronts, and maps."""

from __future__ import annotations

import html
import json
import os
import sys
from pathlib import Path
from typing import Any

os.environ.setdefault("MPLCONFIGDIR", "/tmp/matplotlib")

import folium
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.stats import mannwhitneyu, wilcoxon

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.instance import load_instance
from tsp.nsga2 import non_dominated_indices, normalized_hypervolume_2d, spread_2d


def _load_runs(exp_dir: Path, method: str, b_tag: str) -> list[dict[str, Any]]:
    folder = exp_dir / f"{method}_{b_tag}"
    files = sorted(folder.glob("seed_*.json"))
    return [json.loads(f.read_text(encoding="utf-8")) for f in files]


def _interp_curve(history: list[list[float]], grid: np.ndarray, col: int = 1) -> np.ndarray:
    evs = np.array([row[0] for row in history], dtype=np.float64)
    vals = np.array([row[col] for row in history], dtype=np.float64)
    idx = np.searchsorted(evs, grid, side="right") - 1
    idx = np.clip(idx, 0, len(vals) - 1)
    return vals[idx]


def _cliffs_delta(x: np.ndarray, y: np.ndarray) -> float:
    """Cliff's delta effect size in [-1, 1] (negative means x < y)."""
    diff = x[:, None] - y[None, :]
    gt = float(np.sum(diff > 0))
    lt = float(np.sum(diff < 0))
    return (gt - lt) / float(x.size * y.size)


def _pairwise_test(name_a: str, a: np.ndarray, name_b: str, b: np.ndarray, unit_key: str = "mean_diff_km") -> dict[str, Any]:
    diff = a - b
    if np.allclose(diff, 0.0):
        w_stat, w_p = 0.0, 1.0
    else:
        w_res = wilcoxon(a, b, alternative="two-sided")
        w_stat, w_p = float(w_res.statistic), float(w_res.pvalue)
    mw_res = mannwhitneyu(a, b, alternative="two-sided")
    n = len(a)
    mw_u = float(mw_res.statistic)
    r_rb = 1.0 - (2.0 * mw_u) / float(n * n)
    return {
        "pair": f"{name_a} vs {name_b}",
        unit_key: float(np.mean(a - b)),
        "median_diff": float(np.median(a - b)),
        "wilcoxon_stat": w_stat,
        "wilcoxon_p": w_p,
        "mannwhitney_u": mw_u,
        "mannwhitney_p": float(mw_res.pvalue),
        "rank_biserial_r": float(r_rb),
        "cliffs_delta": _cliffs_delta(a, b),
    }


def _aggregate_front(runs: list[dict[str, Any]]) -> tuple[np.ndarray, list[dict[str, Any]], np.ndarray]:
    all_pts: list[dict[str, Any]] = []
    for r in runs:
        for sol in r["pareto_front"]:
            all_pts.append(
                {
                    "dist_km": float(sol["dist_km"]),
                    "dur_s": float(sol["dur_s"]),
                    "dur_h": float(sol["dur_h"]),
                    "perm": sol["perm"],
                    "seed": int(r["seed"]),
                }
            )
    objs_all = np.array([[p["dist_km"], p["dur_s"]] for p in all_pts], dtype=np.float64)
    nd_idx = non_dominated_indices(objs_all)
    agg_pts = [all_pts[int(i)] for i in nd_idx]
    agg_pts.sort(key=lambda p: p["dist_km"])

    dedup: list[dict[str, Any]] = []
    seen: set[tuple[float, float]] = set()
    for p in agg_pts:
        key = (round(p["dist_km"], 4), round(p["dur_s"], 2))
        if key not in seen:
            seen.add(key)
            dedup.append(p)
    agg_objs = np.array([[p["dist_km"], p["dur_s"]] for p in dedup], dtype=np.float64)
    return objs_all, dedup, agg_objs


def _count_dominated(a_pts: np.ndarray, b_pts: np.ndarray) -> int:
    """Count how many points in ``a_pts`` are dominated by at least one point in ``b_pts``."""
    cnt = 0
    for a in a_pts:
        if np.any(
            (b_pts[:, 0] <= a[0])
            & (b_pts[:, 1] <= a[1])
            & ((b_pts[:, 0] < a[0]) | (b_pts[:, 1] < a[1]))
        ):
            cnt += 1
    return cnt


def main() -> None:
    exp_dir = ROOT / "results" / "experiments"
    fig_dir = ROOT / "results" / "figures"
    map_dir = ROOT / "results" / "maps"
    fig_dir.mkdir(parents=True, exist_ok=True)
    map_dir.mkdir(parents=True, exist_ok=True)

    inst = load_instance("eta")
    ref_data = json.loads((ROOT / "results" / "reference_comparison.json").read_text(encoding="utf-8"))
    lkh_dist = json.loads((ROOT / "results" / "runs" / "lkh3_dist.json").read_text(encoding="utf-8"))
    lkh_dur = json.loads((ROOT / "results" / "runs" / "lkh3_eta_dur.json").read_text(encoding="utf-8"))

    ref_km = float(lkh_dist["cost"])
    lb_km = float(ref_data["ils_dist"]["dfj_lp_lb_km"])

    ideal_s = (float(lkh_dist["cost"]), float(lkh_dur["cost"]))
    ext_dist_s = (float(lkh_dist["cost"]), float(lkh_dist["eta_dur_h"]) * 3600.0)
    ext_dur_s = (float(lkh_dur["dist_km"]), float(lkh_dur["cost"]))

    methods = ["ga", "ga_2opt", "nsga2", "memetic_nsga2"]
    labels = {
        "ga": "Plain GA (pop100)",
        "ga_2opt": "GA + 2-opt (pop30)",
        "nsga2": "Plain NSGA-II (pop100)",
        "memetic_nsga2": "Memetic NSGA-II (pop30)",
    }
    colors = {
        "ga": "#1f77b4",
        "ga_2opt": "#2ca02c",
        "nsga2": "#9467bd",
        "memetic_nsga2": "#d62728",
    }

    runs: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for b_tag in ("200k", "2m"):
        for m in methods:
            runs[(m, b_tag)] = _load_runs(exp_dir, m, b_tag)

    # Fixed nadir: worst values over the pooled fronts of all methods + 2% span margin
    pooled_pts: list[tuple[float, float]] = [ext_dist_s, ext_dur_s]
    for b_tag in ("200k", "2m"):
        for m in ("nsga2", "memetic_nsga2"):
            for r in runs[(m, b_tag)]:
                for sol in r["pareto_front"]:
                    pooled_pts.append((float(sol["dist_km"]), float(sol["dur_s"])))
        for r in runs[("ga_2opt", b_tag)]:
            pooled_pts.append((float(r["cost"]), float(r["eta_dur_h"]) * 3600.0))

    pooled_arr = np.asarray(pooled_pts, dtype=np.float64)
    max_d, max_t = float(pooled_arr[:, 0].max()), float(pooled_arr[:, 1].max())
    nadir_s = (
        max_d + 0.02 * (max_d - ideal_s[0]),
        max_t + 0.02 * (max_t - ideal_s[1]),
    )

    # 1. Summary Table + recomputed normalized HV and spread for every run
    table_rows: list[dict[str, Any]] = []
    hv_arrays: dict[tuple[str, str], np.ndarray] = {}
    spread_arrays: dict[tuple[str, str], np.ndarray] = {}

    for b_tag, budget in (("200k", 200_000), ("2m", 2_000_000)):
        for m in methods:
            sub = runs[(m, b_tag)]
            costs = np.array([float(r.get("min_dist_km", r["cost"])) for r in sub], dtype=np.float64)
            rts = np.array([float(r["runtime_s"]) for r in sub], dtype=np.float64)
            best_idx = int(np.argmin(costs))
            row: dict[str, Any] = {
                "budget_tag": b_tag,
                "budget": budget,
                "method": m,
                "label": labels[m],
                "best_km": float(np.min(costs)),
                "best_seed": int(sub[best_idx]["seed"]),
                "mean_km": float(np.mean(costs)),
                "median_km": float(np.median(costs)),
                "std_km": float(np.std(costs)),
                "worst_km": float(np.max(costs)),
                "gap_best_to_ref_pct": float((np.min(costs) - ref_km) / ref_km * 100.0),
                "gap_mean_to_ref_pct": float((np.mean(costs) - ref_km) / ref_km * 100.0),
                "gap_best_to_lb_pct": float((np.min(costs) - lb_km) / lb_km * 100.0),
                "gap_mean_to_lb_pct": float((np.mean(costs) - lb_km) / lb_km * 100.0),
                "mean_runtime_s": float(np.mean(rts)),
                "std_runtime_s": float(np.std(rts)),
            }
            if m in ("nsga2", "memetic_nsga2"):
                hvs = np.array(
                    [
                        normalized_hypervolume_2d(
                            np.array([[p["dist_km"], p["dur_s"]] for p in r["pareto_front"]], dtype=np.float64),
                            ideal_s,
                            nadir_s,
                        )
                        for r in sub
                    ],
                    dtype=np.float64,
                )
                sps = np.array(
                    [
                        spread_2d(
                            np.array([[p["dist_km"], p["dur_s"]] for p in r["pareto_front"]], dtype=np.float64),
                            ideal_s,
                            nadir_s,
                            ext_dist_s,
                            ext_dur_s,
                        )
                        for r in sub
                    ],
                    dtype=np.float64,
                )
                fs = np.array([int(r["front_size"]) for r in sub], dtype=np.float64)
                min_ds = np.array([float(r["min_dist_km"]) for r in sub], dtype=np.float64)
                min_ts = np.array([float(r["min_dur_h"]) for r in sub], dtype=np.float64)
                hv_arrays[(m, b_tag)] = hvs
                spread_arrays[(m, b_tag)] = sps
                row["mean_hv_norm"] = float(np.mean(hvs))
                row["std_hv_norm"] = float(np.std(hvs))
                row["mean_spread"] = float(np.mean(sps))
                row["std_spread"] = float(np.std(sps))
                row["mean_front_size"] = float(np.mean(fs))
                row["mean_min_dist_km"] = float(np.mean(min_ds))
                row["mean_min_dur_h"] = float(np.mean(min_ts))
                row["best_min_dur_h"] = float(np.min(min_ts))
            table_rows.append(row)

    # 2. Pairwise Wilcoxon & Mann-Whitney Tests (distance + HV)
    stat_tests: list[dict[str, Any]] = []
    hv_tests: list[dict[str, Any]] = []
    for b_tag in ("200k", "2m"):
        c_ga = np.array([float(r["cost"]) for r in runs[("ga", b_tag)]])
        c_2opt = np.array([float(r["cost"]) for r in runs[("ga_2opt", b_tag)]])
        c_nsga = np.array([float(r["min_dist_km"]) for r in runs[("nsga2", b_tag)]])
        c_mnsga = np.array([float(r["min_dist_km"]) for r in runs[("memetic_nsga2", b_tag)]])
        for na, va, nb, vb in (
            ("ga_2opt", c_2opt, "ga", c_ga),
            ("ga_2opt", c_2opt, "nsga2", c_nsga),
            ("ga_2opt", c_2opt, "memetic_nsga2", c_mnsga),
            ("memetic_nsga2", c_mnsga, "nsga2", c_nsga),
            ("nsga2", c_nsga, "ga", c_ga),
        ):
            t_res = _pairwise_test(na, va, nb, vb, unit_key="mean_diff_km")
            t_res["budget_tag"] = b_tag
            stat_tests.append(t_res)

        hv_res = _pairwise_test(
            "memetic_nsga2",
            hv_arrays[("memetic_nsga2", b_tag)],
            "nsga2",
            hv_arrays[("nsga2", b_tag)],
            unit_key="mean_diff_hv",
        )
        hv_res["budget_tag"] = b_tag
        hv_tests.append(hv_res)

    # 3. Mean ± std convergence curves (2M runs)
    grid = np.linspace(100.0, 2_000_000.0, 250)
    fig, axes = plt.subplots(1, 2, figsize=(13.2, 5.0), dpi=150)
    for ax, y_lim, title in (
        (axes[0], (11_800, 35_000), "Full Convergence (Mean ± Std, 30 seeds)"),
        (axes[1], (12_050, 14_200), "Zoomed Near-Optimal Region (12,050–14,200 km)"),
    ):
        for m in methods:
            mat = np.stack([_interp_curve(r["history"], grid, col=1) for r in runs[(m, "2m")]], axis=0)
            mu = np.mean(mat, axis=0)
            sd = np.std(mat, axis=0)
            ax.plot(grid / 1e6, mu, color=colors[m], linewidth=1.9, label=labels[m])
            ax.fill_between(grid / 1e6, mu - sd, mu + sd, color=colors[m], alpha=0.15)
        ax.axhline(ref_km, color="#ff7f0e", linestyle="--", linewidth=1.3, label=f"Best-known ({ref_km:,.1f} km)")
        ax.axhline(lb_km, color="#111827", linestyle=":", linewidth=1.3, label=f"DFJ LP LB ({lb_km:,.1f} km)")
        ax.set_ylim(y_lim)
        ax.set_xlabel("Evaluations (millions)")
        ax.set_ylabel("Best Tour Distance (km)")
        ax.set_title(title)
        ax.grid(True, linestyle="--", alpha=0.45)
        ax.legend(fontsize=7.8)
    fig.tight_layout()
    fig.savefig(fig_dir / "exp_convergence_2m.png")
    plt.close(fig)

    # 4. Boxplots at 200k and 2M
    fig, axes = plt.subplots(1, 2, figsize=(13.0, 4.8), dpi=150)
    for ax, b_tag, title in (
        (axes[0], "200k", "30-Seed Distribution at 200k Evals"),
        (axes[1], "2m", "30-Seed Distribution at 2M Evals"),
    ):
        data = [
            [float(r.get("min_dist_km", r["cost"])) for r in runs[(m, b_tag)]]
            for m in methods
        ]
        bp = ax.boxplot(data, tick_labels=[labels[m] for m in methods], patch_artist=True)
        for patch, m in zip(bp["boxes"], methods):
            patch.set_facecolor(colors[m])
            patch.set_alpha(0.65)
        ax.axhline(ref_km, color="#ff7f0e", linestyle="--", linewidth=1.2, label=f"Best-known ({ref_km:,.1f} km)")
        ax.axhline(lb_km, color="#111827", linestyle=":", linewidth=1.2, label=f"LP LB ({lb_km:,.1f} km)")
        ax.set_ylabel("Best Tour Distance (km)")
        ax.set_title(title)
        ax.grid(True, axis="y", linestyle="--", alpha=0.45)
        ax.legend(fontsize=7.8)
        ax.tick_params(axis="x", labelsize=8.0)
    fig.tight_layout()
    fig.savefig(fig_dir / "exp_boxplots_200k_2m.png")
    plt.close(fig)

    # 5. Aggregated Pareto Fronts (Plain vs Memetic NSGA-II + GA+2opt + LKH-3 extremes)
    raw_plain, dedup_plain, agg_plain_objs = _aggregate_front(runs[("nsga2", "2m")])
    raw_mem, dedup_mem, agg_mem_objs = _aggregate_front(runs[("memetic_nsga2", "2m")])
    ga2opt_pts = np.array(
        [[float(r["cost"]), float(r["eta_dur_h"]) * 3600.0] for r in runs[("ga_2opt", "2m")]],
        dtype=np.float64,
    )

    plain_agg_hv = normalized_hypervolume_2d(agg_plain_objs, ideal_s, nadir_s)
    plain_agg_sp = spread_2d(agg_plain_objs, ideal_s, nadir_s, ext_dist_s, ext_dur_s)
    mem_agg_hv = normalized_hypervolume_2d(agg_mem_objs, ideal_s, nadir_s)
    mem_agg_sp = spread_2d(agg_mem_objs, ideal_s, nadir_s, ext_dist_s, ext_dur_s)

    mins = agg_mem_objs.min(axis=0)
    spans = np.maximum(agg_mem_objs.max(axis=0) - mins, 1e-9)
    knee_idx = int(np.argmin(np.linalg.norm((agg_mem_objs - mins) / spans, axis=1)))
    compromise_tours = {
        "shortest_dist": dedup_mem[0],
        "knee_compromise": dedup_mem[knee_idx],
        "fastest_eta": dedup_mem[-1],
    }

    dominance = {
        "plain_agg_size": int(agg_plain_objs.shape[0]),
        "memetic_agg_size": int(agg_mem_objs.shape[0]),
        "plain_agg_dominated_by_memetic": _count_dominated(agg_plain_objs, agg_mem_objs),
        "memetic_agg_dominated_by_plain": _count_dominated(agg_mem_objs, agg_plain_objs),
        "plain_agg_dominated_by_ga2opt": _count_dominated(agg_plain_objs, ga2opt_pts),
        "memetic_agg_dominated_by_ga2opt": _count_dominated(agg_mem_objs, ga2opt_pts),
        "ga2opt_dominated_by_memetic_agg": _count_dominated(ga2opt_pts, agg_mem_objs),
        "ga2opt_count": int(ga2opt_pts.shape[0]),
    }

    # Plot both aggregated Pareto fronts, GA+2-opt single-objective tours, and LKH-3 extremes
    fig, ax = plt.subplots(figsize=(8.8, 5.4), dpi=150)
    ax.scatter(
        raw_plain[:, 0],
        raw_plain[:, 1] / 3600.0,
        s=9,
        alpha=0.14,
        color="#9467bd",
        label="Plain NSGA-II 30-run cloud",
    )
    ax.plot(
        agg_plain_objs[:, 0],
        agg_plain_objs[:, 1] / 3600.0,
        "-o",
        color="#7c3aed",
        markersize=4,
        linewidth=1.5,
        label=f"Plain NSGA-II agg (|F|={len(dedup_plain)}, HV={plain_agg_hv:.4f})",
    )
    ax.plot(
        agg_mem_objs[:, 0],
        agg_mem_objs[:, 1] / 3600.0,
        "-o",
        color="#2ca02c",
        markersize=4.2,
        linewidth=1.8,
        label=f"Memetic NSGA-II agg (|F|={len(dedup_mem)}, HV={mem_agg_hv:.4f})",
    )
    ax.scatter(
        ga2opt_pts[:, 0],
        ga2opt_pts[:, 1] / 3600.0,
        color="#475569",
        marker="d",
        s=30,
        alpha=0.75,
        zorder=5,
        label="GA + 2-opt (30 dist-only runs)",
    )
    ax.scatter(
        [ext_dist_s[0]],
        [ext_dist_s[1] / 3600.0],
        color="#d62728",
        marker="*",
        s=190,
        zorder=7,
        label=f"LKH-3 min dist ({ext_dist_s[0]:,.2f} km, {ext_dist_s[1]/3600:.2f} h)",
    )
    ax.scatter(
        [ext_dur_s[0]],
        [ext_dur_s[1] / 3600.0],
        color="#ff7f0e",
        marker="*",
        s=190,
        zorder=7,
        label=f"LKH-3 min dur ({ext_dur_s[0]:,.2f} km, {ext_dur_s[1]/3600:.2f} h)",
    )
    knee = compromise_tours["knee_compromise"]
    ax.scatter(
        [knee["dist_km"]],
        [knee["dur_h"]],
        color="#0ea5e9",
        marker="s",
        s=75,
        zorder=6,
        label=f"Memetic knee ({knee['dist_km']:,.2f} km, {knee['dur_h']:.2f} h)",
    )
    ax.set_xlabel("Total Distance (km)")
    ax.set_ylabel("Calibrated ETA Duration (hours)")
    ax.set_title("Aggregated Pareto Fronts (30 Runs, 2M Evals): Plain vs. Memetic NSGA-II")
    ax.set_xlim(12_210, 12_620)
    ax.set_ylim(205.3, 210.5)
    ax.grid(True, linestyle="--", alpha=0.45)
    ax.legend(fontsize=7.8, loc="upper right")
    fig.tight_layout()
    fig.savefig(fig_dir / "exp_aggregated_pareto_2m.png")
    plt.close(fig)

    # Map with the 3 Memetic NSGA-II compromise tours
    m_comp = folium.Map(
        location=[float(inst.coords[:, 0].mean()), float(inst.coords[:, 1].mean())],
        zoom_start=5,
        tiles="OpenStreetMap",
    )
    for tag, pt, col in (
        ("Shortest Distance", compromise_tours["shortest_dist"], "#2ca02c"),
        ("Knee Compromise", compromise_tours["knee_compromise"], "#d62728"),
        ("Fastest ETA", compromise_tours["fastest_eta"], "#ff7f0e"),
    ):
        fg = folium.FeatureGroup(name=f"{tag} ({pt['dist_km']:.1f} km, {pt['dur_h']:.2f} h)")
        pts = [[float(inst.coords[i, 0]), float(inst.coords[i, 1])] for i in pt["perm"]]
        pts.append(pts[0])
        folium.PolyLine(locations=pts, color=col, weight=2.4, opacity=0.85).add_to(fg)
        fg.add_to(m_comp)
    for aid in range(inst.n):
        folium.CircleMarker(
            location=[float(inst.coords[aid, 0]), float(inst.coords[aid, 1])],
            radius=3.0,
            color="#334155",
            fill=True,
            fill_opacity=0.8,
            tooltip=f"id={aid}: {html.escape(inst.names[aid])}",
        ).add_to(m_comp)
    folium.LayerControl(collapsed=False).add_to(m_comp)
    m_comp.save(str(map_dir / "nsga2_aggregated_compromise_tours.html"))

    best_2opt_run = min(runs[("ga_2opt", "2m")], key=lambda r: float(r["cost"]))
    (ROOT / "results" / "runs" / "ga_2opt_best30_2m.json").write_text(
        json.dumps(best_2opt_run, indent=2), encoding="utf-8"
    )

    out_summary = ROOT / "results" / "analysis_30runs.json"
    out_summary.write_text(
        json.dumps(
            {
                "reference_km": ref_km,
                "lower_bound_km": lb_km,
                "ideal": {"dist_km": ideal_s[0], "dur_s": ideal_s[1], "dur_h": ideal_s[1] / 3600.0},
                "nadir": {"dist_km": nadir_s[0], "dur_s": nadir_s[1], "dur_h": nadir_s[1] / 3600.0},
                "table": table_rows,
                "statistical_tests": stat_tests,
                "hv_statistical_tests": hv_tests,
                "aggregated_plain_nsga2_2m": {
                    "n_total_front_points": int(raw_plain.shape[0]),
                    "agg_front_size": len(dedup_plain),
                    "agg_hv_norm": plain_agg_hv,
                    "agg_spread": plain_agg_sp,
                    "min_dist_km": float(agg_plain_objs[:, 0].min()),
                    "max_dist_km": float(agg_plain_objs[:, 0].max()),
                    "min_dur_h": float(agg_plain_objs[:, 1].min() / 3600.0),
                    "max_dur_h": float(agg_plain_objs[:, 1].max() / 3600.0),
                },
                "aggregated_memetic_nsga2_2m": {
                    "n_total_front_points": int(raw_mem.shape[0]),
                    "agg_front_size": len(dedup_mem),
                    "agg_hv_norm": mem_agg_hv,
                    "agg_spread": mem_agg_sp,
                    "min_dist_km": float(agg_mem_objs[:, 0].min()),
                    "max_dist_km": float(agg_mem_objs[:, 0].max()),
                    "min_dur_h": float(agg_mem_objs[:, 1].min() / 3600.0),
                    "max_dur_h": float(agg_mem_objs[:, 1].max() / 3600.0),
                    "compromise_tours": {
                        k: {"dist_km": v["dist_km"], "dur_h": v["dur_h"], "seed": v["seed"]}
                        for k, v in compromise_tours.items()
                    },
                },
                "dominance_2m": dominance,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    print("=== Step 7 Statistical Summary ===")
    for r in table_rows:
        extra = (
            f" | HV={r['mean_hv_norm']:.4f}±{r['std_hv_norm']:.4f} | sp={r['mean_spread']:.3f}±{r['std_spread']:.3f} | |F|={r['mean_front_size']:.1f}"
            if r["method"] in ("nsga2", "memetic_nsga2")
            else ""
        )
        print(
            f"{r['budget_tag']:4s} | {r['label']:24s} | best={r['best_km']:8.2f} (seed {r['best_seed']:2d}) | "
            f"mean={r['mean_km']:8.2f}±{r['std_km']:6.2f} | med={r['median_km']:8.2f} | "
            f"worst={r['worst_km']:8.2f} | gap={r['gap_mean_to_ref_pct']:+6.2f}% | t={r['mean_runtime_s']:5.2f}s{extra}"
        )
    print("\n=== Wilcoxon HV Tests (Memetic vs Plain NSGA-II) ===")
    for t in hv_tests:
        print(
            f"{t['budget_tag']:4s} | {t['pair']:26s} | diff={t['mean_diff_hv']:+.4f} | "
            f"Wilcoxon p={t['wilcoxon_p']:.3e} | Cliff d={t['cliffs_delta']:+.3f}"
        )
    print("\nAggregated Plain NSGA-II (2M):", len(dedup_plain), "pts, HV=", round(plain_agg_hv, 4), "spread=", round(plain_agg_sp, 4))
    print("Aggregated Memetic NSGA-II (2M):", len(dedup_mem), "pts, HV=", round(mem_agg_hv, 4), "spread=", round(mem_agg_sp, 4))
    for k, v in compromise_tours.items():
        print(f"  {k:16s}: {v['dist_km']:.2f} km, {v['dur_h']:.2f} h (seed={v['seed']})")
    print("Dominance (2M):", dominance)


if __name__ == "__main__":
    main()
