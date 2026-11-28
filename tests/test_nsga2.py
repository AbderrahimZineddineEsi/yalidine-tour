"""Tests for NSGA-II sorting, crowding distance, hypervolume, and bi-objective ATSP."""

from __future__ import annotations

import numpy as np
import pytest

from tsp.evaluate import BiEvaluator, tour_cost
from tsp.nsga2 import (
    crowding_distance,
    fast_non_dominated_sort,
    hypervolume_2d,
    non_dominated_indices,
    normalized_hypervolume_2d,
    run_memetic_nsga2,
    run_nsga2,
    spread_2d,
)


def _is_valid_perm(arr: np.ndarray, n: int) -> bool:
    return (
        arr.ndim == 1
        and arr.shape[0] == n
        and np.array_equal(np.sort(arr), np.arange(n, dtype=np.int64))
    )


def test_fast_non_dominated_sort_hand_checked() -> None:
    # 6 points in 2D minimization:
    # 0: (1, 5) - Front 0
    # 1: (2, 3) - Front 0
    # 2: (4, 1) - Front 0
    # 3: (2, 5) - dominated by 0 and 1 -> Front 1
    # 4: (5, 2) - dominated by 2 -> Front 1
    # 5: (6, 6) - dominated by all -> Front 2
    objs = np.array(
        [
            [1.0, 5.0],
            [2.0, 3.0],
            [4.0, 1.0],
            [2.0, 5.0],
            [5.0, 2.0],
            [6.0, 6.0],
        ],
        dtype=np.float64,
    )
    fronts, ranks = fast_non_dominated_sort(objs)

    assert [sorted(f) for f in fronts] == [[0, 1, 2], [3, 4], [5]]
    assert ranks.tolist() == [0, 0, 0, 1, 1, 2]


def test_crowding_distance_hand_checked() -> None:
    # Front points: (1, 5), (2, 3), (4, 1), (2.5, 2.5)
    objs = np.array(
        [
            [1.0, 5.0],  # 0: min obj0 -> inf
            [2.0, 3.0],  # 1: interior
            [2.5, 2.5],  # 2: interior
            [4.0, 1.0],  # 3: min obj1 -> inf
        ],
        dtype=np.float64,
    )
    cd = crowding_distance(objs, [0, 1, 2, 3])
    assert np.isinf(cd[0])
    assert np.isinf(cd[3])
    # Span obj0 = 4 - 1 = 3.0; span obj1 = 5 - 1 = 4.0
    # Point 1 (2, 3): (2.5 - 1.0)/3 + (5.0 - 2.5)/4 = 0.5 + 0.625 = 1.125
    # Point 2 (2.5, 2.5): (4.0 - 2.0)/3 + (3.0 - 1.0)/4 = 2/3 + 0.5 = 1.166666...
    assert cd[1] == pytest.approx(1.125)
    assert cd[2] == pytest.approx(2.0 / 3.0 + 0.5)

    # Identical points / zero span should not divide by zero
    flat = np.array([[2.0, 3.0], [2.0, 3.0], [2.0, 3.0]], dtype=np.float64)
    cd_flat = crowding_distance(flat, [0, 1, 2])
    assert np.isinf(cd_flat[0])
    assert np.isinf(cd_flat[2])
    assert cd_flat[1] == 0.0


def test_hypervolume_2d_hand_checked() -> None:
    pts = np.array([[2.0, 8.0], [5.0, 3.0], [6.0, 7.0]], dtype=np.float64)
    # (6, 7) is dominated by (5, 3); union of [2,10]x[8,10] and [5,10]x[3,10] = 16 + 35 - 10 = 41
    hv = hypervolume_2d(pts, (10.0, 10.0))
    assert hv == pytest.approx(41.0)
    assert hypervolume_2d(np.array([[12.0, 12.0]]), (10.0, 10.0)) == 0.0


def test_nsga2_synthetic_biobjective_valid_deterministic_and_budget() -> None:
    rng = np.random.default_rng(42)
    n = 16
    m1 = rng.uniform(5.0, 100.0, size=(n, n))
    m2 = rng.uniform(5.0, 100.0, size=(n, n))
    np.fill_diagonal(m1, 0.0)
    np.fill_diagonal(m2, 0.0)

    for budget in (15, 105, 500):
        ev = BiEvaluator(m1, m2, budget=budget)
        res = run_nsga2(ev, rng_seed=0, pop_size=30)
        assert ev.n_evals <= ev.budget
        assert ev.n_evals == float(budget)
        assert res.pareto_perms.shape[0] >= 1
        for k in range(res.pareto_perms.shape[0]):
            perm = res.pareto_perms[k]
            assert _is_valid_perm(perm, n)
            assert res.pareto_objs[k, 0] == pytest.approx(float(tour_cost(perm, m1)))
            assert res.pareto_objs[k, 1] == pytest.approx(float(tour_cost(perm, m2)))

        # Returned Pareto front must be mutually non-dominated
        nd_idx = non_dominated_indices(res.pareto_objs)
        assert len(nd_idx) == res.pareto_objs.shape[0]

    # Determinism check
    r1 = run_nsga2(BiEvaluator(m1, m2, budget=600), rng_seed=99, pop_size=30)
    r2 = run_nsga2(BiEvaluator(m1, m2, budget=600), rng_seed=99, pop_size=30)
    assert np.array_equal(r1.pareto_perms, r2.pareto_perms)
    assert np.allclose(r1.pareto_objs, r2.pareto_objs)
    assert r1.history == r2.history


def test_normalized_hypervolume_and_spread_hand_checked() -> None:
    ideal = (10.0, 20.0)
    nadir = (30.0, 60.0)
    # Normalized points: (0.0, 1.0) -> outside (< 1.0), (0.5, 0.25), (0.25, 0.5)
    pts = np.array([[15.0, 40.0], [20.0, 30.0]], dtype=np.float64)
    # Normalized: (0.25, 0.5) and (0.5, 0.25) -> union in [0,1]^2 = 0.75*0.5 + 0.5*0.25?
    # Area dominated wrt (1,1): [0.25, 1]x[0.5, 1] = 0.75*0.5 = 0.375; plus [0.5, 1]x[0.25, 0.5] = 0.5*0.25 = 0.125 -> 0.50
    hv = normalized_hypervolume_2d(pts, ideal, nadir)
    assert hv == pytest.approx(0.50)

    # Ideal uniform spread hitting exact extremes -> Delta = 0.0
    even = np.array([[10.0, 60.0], [20.0, 40.0], [30.0, 20.0]], dtype=np.float64)
    sp = spread_2d(even, ideal, nadir, extreme_dist=(10.0, 60.0), extreme_dur=(30.0, 20.0))
    assert sp == pytest.approx(0.0)
    assert spread_2d(np.array([[15.0, 40.0]]), ideal, nadir, (10.0, 60.0), (30.0, 20.0)) == pytest.approx(1.0)


def test_memetic_nsga2_valid_deterministic_and_budget() -> None:
    rng = np.random.default_rng(123)
    n = 18
    m1 = rng.uniform(5.0, 100.0, size=(n, n)) * rng.uniform(0.7, 1.3, size=(n, n))
    m2 = rng.uniform(5.0, 100.0, size=(n, n)) * rng.uniform(0.7, 1.3, size=(n, n))
    np.fill_diagonal(m1, 0.0)
    np.fill_diagonal(m2, 0.0)

    for budget in (15, 50, 123.5, 600):
        ev = BiEvaluator(m1, m2, budget=budget)
        res = run_memetic_nsga2(ev, rng_seed=7, pop_size=20, n_weights=11)
        assert ev.n_evals <= ev.budget + 1e-12
        assert res.pareto_perms.shape[0] >= 1
        for k in range(res.pareto_perms.shape[0]):
            perm = res.pareto_perms[k]
            assert _is_valid_perm(perm, n)
            assert res.pareto_objs[k, 0] == pytest.approx(float(tour_cost(perm, m1)))
            assert res.pareto_objs[k, 1] == pytest.approx(float(tour_cost(perm, m2)))
        nd_idx = non_dominated_indices(res.pareto_objs)
        assert len(nd_idx) == res.pareto_objs.shape[0]

    r1 = run_memetic_nsga2(BiEvaluator(m1, m2, budget=600), rng_seed=42, pop_size=20)
    r2 = run_memetic_nsga2(BiEvaluator(m1, m2, budget=600), rng_seed=42, pop_size=20)
    assert np.array_equal(r1.pareto_perms, r2.pareto_perms)
    assert np.allclose(r1.pareto_objs, r2.pareto_objs)
    assert r1.history == r2.history
