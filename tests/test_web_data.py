"""Tests for the web UI simulation data builder and HTTP endpoints."""

from __future__ import annotations

import json
from functools import partial
from http.server import ThreadingHTTPServer
import threading
import urllib.request

import pytest

from tsp.web_data import (
    build_simulation_payload,
    extract_brand,
    list_runs,
    load_agency_metadata,
    load_run_simulation,
    validate_perm,
)


def test_extract_brand_handles_missing_closing_bracket() -> None:
    assert extract_brand("Agence de Adrar [Yalidine]") == "Yalidine"
    assert extract_brand("Agence Centre Ville (Cité 1014 Logts) [Yalidine") == "Yalidine"
    assert extract_brand("Agence les Allmands [Easy and Speed]") == "EasyAndSpeed"


def test_load_agency_metadata_count_and_wilayas() -> None:
    agencies = load_agency_metadata()
    assert len(agencies) == 201
    assert agencies[0]["id"] == 0
    assert agencies[-1]["id"] == 200
    assert len({a["wilaya_code"] for a in agencies}) == 55


def test_validate_perm_rejects_invalid() -> None:
    assert validate_perm([2, 0, 1], 3) == [2, 0, 1]
    with pytest.raises(ValueError):
        validate_perm([0, 0, 1], 3)
    with pytest.raises(ValueError):
        validate_perm([0, 1], 3)


def test_load_run_simulation_ga_seed0() -> None:
    runs = list_runs()
    assert any(r["filename"] == "ga_seed0.json" for r in runs)

    sim = load_run_simulation("ga_seed0.json")
    assert len(sim["perm"]) == 201
    assert len(sim["legs"]) == 201
    assert len(sim["agencies"]) == 201
    assert sim["legs"][-1]["is_return"] is True
    assert sim["totals"]["total_dist_km"] == pytest.approx(15567.4944, rel=1e-6)
    assert sim["totals"]["total_osrm_dur_s"] > 0
    assert sim["totals"]["total_eta_dur_s"] > 0
    assert sim["totals"]["roads_cached_legs"] == 201
    assert len(sim["legs"][0]["path"]) >= 2
    assert len(sim["history"]) > 100


def test_simplify_path_preserves_endpoints() -> None:
    from tsp.road_geometry import simplify_path

    pts = [[36.0, 3.0], [36.0001, 3.05], [36.0, 3.1], [36.5, 3.5]]
    out = simplify_path(pts, tolerance=0.002)
    assert out[0] == [36.0, 3.0]
    assert out[-1] == [36.5, 3.5]
    assert len(out) <= len(pts)


def test_build_simulation_payload_custom_perm() -> None:
    perm = list(range(201))
    sim = build_simulation_payload({"perm": perm, "objective": "dist"}, run_name="identity_test")
    assert sim["meta"]["run_name"] == "identity_test"
    assert len(sim["legs"]) == 201
    assert sim["totals"]["total_dist_km"] > 0


def test_serve_ui_http_endpoints() -> None:
    import sys
    from pathlib import Path

    root = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root / "scripts"))
    import serve_ui  # noqa: E402

    handler = partial(serve_ui.PuzzleUIHandler, directory=str(root / "web"))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/runs") as resp:
            assert resp.status == 200
            runs_data = json.loads(resp.read().decode("utf-8"))
            assert any(r["filename"] == "ga_seed0.json" for r in runs_data["runs"])

        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/simulation?run=ga_seed0.json") as resp:
            assert resp.status == 200
            sim_data = json.loads(resp.read().decode("utf-8"))
            assert len(sim_data["perm"]) == 201

        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/simulate_custom",
            data=json.dumps({"name": "rev", "perm": list(reversed(range(201)))}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as resp:
            assert resp.status == 200
            custom_data = json.loads(resp.read().decode("utf-8"))
            assert custom_data["meta"]["run_name"] == "rev"
            assert len(custom_data["legs"]) == 201

        with urllib.request.urlopen(f"http://127.0.0.1:{port}/index.html") as resp:
            assert resp.status == 200
            html_text = resp.read().decode("utf-8")
            assert "Yalidine Tour" in html_text
    finally:
        server.shutdown()
        server.server_close()
