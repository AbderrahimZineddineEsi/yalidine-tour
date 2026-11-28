"""Symmetric pilot tuning script for Plain GA and GA + 2-opt using multiprocessing."""

from __future__ import annotations

import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

os.environ.setdefault("MPLCONFIGDIR", "/tmp/matplotlib")

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.evaluate import Evaluator
from tsp.ga import run_ga
from tsp.instance import load_instance
from tsp.memetic import run_ga_2opt

_WORKER_MATRIX: np.ndarray | None = None


def _init_worker() -> None:
    global _WORKER_MATRIX
    _WORKER_MATRIX = load_instance(source="osrm").dist


def _run_task(task: dict[str, Any]) -> dict[str, Any]:
    assert _WORKER_MATRIX is not None
    ev = Evaluator(_WORKER_MATRIX, budget=task["budget"])
    algo = task["algo"]
    seed = task["seed"]
    cfg = task["cfg"]
    if algo == "ga":
        res = run_ga(
            ev,
            rng_seed=seed,
            pop_size=cfg["pop_size"],
            tournament_k=cfg["tournament_k"],
            pc=cfg["pc"],
            pm=cfg["pm"],
            mutation=cfg["mutation"],
            elitism=cfg["elitism"],
            skip_clones=cfg.get("skip_clones", True),
        )
    else:
        res = run_ga_2opt(
            ev,
            rng_seed=seed,
            pop_size=cfg["pop_size"],
            tournament_k=cfg["tournament_k"],
            pc=cfg["pc"],
            pm=cfg["pm"],
            mutation=cfg["mutation"],
            elitism=cfg["elitism"],
            ls_prob=cfg.get("ls_prob", 1.0),
            ls_top_k=cfg.get("ls_top_k", None),
            use_or_opt=cfg.get("use_or_opt", False),
            or_opt_max_len=cfg.get("or_opt_max_len", 3),
            skip_clones=cfg.get("skip_clones", True),
        )
    return {
        "name": task["name"],
        "algo": algo,
        "seed": seed,
        "budget": task["budget"],
        "cost": float(res.best_cost),
        "runtime_s": float(res.runtime_s),
        "n_evals": float(ev.n_evals),
        "cfg": cfg,
    }


def _base_cfg(**overrides: Any) -> dict[str, Any]:
    cfg = {
        "pop_size": 100,
        "tournament_k": 3,
        "pc": 0.9,
        "pm": 0.3,
        "mutation": "inversion",
        "elitism": 2,
        "skip_clones": True,
    }
    cfg.update(overrides)
    return cfg


SHARED_CONFIGS: list[tuple[str, dict[str, Any]]] = [
    ("default", _base_cfg()),
    ("pop30", _base_cfg(pop_size=30)),
    ("pop50", _base_cfg(pop_size=50)),
    ("pop200", _base_cfg(pop_size=200)),
    ("pc0.7", _base_cfg(pc=0.7)),
    ("pc1.0", _base_cfg(pc=1.0)),
    ("pm0.1", _base_cfg(pm=0.1)),
    ("pm0.5", _base_cfg(pm=0.5)),
    ("pm0.8", _base_cfg(pm=0.8)),
    ("mut_swap", _base_cfg(mutation="swap")),
    ("mut_ins", _base_cfg(mutation="insertion")),
    ("k2", _base_cfg(tournament_k=2)),
    ("k5", _base_cfg(tournament_k=5)),
]

MEMETIC_EXTRA_CONFIGS: list[tuple[str, dict[str, Any]]] = [
    ("ls_topk20", _base_cfg(ls_top_k=20)),
    ("ls_prob0.5", _base_cfg(ls_prob=0.5)),
    ("oropt_L1", _base_cfg(use_or_opt=True, or_opt_max_len=1)),
]


def _summarize(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[tuple[str, str, float], list[dict[str, Any]]] = {}
    for r in records:
        grouped.setdefault((r["algo"], r["name"], r["budget"]), []).append(r)

    summary: list[dict[str, Any]] = []
    for (algo, name, budget), grp in grouped.items():
        costs = [g["cost"] for g in grp]
        rts = [g["runtime_s"] for g in grp]
        summary.append(
            {
                "algo": algo,
                "name": name,
                "budget": budget,
                "mean_cost": float(np.mean(costs)),
                "std_cost": float(np.std(costs)),
                "min_cost": float(np.min(costs)),
                "max_cost": float(np.max(costs)),
                "mean_runtime_s": float(np.mean(rts)),
                "cfg": grp[0]["cfg"],
                "seeds": [g["seed"] for g in grp],
            }
        )
    summary.sort(key=lambda s: (s["budget"], s["algo"], s["mean_cost"]))
    return summary


def _save_plot(summary_200k: list[dict[str, Any]], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    ga_rows = [r for r in summary_200k if r["algo"] == "ga" and r["name"] != "no_skip_clones"]
    m_rows = [r for r in summary_200k if r["algo"] == "ga_2opt" and r["name"] != "no_skip_clones"]

    fig, axes = plt.subplots(1, 2, figsize=(13, 5.2), dpi=150)
    for ax, rows, title, color in (
        (axes[0], ga_rows, "Plain GA Tuning (200k evals, 3 seeds)", "#1f77b4"),
        (axes[1], m_rows, "GA + 2-opt Tuning (200k evals, 3 seeds)", "#2ca02c"),
    ):
        names = [r["name"] for r in rows]
        means = [r["mean_cost"] for r in rows]
        stds = [r["std_cost"] for r in rows]
        y_pos = np.arange(len(names))
        ax.barh(y_pos, means, xerr=stds, color=color, alpha=0.85, capsize=3)
        ax.set_yticks(y_pos)
        ax.set_yticklabels(names, fontsize=9)
        ax.invert_yaxis()
        ax.set_xlabel("Mean Tour Length (km)")
        ax.set_title(title)
        ax.grid(True, axis="x", linestyle="--", alpha=0.45)
        min_x = min(means) * 0.985
        max_x = max(means) * 1.015
        ax.set_xlim(min_x, max_x)

    fig.tight_layout()
    fig.savefig(out_path)
    plt.close(fig)


def main() -> None:
    t0 = time.perf_counter()
    seeds = [0, 1, 2]
    workers = min(8, os.cpu_count() or 4)

    tasks_200k: list[dict[str, Any]] = []
    for name, cfg in SHARED_CONFIGS:
        for s in seeds:
            tasks_200k.append({"name": name, "algo": "ga", "seed": s, "budget": 200_000.0, "cfg": cfg})
            tasks_200k.append({"name": name, "algo": "ga_2opt", "seed": s, "budget": 200_000.0, "cfg": cfg})
    for name, cfg in MEMETIC_EXTRA_CONFIGS:
        for s in seeds:
            tasks_200k.append({"name": name, "algo": "ga_2opt", "seed": s, "budget": 200_000.0, "cfg": cfg})

    # Clone-skipping ablation at default settings
    no_skip_cfg = _base_cfg(skip_clones=False)
    for s in seeds:
        tasks_200k.append({"name": "no_skip_clones", "algo": "ga", "seed": s, "budget": 200_000.0, "cfg": no_skip_cfg})
        tasks_200k.append({"name": "no_skip_clones", "algo": "ga_2opt", "seed": s, "budget": 200_000.0, "cfg": no_skip_cfg})

    print(f"Running {len(tasks_200k)} pilot jobs at 200k evals on {workers} workers...")
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker) as pool:
        results_200k = list(pool.map(_run_task, tasks_200k))

    summary_200k = _summarize(results_200k)
    ga_best = min(
        [r for r in summary_200k if r["algo"] == "ga" and r["name"] != "no_skip_clones"],
        key=lambda r: r["mean_cost"],
    )
    m_best = min(
        [r for r in summary_200k if r["algo"] == "ga_2opt" and r["name"] != "no_skip_clones"],
        key=lambda r: r["mean_cost"],
    )

    print("\n--- 200k Pilot Top Results ---")
    print("Plain GA best:", ga_best["name"], f"{ga_best['mean_cost']:.2f} ± {ga_best['std_cost']:.2f} km")
    print("GA+2opt best:", m_best["name"], f"{m_best['mean_cost']:.2f} ± {m_best['std_cost']:.2f} km")

    # Verify top-2 / default vs tuned at 2M evaluations on 3 seeds
    ga_2m_candidates = [("default", _base_cfg())]
    if ga_best["name"] != "default":
        ga_2m_candidates.append((f"tuned_{ga_best['name']}", ga_best["cfg"]))
    # Also test pop50/pm0.5 if not already picked for memetic
    m_2m_candidates = [("default", _base_cfg())]
    if m_best["name"] != "default":
        m_2m_candidates.append((f"tuned_{m_best['name']}", m_best["cfg"]))

    # Pick top 3 distinct configs per method for 2M verification
    ga_top3 = [r for r in summary_200k if r["algo"] == "ga" and r["name"] != "no_skip_clones"][:3]
    m_top3 = [r for r in summary_200k if r["algo"] == "ga_2opt" and r["name"] != "no_skip_clones"][:3]

    seen_ga = {"default"}
    for r in ga_top3:
        if r["name"] not in seen_ga:
            ga_2m_candidates.append((r["name"], r["cfg"]))
            seen_ga.add(r["name"])

    seen_m = {"default"}
    for r in m_top3:
        if r["name"] not in seen_m:
            m_2m_candidates.append((r["name"], r["cfg"]))
            seen_m.add(r["name"])

    tasks_2m: list[dict[str, Any]] = []
    for name, cfg in ga_2m_candidates:
        for s in seeds:
            tasks_2m.append({"name": name, "algo": "ga", "seed": s, "budget": 2_000_000.0, "cfg": cfg})
    for name, cfg in m_2m_candidates:
        for s in seeds:
            tasks_2m.append({"name": name, "algo": "ga_2opt", "seed": s, "budget": 2_000_000.0, "cfg": cfg})

    print(f"\nRunning {len(tasks_2m)} verification jobs at 2M evals on {workers} workers...")
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker) as pool:
        results_2m = list(pool.map(_run_task, tasks_2m))

    summary_2m = _summarize(results_2m)
    print("\n--- 2M Verification ---")
    for r in summary_2m:
        print(f"{r['algo']:8s} | {r['name']:16s} | {r['mean_cost']:9.2f} ± {r['std_cost']:6.2f} km | {r['mean_runtime_s']:5.2f} s")

    out_json = ROOT / "results" / "tuning_summary.json"
    out_json.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "total_wall_s": time.perf_counter() - t0,
        "seeds": seeds,
        "summary_200k": summary_200k,
        "summary_2m": summary_2m,
        "raw_200k": results_200k,
        "raw_2m": results_2m,
    }
    out_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    _save_plot(summary_200k, ROOT / "results" / "figures" / "tuning_comparison.png")
    print(f"\nSaved {out_json} and figure in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
