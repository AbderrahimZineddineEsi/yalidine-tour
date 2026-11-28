"""CLI script to run the baseline GA on the Algerian agencies asymmetric TSP."""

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

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import Evaluator
from tsp.ga import run_ga
from tsp.instance import load_instance


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run baseline GA for asymmetric TSP.")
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
        "--no-skip-clones",
        action="store_true",
        help="Re-evaluate unchanged clones instead of copying parent cost",
    )
    parser.add_argument(
        "--tag",
        type=str,
        default="",
        help="Optional suffix tag for output filenames (e.g. '2m' -> ga_seed0_2m.json)",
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
    ax.plot(evals, costs, linewidth=1.8, color="#1f77b4")
    ax.set_xlabel("Evaluations")
    ax.set_ylabel(f"Best Tour Cost ({unit_label})")
    ax.set_title(
        f"Baseline GA Convergence (seed={seed}, obj={objective}, "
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

    route_coords = [
        [float(coords[idx, 0]), float(coords[idx, 1])] for idx in perm
    ]
    if route_coords:
        route_coords.append(route_coords[0])

    folium.PolyLine(
        locations=route_coords,
        color="#d62728",
        weight=2.2,
        opacity=0.85,
        tooltip=f"GA Tour (seed={seed}, {best_display:.2f} {unit_label})",
    ).add_to(m)

    for order_idx, agency_idx in enumerate(perm):
        lat = float(coords[agency_idx, 0])
        lon = float(coords[agency_idx, 1])
        is_start = order_idx == 0
        folium.CircleMarker(
            location=[lat, lon],
            radius=6 if is_start else 3.5,
            color="#2ca02c" if is_start else "#1f77b4",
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
        f"GA Tour (seed={seed}, obj={objective}): "
        f"<b>{best_display:.2f} {unit_label}</b> ({len(perm)} agencies)</div>"
    )
    m.get_root().html.add_child(folium.Element(title_html))
    m.save(str(out_path))


def main() -> None:
    t_script_start = time.perf_counter()
    args = parse_args()
    inst = load_instance(source="osrm")
    matrix = inst.dist if args.objective == "dist" else inst.dur
    unit_label = "km" if args.objective == "dist" else "hours"
    scale = 1.0 if args.objective == "dist" else 3600.0

    evaluator = Evaluator(matrix, budget=args.budget)
    res = run_ga(
        evaluator=evaluator,
        rng_seed=args.seed,
        pop_size=args.pop_size,
        tournament_k=args.tournament_k,
        pc=args.pc,
        pm=args.pm,
        mutation=args.mutation,
        elitism=args.elitism,
        skip_clones=not args.no_skip_clones,
    )

    best_display = res.best_cost / scale
    perm_list = [int(x) for x in res.best_perm]
    history_list = [[float(ev), float(c)] for ev, c in res.history]

    suffix = f"_{args.tag}" if args.tag else ""
    run_path = ROOT / "results" / "runs" / f"ga_seed{args.seed}{suffix}.json"
    fig_path = ROOT / "results" / "figures" / f"ga_convergence_seed{args.seed}{suffix}.png"
    map_path = ROOT / "results" / "maps" / f"ga_seed{args.seed}{suffix}.html"

    run_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "seed": args.seed,
        "budget": args.budget,
        "objective": args.objective,
        "unit": "km" if args.objective == "dist" else "s",
        "pop_size": args.pop_size,
        "tournament_k": args.tournament_k,
        "pc": args.pc,
        "pm": args.pm,
        "mutation": args.mutation,
        "elitism": args.elitism,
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
        f"GA Runtime: {res.runtime_s:.3f} s | "
        f"Total Script Runtime: {total_script_s:.3f} s | "
        f"Evals: {evaluator.n_evals:.0f}/{evaluator.budget:.0f}"
    )
    print(f"Saved JSON: {run_path}")
    print(f"Saved figure: {fig_path}")
    print(f"Saved map: {map_path}")


if __name__ == "__main__":
    main()
