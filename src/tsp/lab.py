"""Model catalog, reference bounds and live-run storage for the dashboard "Lab".

Nothing here trains anything: it only describes the runs that already exist
(``results/runs``, ``results/experiments``), exposes the lower bound (LB) and the
best-known reference (REF), and stores runs trained live from the UI.
"""

from __future__ import annotations

import json
import re
import statistics
import time
from pathlib import Path
from typing import Any

from tsp.web_data import DEFAULT_EXPERIMENTS_DIR, DEFAULT_RUNS_DIR

RESULTS_DIR = DEFAULT_RUNS_DIR.parent

# family key -> (group in the picker, display name)
FAMILIES: dict[str, tuple[str, str]] = {
    "ga": ("Evolutionary", "Plain GA"),
    "ga_2opt": ("Evolutionary", "GA + 2-opt"),
    "ga_2opt_oropt": ("Evolutionary", "GA + 2-opt + Or-opt"),
    "nsga2": ("Multi-objective", "NSGA-II"),
    "memetic_nsga2": ("Multi-objective", "Memetic NSGA-II"),
    "ils": ("Reference solvers", "ILS-VND (our REF)"),
    "lkh3": ("Reference solvers", "LKH-3"),
    "ortools": ("Reference solvers", "OR-Tools GLS"),
    "nn": ("Heuristics", "Nearest neighbour"),
}

# Friendly labels for the runs produced during the project (filename -> (family, detail)).
RECORDED: dict[str, tuple[str, str]] = {
    "ga_seed0.json": ("ga", "baseline, 200k evals"),
    "ga_seed0_tuned.json": ("ga", "tuned (skip clones), 200k evals"),
    "ga_seed0_2m.json": ("ga", "baseline, 2M evals"),
    "ga_seed0_tuned_2m.json": ("ga", "tuned (skip clones), 2M evals"),
    "ga_2opt_seed0.json": ("ga_2opt", "pop 100, 200k evals"),
    "ga_2opt_seed0_2m.json": ("ga_2opt", "pop 100, 2M evals"),
    "ga_2opt_seed0_5m.json": ("ga_2opt", "pop 100, 5M evals"),
    "ga_2opt_seed0_tuned.json": ("ga_2opt", "tuned pop 30, 200k evals"),
    "ga_2opt_seed0_tuned_2m.json": ("ga_2opt", "tuned pop 30, 2M evals"),
    "ga_2opt_best30_2m.json": ("ga_2opt", "best of the 30 seeds, 2M evals"),
    "ga_2opt_oropt_seed0.json": ("ga_2opt_oropt", "pop 100, 200k evals"),
    "ga_2opt_oropt_seed0_2m.json": ("ga_2opt_oropt", "pop 100, 2M evals"),
    "nsga2_seed0.json": ("nsga2", "pop 100, 200k evals"),
    "nsga2_seed0_2m.json": ("nsga2", "pop 100, 2M evals"),
    "memetic_nsga2_seed0.json": ("memetic_nsga2", "pop 30, 200k evals"),
    "memetic_nsga2_seed0_2m.json": ("memetic_nsga2", "pop 30, 2M evals"),
    "reference_dist.json": ("ils", "30 s, minimise distance"),
    "reference_eta_dur.json": ("ils", "30 s, minimise ETA duration"),
    "lkh3_dist.json": ("lkh3", "10 runs, minimise distance"),
    "lkh3_eta_dur.json": ("lkh3", "10 runs, minimise ETA duration"),
    "ortools_dist.json": ("ortools", "30 s, minimise distance"),
    "ortools_dist_10m.json": ("ortools", "10 min, minimise distance"),
    "ortools_eta_dur.json": ("ortools", "30 s, minimise ETA duration"),
}

_EXP_CFG_RE = re.compile(r"^(?P<family>[a-z0-9_]+?)_(?P<budget>\d+[km])$")
_BUDGET_LABEL = {"200k": "200k evals", "2m": "2M evals"}
_FAMILY_OF_EXP = {"ga": "ga", "ga_2opt": "ga_2opt", "nsga2": "nsga2", "memetic_nsga2": "memetic_nsga2"}


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return data if isinstance(data, dict) else None


def load_reference(results_dir: Path | None = None) -> dict[str, Any]:
    """Lower bounds (LB) and best-known references (REF) from the recorded reference runs."""
    rdir = (Path(results_dir) if results_dir is not None else RESULTS_DIR) / "runs"
    dist = _read_json(rdir / "reference_dist.json") or {}
    dur = _read_json(rdir / "reference_eta_dur.json") or {}
    return {
        "dist": {
            "unit": "km",
            "lb": dist.get("dfj_lp_lb_km"),
            "ref": dist.get("cost"),
            "gap_ref_to_lb_pct": dist.get("gap_to_lb_pct"),
            "lb_runtime_s": dist.get("dfj_lp_runtime_s"),
        },
        "dur": {
            "unit": "h",
            "lb": dur.get("dfj_lp_lb_h"),
            "ref": (dur["cost"] / 3600.0) if isinstance(dur.get("cost"), (int, float)) else None,
            "gap_ref_to_lb_pct": dur.get("gap_to_lb_pct"),
            "lb_runtime_s": dur.get("dfj_lp_runtime_s"),
        },
    }


def _gaps(cost: float | None, objective: str, ref: dict[str, Any]) -> tuple[float | None, float | None]:
    """Percentage gap of ``cost`` to REF and to LB for the matching objective."""
    if not isinstance(cost, (int, float)):
        return None, None
    if objective == "dur":
        block, value = ref["dur"], cost / 3600.0
    else:
        block, value = ref["dist"], float(cost)
    gap_ref = (value / block["ref"] - 1.0) * 100.0 if block.get("ref") else None
    gap_lb = (value / block["lb"] - 1.0) * 100.0 if block.get("lb") else None
    return (round(gap_ref, 4) if gap_ref is not None else None), (round(gap_lb, 4) if gap_lb is not None else None)


def _fmt_budget(n: float | None) -> str | None:
    if not isinstance(n, (int, float)):
        return None
    if n >= 1_000_000:
        return f"{n / 1_000_000:g}M"
    if n >= 1_000:
        return f"{n / 1_000:g}k"
    return f"{n:g}"


def _entry(
    filename: str,
    payload: dict[str, Any],
    family: str,
    detail: str,
    ref: dict[str, Any],
    group: str | None = None,
    live: bool = False,
) -> dict[str, Any]:
    objective = payload.get("objective", "dist")
    objective = "dur" if objective in ("dur", "osrm_dur", "eta_dur") else "dist"
    cost = payload.get("cost")
    gap_ref, gap_lb = _gaps(cost, objective, ref)
    fam_group, fam_name = FAMILIES.get(family, ("Other", family))
    return {
        "filename": filename,
        "family": family,
        "group": group or fam_group,
        "label": f"{fam_name} - {detail}",
        "family_name": fam_name,
        "detail": detail,
        "objective": objective,
        "unit": "s" if objective == "dur" else "km",
        "cost": cost,
        "seed": payload.get("seed"),
        "budget": payload.get("budget"),
        "n_evals": payload.get("n_evals"),
        "runtime_s": payload.get("runtime_s"),
        "time_limit_s": payload.get("time_limit_s"),
        "gap_ref_pct": gap_ref,
        "gap_lb_pct": gap_lb,
        "pop_size": payload.get("pop_size"),
        "live": live,
        "created": payload.get("created"),
        "params": payload.get("params"),
    }


_EXP_CACHE: dict[str, list[dict[str, Any]]] = {}


def _experiment_entries(ref: dict[str, Any], experiments_dir: Path) -> list[dict[str, Any]]:
    """Best / median / worst seed of each 30-seed configuration (cached: the files never change)."""
    key = f"{experiments_dir}|{ref['dist'].get('lb')}|{ref['dist'].get('ref')}"
    if key not in _EXP_CACHE:
        _EXP_CACHE[key] = _scan_experiments(ref, experiments_dir)
    return [dict(e) for e in _EXP_CACHE[key]]


def _scan_experiments(ref: dict[str, Any], experiments_dir: Path) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not experiments_dir.exists():
        return out
    for cfg_dir in sorted(p for p in experiments_dir.iterdir() if p.is_dir()):
        m = _EXP_CFG_RE.match(cfg_dir.name)
        family = _FAMILY_OF_EXP.get(m.group("family")) if m else None
        if not m or not family:
            continue
        runs: list[tuple[float, str, dict[str, Any]]] = []
        for f in sorted(cfg_dir.glob("seed_*.json")):
            payload = _read_json(f)
            if payload and isinstance(payload.get("cost"), (int, float)):
                runs.append((float(payload["cost"]), f.name, payload))
        if not runs:
            continue
        runs.sort(key=lambda r: r[0])
        picks = [("best", runs[0]), ("median", runs[len(runs) // 2]), ("worst", runs[-1])]
        budget = _BUDGET_LABEL.get(m.group("budget"), m.group("budget"))
        for role, (_, fname, payload) in picks:
            seed = payload.get("seed")
            detail = f"30-run study, {budget}, {role} seed ({seed})"
            e = _entry(f"exp/{cfg_dir.name}/{fname}", payload, family, detail, ref, group="30-run experiments")
            e["role"] = role
            e["n_runs"] = len(runs)
            e["median_cost"] = statistics.median(r[0] for r in runs)
            out.append(e)
    return out


def build_catalog(
    results_dir: Path | None = None,
    runs_dir: Path | None = None,
    experiments_dir: Path | None = None,
) -> dict[str, Any]:
    """Everything the dashboard's model picker needs: runs, groups and LB/REF."""
    base = Path(results_dir) if results_dir is not None else RESULTS_DIR
    rdir = Path(runs_dir) if runs_dir is not None else base / "runs"
    edir = Path(experiments_dir) if experiments_dir is not None else (
        base / "experiments" if results_dir is not None else DEFAULT_EXPERIMENTS_DIR
    )
    ref = load_reference(base)

    runs: list[dict[str, Any]] = []
    if rdir.exists():
        for path in sorted(rdir.glob("*.json")):
            payload = _read_json(path)
            if not payload or "perm" not in payload:
                continue
            if path.name in RECORDED:
                family, detail = RECORDED[path.name]
                runs.append(_entry(path.name, payload, family, detail, ref))
            elif path.name.startswith("live_"):
                family = str(payload.get("family") or payload.get("algorithm") or "ga")
                detail = str(payload.get("label") or path.stem)
                runs.append(_entry(path.name, payload, family, detail, ref, group="Live (trained here)", live=True))
            else:
                runs.append(_entry(path.name, payload, "other", path.stem, ref, group="Other"))
    runs.extend(_experiment_entries(ref, edir))

    group_order = ["Live (trained here)", "Evolutionary", "Multi-objective", "Reference solvers", "30-run experiments", "Other"]
    runs.sort(key=lambda r: (group_order.index(r["group"]) if r["group"] in group_order else 99,
                             list(FAMILIES).index(r["family"]) if r["family"] in FAMILIES else 99,
                             r["label"]))
    live_first = [r for r in runs if r["live"]]
    live_first.sort(key=lambda r: r.get("created") or "", reverse=True)
    others = [r for r in runs if not r["live"]]
    return {
        "reference": ref,
        "runs": live_first + others,
        "groups": group_order,
        "families": {k: {"group": g, "name": n} for k, (g, n) in FAMILIES.items()},
    }


def save_live_run(payload: dict[str, Any], runs_dir: Path | None = None) -> str:
    """Store a live-trained run as ``results/runs/live_*.json`` (git-ignored) and return its filename."""
    rdir = Path(runs_dir) if runs_dir is not None else DEFAULT_RUNS_DIR
    rdir.mkdir(parents=True, exist_ok=True)
    family = re.sub(r"[^a-z0-9_]", "", str(payload.get("family", "run")).lower()) or "run"
    seed = payload.get("seed")
    budget = _fmt_budget(payload.get("budget"))
    stamp = time.strftime("%H%M%S")
    base = f"live_{family}" + (f"_s{int(seed)}" if isinstance(seed, (int, float)) else "") + (f"_{budget}" if budget else "")
    name = f"{base}_{stamp}.json"
    k = 1
    while (rdir / name).exists():
        k += 1
        name = f"{base}_{stamp}_{k}.json"
    out = dict(payload)
    out["created"] = time.strftime("%Y-%m-%d %H:%M:%S")
    out["live"] = True
    (rdir / name).write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    return name


def knee_index(objs: Any) -> int:
    """Pick the compromise solution of a bi-objective front (closest to the normalised ideal)."""
    import numpy as np

    arr = np.asarray(objs, dtype=np.float64)
    if arr.shape[0] <= 1:
        return 0
    mins = arr.min(axis=0)
    spans = np.maximum(arr.max(axis=0) - mins, 1e-9)
    return int(np.argmin(np.linalg.norm((arr - mins) / spans, axis=1)))
