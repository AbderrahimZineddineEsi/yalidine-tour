"""Unit and integration tests for the core asymmetric TSP GA package."""

from __future__ import annotations

import itertools
import warnings

import numpy as np
import pytest

from tsp.evaluate import Evaluator, tour_cost
from tsp.ga import run_ga
from tsp.instance import load_instance
from tsp.operators import (
    mutate_insertion,
    mutate_inversion,
    mutate_swap,
    ox_crossover,
    random_permutation,
    seed_rng,
    tournament_selection,
)


def _is_valid_perm(arr: np.ndarray, n: int) -> bool:
    return (
        arr.ndim == 1
        and arr.shape[0] == n
        and np.array_equal(np.sort(arr), np.arange(n, dtype=np.int64))
    )


def _naive_tour_cost(perm: np.ndarray, mat: np.ndarray) -> float:
    n = len(perm)
    total = 0.0
    for k in range(n):
        total += float(mat[perm[k], perm[(k + 1) % n]])
    return total


def test_tour_cost_vs_naive_python_10x10() -> None:
    rng = np.random.default_rng(123)
    mat = rng.uniform(1.0, 100.0, size=(10, 10))
    np.fill_diagonal(mat, 0.0)

    for _ in range(50):
        perm = rng.permutation(10).astype(np.int64)
        got = float(tour_cost(perm, mat))
        expected = _naive_tour_cost(perm, mat)
        assert got == pytest.approx(expected, rel=1e-12, abs=1e-12)

    # Asymmetric directionality check: reversed tour cost should differ
    perm = np.arange(10, dtype=np.int64)
    rev = perm[::-1].copy()
    assert float(tour_cost(perm, mat)) != pytest.approx(float(tour_cost(rev, mat)))


def test_operators_valid_permutations_1000_trials() -> None:
    seed_rng(42)
    rng = np.random.default_rng(42)
    n = 25

    for _ in range(1000):
        p1 = random_permutation(n)
        p2 = random_permutation(n)
        assert _is_valid_perm(p1, n)
        assert _is_valid_perm(p2, n)

        child = ox_crossover(p1, p2)
        assert _is_valid_perm(child, n)

        m_inv = mutate_inversion(p1)
        m_swp = mutate_swap(p1)
        m_ins = mutate_insertion(p1)
        assert _is_valid_perm(m_inv, n)
        assert _is_valid_perm(m_swp, n)
        assert _is_valid_perm(m_ins, n)

    # Check tournament selection validity
    costs = rng.uniform(10.0, 500.0, size=30)
    for _ in range(200):
        idx = tournament_selection(costs, 3)
        assert 0 <= idx < 30


def test_ga_reaches_bruteforce_optimum_on_random_8_node_asymmetric() -> None:
    rng = np.random.default_rng(7)
    n = 8
    mat = rng.uniform(5.0, 100.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)

    # Exact brute-force optimum (fix node 0 at start)
    best_exact = float("inf")
    for rest in itertools.permutations(range(1, n)):
        perm = np.array((0, *rest), dtype=np.int64)
        c = _naive_tour_cost(perm, mat)
        if c < best_exact:
            best_exact = c

    evaluator = Evaluator(mat, budget=20000)
    res = run_ga(evaluator, rng_seed=0, pop_size=100, tournament_k=3, pc=0.9, pm=0.3)

    assert _is_valid_perm(res.best_perm, n)
    assert res.best_cost == pytest.approx(best_exact, rel=1e-12, abs=1e-12)
    assert float(tour_cost(res.best_perm, mat)) == pytest.approx(best_exact)
    assert evaluator.n_evals <= evaluator.budget
    assert len(res.history) >= 1


def test_evaluator_never_exceeds_budget() -> None:
    rng = np.random.default_rng(99)
    mat = rng.uniform(1.0, 50.0, size=(12, 12))
    np.fill_diagonal(mat, 0.0)

    # Direct Evaluator enforcement
    ev = Evaluator(mat, budget=5.5)
    perm = np.arange(12, dtype=np.int64)
    for _ in range(5):
        assert not ev.exhausted
        ev.evaluate(perm)
    assert ev.n_evals == 5.0
    assert not ev.exhausted
    with pytest.raises(RuntimeError):
        ev.evaluate(perm)
    ev.add_evals(0.5)
    assert ev.n_evals == 5.5
    assert ev.exhausted
    with pytest.raises(RuntimeError):
        ev.add_evals(0.1)

    # GA with non-divisible budgets: pop_size=40, elitism=2 -> 38 offspring/gen
    for budget in (25, 40, 105, 500):
        ev_ga = Evaluator(mat, budget=budget)
        res = run_ga(ev_ga, rng_seed=1, pop_size=40, elitism=2)
        assert ev_ga.n_evals <= ev_ga.budget
        assert ev_ga.n_evals == float(budget)
        assert ev_ga.exhausted
        assert res.history[-1][0] <= float(budget)


def test_ga_deterministic_for_seed() -> None:
    rng = np.random.default_rng(2026)
    mat = rng.uniform(1.0, 100.0, size=(15, 15))
    np.fill_diagonal(mat, 0.0)

    res1 = run_ga(Evaluator(mat, budget=2000), rng_seed=12345, mutation="insertion")
    res2 = run_ga(Evaluator(mat, budget=2000), rng_seed=12345, mutation="insertion")

    assert np.array_equal(res1.best_perm, res2.best_perm)
    assert res1.best_cost == res2.best_cost
    assert res1.history == res2.history

    # Clone-skipping when pc=0, pm=0 should stop cleanly without exceeding budget
    ev_zero = Evaluator(mat, budget=50)
    res_zero = run_ga(ev_zero, rng_seed=1, pop_size=10, pc=0.0, pm=0.0, skip_clones=True)
    assert _is_valid_perm(res_zero.best_perm, 15)
    assert ev_zero.n_evals == 10.0
    assert res_zero.best_cost == pytest.approx(_naive_tour_cost(res_zero.best_perm, mat))


def test_instance_nan_replacement_warns(tmp_path) -> None:
    # Build minimal synthetic dataset with NaN
    (tmp_path / "agencies.csv").write_text(
        "id,name,wilaya_code,wilaya_name,commune,address,lat,lon,source\n"
        "0,A,1,W,C,Addr,36.7,3.0,test\n"
        "1,B,1,W,C,Addr,36.8,3.1,test\n",
        encoding="utf-8",
    )
    dist = np.array([[0.0, 12.0], [np.nan, 0.0]], dtype=np.float64)
    dur = np.array([[0.0, 600.0], [650.0, 0.0]], dtype=np.float64)
    np.save(tmp_path / "osrm_distance_km.npy", dist)
    np.save(tmp_path / "osrm_duration_s.npy", dur)

    with pytest.warns(RuntimeWarning, match="osrm_distance_km"):
        inst = load_instance(source="osrm", data_dir=tmp_path)

    assert inst.n == 2
    assert np.isfinite(inst.dist).all()
    assert inst.dist[1, 0] == pytest.approx(120.0)
    assert inst.coords.shape == (2, 2)


def test_load_real_osrm_instance() -> None:
    inst = load_instance(source="osrm")
    assert inst.n == 201
    assert inst.coords.shape == (201, 2)
    assert inst.dist.shape == (201, 201)
    assert inst.dur.shape == (201, 201)
    assert np.isfinite(inst.dist).all()
    assert np.isfinite(inst.dur).all()
