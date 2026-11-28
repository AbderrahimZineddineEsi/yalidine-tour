"""CLI script to run the memetic GA + asymmetric 2-opt on the Algerian agencies ATSP."""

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

from tsp.evaluate import Evaluator, tour_cost
from tsp.instance import load_instance
from tsp.memetic import run_ga_2opt


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run memetic GA + 2-opt for asymmetric TSP.")
    parser.add_argument("--seed", type=int, default=0, help="Random seed (default: 0)")
    parser.add_argument(
        "--budget",
        type=float,
        default=200000,
        help="Evaluation budget (default: 200000)",
    )
    parser.add_argument(
        "--objective",
        choices=("dist", "dur"),
        default="dist",
        help="Objective matrix: 'dist' (km) or 'dur' (seconds -> hours)",
    )
    parser.add_argument(
        "--source",
        choices=("osrm", "eta"),
        default="eta",
        help="Duration matrix source when objective='dur' (default: 'eta')",
    )
    parser.add_argument("--pop-size", type=int, default=100, help="Population size")
    parser.add_argument("--tournament-k", type=int, default=3, help="Tournament size")
    parser.add_argument("--pc", type=float, default=0.9, help="Crossover probability")
    parser.add_argument("--pm", type=float, default=0.3, help="Mutation probability")
    parser.add_argument(
        "--mutation",
        choices=("inversion", "swap", "insertion"),
        default="inversion",
        help="Mutation operator",
    )
    parser.add_argument("--elitism", type=int, default=2, help="Number of elites")
    parser.add_argument(
        "--ls-prob",
        type=float,
        default=1.0,
        help="Probability of applying 2-opt to an eligible child (default: 1.0)",
    )
    parser.add_argument(
        "--ls-top-k",
        type=int,
        default=None,
        help="Optional: apply 2-opt only to the best K offspring each generation",
    )
    parser.add_argument(
        "--no-ls-init",
        action="store_true",
        help="Do not apply local search to the initial random population",
    )
    parser.add_argument(
        "--or-opt",
        action="store_true",
        help="Also apply asymmetric Or-opt (block lengths 1..--or-opt-len) via VND",
    )
    parser.add_argument(
        "--or-opt-len",
        type=int,
        default=3,
        help="Maximum block length for Or-opt (default: 3)",
    )
    parser.add_argument(
        "--no-skip-clones",
        action="store_true",
        help="Re-evaluate unchanged clones instead of reusing parent cost and local-opt state",
    )
    parser.add_argument(
        "--tag",
        type=str,
        default="",
        help="Optional suffix tag for output filenames",
    )
    return parser.parse_args()


def save_convergence_plot(
    history: list[tuple[float, float]],
    objective: str,
    seed: int,
    best_display: float,
    unit_label: str,
    out_path: Path,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    evals = [h[0] for h in history]
    scale = 3600.0 if objective == "dur" else 1.0
    costs = [h[1] / scale for h in history]

    fig, ax = plt.subplots(figsize=(8.5, 4.8), dpi=150)
    ax.plot(evals, costs, linewidth=1.8, color="#2ca02c")
    ax.set_xlabel("Evaluations (including 1/n per 2-opt check)")
    ax.set_ylabel(f"Best Tour Cost ({unit_label})")
    ax.set_title(
        f"GA + 2-opt Convergence (seed={seed}, obj={objective}, "
        f"best={best_display:.2f} {unit_label})"
    )
    ax.grid(True, linestyle="--", alpha=0.45)
    fig.tight_layout()
    fig.savefig(out_path)
    plt.close(fig)


def save_tour_map(
    perm: list[int],
    names: list[str],
    coords,
    seed: int,
    objective: str,
    best_display: float,
    unit_label: str,
    out_path: Path,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    center_lat = float(coords[:, 0].mean())
    center_lon = float(coords[:, 1].mean())
    m = folium.Map(location=[center_lat, center_lon], zoom_start=5, tiles="OpenStreetMap")

    route_coords = [[float(coords[idx, 0]), float(coords[idx, 1])] for idx in perm]
    if route_coords:
        route_coords.append(route_coords[0])

    folium.PolyLine(
        locations=route_coords,
        color="#2ca02c",
        weight=2.4,
        opacity=0.88,
        tooltip=f"GA+2-opt Tour (seed={seed}, {best_display:.2f} {unit_label})",
    ).add_to(m)

    for order_idx, agency_idx in enumerate(perm):
        lat = float(coords[agency_idx, 0])
        lon = float(coords[agency_idx, 1])
        is_start = order_idx == 0
        folium.CircleMarker(
            location=[lat, lon],
            radius=6 if is_start else 3.5,
            color="#d62728" if is_start else "#1f77b4",
            fill=True,
            fill_opacity=0.9,
            tooltip=f"#{order_idx} (id={agency_idx}): {names[agency_idx]}",
            popup=folium.Popup(
                f"<b>Stop #{order_idx}</b><br>"
                f"ID: {agency_idx}<br>"
                f"{html.escape(names[agency_idx])}",
                max_width=280,
            ),
        ).add_to(m)

    title_html = (
        f'<div style="position: fixed; top: 10px; left: 50px; z-index: 1000; '
        f'background: white; padding: 6px 10px; border: 1px solid #ccc; '
        f'border-radius: 4px; font-family: sans-serif; font-size: 13px;">'
        f"GA + 2-opt Tour (seed={seed}, obj={objective}): "
        f"<b>{best_display:.2f} {unit_label}</b> ({len(perm)} agencies)</div>"
    )
    m.get_root().html.add_child(folium.Element(title_html))
    m.save(str(out_path))


def main() -> None:
    t_script_start = time.perf_counter()
    args = parse_args()
    inst = load_instance(source=args.source)
    matrix = inst.dist if args.objective == "dist" else inst.dur
    unit_label = "km" if args.objective == "dist" else "hours"
    scale = 1.0 if args.objective == "dist" else 3600.0

    evaluator = Evaluator(matrix, budget=args.budget)
    res = run_ga_2opt(
        evaluator=evaluator,
        rng_seed=args.seed,
        pop_size=args.pop_size,
        tournament_k=args.tournament_k,
        pc=args.pc,
        pm=args.pm,
        mutation=args.mutation,
        elitism=args.elitism,
        ls_prob=args.ls_prob,
        ls_top_k=args.ls_top_k,
        ls_on_init=not args.no_ls_init,
        use_or_opt=args.or_opt,
        or_opt_max_len=args.or_opt_len,
        skip_clones=not args.no_skip_clones,
    )

    # Independent sanity check of the returned tour
    assert len(res.best_perm) == inst.n
    assert np.array_equal(np.sort(res.best_perm), np.arange(inst.n, dtype=np.int64))
    recomputed = float(tour_cost(res.best_perm, matrix))
    assert abs(recomputed - res.best_cost) < 1e-6, (
        f"Recomputed cost {recomputed} != returned cost {res.best_cost}"
    )

    best_display = res.best_cost / scale
    perm_list = [int(x) for x in res.best_perm]
    history_list = [[float(ev), float(c)] for ev, c in res.history]

    algo_name = "ga_2opt_oropt" if args.or_opt else "ga_2opt"
    suffix = f"_{args.tag}" if args.tag else ""
    run_path = ROOT / "results" / "runs" / f"{algo_name}_seed{args.seed}{suffix}.json"
    fig_path = ROOT / "results" / "figures" / f"{algo_name}_convergence_seed{args.seed}{suffix}.png"
    map_path = ROOT / "results" / "maps" / f"{algo_name}_seed{args.seed}{suffix}.html"

    run_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "algorithm": algo_name,
        "seed": args.seed,
        "budget": args.budget,
        "objective": args.objective,
        "source": args.source,
        "unit": "km" if args.objective == "dist" else "s",
        "pop_size": args.pop_size,
        "tournament_k": args.tournament_k,
        "pc": args.pc,
        "pm": args.pm,
        "mutation": args.mutation,
        "elitism": args.elitism,
        "ls_prob": args.ls_prob,
        "ls_top_k": args.ls_top_k,
        "ls_on_init": not args.no_ls_init,
        "use_or_opt": args.or_opt,
        "or_opt_max_len": args.or_opt_len if args.or_opt else 0,
        "n_evals": evaluator.n_evals,
        "runtime_s": res.runtime_s,
        "cost": float(res.best_cost),
        "perm": perm_list,
        "history": history_list,
    }
    run_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    save_convergence_plot(
        history=res.history,
        objective=args.objective,
        seed=args.seed,
        best_display=best_display,
        unit_label=unit_label,
        out_path=fig_path,
    )
    save_tour_map(
        perm=perm_list,
        names=inst.names,
        coords=inst.coords,
        seed=args.seed,
        objective=args.objective,
        best_display=best_display,
        unit_label=unit_label,
        out_path=map_path,
    )

    total_script_s = time.perf_counter() - t_script_start
    print(
        f"Best cost: {best_display:.3f} {unit_label} | "
        f"GA+2-opt Runtime: {res.runtime_s:.3f} s | "
        f"Total Script Runtime: {total_script_s:.3f} s | "
        f"Evals: {evaluator.n_evals:.2f}/{evaluator.budget:.0f}"
    )
    print(f"Saved JSON: {run_path}")
    print(f"Saved figure: {fig_path}")
    print(f"Saved map: {map_path}")


if __name__ == "__main__":
    main()
