"""Local teaching-site server for the 'Learn this project' interactive guide."""

from __future__ import annotations

import argparse
import csv
import json
import mimetypes
import socket
import sys
import threading
import time
import uuid
import webbrowser
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlparse

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.eta import (  # noqa: E402
    MODEL_NAMES,
    build_model,
    compute_duration_metrics,
    compute_gbm_permutation_importance,
    load_agencies_and_snap,
    load_google_pairs,
    pair_features,
    predict_durations,
    stratum_of,
)
from tsp.evaluate import BiEvaluator, Evaluator, evaluate_batch_numba, tour_cost  # noqa: E402
from tsp.ga import run_ga  # noqa: E402
from tsp.instance import DEFAULT_DATA_DIR, Instance, load_instance  # noqa: E402
from tsp.local_search import build_prefix_costs, two_opt_delta, two_opt_first_improvement  # noqa: E402
from tsp.memetic import run_ga_2opt  # noqa: E402
from tsp.nsga2 import (  # noqa: E402
    non_dominated_indices,
    normalized_hypervolume_2d,
    run_memetic_nsga2,
    run_nsga2,
    spread_2d,
)
from tsp.reference import _nearest_neighbour_tour, compute_dfj_lower_bound, solve_atsp_ils  # noqa: E402
from tsp.web_data import extract_brand, load_wilayas  # noqa: E402

LEARN_DIR = ROOT / "learn"
RESULTS_DIR = ROOT / "results"
LIVE_DIR = RESULTS_DIR / "learn_live"

DEMO8_IDS = [16, 173, 129, 115, 161, 31, 0, 40]  # Spread across North, Highlands, Sahara (auto-resolved if needed)

RECORDED_WHITELIST: dict[str, Path] = {
    "source_comparison": RESULTS_DIR / "source_comparison.json",
    "reference_comparison": RESULTS_DIR / "reference_comparison.json",
    "analysis_30runs": RESULTS_DIR / "analysis_30runs.json",
    "eta_model_metrics": RESULTS_DIR / "eta_model_metrics.json",
    "tuning_summary": RESULTS_DIR / "tuning_summary.json",
}


def _load_full_agencies(data_dir: Path = DEFAULT_DATA_DIR) -> list[dict[str, Any]]:
    agencies_path = data_dir / "agencies.csv"
    with agencies_path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: int(r["id"]))
    out: list[dict[str, Any]] = []
    for r in rows:
        name = r["name"].strip()
        lat = float(r["lat"])
        lon = float(r["lon"])
        out.append(
            {
                "id": int(r["id"]),
                "name": name,
                "brand": extract_brand(name),
                "wilaya_code": int(r["wilaya_code"]),
                "wilaya_name": r["wilaya_name"].strip(),
                "commune": r["commune"].strip(),
                "address": r["address"].strip(),
                "lat": lat,
                "lon": lon,
                "stratum": stratum_of(lat),
                "source": r.get("source", "yalidine_site").strip(),
            }
        )
    return out


def _pick_demo8_ids(agencies: list[dict[str, Any]]) -> list[int]:
    """Pick 8 geographically spread agencies (1 per iconic wilaya) deterministically."""
    preferred_wilayas = [16, 31, 25, 23, 30, 8, 1, 11]  # Alger, Oran, Constantine, Annaba, Ouargla, Béchar, Adrar, Tamanrasset
    picked: list[int] = []
    for wc in preferred_wilayas:
        match = next((ag["id"] for ag in agencies if ag["wilaya_code"] == wc), None)
        if match is not None and match not in picked:
            picked.append(match)
    for ag in agencies:
        if len(picked) >= 8:
            break
        if ag["id"] not in picked:
            picked.append(ag["id"])
    return picked


def _matrix_stats(dist: np.ndarray, osrm_dur: np.ndarray, eta_dur: np.ndarray, ids: list[int]) -> dict[str, Any]:
    """Compute asymmetry summary, histogram bins, and distance-duration correlations."""
    n = dist.shape[0]
    if n < 2:
        return {
            "n": n,
            "n_pairs": 0,
            "asymmetry_dist_pct": 0.0,
            "asymmetry_osrm_pct": 0.0,
            "asymmetry_eta_pct": 0.0,
            "corr_dist_osrm": 1.0,
            "corr_dist_eta": 1.0,
            "asym_hist": [],
            "top_asym_pairs": [],
        }

    off = ~np.eye(n, dtype=bool)
    d_off = dist[off]
    o_off = osrm_dur[off]
    e_off = eta_dur[off]

    def _safe_asym(mat: np.ndarray) -> np.ndarray:
        vals = mat[off]
        rev = mat.T[off]
        denom = np.maximum(vals, 1e-9)
        return np.abs(vals - rev) / denom * 100.0

    asym_d = _safe_asym(dist)
    asym_o = _safe_asym(osrm_dur)
    asym_e = _safe_asym(eta_dur)

    corr_o = float(np.corrcoef(d_off, o_off)[0, 1]) if n >= 3 else 1.0
    corr_e = float(np.corrcoef(d_off, e_off)[0, 1]) if n >= 3 else 1.0

    # Histogram of pairwise asymmetry (%) over [0..10%, >10%] in 1% bins
    bins = [0.0, 0.5, 1.0, 2.0, 3.0, 5.0, 8.0, 12.0, 20.0, 1000.0]
    bin_labels = ["0–0.5%", "0.5–1%", "1–2%", "2–3%", "3–5%", "5–8%", "8–12%", "12–20%", ">20%"]
    c_osrm, _ = np.histogram(asym_o, bins=bins)
    c_eta, _ = np.histogram(asym_e, bins=bins)
    c_dist, _ = np.histogram(asym_d, bins=bins)
    total_pairs = int(off.sum())
    hist = [
        {
            "label": bin_labels[k],
            "dist_count": int(c_dist[k]),
            "osrm_count": int(c_osrm[k]),
            "eta_count": int(c_eta[k]),
            "osrm_pct": round(float(c_osrm[k]) / total_pairs * 100.0, 2),
            "eta_pct": round(float(c_eta[k]) / total_pairs * 100.0, 2),
        }
        for k in range(len(bin_labels))
    ]

    # Top asymmetric pairs by OSRM duration difference ratio
    ii, jj = np.where(off)
    o_asym_arr = np.abs(osrm_dur[ii, jj] - osrm_dur[jj, ii]) / np.maximum(osrm_dur[ii, jj], 1e-9) * 100.0
    top_k = min(8, len(o_asym_arr))
    top_idx = np.argsort(-o_asym_arr)[:top_k]
    top_pairs = []
    seen_undir: set[tuple[int, int]] = set()
    for idx in top_idx:
        a = int(ii[idx])
        b = int(jj[idx])
        key = (min(a, b), max(a, b))
        if key in seen_undir:
            continue
        seen_undir.add(key)
        top_pairs.append(
            {
                "from_id": ids[a],
                "to_id": ids[b],
                "dist_ab_km": round(float(dist[a, b]), 3),
                "dist_ba_km": round(float(dist[b, a]), 3),
                "osrm_ab_min": round(float(osrm_dur[a, b] / 60.0), 2),
                "osrm_ba_min": round(float(osrm_dur[b, a] / 60.0), 2),
                "eta_ab_min": round(float(eta_dur[a, b] / 60.0), 2),
                "eta_ba_min": round(float(eta_dur[b, a] / 60.0), 2),
                "osrm_asym_pct": round(float(o_asym_arr[idx]), 2),
            }
        )

    return {
        "n": int(n),
        "n_pairs": total_pairs,
        "asymmetry_dist_pct": round(float(np.mean(asym_d)), 4),
        "asymmetry_osrm_pct": round(float(np.mean(asym_o)), 4),
        "asymmetry_eta_pct": round(float(np.mean(asym_e)), 4),
        "corr_dist_osrm": round(corr_o, 6),
        "corr_dist_eta": round(corr_e, 6),
        "asym_hist": hist,
        "top_asym_pairs": top_pairs,
    }


class LearnState:
    """Thread-safe shared project state and background job manager for serve_learn.py."""

    def __init__(self, data_dir: Path = DEFAULT_DATA_DIR) -> None:
        self.data_dir = data_dir
        self.osrm_inst: Instance = load_instance(source="osrm", data_dir=data_dir)
        eta_path = data_dir / "eta_duration_s.npy"
        self.eta_inst: Instance = (
            load_instance(source="eta", data_dir=data_dir) if eta_path.exists() else self.osrm_inst
        )
        self.agencies: list[dict[str, Any]] = _load_full_agencies(data_dir)
        self.wilayas: list[dict[str, Any]] = load_wilayas(data_dir)
        self.demo8_ids: list[int] = _pick_demo8_ids(self.agencies)

        # Warm up Numba JIT so live runs don't suffer cold-JIT lag
        t0 = time.perf_counter()
        dummy_perm = np.arange(5, dtype=np.int64)
        dummy_mat = np.ones((5, 5), dtype=np.float64)
        np.fill_diagonal(dummy_mat, 0.0)
        _ = tour_cost(dummy_perm, dummy_mat)
        _ = evaluate_batch_numba(np.array([dummy_perm], dtype=np.int64), dummy_mat)
        _ = _nearest_neighbour_tour(dummy_mat, 0)
        fwd, bwd = build_prefix_costs(dummy_perm, dummy_mat)
        _ = two_opt_delta(dummy_perm, dummy_mat, fwd, bwd, 1, 3)
        _ = two_opt_first_improvement(dummy_perm, dummy_mat, 20)
        _ = run_ga(Evaluator(dummy_mat, 30), rng_seed=0, pop_size=6, elitism=1)
        _ = run_ga_2opt(Evaluator(dummy_mat, 30), rng_seed=0, pop_size=6, elitism=1)
        _ = run_nsga2(BiEvaluator(dummy_mat, dummy_mat, 30), rng_seed=0, pop_size=6)
        _ = run_memetic_nsga2(BiEvaluator(dummy_mat, dummy_mat, 30), rng_seed=0, pop_size=6, n_weights=3)
        self.jit_warmup_s: float = round(time.perf_counter() - t0, 4)
        self.jit_warmed: bool = True

        # Lazy cache for aggregated 30-run Pareto front & compromise tours
        self._agg_pareto_cache: dict[str, Any] | None = None
        self._experiments_cache: dict[str, Any] | None = None

        # Precompute full 201x201 stats once
        self.full_stats = _matrix_stats(
            self.osrm_inst.dist,
            self.osrm_inst.dur,
            self.eta_inst.dur,
            [ag["id"] for ag in self.agencies],
        )

        # Lazy-loaded Google sample & snap data for Ch 2 & Ch 3
        self._eta_cache: dict[str, Any] | None = None

        # Job manager (one heavy job at a time)
        self._lock = threading.Lock()
        self.jobs: dict[str, dict[str, Any]] = {}
        self.active_job_id: str | None = None

    def resolve_subset(self, subset: str | None) -> tuple[str, list[int]]:
        """Resolve a subset query string into a normalized label and sorted/ordered global IDs."""
        n = len(self.agencies)
        if not subset or subset == "all":
            return "all", list(range(n))

        if subset == "demo8":
            return "demo8", list(self.demo8_ids)

        if subset.startswith("wilaya:"):
            code_str = subset.split(":", 1)[1].strip()
            try:
                code = int(code_str)
            except ValueError as exc:
                raise ValueError(f"Invalid wilaya code: {code_str!r}") from exc
            ids = [ag["id"] for ag in self.agencies if ag["wilaya_code"] == code]
            if not ids:
                raise ValueError(f"No agencies found for wilaya {code}")
            return f"wilaya:{code}", ids

        if subset.startswith("nearest:"):
            parts = subset.split(":")
            if len(parts) != 3:
                raise ValueError("nearest subset must be formatted as nearest:<agency_id>:<k>")
            center = int(parts[1])
            k = int(parts[2])
            if not (0 <= center < n):
                raise ValueError(f"Invalid center agency id {center}")
            if not (2 <= k <= n):
                raise ValueError(f"k must be between 2 and {n}")
            row = self.osrm_inst.dist[center]
            order = np.argsort(row, kind="mergesort")
            ids = [int(center)] + [int(x) for x in order if int(x) != center][: k - 1]
            return f"nearest:{center}:{k}", ids

        if subset.startswith("ids:"):
            raw_ids = subset.split(":", 1)[1]
            ids = []
            seen = set()
            for tok in raw_ids.split(","):
                tok = tok.strip()
                if not tok:
                    continue
                val = int(tok)
                if not (0 <= val < n):
                    raise ValueError(f"Agency id out of range: {val}")
                if val not in seen:
                    seen.add(val)
                    ids.append(val)
            if len(ids) < 2:
                raise ValueError("Subset must contain at least 2 distinct agencies")
            return f"ids:{','.join(str(x) for x in ids)}", ids

        raise ValueError(f"Unknown subset specifier: {subset!r}")

    def get_instance_payload(self, subset: str | None = None, include_matrices: bool = True) -> dict[str, Any]:
        norm_subset, ids = self.resolve_subset(subset)
        sub_agencies = [self.agencies[i] for i in ids]
        idx_arr = np.asarray(ids, dtype=np.int64)
        dist_sub = self.osrm_inst.dist[np.ix_(idx_arr, idx_arr)]
        osrm_sub = self.osrm_inst.dur[np.ix_(idx_arr, idx_arr)]
        eta_sub = self.eta_inst.dur[np.ix_(idx_arr, idx_arr)]

        stats = (
            self.full_stats
            if norm_subset == "all"
            else _matrix_stats(dist_sub, osrm_sub, eta_sub, ids)
        )

        payload: dict[str, Any] = {
            "subset": norm_subset,
            "ids": ids,
            "n": len(ids),
            "agencies": sub_agencies,
            "wilayas": self.wilayas,
            "stats": stats,
            "demo8_ids": self.demo8_ids,
        }
        if include_matrices:
            payload["dist"] = np.round(dist_sub, 4).tolist()
            payload["osrm_dur"] = np.round(osrm_sub, 2).tolist()
            payload["eta_dur"] = np.round(eta_sub, 2).tolist()
        return payload

    def evaluate_perm(
        self,
        perm: list[int],
        objective: str = "dist",
        ids: list[int] | None = None,
    ) -> dict[str, Any]:
        if objective not in ("dist", "osrm_dur", "eta_dur"):
            raise ValueError(f"Unsupported objective: {objective!r}")
        perm_ints = [int(x) for x in perm]
        expected = sorted(ids) if ids is not None else list(range(self.osrm_inst.n))
        if len(perm_ints) != len(expected) or sorted(perm_ints) != expected:
            raise ValueError(
                f"perm must be a permutation of the {len(expected)} expected agency IDs"
            )
        arr = np.asarray(perm_ints, dtype=np.int64)
        d_km = float(tour_cost(arr, self.osrm_inst.dist))
        o_s = float(tour_cost(arr, self.osrm_inst.dur))
        e_s = float(tour_cost(arr, self.eta_inst.dur))

        cost_map = {
            "dist": (d_km, "km"),
            "osrm_dur": (o_s, "s"),
            "eta_dur": (e_s, "s"),
        }
        primary_cost, unit = cost_map[objective]

        n = len(perm_ints)
        legs = []
        for k in range(n):
            u = perm_ints[k]
            v = perm_ints[(k + 1) % n]
            legs.append(
                {
                    "step": k,
                    "from_id": u,
                    "to_id": v,
                    "dist_km": round(float(self.osrm_inst.dist[u, v]), 4),
                    "osrm_dur_s": round(float(self.osrm_inst.dur[u, v]), 2),
                    "eta_dur_s": round(float(self.eta_inst.dur[u, v]), 2),
                }
            )

        return {
            "valid": True,
            "n": n,
            "objective": objective,
            "cost": round(primary_cost, 4),
            "unit": unit,
            "dist_km": round(d_km, 4),
            "osrm_dur_s": round(o_s, 2),
            "eta_dur_s": round(e_s, 2),
            "legs": legs,
            "source": "src/tsp/evaluate.py::tour_cost",
        }

    def run_nearest_neighbour(
        self,
        subset: str | None = None,
        objective: str = "dist",
        start_id: int | None = None,
        all_starts: bool = False,
    ) -> dict[str, Any]:
        if objective not in ("dist", "osrm_dur", "eta_dur"):
            raise ValueError(f"Unsupported objective: {objective!r}")
        norm_subset, ids = self.resolve_subset(subset)
        idx_arr = np.asarray(ids, dtype=np.int64)
        mat_full = (
            self.osrm_inst.dist
            if objective == "dist"
            else (self.osrm_inst.dur if objective == "osrm_dur" else self.eta_inst.dur)
        )
        mat_sub = np.ascontiguousarray(mat_full[np.ix_(idx_arr, idx_arr)], dtype=np.float64)
        n = len(ids)

        t0 = time.perf_counter()

        def _local_to_global(local_perm: np.ndarray) -> list[int]:
            return [ids[int(x)] for x in local_perm]

        starts_summary = []
        best_local_perm = None
        best_cost = float("inf")
        best_start_global = ids[0]

        if all_starts or start_id is None:
            for local_s in range(n):
                lp = _nearest_neighbour_tour(mat_sub, local_s)
                c = float(tour_cost(lp, mat_sub))
                g_start = ids[local_s]
                starts_summary.append({"start_id": g_start, "cost": round(c, 4)})
                if c < best_cost:
                    best_cost = c
                    best_local_perm = lp
                    best_start_global = g_start

        if start_id is not None:
            if start_id not in ids:
                raise ValueError(f"start_id {start_id} is not in subset {norm_subset}")
            local_s = ids.index(start_id)
            chosen_local_perm = _nearest_neighbour_tour(mat_sub, local_s)
            chosen_cost = float(tour_cost(chosen_local_perm, mat_sub))
            chosen_start = start_id
        else:
            assert best_local_perm is not None
            chosen_local_perm = best_local_perm
            chosen_cost = best_cost
            chosen_start = best_start_global

        runtime_s = time.perf_counter() - t0
        chosen_global_perm = _local_to_global(chosen_local_perm)
        eval_info = self.evaluate_perm(chosen_global_perm, objective=objective, ids=ids)

        # Build step-by-step trace for the chosen start
        steps = []
        cum = 0.0
        for k in range(n):
            u = chosen_global_perm[k]
            v = chosen_global_perm[(k + 1) % n]
            leg_cost = float(mat_full[u, v])
            cum += leg_cost
            steps.append(
                {
                    "step": k,
                    "from_id": u,
                    "to_id": v,
                    "is_return": k == n - 1,
                    "leg_cost": round(leg_cost, 4),
                    "cum_cost": round(cum, 4),
                }
            )

        return {
            "algorithm": "nn",
            "subset": norm_subset,
            "n": n,
            "objective": objective,
            "unit": "km" if objective == "dist" else "s",
            "start_id": chosen_start,
            "best_start_id": best_start_global,
            "best_perm": chosen_global_perm,
            "best_cost": round(chosen_cost, 4),
            "dist_km": eval_info["dist_km"],
            "osrm_dur_s": eval_info["osrm_dur_s"],
            "eta_dur_s": eval_info["eta_dur_s"],
            "steps": steps,
            "all_starts": starts_summary if all_starts else None,
            "best_all_starts": (
                {"start_id": best_start_global, "cost": round(best_cost, 4)}
                if all_starts or start_id is None
                else None
            ),
            "runtime_s": round(runtime_s, 5),
            "method": "src/tsp/reference.py::_nearest_neighbour_tour",
        }

    def run_evolutionary(
        self,
        algorithm: str,
        req: dict[str, Any],
        job: dict[str, Any] | None = None,
        cancel_event: threading.Event | None = None,
        max_budget: float = 2_000_000.0,
    ) -> dict[str, Any]:
        """Run ``run_ga`` or ``run_ga_2opt`` with optional diversity/progress tracking."""
        objective = str(req.get("objective", "dist"))
        if objective not in ("dist", "osrm_dur", "eta_dur"):
            raise ValueError(f"Unsupported objective: {objective!r}")
        norm_subset, ids = self.resolve_subset(req.get("subset"))
        idx_arr = np.asarray(ids, dtype=np.int64)
        mat_full = (
            self.osrm_inst.dist
            if objective == "dist"
            else (self.osrm_inst.dur if objective == "osrm_dur" else self.eta_inst.dur)
        )
        mat_sub = np.ascontiguousarray(mat_full[np.ix_(idx_arr, idx_arr)], dtype=np.float64)

        params = req.get("params") or {}
        seed = int(req.get("seed", 0))
        budget = float(req.get("budget", 200_000))
        budget = max(20.0, min(float(max_budget), budget))

        pop_size = int(params.get("pop_size", 30 if algorithm == "ga_2opt" else 100))
        tournament_k = int(params.get("tournament_k", 3))
        pc = float(params.get("pc", 0.9))
        pm = float(params.get("pm", 0.3))
        mutation = str(params.get("mutation", "inversion"))
        elitism = int(params.get("elitism", 2))
        skip_clones = bool(params.get("skip_clones", True))
        ls_prob = float(params.get("ls_prob", 1.0))
        ls_top_k_raw = params.get("ls_top_k")
        ls_top_k = int(ls_top_k_raw) if ls_top_k_raw is not None else None
        use_or_opt = bool(params.get("use_or_opt", False))

        ev = Evaluator(mat_sub, budget)
        diversity_history: list[dict[str, float]] = []
        last_sample_eval = -1e9
        sample_step = max(1.0, budget / 60.0)

        def _pop_diversity(pop: np.ndarray, costs: np.ndarray, gen: int, n_evals: float, best_c: float) -> dict[str, float]:
            m, n_len = pop.shape
            unique_frac = len(np.unique(np.round(costs, 3))) / float(max(1, m))
            # Edge diversity across up to 12 pairs in pop
            n_pairs = min(12, m // 2)
            edge_diffs = []
            for p_i in range(n_pairs):
                a = pop[p_i]
                b = pop[(p_i + m // 2) % m]
                edges_a = {(int(a[k]), int(a[(k + 1) % n_len])) for k in range(n_len)}
                edges_b = {(int(b[k]), int(b[(k + 1) % n_len])) for k in range(n_len)}
                shared = len(edges_a & edges_b)
                edge_diffs.append(1.0 - shared / float(max(1, n_len)))
            mean_edge_div = float(np.mean(edge_diffs)) if edge_diffs else 0.0
            return {
                "gen": int(gen),
                "n_evals": round(float(n_evals), 2),
                "best_cost": round(float(best_c), 4),
                "mean_cost": round(float(np.mean(costs)), 4),
                "std_cost": round(float(np.std(costs)), 4),
                "unique_cost_frac": round(unique_frac, 4),
                "edge_diversity": round(mean_edge_div, 4),
            }

        def _on_gen(info: dict[str, Any]) -> bool | None:
            nonlocal last_sample_eval
            if cancel_event is not None and cancel_event.is_set():
                return False
            n_ev = float(info["n_evals"])
            if n_ev - last_sample_eval >= sample_step or info["gen"] == 0 or n_ev >= budget - 1.0:
                last_sample_eval = n_ev
                snap = _pop_diversity(info["pop"], info["costs"], info["gen"], n_ev, info["best_cost"])
                diversity_history.append(snap)
                if job is not None:
                    with self._lock:
                        job["progress"] = [snap]
            return None

        if algorithm == "ga":
            res = run_ga(
                ev,
                rng_seed=seed,
                pop_size=pop_size,
                tournament_k=tournament_k,
                pc=pc,
                pm=pm,
                mutation=mutation,
                elitism=elitism,
                skip_clones=skip_clones,
                on_generation=_on_gen,
            )
            method_name = "src/tsp/ga.py::run_ga"
        elif algorithm == "ga_2opt":
            res = run_ga_2opt(
                ev,
                rng_seed=seed,
                pop_size=pop_size,
                tournament_k=tournament_k,
                pc=pc,
                pm=pm,
                mutation=mutation,
                elitism=elitism,
                ls_prob=ls_prob,
                ls_top_k=ls_top_k,
                use_or_opt=use_or_opt,
                skip_clones=skip_clones,
                on_generation=_on_gen,
            )
            method_name = "src/tsp/memetic.py::run_ga_2opt"
        else:
            raise ValueError(f"Unsupported evolutionary algorithm: {algorithm!r}")

        global_perm = [ids[int(x)] for x in res.best_perm]
        eval_info = self.evaluate_perm(global_perm, objective=objective, ids=ids)

        # Downsample history to at most 240 points for snappy browser rendering
        hist = res.history
        if len(hist) > 240:
            idxs = np.linspace(0, len(hist) - 1, 240, dtype=int)
            hist_out = [[round(float(hist[i][0]), 2), round(float(hist[i][1]), 4)] for i in idxs]
        else:
            hist_out = [[round(float(h[0]), 2), round(float(h[1]), 4)] for h in hist]

        payload = {
            "algorithm": algorithm,
            "subset": norm_subset,
            "n": len(ids),
            "objective": objective,
            "unit": "km" if objective == "dist" else "s",
            "seed": seed,
            "budget": budget,
            "n_evals": round(float(ev.n_evals), 2),
            "best_perm": global_perm,
            "best_cost": round(float(res.best_cost), 4),
            "dist_km": eval_info["dist_km"],
            "osrm_dur_s": eval_info["osrm_dur_s"],
            "eta_dur_s": eval_info["eta_dur_s"],
            "history": hist_out,
            "diversity_history": diversity_history,
            "runtime_s": round(float(res.runtime_s), 4),
            "method": method_name,
        }
        LIVE_DIR.mkdir(parents=True, exist_ok=True)
        (LIVE_DIR / f"last_{algorithm}.json").write_text(
            json.dumps({k: v for k, v in payload.items() if k != "best_perm"}, separators=(",", ":")),
            encoding="utf-8",
        )
        return payload

    def _ensure_eta_data(self) -> dict[str, Any]:
        if self._eta_cache is None:
            agencies_df, snap_m = load_agencies_and_snap(self.data_dir)
            pairs_df = load_google_pairs(
                self.data_dir / "google_sample.csv",
                agencies_df,
                self.osrm_inst.dist,
                self.osrm_inst.dur,
            )
            ii = pairs_df["i"].to_numpy(dtype=np.int64)
            jj = pairs_df["j"].to_numpy(dtype=np.int64)
            X_all = pair_features(ii, jj, agencies_df, self.osrm_inst.dist, self.osrm_inst.dur, snap_m)
            y_all = pairs_df["log_ratio"].to_numpy(dtype=np.float64)
            pair_lookup = {(int(ii[k]), int(jj[k])): k for k in range(len(ii))}
            self._eta_cache = {
                "agencies_df": agencies_df,
                "snap_m": snap_m,
                "pairs_df": pairs_df,
                "ii": ii,
                "jj": jj,
                "X_all": X_all,
                "y_all": y_all,
                "pair_lookup": pair_lookup,
            }
        return self._eta_cache

    def get_data_sample_payload(self) -> dict[str, Any]:
        cache = self._ensure_eta_data()
        df = cache["pairs_df"]
        snap_m = cache["snap_m"]
        records = [
            {
                "i": int(row.i),
                "j": int(row.j),
                "gd": round(float(row.google_dist_km), 3),
                "od": round(float(row.osrm_dist_km), 3),
                "gt": round(float(row.google_dur_s), 1),
                "ot": round(float(row.osrm_dur_s), 1),
                "os": str(row.orig_stratum),
                "ds": str(row.dest_stratum),
            }
            for row in df.itertuples(index=False)
        ]
        return {
            "n_pairs": len(records),
            "max_snap_m": round(float(np.max(snap_m)), 2),
            "snap_m": [round(float(x), 2) for x in snap_m],
            "pairs": records,
        }

    def get_pair_features_payload(self, i: int, j: int) -> dict[str, Any]:
        n = len(self.agencies)
        if not (0 <= i < n and 0 <= j < n) or i == j:
            raise ValueError("i and j must be distinct agency IDs in 0..200")
        cache = self._ensure_eta_data()
        df_feat = pair_features(
            [i], [j], cache["agencies_df"], self.osrm_inst.dist, self.osrm_inst.dur, cache["snap_m"]
        )
        feats = {col: round(float(df_feat.iloc[0][col]), 6) for col in df_feat.columns}
        osrm_s = float(self.osrm_inst.dur[i, j])
        eta_s = float(self.eta_inst.dur[i, j])
        p_idx = cache["pair_lookup"].get((i, j))
        google_s = float(cache["pairs_df"].iloc[p_idx]["google_dur_s"]) if p_idx is not None else None
        return {
            "i": i,
            "j": j,
            "features": feats,
            "osrm_dist_km": round(float(self.osrm_inst.dist[i, j]), 4),
            "osrm_dur_s": round(osrm_s, 2),
            "eta_dur_s": round(eta_s, 2),
            "correction_factor": round(eta_s / max(1e-9, osrm_s), 4),
            "google_dur_s": round(google_s, 2) if google_s is not None else None,
            "source": "src/tsp/eta.py::pair_features",
        }

    def train_eta_cv(self, models: list[str] | None, cv: str = "origin_group", k: int = 5) -> dict[str, Any]:
        from sklearn.model_selection import GroupKFold, KFold

        chosen_models = [m for m in (models or list(MODEL_NAMES)) if m in MODEL_NAMES]
        if not chosen_models:
            chosen_models = list(MODEL_NAMES)
        k = max(2, min(10, int(k)))
        if cv not in ("origin_group", "dest_group", "random_kfold"):
            raise ValueError(f"Unsupported cv scheme: {cv!r}")

        cache = self._ensure_eta_data()
        X_all = cache["X_all"]
        y_all = cache["y_all"]
        df = cache["pairs_df"]
        osrm_dur = df["osrm_dur_s"].to_numpy(dtype=np.float64)
        google_dur = df["google_dur_s"].to_numpy(dtype=np.float64)
        osrm_dist = df["osrm_dist_km"].to_numpy(dtype=np.float64)

        t0 = time.perf_counter()
        if cv == "origin_group":
            splitter = GroupKFold(n_splits=k).split(X_all, y_all, groups=cache["ii"])
        elif cv == "dest_group":
            splitter = GroupKFold(n_splits=k).split(X_all, y_all, groups=cache["jj"])
        else:
            splitter = KFold(n_splits=k, shuffle=True, random_state=42).split(X_all, y_all)

        splits = list(splitter)
        results: dict[str, dict[str, float]] = {}
        oof_by_model: dict[str, np.ndarray] = {}

        for mname in chosen_models:
            fold_metrics = []
            oof = np.empty(len(df), dtype=np.float64)
            for tr, te in splits:
                est = build_model(mname, random_state=42)
                est.fit(X_all.iloc[tr], y_all[tr])
                pred_s, _ = predict_durations(est, X_all.iloc[te], osrm_dur[te])
                oof[te] = pred_s
                fold_metrics.append(compute_duration_metrics(google_dur[te], pred_s))
            oof_by_model[mname] = oof
            results[mname] = {
                "mae_min_mean": round(float(np.mean([fm["mae_min"] for fm in fold_metrics])), 3),
                "mae_min_std": round(float(np.std([fm["mae_min"] for fm in fold_metrics])), 3),
                "mape_pct_mean": round(float(np.mean([fm["mape_pct"] for fm in fold_metrics])), 3),
                "mape_pct_std": round(float(np.std([fm["mape_pct"] for fm in fold_metrics])), 3),
                "median_ape_pct_mean": round(float(np.mean([fm["median_ape_pct"] for fm in fold_metrics])), 3),
            }

        scatter_model = "gbm" if "gbm" in oof_by_model else chosen_models[-1]
        pred_arr = oof_by_model[scatter_model]
        rng = np.random.default_rng(42)
        sample_idx = np.sort(rng.choice(len(df), size=min(450, len(df)), replace=False))
        scatter = [
            {
                "google_min": round(float(google_dur[idx] / 60.0), 2),
                "osrm_min": round(float(osrm_dur[idx] / 60.0), 2),
                "pred_min": round(float(pred_arr[idx] / 60.0), 2),
                "dist_km": round(float(osrm_dist[idx]), 2),
                "stratum": str(df.iloc[idx]["stratum_pair"]),
            }
            for idx in sample_idx
        ]

        return {
            "cv": cv,
            "k": k,
            "n_pairs": len(df),
            "models": chosen_models,
            "metrics": results,
            "scatter_model": scatter_model,
            "scatter": scatter,
            "runtime_s": round(time.perf_counter() - t0, 3),
            "source": "src/tsp/eta.py::build_model + predict_durations",
        }

    def get_eta_importance_payload(self) -> dict[str, Any]:
        cache = self._ensure_eta_data()
        if "importance" not in cache:
            imp_df = compute_gbm_permutation_importance(
                cache["pairs_df"],
                cache["agencies_df"],
                self.osrm_inst.dist,
                self.osrm_inst.dur,
                cache["snap_m"],
                scheme="origin",
                fold_idx=0,
                n_splits=5,
                n_repeats=5,
                random_state=42,
            )
            cache["importance"] = [
                {
                    "feature": str(row.feature),
                    "importance_mean_mape_pp": round(float(row.importance_mean_mape_pp), 4),
                    "importance_std_mape_pp": round(float(row.importance_std_mape_pp), 4),
                }
                for row in imp_df.itertuples(index=False)
            ]
        return {
            "items": cache["importance"],
            "source": "src/tsp/eta.py::compute_gbm_permutation_importance",
        }

    def get_agg_pareto_payload(self) -> dict[str, Any]:
        if self._agg_pareto_cache is not None:
            return self._agg_pareto_cache

        exp_dir = RESULTS_DIR / "experiments"

        def _agg(method: str) -> tuple[list[dict[str, Any]], np.ndarray]:
            pts: list[dict[str, Any]] = []
            folder = exp_dir / f"{method}_2m"
            for f in sorted(folder.glob("seed_*.json")):
                r = json.loads(f.read_text(encoding="utf-8"))
                for sol in r["pareto_front"]:
                    pts.append(
                        {
                            "dist_km": float(sol["dist_km"]),
                            "dur_s": float(sol["dur_s"]),
                            "dur_h": float(sol["dur_h"]),
                            "perm": sol["perm"],
                            "seed": int(r["seed"]),
                        }
                    )
            arr = np.array([[p["dist_km"], p["dur_s"]] for p in pts], dtype=np.float64)
            nd_idx = non_dominated_indices(arr)
            nd_pts = sorted([pts[int(i)] for i in nd_idx], key=lambda p: p["dist_km"])
            dedup: list[dict[str, Any]] = []
            seen: set[tuple[float, float]] = set()
            for p in nd_pts:
                key = (round(p["dist_km"], 4), round(p["dur_s"], 2))
                if key not in seen:
                    seen.add(key)
                    dedup.append(p)
            return dedup, np.array([[p["dist_km"], p["dur_s"]] for p in dedup], dtype=np.float64)

        plain_pts, _ = _agg("nsga2")
        mem_pts, mem_arr = _agg("memetic_nsga2")
        mins = mem_arr.min(axis=0)
        spans = np.maximum(mem_arr.max(axis=0) - mins, 1e-9)
        knee_idx = int(np.argmin(np.linalg.norm((mem_arr - mins) / spans, axis=1)))
        compromise = {
            "shortest_dist": mem_pts[0],
            "knee_compromise": mem_pts[knee_idx],
            "fastest_eta": mem_pts[-1],
        }
        self._agg_pareto_cache = {
            "plain_agg": [{"dist_km": round(p["dist_km"], 3), "dur_h": round(p["dur_h"], 4)} for p in plain_pts],
            "memetic_agg": [{"dist_km": round(p["dist_km"], 3), "dur_h": round(p["dur_h"], 4)} for p in mem_pts],
            "compromise_tours": compromise,
        }
        return self._agg_pareto_cache

    def run_multiobjective(
        self,
        algorithm: str,
        req: dict[str, Any],
        job: dict[str, Any] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        norm_subset, ids = self.resolve_subset(req.get("subset"))
        idx_arr = np.asarray(ids, dtype=np.int64)
        d_sub = np.ascontiguousarray(self.osrm_inst.dist[np.ix_(idx_arr, idx_arr)], dtype=np.float64)
        t_sub = np.ascontiguousarray(self.eta_inst.dur[np.ix_(idx_arr, idx_arr)], dtype=np.float64)

        params = req.get("params") or {}
        seed = int(req.get("seed", 0))
        budget = float(req.get("budget", 200_000))
        budget = max(20.0, min(2_000_000.0, budget))
        pop_size = int(params.get("pop_size", 30 if algorithm == "memetic_nsga2" else 100))
        pc = float(params.get("pc", 0.9))
        pm = float(params.get("pm", 0.3))
        mutation = str(params.get("mutation", "inversion"))
        skip_clones = bool(params.get("skip_clones", True))

        ana = json.loads((RESULTS_DIR / "analysis_30runs.json").read_text(encoding="utf-8"))
        ideal = (float(ana["ideal"]["dist_km"]), float(ana["ideal"]["dur_s"]))
        nadir = (float(ana["nadir"]["dist_km"]), float(ana["nadir"]["dur_s"]))

        ev = BiEvaluator(d_sub, t_sub, budget)
        snapshots: list[dict[str, Any]] = []
        stride_target = 18
        last_snap_ev = -1e9
        snap_step = max(1.0, budget / stride_target)

        def _on_snap(info: dict[str, Any]) -> bool | None:
            nonlocal last_snap_ev
            if cancel_event is not None and cancel_event.is_set():
                return False
            e = float(info["evals"])
            if e - last_snap_ev >= snap_step or e >= budget - 1.0:
                last_snap_ev = e
                pts = [[round(float(x), 3), round(float(y) / 3600.0, 4)] for x, y in info["front_objs"]]
                snap = {"evals": round(e, 1), "pts": pts}
                snapshots.append(snap)
                if job is not None:
                    with self._lock:
                        job["progress"] = [snap]
            return None

        if algorithm == "nsga2":
            res = run_nsga2(
                ev, rng_seed=seed, pop_size=pop_size, pc=pc, pm=pm,
                mutation=mutation, skip_clones=skip_clones, hv_ref=nadir if norm_subset == "all" else None,
                on_snapshot=_on_snap,
            )
            method_name = "src/tsp/nsga2.py::run_nsga2"
        elif algorithm == "memetic_nsga2":
            res = run_memetic_nsga2(
                ev, rng_seed=seed, pop_size=pop_size, pc=pc, pm=pm,
                mutation=mutation, ideal=ideal if norm_subset == "all" else None,
                skip_clones=skip_clones, hv_ref=nadir if norm_subset == "all" else None,
                on_snapshot=_on_snap,
            )
            method_name = "src/tsp/nsga2.py::run_memetic_nsga2"
        else:
            raise ValueError(f"Unsupported multi-objective algorithm: {algorithm!r}")

        front = [
            {
                "dist_km": round(float(res.pareto_objs[k, 0]), 4),
                "dur_s": round(float(res.pareto_objs[k, 1]), 2),
                "dur_h": round(float(res.pareto_objs[k, 1] / 3600.0), 4),
                "perm": [ids[int(x)] for x in res.pareto_perms[k]],
            }
            for k in range(len(res.pareto_perms))
        ]
        hv_norm = (
            round(float(normalized_hypervolume_2d(res.pareto_objs, ideal, nadir)), 4)
            if norm_subset == "all"
            else None
        )
        sp_norm = (
            round(float(spread_2d(res.pareto_objs, ideal, nadir)), 4)
            if norm_subset == "all"
            else None
        )

        return {
            "algorithm": algorithm,
            "subset": norm_subset,
            "n": len(ids),
            "seed": seed,
            "budget": budget,
            "n_evals": round(float(ev.n_evals), 2),
            "front_size": len(front),
            "hv_norm": hv_norm,
            "spread": sp_norm,
            "pareto_front": front,
            "snapshots": snapshots,
            "history": [[round(float(h[0]), 1), round(float(h[1]), 3), round(float(h[2]) / 3600.0, 4), int(h[3]), round(float(h[4]), 4)] for h in res.history],
            "runtime_s": round(float(res.runtime_s), 4),
            "method": method_name,
        }

    def run_dfj_or_assignment(
        self,
        algorithm: str,
        req: dict[str, Any],
        job: dict[str, Any] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        objective = str(req.get("objective", "dist"))
        norm_subset, ids = self.resolve_subset(req.get("subset"))
        idx_arr = np.asarray(ids, dtype=np.int64)
        mat_full = self.osrm_inst.dist if objective == "dist" else self.eta_inst.dur
        mat_sub = np.ascontiguousarray(mat_full[np.ix_(idx_arr, idx_arr)], dtype=np.float64)

        max_iters = 1 if algorithm == "assignment_relaxation" else int(req.get("max_iters", 35))
        iters_log: list[dict[str, Any]] = []

        def _cb(info: dict[str, Any]) -> bool | None:
            if cancel_event is not None and cancel_event.is_set():
                return False
            edges = [
                {"from_id": ids[u], "to_id": ids[v], "x": round(val, 4)}
                for u, v, val in info["edges"]
            ]
            snap = {
                "iter": int(info["iter"]),
                "obj": round(float(info["obj"]), 4),
                "n_cuts_added": int(info["n_cuts_added"]),
                "total_cuts": int(info["total_cuts"]),
                "edges": edges,
            }
            iters_log.append(snap)
            if job is not None:
                with self._lock:
                    job["progress"] = [{"iter": snap["iter"], "obj": snap["obj"], "total_cuts": snap["total_cuts"]}]
            return None

        res = compute_dfj_lower_bound(mat_sub, max_iters=max_iters, callback=_cb)

        subtours: list[list[int]] = []
        if algorithm == "assignment_relaxation" and iters_log:
            # Extract directed cycles from near-integral iteration-1 assignment solution
            next_map: dict[int, int] = {}
            for e in iters_log[0]["edges"]:
                if e["x"] > 0.5 and e["from_id"] not in next_map:
                    next_map[e["from_id"]] = e["to_id"]
            visited: set[int] = set()
            for start in ids:
                if start in visited or start not in next_map:
                    continue
                cyc = []
                cur = start
                while cur not in visited and cur in next_map:
                    visited.add(cur)
                    cyc.append(cur)
                    cur = next_map[cur]
                if len(cyc) >= 2:
                    subtours.append(cyc)

        return {
            "algorithm": algorithm,
            "subset": norm_subset,
            "n": len(ids),
            "objective": objective,
            "unit": "km" if objective == "dist" else "s",
            "lower_bound": round(float(res.lower_bound), 4),
            "iterations": int(res.iterations),
            "n_cuts": int(res.n_cuts),
            "runtime_s": round(float(res.runtime_s), 4),
            "iters": iters_log,
            "subtours": subtours,
            "method": "src/tsp/reference.py::compute_dfj_lower_bound",
        }

    def run_ils_live(
        self,
        req: dict[str, Any],
        job: dict[str, Any] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        objective = str(req.get("objective", "dist"))
        norm_subset, ids = self.resolve_subset(req.get("subset"))
        idx_arr = np.asarray(ids, dtype=np.int64)
        mat_full = self.osrm_inst.dist if objective == "dist" else self.eta_inst.dur
        mat_sub = np.ascontiguousarray(mat_full[np.ix_(idx_arr, idx_arr)], dtype=np.float64)

        time_limit = max(1.0, min(30.0, float(req.get("time_limit_s", 5.0))))
        seed = int(req.get("seed", 42))
        trace: list[dict[str, Any]] = []

        def _cb(info: dict[str, Any]) -> bool | None:
            if cancel_event is not None and cancel_event.is_set():
                return False
            pt = {
                "iter": int(info["iter"]),
                "elapsed_s": round(float(info["elapsed_s"]), 3),
                "best_cost": round(float(info["best_cost"]), 4),
            }
            trace.append(pt)
            if job is not None:
                with self._lock:
                    job["progress"] = [pt]
            return None

        res = solve_atsp_ils(mat_sub, time_limit_s=time_limit, seed=seed, callback=_cb)
        global_perm = [ids[int(x)] for x in res.perm]
        eval_info = self.evaluate_perm(global_perm, objective=objective, ids=ids)
        return {
            "algorithm": "ils",
            "subset": norm_subset,
            "n": len(ids),
            "objective": objective,
            "unit": "km" if objective == "dist" else "s",
            "seed": seed,
            "time_limit_s": time_limit,
            "best_perm": global_perm,
            "best_cost": round(float(res.cost), 4),
            "dist_km": eval_info["dist_km"],
            "osrm_dur_s": eval_info["osrm_dur_s"],
            "eta_dur_s": eval_info["eta_dur_s"],
            "iterations": int(res.iterations),
            "runtime_s": round(float(res.runtime_s), 4),
            "trace": trace,
            "method": "src/tsp/reference.py::solve_atsp_ils",
        }

    def get_experiments_data_payload(self) -> dict[str, Any]:
        if self._experiments_cache is not None:
            return self._experiments_cache

        exp_dir = RESULTS_DIR / "experiments"
        methods = ["ga", "ga_2opt", "nsga2", "memetic_nsga2"]
        grid = np.linspace(100.0, 2_000_000.0, 50)
        costs_by_key: dict[str, list[float]] = {}
        curves_2m: dict[str, dict[str, list[list[float]]]] = {}

        for b_tag in ("200k", "2m"):
            for m in methods:
                folder = exp_dir / f"{m}_{b_tag}"
                files = sorted(folder.glob("seed_*.json"))
                runs = [json.loads(f.read_text(encoding="utf-8")) for f in files]
                key = f"{m}_{b_tag}"
                costs_by_key[key] = [round(float(r.get("min_dist_km", r["cost"])), 4) for r in runs]
                if b_tag == "2m" and runs:
                    mats = []
                    for r in runs:
                        hist = r["history"]
                        evs = np.array([row[0] for row in hist], dtype=np.float64)
                        vals = np.array([row[1] for row in hist], dtype=np.float64)
                        idx = np.clip(np.searchsorted(evs, grid, side="right") - 1, 0, len(vals) - 1)
                        mats.append(vals[idx])
                    arr = np.stack(mats, axis=0)
                    mu = np.mean(arr, axis=0)
                    sd = np.std(arr, axis=0)
                    curves_2m[m] = {
                        "mean": [[round(float(grid[i]), 1), round(float(mu[i]), 2)] for i in range(len(grid))],
                        "upper": [[round(float(grid[i]), 1), round(float(mu[i] + sd[i]), 2)] for i in range(len(grid))],
                        "lower": [[round(float(grid[i]), 1), round(float(mu[i] - sd[i]), 2)] for i in range(len(grid))],
                    }

        self._experiments_cache = {
            "costs": costs_by_key,
            "curves_2m": curves_2m,
            "n_seeds": 30,
        }
        return self._experiments_cache

    def compute_stats_payload(self, a: list[float], b: list[float], name_a: str = "A", name_b: str = "B") -> dict[str, Any]:
        from scipy.stats import mannwhitneyu, rankdata, wilcoxon

        arr_a = np.asarray([float(x) for x in a], dtype=np.float64)
        arr_b = np.asarray([float(x) for x in b], dtype=np.float64)
        if arr_a.size < 2 or arr_b.size < 2:
            raise ValueError("Both sample arrays must contain at least 2 observations")

        mw_res = mannwhitneyu(arr_a, arr_b, alternative="two-sided")
        diff_mat = arr_a[:, None] - arr_b[None, :]
        gt = float(np.sum(diff_mat > 0))
        lt = float(np.sum(diff_mat < 0))
        cliffs_d = (gt - lt) / float(arr_a.size * arr_b.size)
        abs_d = abs(cliffs_d)
        mag = "negligible" if abs_d < 0.147 else ("small" if abs_d < 0.33 else ("medium" if abs_d < 0.474 else "large"))

        wilcoxon_info: dict[str, Any] | None = None
        if arr_a.size == arr_b.size:
            diffs = arr_a - arr_b
            nz_mask = np.abs(diffs) > 1e-12
            nz_diffs = diffs[nz_mask]
            if nz_diffs.size == 0:
                wilcoxon_info = {"stat": 0.0, "p_value": 1.0, "w_plus": 0.0, "w_minus": 0.0, "n_nonzero": 0, "steps": []}
            else:
                w_res = wilcoxon(arr_a, arr_b, alternative="two-sided")
                abs_ranks = rankdata(np.abs(nz_diffs), method="average")
                w_plus = float(np.sum(abs_ranks[nz_diffs > 0]))
                w_minus = float(np.sum(abs_ranks[nz_diffs < 0]))
                rank_map: dict[int, float] = {}
                nz_indices = np.flatnonzero(nz_mask)
                for pos, orig_idx in enumerate(nz_indices):
                    rank_map[int(orig_idx)] = float(abs_ranks[pos])
                steps = [
                    {
                        "seed": int(idx),
                        "a": round(float(arr_a[idx]), 3),
                        "b": round(float(arr_b[idx]), 3),
                        "diff": round(float(diffs[idx]), 3),
                        "abs_diff": round(float(abs(diffs[idx])), 3),
                        "rank": round(rank_map.get(idx, 0.0), 2),
                        "sign": "+" if diffs[idx] > 1e-12 else ("-" if diffs[idx] < -1e-12 else "0"),
                    }
                    for idx in range(arr_a.size)
                ]
                wilcoxon_info = {
                    "stat": float(w_res.statistic),
                    "p_value": float(w_res.pvalue),
                    "w_plus": round(w_plus, 2),
                    "w_minus": round(w_minus, 2),
                    "n_nonzero": int(nz_diffs.size),
                    "steps": steps,
                }

        return {
            "name_a": name_a,
            "name_b": name_b,
            "n_a": int(arr_a.size),
            "n_b": int(arr_b.size),
            "mean_a": round(float(np.mean(arr_a)), 4),
            "mean_b": round(float(np.mean(arr_b)), 4),
            "median_a": round(float(np.median(arr_a)), 4),
            "median_b": round(float(np.median(arr_b)), 4),
            "mean_diff": round(float(np.mean(arr_a) - np.mean(arr_b)), 4),
            "wilcoxon": wilcoxon_info,
            "mannwhitney": {
                "u_stat": float(mw_res.statistic),
                "p_value": float(mw_res.pvalue),
            },
            "cliffs_delta": round(float(cliffs_d), 4),
            "effect_magnitude": mag,
            "source": "scipy.stats.wilcoxon + scipy.stats.mannwhitneyu",
        }

    def submit_job(self, fn: Callable[[dict[str, Any], threading.Event], dict[str, Any]]) -> str:
        """Queue a single heavy background job; rejects if one is already running."""
        with self._lock:
            if self.active_job_id is not None:
                active = self.jobs.get(self.active_job_id)
                if active and active["status"] == "running":
                    raise RuntimeError("Another heavy job is currently running. Cancel or wait for it first.")
            job_id = uuid.uuid4().hex[:12]
            cancel_event = threading.Event()
            job = {
                "id": job_id,
                "status": "running",
                "progress": [],
                "result": None,
                "error": None,
                "created_at": time.time(),
                "cancel_event": cancel_event,
            }
            self.jobs[job_id] = job
            self.active_job_id = job_id

        def _worker() -> None:
            try:
                res = fn(job, cancel_event)
                with self._lock:
                    if cancel_event.is_set():
                        job["status"] = "cancelled"
                    else:
                        job["status"] = "done"
                        job["result"] = res
            except Exception as exc:  # noqa: BLE001
                with self._lock:
                    job["status"] = "error"
                    job["error"] = str(exc)
            finally:
                with self._lock:
                    if self.active_job_id == job_id:
                        self.active_job_id = None

        t = threading.Thread(target=_worker, daemon=True)
        t.start()
        return job_id

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self.jobs.get(job_id)
            if not job:
                return None
            return {
                "id": job["id"],
                "status": job["status"],
                "progress": list(job["progress"]),
                "result": job["result"],
                "error": job["error"],
            }

    def cancel_job(self, job_id: str) -> bool:
        with self._lock:
            job = self.jobs.get(job_id)
            if not job:
                return False
            job["cancel_event"].set()
            if job["status"] == "running":
                job["status"] = "cancelling"
            return True


class LearnHTTPHandler(SimpleHTTPRequestHandler):
    """HTTP handler serving learn/ static files and live Python backend APIs."""

    state: LearnState
    ui_port: int | None = None  # set by serve_all.py so the site can link to the dashboard

    def __init__(self, *args: Any, state: LearnState, directory: str | None = None, **kwargs: Any) -> None:
        self.state = state
        super().__init__(*args, directory=directory or str(LEARN_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, payload: Any) -> None:
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise ValueError("Request JSON body must be an object")
        return data

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/config":
            self._send_json(HTTPStatus.OK, {"ui_port": type(self).ui_port})
            return

        if path == "/api/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "jit_warmed": self.state.jit_warmed,
                    "jit_warmup_s": self.state.jit_warmup_s,
                    "n_agencies": len(self.state.agencies),
                    "active_job_id": self.state.active_job_id,
                },
            )
            return

        if path == "/api/data_sample":
            self._send_json(HTTPStatus.OK, self.state.get_data_sample_payload())
            return

        if path == "/api/eta/importance":
            self._send_json(HTTPStatus.OK, self.state.get_eta_importance_payload())
            return

        if path == "/api/instance":
            qs = parse_qs(parsed.query)
            subset = qs.get("subset", ["all"])[0]
            inc = qs.get("include_matrices", ["1"])[0] not in ("0", "false", "no")
            try:
                payload = self.state.get_instance_payload(subset=subset, include_matrices=inc)
                self._send_json(HTTPStatus.OK, payload)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/recorded/agg_pareto":
            self._send_json(HTTPStatus.OK, self.state.get_agg_pareto_payload())
            return

        if path == "/api/recorded/experiments_data":
            self._send_json(HTTPStatus.OK, self.state.get_experiments_data_payload())
            return

        if path.startswith("/api/recorded/"):
            key = path[len("/api/recorded/") :]
            try:
                if key in RECORDED_WHITELIST:
                    target = RECORDED_WHITELIST[key]
                    if not target.exists():
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Missing recorded file: {key}"})
                        return
                    self._send_json(HTTPStatus.OK, json.loads(target.read_text(encoding="utf-8")))
                    return
                if key.startswith("run:"):
                    fname = key[len("run:") :]
                    if not fname.endswith(".json"):
                        fname += ".json"
                    runs_dir = (RESULTS_DIR / "runs").resolve()
                    target = (runs_dir / fname).resolve()
                    if target.parent != runs_dir or not target.exists():
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Run not found: {fname}"})
                        return
                    self._send_json(HTTPStatus.OK, json.loads(target.read_text(encoding="utf-8")))
                    return
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown recorded resource: {key}"})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path.startswith("/api/job/"):
            job_id = path[len("/api/job/") :].strip("/")
            job = self.state.get_job(job_id)
            if not job:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown job: {job_id}"})
                return
            self._send_json(HTTPStatus.OK, job)
            return

        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/pair_features":
            try:
                req = self._read_json_body()
                res = self.state.get_pair_features_payload(int(req["i"]), int(req["j"]))
                self._send_json(HTTPStatus.OK, res)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/eta/train":
            try:
                req = self._read_json_body()
                res = self.state.train_eta_cv(
                    models=req.get("models"),
                    cv=str(req.get("cv", "origin_group")),
                    k=int(req.get("k", 5)),
                )
                self._send_json(HTTPStatus.OK, res)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/stats":
            try:
                req = self._read_json_body()
                a = req.get("a")
                b = req.get("b")
                if not isinstance(a, list) or not isinstance(b, list):
                    raise ValueError("'a' and 'b' must be numeric lists")
                res = self.state.compute_stats_payload(
                    a=a, b=b, name_a=str(req.get("name_a", "A")), name_b=str(req.get("name_b", "B"))
                )
                self._send_json(HTTPStatus.OK, res)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/evaluate":
            try:
                req = self._read_json_body()
                perm = req.get("perm")
                if not isinstance(perm, list):
                    raise ValueError("'perm' must be a list of agency IDs")
                objective = str(req.get("objective", "dist"))
                ids = req.get("ids")
                if ids is not None and not isinstance(ids, list):
                    raise ValueError("'ids' must be a list of agency IDs")
                res = self.state.evaluate_perm(
                    perm=perm,
                    objective=objective,
                    ids=[int(x) for x in ids] if ids is not None else None,
                )
                self._send_json(HTTPStatus.OK, res)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path == "/api/run":
            try:
                req = self._read_json_body()
                algo = str(req.get("algorithm", "nn"))
                if algo == "nn":
                    res = self.state.run_nearest_neighbour(
                        subset=req.get("subset"),
                        objective=str(req.get("objective", "dist")),
                        start_id=int(req["start_id"]) if req.get("start_id") is not None else None,
                        all_starts=bool(req.get("all_starts", False)),
                    )
                    self._send_json(HTTPStatus.OK, res)
                    return
                if algo in ("ga", "ga_2opt"):
                    if req.get("async"):
                        job_id = self.state.submit_job(
                            lambda job, ev: self.state.run_evolutionary(algo, req, job=job, cancel_event=ev)
                        )
                        self._send_json(HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "running"})
                        return
                    res = self.state.run_evolutionary(algo, req)
                    self._send_json(HTTPStatus.OK, res)
                    return
                if algo in ("nsga2", "memetic_nsga2"):
                    if req.get("async"):
                        job_id = self.state.submit_job(
                            lambda job, ev: self.state.run_multiobjective(algo, req, job=job, cancel_event=ev)
                        )
                        self._send_json(HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "running"})
                        return
                    res = self.state.run_multiobjective(algo, req)
                    self._send_json(HTTPStatus.OK, res)
                    return
                if algo in ("dfj_lb", "assignment_relaxation"):
                    if req.get("async"):
                        job_id = self.state.submit_job(
                            lambda job, ev: self.state.run_dfj_or_assignment(algo, req, job=job, cancel_event=ev)
                        )
                        self._send_json(HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "running"})
                        return
                    res = self.state.run_dfj_or_assignment(algo, req)
                    self._send_json(HTTPStatus.OK, res)
                    return
                if algo == "ils":
                    if req.get("async"):
                        job_id = self.state.submit_job(
                            lambda job, ev: self.state.run_ils_live(req, job=job, cancel_event=ev)
                        )
                        self._send_json(HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "running"})
                        return
                    res = self.state.run_ils_live(req)
                    self._send_json(HTTPStatus.OK, res)
                    return
                self._send_json(
                    HTTPStatus.NOT_IMPLEMENTED,
                    {"error": f"Algorithm {algo!r} will be wired in an upcoming milestone."},
                )
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path.startswith("/api/job/") and path.endswith("/cancel"):
            job_id = path[len("/api/job/") : -len("/cancel")].strip("/")
            ok = self.state.cancel_job(job_id)
            if not ok:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown job: {job_id}"})
                return
            self._send_json(HTTPStatus.OK, {"id": job_id, "cancelled": True})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown API endpoint"})

    def copyfile(self, source: Any, outputfile: Any) -> None:
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def _pick_free_port(host: str, start_port: int) -> int:
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((host, port))
                return port
            except OSError:
                continue
    return 0


def create_server(host: str = "127.0.0.1", port: int = 8770) -> tuple[ReusableThreadingHTTPServer, LearnState]:
    """Create and return the configured server and state (useful for tests)."""
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    state = LearnState()
    handler = partial(LearnHTTPHandler, state=state, directory=str(LEARN_DIR))
    chosen_port = port if port == 0 else _pick_free_port(host, port)
    server = ReusableThreadingHTTPServer((host, chosen_port), handler)
    return server, state


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve the 'Learn this project' interactive teaching site.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8770, help="Preferred port (default: 8770)")
    parser.add_argument("--no-open", action="store_true", help="Do not auto-open browser")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    server, state = create_server(host=args.host, port=args.port)
    actual_port = server.server_address[1]
    url = f"http://{args.host}:{actual_port}/"
    print(f"Learning site running at: {url} (Numba JIT warmed in {state.jit_warmup_s:.2f} s)")
    print("Press Ctrl+C to stop.")

    if not args.no_open:
        try:
            webbrowser.open(url)
        except Exception:
            pass

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down learning site server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
