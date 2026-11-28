"""Tests for the interactive learning site server (scripts/serve_learn.py)."""

from __future__ import annotations

import json
import re
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from serve_learn import create_server  # noqa: E402
from tsp.evaluate import tour_cost  # noqa: E402
from tsp.instance import load_instance  # noqa: E402


@pytest.fixture(scope="module")
def learn_server():
    server, state = create_server(host="127.0.0.1", port=0)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{port}", state
    server.shutdown()
    server.server_close()


def _get_json(url: str) -> tuple[int, dict]:
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def _post_json(url: str, payload: dict) -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def test_health_and_static_assets(learn_server):
    base_url, _ = learn_server
    status, health = _get_json(f"{base_url}/api/health")
    assert status == 200
    assert health["status"] == "ok"
    assert health["jit_warmed"] is True
    assert health["n_agencies"] == 201

    for asset in ("/", "/app.js", "/styles.css", "/vendor/katex/katex.min.js", "/vendor/leaflet/leaflet.js"):
        with urllib.request.urlopen(f"{base_url}{asset}", timeout=5) as resp:
            assert resp.status == 200

    # Ensure root secrets like .env are never exposed statically
    with pytest.raises(urllib.error.HTTPError) as exc_info:
        urllib.request.urlopen(f"{base_url}/.env", timeout=5)
    assert exc_info.value.code == 404


def test_instance_subsets_and_stats(learn_server):
    base_url, _ = learn_server
    st, full = _get_json(f"{base_url}/api/instance?subset=all")
    assert st == 200
    assert full["n"] == 201
    assert len(full["agencies"]) == 201
    assert len(full["dist"]) == 201
    assert full["stats"]["n_pairs"] == 40200

    st, blida = _get_json(f"{base_url}/api/instance?subset=wilaya:9")
    assert st == 200
    assert blida["n"] == 8
    assert all(a["wilaya_code"] == 9 for a in blida["agencies"])

    st, near = _get_json(f"{base_url}/api/instance?subset=nearest:40:5")
    assert st == 200
    assert near["n"] == 5
    assert near["ids"][0] == 40

    st, bad = _get_json(f"{base_url}/api/instance?subset=wilaya:999")
    assert st == 400
    assert "error" in bad


def test_evaluate_matches_tour_cost(learn_server):
    base_url, _ = learn_server
    inst = load_instance("osrm")
    eta = load_instance("eta")

    _, blida = _get_json(f"{base_url}/api/instance?subset=wilaya:9")
    ids = blida["ids"]
    perm = list(reversed(ids))

    st, res = _post_json(f"{base_url}/api/evaluate", {"perm": perm, "ids": ids, "objective": "dist"})
    assert st == 200
    assert res["valid"] is True
    expected_km = float(tour_cost(np.asarray(perm, dtype=np.int64), inst.dist))
    expected_eta = float(tour_cost(np.asarray(perm, dtype=np.int64), eta.dur))
    assert res["dist_km"] == pytest.approx(expected_km, abs=1e-4)
    assert res["eta_dur_s"] == pytest.approx(expected_eta, abs=1e-2)

    # Full 201 evaluation
    full_perm = list(range(201))
    st, full_res = _post_json(f"{base_url}/api/evaluate", {"perm": full_perm, "objective": "dist"})
    assert st == 200
    assert full_res["dist_km"] == pytest.approx(
        float(tour_cost(np.asarray(full_perm, dtype=np.int64), inst.dist)), abs=1e-4
    )

    # Reject incomplete permutation
    st, err = _post_json(f"{base_url}/api/evaluate", {"perm": ids[:-1], "ids": ids})
    assert st == 400
    assert "error" in err


def test_run_nearest_neighbour_live(learn_server):
    base_url, _ = learn_server
    inst = load_instance("osrm")

    st, res1 = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "nn", "subset": "all", "objective": "dist", "all_starts": True},
    )
    assert st == 200
    assert res1["best_start_id"] == 40
    assert res1["start_id"] == 40
    assert len(res1["best_perm"]) == 201
    assert sorted(res1["best_perm"]) == list(range(201))
    exact = float(tour_cost(np.asarray(res1["best_perm"], dtype=np.int64), inst.dist))
    assert res1["best_cost"] == pytest.approx(exact, abs=1e-4)
    assert res1["best_cost"] == pytest.approx(14034.8582, abs=1e-2)
    assert len(res1["all_starts"]) == 201

    # Determinism check
    st2, res2 = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "nn", "subset": "all", "objective": "dist", "start_id": 40},
    )
    assert st2 == 200
    assert res2["best_perm"] == res1["best_perm"]
    assert res2["best_cost"] == res1["best_cost"]


def test_recorded_whitelist(learn_server):
    base_url, _ = learn_server
    st, src = _get_json(f"{base_url}/api/recorded/source_comparison")
    assert st == 200
    assert src["sample_counts"]["valid_compared_pairs"] == 8205

    st_bad, _ = _get_json(f"{base_url}/api/recorded/../../.env")
    assert st_bad == 404


def test_run_ga_and_ga_2opt_live(learn_server):
    base_url, _ = learn_server
    inst = load_instance("osrm")

    for algo in ("ga", "ga_2opt"):
        st, res = _post_json(
            f"{base_url}/api/run",
            {
                "algorithm": algo,
                "subset": "all",
                "objective": "dist",
                "seed": 0,
                "budget": 20000,
                "params": {"pop_size": 30, "skip_clones": True},
            },
        )
        assert st == 200
        assert res["n"] == 201
        assert sorted(res["best_perm"]) == list(range(201))
        assert res["n_evals"] <= 20000.0 + 1e-6
        exact = float(tour_cost(np.asarray(res["best_perm"], dtype=np.int64), inst.dist))
        assert res["best_cost"] == pytest.approx(exact, abs=1e-4)
        assert len(res["history"]) >= 1
        assert len(res["diversity_history"]) >= 1


def test_data_sample_and_eta_train_live(learn_server):
    base_url, _ = learn_server
    st, sample = _get_json(f"{base_url}/api/data_sample")
    assert st == 200
    assert sample["n_pairs"] == 8205
    assert len(sample["pairs"]) == 8205

    st_f, feat = _post_json(f"{base_url}/api/pair_features", {"i": 16, "j": 40})
    assert st_f == 200
    assert len(feat["features"]) == 18

    st_tr, cv_grp = _post_json(
        f"{base_url}/api/eta/train",
        {"models": ["identity", "linear", "gbm"], "cv": "origin_group", "k": 5},
    )
    assert st_tr == 200
    assert cv_grp["metrics"]["gbm"]["mape_pct_mean"] < cv_grp["metrics"]["identity"]["mape_pct_mean"]

    st_rnd, cv_rnd = _post_json(
        f"{base_url}/api/eta/train",
        {"models": ["gbm"], "cv": "random_kfold", "k": 5},
    )
    assert st_rnd == 200
    assert cv_rnd["metrics"]["gbm"]["mape_pct_mean"] < cv_grp["metrics"]["gbm"]["mape_pct_mean"]


def test_nsga2_dfj_and_ils_live(learn_server):
    base_url, _ = learn_server

    st_agg, agg = _get_json(f"{base_url}/api/recorded/agg_pareto")
    assert st_agg == 200
    assert len(agg["memetic_agg"]) > 0
    assert len(agg["compromise_tours"]["knee_compromise"]["perm"]) == 201

    st_m, mres = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "memetic_nsga2", "subset": "nearest:16:12", "seed": 0, "budget": 600, "params": {"pop_size": 10}},
    )
    assert st_m == 200
    assert mres["front_size"] >= 1

    st_a, ares = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "assignment_relaxation", "subset": "nearest:16:15", "objective": "dist"},
    )
    assert st_a == 200
    assert ares["lower_bound"] > 0

    st_d, dres = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "dfj_lb", "subset": "nearest:16:12", "objective": "dist"},
    )
    assert st_d == 200
    assert dres["lower_bound"] >= ares["lower_bound"] * 0.5  # valid positive bound on 12 nodes
    assert len(dres["iters"]) >= 1

    st_i, ires = _post_json(
        f"{base_url}/api/run",
        {"algorithm": "ils", "subset": "nearest:16:12", "objective": "dist", "time_limit_s": 1.0},
    )
    assert st_i == 200
    assert sorted(ires["best_perm"]) == sorted(
        _get_json(f"{base_url}/api/instance?subset=nearest:16:12")[1]["ids"]
    )
    assert ires["best_cost"] >= dres["lower_bound"] - 1e-6


def test_experiments_and_stats_api(learn_server):
    base_url, _ = learn_server
    st_exp, exp = _get_json(f"{base_url}/api/recorded/experiments_data")
    assert st_exp == 200
    assert len(exp["costs"]["ga_2m"]) == 30
    assert len(exp["costs"]["ga_2opt_2m"]) == 30

    st_s, res = _post_json(
        f"{base_url}/api/stats",
        {"a": exp["costs"]["ga_2opt_2m"], "b": exp["costs"]["ga_2m"], "name_a": "ga_2opt", "name_b": "ga"},
    )
    assert st_s == 200
    assert res["cliffs_delta"] == pytest.approx(-1.0, abs=1e-6)
    assert res["wilcoxon"]["p_value"] == pytest.approx(1.862645149230957e-09, rel=1e-4)
    assert len(res["wilcoxon"]["steps"]) == 30


def test_no_duplicate_js_exports():
    learn_dir = ROOT / "learn"
    export_re = re.compile(
        r"^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)",
        re.MULTILINE,
    )
    for js_path in sorted(learn_dir.rglob("*.js")):
        if "vendor" in js_path.parts:
            continue
        names = export_re.findall(js_path.read_text(encoding="utf-8"))
        dups = [name for name in sorted(set(names)) if names.count(name) > 1]
        assert not dups, f"Duplicate top-level exports in {js_path}: {dups}"


