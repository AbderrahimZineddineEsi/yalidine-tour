"""Tests for DFJ LP lower bound and ILS reference ATSP solver."""

from __future__ import annotations

import itertools

import numpy as np
import pytest

from tsp.reference import compute_dfj_lower_bound, solve_atsp_ils


def test_reference_ils_and_dfj_bound_on_8_node_asymmetric() -> None:
    rng = np.random.default_rng(7)
    n = 8
    mat = rng.uniform(5.0, 100.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)

    best_exact = float("inf")
    for rest in itertools.permutations(range(1, n)):
        perm = (0, *rest)
        cost = sum(float(mat[perm[k], perm[(k + 1) % n]]) for k in range(n))
        if cost < best_exact:
            best_exact = cost

    lb_res = compute_dfj_lower_bound(mat)
    assert lb_res.lower_bound <= best_exact + 1e-6
    assert lb_res.lower_bound > 0.0

    ils_res = solve_atsp_ils(mat, time_limit_s=0.4, seed=42)
    assert ils_res.perm.shape == (n,)
    assert np.array_equal(np.sort(ils_res.perm), np.arange(n, dtype=np.int64))
    assert ils_res.cost == pytest.approx(best_exact, rel=1e-9, abs=1e-9)
