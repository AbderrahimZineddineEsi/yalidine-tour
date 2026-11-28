"""Parity tests verifying that JS core ports match src/tsp/ Python implementations."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tsp.evaluate import tour_cost
from tsp.local_search import build_prefix_costs, or_opt_delta, two_opt_delta
from tsp.nsga2 import crowding_distance, fast_non_dominated_sort, hypervolume_2d

ROOT = Path(__file__).resolve().parent.parent
JS_CORE = ROOT / "learn" / "widgets" / "core" / "tsp_core.js"


def _py_ox_with_cuts(p1: list[int], p2: list[int], cut_a: int, cut_b: int) -> list[int]:
    n = len(p1)
    i, j = min(cut_a, cut_b), max(cut_a, cut_b)
    child = [-1] * n
    used = [0] * n
    for idx in range(i, j + 1):
        val = p1[idx]
        child[idx] = val
        used[val] = 1
    write_pos = (j + 1) % n
    for offset in range(n):
        read_pos = (j + 1 + offset) % n
        val = p2[read_pos]
        if used[val] == 0:
            child[write_pos] = val
            used[val] = 1
            write_pos = (write_pos + 1) % n
    return child


def _build_fixed_fixtures() -> dict:
    rng = np.random.default_rng(123)
    n = 8
    mat = rng.uniform(5.0, 50.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)
    perm = [3, 0, 6, 1, 7, 2, 5, 4]
    p1 = [0, 1, 2, 3, 4, 5, 6, 7]
    p2 = [3, 7, 5, 1, 6, 0, 2, 4]
    objs = [[1.0, 5.0], [2.0, 3.0], [4.0, 1.0], [2.0, 5.0], [3.5, 2.5], [1.5, 4.0]]
    return {
        "matrix": mat.tolist(),
        "perm": perm,
        "p1": p1,
        "p2": p2,
        "cutA": 2,
        "cutB": 4,
        "twoOpt": {"i": 2, "j": 5},
        "orOpt": {"i": 1, "blockLen": 2, "p": 5},
        "objs": objs,
        "hvRef": [5.0, 6.0],
    }


def test_python_reference_sanity():
    """Verify the fixture inputs work cleanly on Python functions even if node is absent."""
    fix = _build_fixed_fixtures()
    mat = np.asarray(fix["matrix"], dtype=np.float64)
    perm = np.asarray(fix["perm"], dtype=np.int64)
    fwd, bwd = build_prefix_costs(perm, mat)
    delta_2opt = float(two_opt_delta(perm, mat, fwd, bwd, fix["twoOpt"]["i"], fix["twoOpt"]["j"]))
    rev_perm = perm.copy()
    rev_perm[fix["twoOpt"]["i"] : fix["twoOpt"]["j"] + 1] = rev_perm[fix["twoOpt"]["i"] : fix["twoOpt"]["j"] + 1][::-1]
    assert delta_2opt == pytest.approx(float(tour_cost(rev_perm, mat) - tour_cost(perm, mat)), abs=1e-9)


def test_js_python_parity_with_node():
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("Node.js binary ('node') is not installed in this environment; skipping JS parity execution.")

    fix = _build_fixed_fixtures()
    mat = np.asarray(fix["matrix"], dtype=np.float64)
    perm = np.asarray(fix["perm"], dtype=np.int64)
    fwd, bwd = build_prefix_costs(perm, mat)
    py_fronts, py_ranks = fast_non_dominated_sort(np.asarray(fix["objs"], dtype=np.float64))
    py_crowd = crowding_distance(np.asarray(fix["objs"], dtype=np.float64), py_fronts[0])
    py_hv = hypervolume_2d(np.asarray(fix["objs"], dtype=np.float64), tuple(fix["hvRef"]))

    runner = f"""
import * as core from {json.dumps(JS_CORE.as_uri())};
const fix = {json.dumps(fix)};
const tc = core.tourCost(fix.perm, fix.matrix);
const ox = core.oxCrossover(fix.p1, fix.p2, fix.cutA, fix.cutB);
const inv = core.mutateInversionAt(fix.p1, 2, 5);
const swp = core.mutateSwapAt(fix.p1, 1, 3);
const ins = core.mutateInsertionAt(fix.p1, 1, 4);
const {{ fwd, bwd }} = core.buildPrefixCosts(fix.perm, fix.matrix);
const d2 = core.twoOptDelta(fix.perm, fix.matrix, fwd, bwd, fix.twoOpt.i, fix.twoOpt.j);
const dor = core.orOptDelta(fix.perm, fix.matrix, fix.orOpt.i, fix.orOpt.blockLen, fix.orOpt.p);
const nds = core.fastNonDominatedSort(fix.objs);
const cd = core.crowdingDistance(fix.objs, nds.fronts[0]).map(v => Number.isFinite(v) ? v : "INF");
const hv = core.hypervolume2d(fix.objs, fix.hvRef);
console.log(JSON.stringify({{ tc, ox, inv, swp, ins, fwd, bwd, d2, dor, nds, cd, hv }}));
"""
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", runner],
        capture_output=True,
        text=True,
        check=True,
    )
    js_out = json.loads(proc.stdout)

    assert js_out["tc"] == pytest.approx(float(tour_cost(perm, mat)), abs=1e-10)
    assert js_out["ox"] == _py_ox_with_cuts(fix["p1"], fix["p2"], fix["cutA"], fix["cutB"])
    assert js_out["inv"] == [0, 1, 5, 4, 3, 2, 6, 7]
    assert js_out["swp"] == [0, 3, 2, 1, 4, 5, 6, 7]
    assert js_out["ins"] == [0, 2, 3, 4, 1, 5, 6, 7]
    assert js_out["fwd"] == pytest.approx(fwd.tolist(), abs=1e-10)
    assert js_out["bwd"] == pytest.approx(bwd.tolist(), abs=1e-10)
    assert js_out["d2"] == pytest.approx(
        float(two_opt_delta(perm, mat, fwd, bwd, fix["twoOpt"]["i"], fix["twoOpt"]["j"])), abs=1e-10
    )
    assert js_out["dor"] == pytest.approx(
        float(or_opt_delta(perm, mat, fix["orOpt"]["i"], fix["orOpt"]["blockLen"], fix["orOpt"]["p"])), abs=1e-10
    )
    assert js_out["nds"]["fronts"] == py_fronts
    assert js_out["nds"]["ranks"] == py_ranks.tolist()
    for jv, pv in zip(js_out["cd"], py_crowd.tolist()):
        if np.isinf(pv):
            assert jv == "INF"
        else:
            assert float(jv) == pytest.approx(float(pv), abs=1e-10)
    assert js_out["hv"] == pytest.approx(float(py_hv), abs=1e-10)
