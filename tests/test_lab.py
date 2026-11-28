"""Tests for the dashboard Lab: model catalog, run-name resolution and live training."""

from __future__ import annotations

import json
import sys
import threading
import time
import urllib.error
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from tsp.lab import build_catalog, knee_index, save_live_run  # noqa: E402
from tsp.web_data import resolve_run_path  # noqa: E402

RUNS_DIR = ROOT / "results" / "runs"


def test_catalog_has_reference_and_recorded_runs() -> None:
    cat = build_catalog()
    ref = cat["reference"]["dist"]
    assert ref["lb"] < ref["ref"]
    assert 0.0 < ref["gap_ref_to_lb_pct"] < 3.0
    by_file = {r["filename"]: r for r in cat["runs"]}
    base = by_file["ga_seed0.json"]
    assert base["family"] == "ga" and base["group"] == "Evolutionary"
    assert base["gap_ref_pct"] == pytest.approx((base["cost"] / ref["ref"] - 1) * 100, abs=1e-3)
    assert by_file["reference_dist.json"]["gap_ref_pct"] == pytest.approx(0.0, abs=1e-6)
    # LKH-3 / OR-Tools / ILS are all there, and 30-run experiments are summarised as best/median/worst
    assert {"lkh3_dist.json", "ortools_dist.json", "ortools_dist_10m.json"} <= set(by_file)
    exp = [r for r in cat["runs"] if r["group"] == "30-run experiments"]
    assert len(exp) == 8 * 3
    assert {r["role"] for r in exp} == {"best", "median", "worst"}
    # nothing may be below the proven lower bound
    for r in cat["runs"]:
        if r["objective"] == "dist" and r["gap_lb_pct"] is not None:
            assert r["gap_lb_pct"] > -1e-6, r["filename"]


def test_resolve_run_path_accepts_experiments_and_blocks_traversal() -> None:
    assert resolve_run_path("exp/ga_200k/seed_00.json").name == "seed_00.json"
    assert resolve_run_path("ga_seed0.json").parent == RUNS_DIR.resolve()
    for bad in [
        "../data/agencies.csv",
        "exp/../runs/ga_seed0.json",
        "exp/ga_200k/../../runs/ga_seed0.json",
        "exp/ga_200k/seed_00.txt",
        "exp/nope/seed_00.json",
        "/etc/passwd",
    ]:
        with pytest.raises(FileNotFoundError):
            resolve_run_path(bad)


def test_save_live_run_appears_in_catalog(tmp_path: Path) -> None:
    payload = {"family": "ga", "algorithm": "ga", "label": "live, test", "seed": 3, "budget": 20000.0,
               "objective": "dist", "cost": 13000.0, "perm": list(range(201))}
    name = save_live_run(payload, runs_dir=tmp_path)
    assert name.startswith("live_ga_s3_20k_") and (tmp_path / name).exists()
    name2 = save_live_run(payload, runs_dir=tmp_path)
    assert name2 != name
    cat = build_catalog(runs_dir=tmp_path)
    live = [r for r in cat["runs"] if r["live"]]
    assert {r["filename"] for r in live} == {name, name2}
    assert live[0]["group"] == "Live (trained here)"


def test_knee_index_picks_compromise() -> None:
    assert knee_index([[0.0, 10.0], [4.0, 4.0], [10.0, 0.0]]) == 1
    assert knee_index([[1.0, 1.0]]) == 0


@pytest.fixture(scope="module")
def lab_server():
    import serve_ui
    from lab_backend import LabBackend

    before = {p.name for p in RUNS_DIR.glob("live_*.json")}
    serve_ui.set_lab(LabBackend())
    handler = partial(serve_ui.PuzzleUIHandler, directory=str(ROOT / "web"))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()
    server.server_close()
    for p in RUNS_DIR.glob("live_*.json"):  # remove the runs created by these tests
        if p.name not in before:
            p.unlink()


def _get(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _post(url: str, body: dict) -> tuple[int, dict]:
    req = urllib.request.Request(url, json.dumps(body).encode("utf-8"), {"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def _wait(base: str, job_id: str, timeout: float = 60.0) -> dict:
    t0 = time.time()
    while time.time() - t0 < timeout:
        job = _get(f"{base}/api/job/{job_id}")
        if job["status"] not in ("running", "cancelling"):
            return job
        time.sleep(0.1)
    raise AssertionError("job did not finish")


def test_spec_lists_every_algorithm_and_preset(lab_server: str) -> None:
    spec = _get(f"{lab_server}/api/lab/spec")
    assert {"ga", "ga_2opt", "nsga2", "memetic_nsga2", "ils", "ortools", "nn"} <= set(spec["algorithms"])
    assert 5_000_000 in spec["budgets"]
    cat = _get(f"{lab_server}/api/lab/catalog")
    recorded = {r["filename"] for r in cat["runs"]}
    for preset in spec["presets"]:
        assert preset["reproduces"] in recorded


def test_live_training_reproduces_recorded_run_and_is_viewable(lab_server: str) -> None:
    preset = {"algorithm": "ga_2opt", "budget": 200000, "seed": 0, "params": {"pop_size": 30}}
    status, body = _post(f"{lab_server}/api/lab/train", preset)
    assert status == 202
    job = _wait(lab_server, body["job_id"])
    assert job["status"] == "done", job
    recorded = json.loads((RUNS_DIR / "ga_2opt_seed0_tuned.json").read_text())
    assert job["result"]["cost"] == pytest.approx(recorded["cost"], abs=1e-6)
    sim = _get(f"{lab_server}/api/simulation?run={job['result']['run_file']}")
    assert sim["meta"]["live"] is True and len(sim["perm"]) == 201
    assert sim["totals"]["total_dist_km"] == pytest.approx(recorded["cost"], abs=1e-3)


def test_every_algorithm_trains_quickly(lab_server: str) -> None:
    cases = [
        {"algorithm": "ga", "budget": 20000, "params": {"pop_size": 20}},
        {"algorithm": "nsga2", "budget": 20000, "params": {"pop_size": 20}},
        {"algorithm": "memetic_nsga2", "budget": 20000, "params": {"pop_size": 20}},
        {"algorithm": "ils", "params": {"time_limit_s": 1}},
        {"algorithm": "nn", "objective": "eta_dur"},
        {"algorithm": "ga_2opt", "objective": "eta_dur", "budget": 20000, "params": {"pop_size": 20, "use_or_opt": True}},
    ]
    for case in cases:
        status, body = _post(f"{lab_server}/api/lab/train", case)
        assert status == 202, (case, body)
        job = _wait(lab_server, body["job_id"])
        assert job["status"] == "done", (case, job)
        sim = _get(f"{lab_server}/api/simulation?run={job['result']['run_file']}")
        assert sorted(sim["perm"]) == list(range(201))


def test_bad_requests_are_reported_not_crashing(lab_server: str) -> None:
    status, body = _post(f"{lab_server}/api/lab/train", {"algorithm": "magic"})
    assert status == 202
    job = _wait(lab_server, body["job_id"])
    assert job["status"] == "error" and "Unknown algorithm" in job["error"]
    try:
        _get(f"{lab_server}/api/job/missing")
        raise AssertionError("expected 404")
    except urllib.error.HTTPError as err:
        assert err.code == 404
    try:
        _get(f"{lab_server}/api/simulation?run=exp/../../data/agencies.csv")
        raise AssertionError("expected 404")
    except urllib.error.HTTPError as err:
        assert err.code == 404
