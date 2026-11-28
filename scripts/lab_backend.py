"""Live-training backend for the dashboard Lab (used by ``serve_ui.py``).

It reuses the real algorithms through ``LearnState`` (the same engine as the learning
site): nothing here is simulated. Every finished run is stored as
``results/runs/live_*.json`` and then behaves like any recorded run (map, puzzle, compare, MP4).
"""

from __future__ import annotations

import sys
import threading
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
for _p in (str(SRC_DIR), str(Path(__file__).resolve().parent)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from serve_learn import LearnState  # noqa: E402
from tsp.lab import knee_index, save_live_run  # noqa: E402

MUTATIONS = ["inversion", "swap", "insertion"]
OBJECTIVES = [
    {"value": "dist", "label": "Distance (km)"},
    {"value": "osrm_dur", "label": "OSRM duration"},
    {"value": "eta_dur", "label": "Calibrated ETA duration"},
]
BUDGETS = [50_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000]

_P_POP = {"key": "pop_size", "label": "Population", "type": "int", "min": 4, "max": 2000, "step": 1,
          "help": "Tours kept alive per generation. Bigger = more diversity, fewer generations for the same budget."}
_P_K = {"key": "tournament_k", "label": "Tournament k", "type": "int", "min": 1, "max": 20, "step": 1, "default": 3,
        "help": "Parents are the best of k random tours. Higher k = stronger selection pressure."}
_P_PC = {"key": "pc", "label": "Crossover pc", "type": "float", "min": 0, "max": 1, "step": 0.05, "default": 0.9,
         "help": "Probability a pair of parents is recombined with OX1 (otherwise the child copies a parent)."}
_P_PM = {"key": "pm", "label": "Mutation pm", "type": "float", "min": 0, "max": 1, "step": 0.05, "default": 0.3,
         "help": "Probability a child is mutated."}
_P_MUT = {"key": "mutation", "label": "Mutation", "type": "select", "options": MUTATIONS, "default": "inversion",
          "help": "inversion reverses a segment, swap exchanges two stops, insertion moves one stop."}
_P_ELITE = {"key": "elitism", "label": "Elites", "type": "int", "min": 0, "max": 50, "step": 1, "default": 2,
            "help": "Best tours copied unchanged to the next generation."}
_P_CLONES = {"key": "skip_clones", "label": "Skip clone evals", "type": "bool", "default": True,
             "help": "Do not pay budget again for children identical to a parent (the 'tuned' behaviour)."}
_P_LSP = {"key": "ls_prob", "label": "2-opt prob.", "type": "float", "min": 0, "max": 1, "step": 0.05, "default": 1.0,
          "help": "Probability that a child is improved by 2-opt local search."}
_P_OROPT = {"key": "use_or_opt", "label": "Add Or-opt", "type": "bool", "default": False,
            "help": "Also try moving blocks of 1-3 stops (Or-opt). Costs budget, usually not worth it here."}
_P_TIME = {"key": "time_limit_s", "label": "Time limit (s)", "type": "int", "min": 1, "max": 60, "step": 1, "default": 10,
           "help": "Wall-clock time for the solver."}


def _with_default(spec: dict[str, Any], default: Any) -> dict[str, Any]:
    out = dict(spec)
    out["default"] = default
    return out


ALGORITHMS: dict[str, dict[str, Any]] = {
    "ga": {
        "label": "Plain GA", "kind": "budget", "objectives": True,
        "about": "Order crossover + mutation + tournament selection. No local search.",
        "params": [_with_default(_P_POP, 100), _P_K, _P_PC, _P_PM, _P_MUT, _P_ELITE, _with_default(_P_CLONES, False)],
    },
    "ga_2opt": {
        "label": "GA + 2-opt (memetic)", "kind": "budget", "objectives": True,
        "about": "The GA, but every child is polished with asymmetric 2-opt (each move check costs 1/n evals).",
        "params": [_with_default(_P_POP, 30), _P_K, _P_PC, _P_PM, _P_MUT, _P_ELITE, _P_CLONES, _P_LSP, _P_OROPT],
    },
    "nsga2": {
        "label": "NSGA-II", "kind": "budget", "objectives": False,
        "about": "Two objectives at once: distance and calibrated ETA duration. Result = Pareto front (knee tour is shown).",
        "params": [_with_default(_P_POP, 100), _P_PC, _P_PM, _P_MUT, _P_CLONES],
    },
    "memetic_nsga2": {
        "label": "Memetic NSGA-II", "kind": "budget", "objectives": False,
        "about": "NSGA-II with weighted 2-opt on children. Much closer to the optimum than plain NSGA-II.",
        "params": [_with_default(_P_POP, 30), _P_PC, _P_PM, _P_MUT, _P_CLONES],
    },
    "ils": {
        "label": "ILS-VND (our REF solver)", "kind": "time", "objectives": True,
        "about": "Iterated local search with 2-opt + Or-opt VND. This is the solver that produced the REF tour.",
        "params": [_with_default(_P_TIME, 10)],
    },
    "ortools": {
        "label": "OR-Tools GLS", "kind": "time", "objectives": True,
        "about": "Google OR-Tools routing solver with Guided Local Search (cannot be stopped before its time limit).",
        "params": [_with_default(_P_TIME, 10)],
    },
    "nn": {
        "label": "Nearest neighbour", "kind": "instant", "objectives": True,
        "about": "Greedy baseline: always drive to the closest unvisited agency; the best of the 201 start agencies.",
        "params": [],
    },
}

# Presets that re-create runs recorded during the project (same seed + params => same result).
PRESETS: list[dict[str, Any]] = [
    {"id": "ga_base_200k", "label": "Plain GA - baseline (Part 1)", "algorithm": "ga", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 100, "skip_clones": False}, "reproduces": "ga_seed0.json"},
    {"id": "ga_tuned_200k", "label": "Plain GA - tuned (clone skipping)", "algorithm": "ga", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 100, "skip_clones": True}, "reproduces": "ga_seed0_tuned.json"},
    {"id": "ga2_base_200k", "label": "GA + 2-opt - pop 100", "algorithm": "ga_2opt", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 100}, "reproduces": "ga_2opt_seed0.json"},
    {"id": "ga2_tuned_200k", "label": "GA + 2-opt - tuned pop 30", "algorithm": "ga_2opt", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 30}, "reproduces": "ga_2opt_seed0_tuned.json"},
    {"id": "ga2_oropt_200k", "label": "GA + 2-opt + Or-opt", "algorithm": "ga_2opt", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 100, "use_or_opt": True}, "reproduces": "ga_2opt_oropt_seed0.json"},
    {"id": "nsga2_200k", "label": "NSGA-II (dist + ETA)", "algorithm": "nsga2", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 100}, "reproduces": "nsga2_seed0.json"},
    {"id": "mnsga2_200k", "label": "Memetic NSGA-II", "algorithm": "memetic_nsga2", "budget": 200_000, "seed": 0,
     "params": {"pop_size": 30}, "reproduces": "memetic_nsga2_seed0.json"},
    {"id": "ils_ref", "label": "ILS-VND reference solver", "algorithm": "ils", "budget": None, "seed": 42,
     "params": {"time_limit_s": 30}, "reproduces": "reference_dist.json"},
]

_KNOWN_ALGOS = set(ALGORITHMS)


def _clean_params(algorithm: str, raw: dict[str, Any]) -> dict[str, Any]:
    """Validate/clamp the user parameters against the algorithm spec."""
    out: dict[str, Any] = {}
    for spec in ALGORITHMS[algorithm]["params"]:
        key = spec["key"]
        val = raw.get(key, spec.get("default"))
        t = spec["type"]
        if t == "int":
            v = int(val)
            out[key] = max(int(spec["min"]), min(int(spec["max"]), v))
        elif t == "float":
            v = float(val)
            out[key] = max(float(spec["min"]), min(float(spec["max"]), v))
        elif t == "bool":
            out[key] = bool(val)
        elif t == "select":
            if val not in spec["options"]:
                raise ValueError(f"{key} must be one of {spec['options']}")
            out[key] = val
    return out


def _thin_history(hist: list[list[float]], limit: int = 600) -> list[list[float]]:
    if len(hist) <= limit:
        return [[round(float(a), 3), round(float(b), 4)] for a, b in hist]
    idx = np.unique(np.linspace(0, len(hist) - 1, limit, dtype=int))
    return [[round(float(hist[i][0]), 3), round(float(hist[i][1]), 4)] for i in idx]


def _fmt_k(n: float) -> str:
    return f"{n / 1_000_000:g}M" if n >= 1_000_000 else f"{n / 1000:g}k"


class LabBackend:
    """Owns the shared ``LearnState`` and turns UI requests into saved live runs."""

    def __init__(self, state: LearnState | None = None) -> None:
        self.state = state or LearnState()

    # -- UI description ----------------------------------------------------
    def spec(self) -> dict[str, Any]:
        return {
            "algorithms": ALGORITHMS,
            "presets": PRESETS,
            "objectives": OBJECTIVES,
            "budgets": BUDGETS,
            "jit_warmup_s": self.state.jit_warmup_s,
        }

    # -- training ------------------------------------------------------------
    def train(self, req: dict[str, Any], job: dict[str, Any] | None, cancel: threading.Event) -> dict[str, Any]:
        algo = str(req.get("algorithm", ""))
        if algo not in _KNOWN_ALGOS:
            raise ValueError(f"Unknown algorithm {algo!r}")
        spec = ALGORITHMS[algo]
        params = _clean_params(algo, req.get("params") or {})
        seed = int(req.get("seed", 0))
        objective = str(req.get("objective", "dist")) if spec["objectives"] else "dist"
        if objective not in {o["value"] for o in OBJECTIVES}:
            raise ValueError(f"Unsupported objective {objective!r}")
        budget = float(req.get("budget") or 200_000)
        budget = max(1_000.0, min(5_000_000.0 if algo in ("ga", "ga_2opt") else 2_000_000.0, budget))

        base_req: dict[str, Any] = {"subset": "all", "objective": objective, "params": params, "seed": seed, "budget": budget}
        if algo in ("ga", "ga_2opt"):
            res = self.state.run_evolutionary(algo, base_req, job=job, cancel_event=cancel, max_budget=5_000_000.0)
            run = self._pack_single(res, algo, objective, params, seed, budget)
            if algo == "ga_2opt" and params.get("use_or_opt"):
                run["family"] = "ga_2opt_oropt"
        elif algo in ("nsga2", "memetic_nsga2"):
            res = self.state.run_multiobjective(algo, base_req, job=job, cancel_event=cancel)
            run = self._pack_multi(res, algo, params, seed, budget)
        elif algo == "ils":
            tl = float(params["time_limit_s"])
            res = self.state.run_ils_live({**base_req, "time_limit_s": tl}, job=job, cancel_event=cancel)
            run = self._pack_timed(res, algo, objective, params, seed)
        elif algo == "ortools":
            res = self._run_ortools(objective, int(params["time_limit_s"]))
            run = self._pack_timed(res, algo, objective, params, seed)
        else:  # nn
            res = self.state.run_nearest_neighbour(subset="all", objective=objective, all_starts=True)
            run = self._pack_timed({**res, "iterations": None, "trace": []}, algo, objective, params, seed)

        if cancel.is_set():
            return {}
        run_file = save_live_run(run)
        return {"run_file": run_file, "cost": run["cost"], "objective": run["objective"], "runtime_s": run["runtime_s"],
                "label": run["label"], "family": run["family"]}

    def _run_ortools(self, objective: str, time_limit_s: int) -> dict[str, Any]:
        from run_ortools import solve_with_ortools  # imported lazily: OR-Tools is heavy

        st = self.state
        mat = st.osrm_inst.dist if objective == "dist" else (st.osrm_inst.dur if objective == "osrm_dur" else st.eta_inst.dur)
        mat = np.ascontiguousarray(mat, dtype=np.float64)
        scale = 10_000 if objective == "dist" else 1_000
        perm, exact, _scaled, hist, runtime = solve_with_ortools(mat, time_limit_s=time_limit_s, scale=scale)
        gperm = [int(x) for x in perm]
        info = st.evaluate_perm(gperm, objective=objective, ids=list(range(len(gperm))))
        return {"best_perm": gperm, "best_cost": exact, "dist_km": info["dist_km"], "runtime_s": runtime,
                "trace": [{"elapsed_s": h[0], "best_cost": h[1]} for h in hist], "iterations": None}

    # -- packing results into the run-file format ----------------------------------
    @staticmethod
    def _obj_fields(objective: str) -> dict[str, Any]:
        if objective == "dist":
            return {"objective": "dist", "unit": "km", "source": "osrm"}
        return {"objective": "dur", "unit": "s", "source": "eta" if objective == "eta_dur" else "osrm"}

    def _pack_single(self, res: dict[str, Any], algo: str, objective: str, params: dict[str, Any], seed: int, budget: float) -> dict[str, Any]:
        label = f"live, pop {params['pop_size']}, {_fmt_k(budget)} evals, seed {seed}"
        if objective != "dist":
            label += f", {objective}"
        return {
            "family": algo, "algorithm": algo, "label": label, "seed": seed, "budget": budget,
            **self._obj_fields(objective), "params": params,
            "pop_size": params["pop_size"], "tournament_k": params["tournament_k"], "pc": params["pc"], "pm": params["pm"],
            "mutation": params["mutation"], "elitism": params["elitism"],
            "n_evals": res["n_evals"], "runtime_s": res["runtime_s"], "cost": res["best_cost"],
            "eta_dur_h": res["eta_dur_s"] / 3600.0, "perm": res["best_perm"],
            "history": _thin_history(res["history"]),
        }

    def _pack_multi(self, res: dict[str, Any], algo: str, params: dict[str, Any], seed: int, budget: float) -> dict[str, Any]:
        front = res["pareto_front"]
        if not front:
            raise RuntimeError("NSGA-II returned an empty front")
        k = knee_index([[f["dist_km"], f["dur_s"]] for f in front])
        knee = front[k]
        return {
            "family": algo, "algorithm": algo, "label": f"live, pop {params['pop_size']}, {_fmt_k(budget)} evals, seed {seed}",
            "seed": seed, "budget": budget, "objective": "dist", "unit": "km", "source": "eta", "params": params,
            "pop_size": params["pop_size"], "pc": params["pc"], "pm": params["pm"], "mutation": params["mutation"],
            "n_evals": res["n_evals"], "runtime_s": res["runtime_s"], "cost": knee["dist_km"], "knee_dur_s": knee["dur_s"],
            "eta_dur_h": knee["dur_h"], "perm": knee["perm"], "front_size": res["front_size"], "hv_norm": res["hv_norm"],
            "spread": res["spread"],
            "min_dist_km": min(f["dist_km"] for f in front), "max_dist_km": max(f["dist_km"] for f in front),
            "min_dur_h": min(f["dur_h"] for f in front), "max_dur_h": max(f["dur_h"] for f in front),
            "pareto_front": front,
            "history": _thin_history([[h[0], h[1]] for h in res["history"]]),
        }

    def _pack_timed(self, res: dict[str, Any], algo: str, objective: str, params: dict[str, Any], seed: int) -> dict[str, Any]:
        if algo == "nn":
            label = "live, best of 201 starts"
        else:
            label = f"live, {params['time_limit_s']} s" + (f", {objective}" if objective != "dist" else "")
        trace = res.get("trace") or []
        history = [[t["elapsed_s"], t["best_cost"]] for t in trace]
        return {
            "family": algo, "algorithm": algo, "label": label, "seed": seed, **self._obj_fields(objective),
            "params": params, "time_limit_s": params.get("time_limit_s"), "runtime_s": res["runtime_s"],
            "cost": res["best_cost"], "iterations": res.get("iterations"), "perm": res["best_perm"],
            "history": _thin_history(history) if history else [], "history_x": "seconds",
        }

    # -- lower bound ----------------------------------------------------------
    def lower_bound(self, req: dict[str, Any], job: dict[str, Any] | None, cancel: threading.Event) -> dict[str, Any]:
        objective = "dist" if str(req.get("objective", "dist")) == "dist" else "eta_dur"
        res = self.state.run_dfj_or_assignment(
            "dfj_lb", {"subset": "all", "objective": objective, "max_iters": 35}, job=job, cancel_event=cancel
        )
        iters = [{"iter": it["iter"], "obj": it["obj"], "total_cuts": it["total_cuts"]} for it in res["iters"]]
        value = res["lower_bound"] if objective == "dist" else res["lower_bound"] / 3600.0
        return {"objective": objective, "lower_bound": value, "unit": "km" if objective == "dist" else "h",
                "iterations": res["iterations"], "n_cuts": res["n_cuts"], "runtime_s": res["runtime_s"], "iters": iters}

    def submit(self, kind: str, req: dict[str, Any]) -> str:
        fn = self.train if kind == "train" else self.lower_bound
        return self.state.submit_job(lambda job, ev: fn(req, job, ev))
