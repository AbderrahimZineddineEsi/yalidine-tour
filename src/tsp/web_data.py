"""Data preparation and export helpers for the Yalidine Puzzle Tour web UI."""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path
from typing import Any

import numpy as np

from tsp.instance import DEFAULT_DATA_DIR, Instance, load_instance
from tsp.road_geometry import load_roads_cache

DEFAULT_RUNS_DIR = Path(__file__).resolve().parent.parent.parent / "results" / "runs"
DEFAULT_EXPERIMENTS_DIR = DEFAULT_RUNS_DIR.parent / "experiments"
_EXP_NAME_RE = re.compile(r"^exp/([a-z0-9_]+)/(seed_\d{2}\.json)$")
_BRAND_RE = re.compile(r"\[([^\]]+)\]?$")


def extract_brand(agency_name: str) -> str:
    """Extract normalized brand label from an agency name."""
    match = _BRAND_RE.search(agency_name.strip())
    if not match:
        return "Yalidine"
    raw = match.group(1).strip()
    if raw.lower() == "easy and speed":
        return "EasyAndSpeed"
    return raw


def load_agency_metadata(data_dir: Path | None = None) -> list[dict[str, Any]]:
    """Load full metadata for all 201 agencies sorted by id."""
    base = Path(data_dir) if data_dir is not None else DEFAULT_DATA_DIR
    agencies_path = base / "agencies.csv"
    with agencies_path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: int(r["id"]))

    agencies: list[dict[str, Any]] = []
    for r in rows:
        name = r["name"].strip()
        agencies.append(
            {
                "id": int(r["id"]),
                "name": name,
                "brand": extract_brand(name),
                "wilaya_code": int(r["wilaya_code"]),
                "wilaya_name": r["wilaya_name"].strip(),
                "commune": r["commune"].strip(),
                "address": r["address"].strip(),
                "lat": float(r["lat"]),
                "lon": float(r["lon"]),
            }
        )
    return agencies


def load_wilayas(data_dir: Path | None = None) -> list[dict[str, Any]]:
    """Load wilaya capital coordinates from ``data/wilayas.csv``."""
    base = Path(data_dir) if data_dir is not None else DEFAULT_DATA_DIR
    wilayas_path = base / "wilayas.csv"
    if not wilayas_path.exists():
        return []
    with wilayas_path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    return [
        {
            "code": int(r["code"]),
            "name": r["name"].strip(),
            "lat": float(r["lat"]),
            "lon": float(r["lon"]),
        }
        for r in rows
    ]


def validate_perm(perm: list[int], n: int) -> list[int]:
    """Validate that ``perm`` is a permutation of ``0..n-1`` and return ints."""
    ints = [int(x) for x in perm]
    if len(ints) != n or sorted(ints) != list(range(n)):
        raise ValueError(f"Permutation must contain each integer 0..{n - 1} exactly once")
    return ints


def list_runs(runs_dir: Path | None = None) -> list[dict[str, Any]]:
    """Discover available run JSON files in ``results/runs`` with summary info."""
    rdir = Path(runs_dir) if runs_dir is not None else DEFAULT_RUNS_DIR
    if not rdir.exists():
        return []

    summaries: list[dict[str, Any]] = []
    for path in sorted(rdir.glob("*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(payload, dict) or "perm" not in payload:
            continue
        summaries.append(
            {
                "filename": path.name,
                "seed": payload.get("seed"),
                "objective": payload.get("objective", "dist"),
                "unit": payload.get("unit", "km"),
                "cost": payload.get("cost"),
                "n_evals": payload.get("n_evals"),
                "runtime_s": payload.get("runtime_s"),
                "mutation": payload.get("mutation"),
                "pop_size": payload.get("pop_size"),
                "n_nodes": len(payload["perm"]),
            }
        )

    summaries.sort(key=lambda item: (item["filename"] != "ga_seed0.json", item["filename"]))
    return summaries


def build_simulation_payload(
    run_payload: dict[str, Any],
    run_name: str = "custom",
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Build the complete JSON-serializable simulation payload for the web UI."""
    base = Path(data_dir) if data_dir is not None else DEFAULT_DATA_DIR
    inst: Instance = load_instance(source="osrm", data_dir=base)
    agencies = load_agency_metadata(data_dir=base)
    wilayas = load_wilayas(data_dir=base)

    eta_path = base / "eta_duration_s.npy"
    if eta_path.exists():
        eta_inst = load_instance(source="eta", data_dir=base)
        eta_dur = eta_inst.dur
        has_eta = True
    else:
        eta_dur = inst.dur
        has_eta = False

    perm = validate_perm(run_payload["perm"], inst.n)
    n = inst.n
    roads_cache = load_roads_cache()
    roads_found = 0

    legs: list[dict[str, Any]] = []
    cum_dist = 0.0
    cum_osrm = 0.0
    cum_eta = 0.0

    for step_idx in range(n):
        u = perm[step_idx]
        v = perm[(step_idx + 1) % n]
        d_km = float(inst.dist[u, v])
        t_osrm = float(inst.dur[u, v])
        t_eta = float(eta_dur[u, v])
        cum_dist += d_km
        cum_osrm += t_osrm
        cum_eta += t_eta
        speed_kmh = (d_km / (t_osrm / 3600.0)) if t_osrm > 0 else 0.0
        road_path = roads_cache.get(f"{u}->{v}")
        if road_path:
            roads_found += 1
        leg_entry: dict[str, Any] = {
            "leg_index": step_idx,
            "from_id": u,
            "to_id": v,
            "is_return": step_idx == n - 1,
            "dist_km": round(d_km, 4),
            "osrm_dur_s": round(t_osrm, 2),
            "eta_dur_s": round(t_eta, 2),
            "speed_kmh": round(speed_kmh, 1),
            "cum_dist_km": round(cum_dist, 4),
            "cum_osrm_dur_s": round(cum_osrm, 2),
            "cum_eta_dur_s": round(cum_eta, 2),
        }
        if road_path:
            leg_entry["path"] = road_path
        legs.append(leg_entry)

    history = run_payload.get("history", [])
    clean_history = [[float(h[0]), float(h[1])] for h in history] if history else []

    brand_counts: dict[str, int] = {}
    for ag in agencies:
        b = ag["brand"]
        brand_counts[b] = brand_counts.get(b, 0) + 1

    longest_leg = max(legs, key=lambda l: l["dist_km"])
    shortest_leg = min(legs, key=lambda l: l["dist_km"])

    meta = {
        "run_name": run_name,
        "seed": run_payload.get("seed", 0),
        "budget": run_payload.get("budget"),
        "objective": run_payload.get("objective", "dist"),
        "unit": run_payload.get("unit", "km"),
        "pop_size": run_payload.get("pop_size"),
        "tournament_k": run_payload.get("tournament_k"),
        "pc": run_payload.get("pc"),
        "pm": run_payload.get("pm"),
        "mutation": run_payload.get("mutation"),
        "elitism": run_payload.get("elitism"),
        "n_evals": run_payload.get("n_evals"),
        "runtime_s": run_payload.get("runtime_s"),
        "reported_cost": run_payload.get("cost"),
        "history_x": run_payload.get("history_x", "evals"),
        "family": run_payload.get("family") or run_payload.get("algorithm") or run_payload.get("method"),
        "label": run_payload.get("label"),
        "live": bool(run_payload.get("live", False)),
        "time_limit_s": run_payload.get("time_limit_s"),
        "params": run_payload.get("params"),
    }
    pareto = run_payload.get("pareto_front")
    if isinstance(pareto, list) and pareto:
        meta["pareto"] = [[round(float(p["dist_km"]), 3), round(float(p["dur_s"]) / 3600.0, 4)] for p in pareto]

    totals = {
        "n_agencies": n,
        "n_wilayas": len({ag["wilaya_code"] for ag in agencies}),
        "total_dist_km": round(cum_dist, 4),
        "total_osrm_dur_s": round(cum_osrm, 2),
        "total_eta_dur_s": round(cum_eta, 2),
        "has_eta": has_eta,
        "roads_cached_legs": roads_found,
        "avg_speed_osrm_kmh": round(cum_dist / (cum_osrm / 3600.0), 2) if cum_osrm > 0 else 0.0,
        "avg_speed_eta_kmh": round(cum_dist / (cum_eta / 3600.0), 2) if cum_eta > 0 else 0.0,
        "longest_leg": longest_leg,
        "shortest_leg": shortest_leg,
        "brand_counts": brand_counts,
    }

    return {
        "meta": meta,
        "totals": totals,
        "perm": perm,
        "agencies": agencies,
        "wilayas": wilayas,
        "legs": legs,
        "history": clean_history,
    }


def resolve_run_path(run_filename: str, runs_dir: Path | None = None) -> Path:
    """Map a run name to a JSON file path (safe against path traversal).

    Accepts a plain filename in ``results/runs`` or ``exp/<config>/seed_NN.json``
    (one of the 30-seed experiment runs in ``results/experiments``).
    """
    rdir = Path(runs_dir) if runs_dir is not None else DEFAULT_RUNS_DIR
    m = _EXP_NAME_RE.match(run_filename)
    if m:
        base = DEFAULT_EXPERIMENTS_DIR if runs_dir is None else rdir.parent / "experiments"
        path = (base / m.group(1) / m.group(2)).resolve()
        if path.parent.parent != base.resolve() or not path.exists():
            raise FileNotFoundError(f"Run file not found: {run_filename}")
        return path
    run_path = (rdir / run_filename).resolve()
    if run_path.parent != rdir.resolve() or not run_path.exists():
        raise FileNotFoundError(f"Run file not found: {run_filename}")
    return run_path


def load_run_simulation(
    run_filename: str = "ga_seed0.json",
    runs_dir: Path | None = None,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Load a run file from ``results/runs`` (or an experiment seed) and build its simulation payload."""
    run_path = resolve_run_path(run_filename, runs_dir)
    payload = json.loads(run_path.read_text(encoding="utf-8"))
    return build_simulation_payload(payload, run_name=run_filename, data_dir=data_dir)
