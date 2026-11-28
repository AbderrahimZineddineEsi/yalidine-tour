"""Tests for asymmetric 2-opt local search and memetic GA + 2-opt."""

from __future__ import annotations

import itertools

import numpy as np
import pytest

from tsp.evaluate import Evaluator, tour_cost
from tsp.local_search import (
    build_prefix_costs,
    or_opt_delta,
    or_opt_first_improvement,
    two_opt_delta,
    two_opt_first_improvement,
    vnd_2opt_or_opt,
)
from tsp.memetic import run_ga_2opt


def _is_valid_perm(arr: np.ndarray, n: int) -> bool:
    return (
        arr.ndim == 1
        and arr.shape[0] == n
        and np.array_equal(np.sort(arr), np.arange(n, dtype=np.int64))
    )


def _naive_tour_cost(perm: np.ndarray, mat: np.ndarray) -> float:
    n = len(perm)
    return sum(float(mat[perm[k], perm[(k + 1) % n]]) for k in range(n))


def test_two_opt_delta_matches_full_recomputation_asymmetric() -> None:
    rng = np.random.default_rng(2026)
    for n in (4, 8, 15, 25):
        mat = rng.uniform(1.0, 200.0, size=(n, n))
        np.fill_diagonal(mat, 0.0)
        # Ensure strong asymmetry
        mat = mat * rng.uniform(0.6, 1.4, size=(n, n))
        np.fill_diagonal(mat, 0.0)

        for _ in range(5):
            perm = rng.permutation(n).astype(np.int64)
            base_cost = _naive_tour_cost(perm, mat)
            fwd, bwd = build_prefix_costs(perm, mat)

            for i in range(n - 1):
                for j in range(i + 1, n):
                    if i == 0 and j == n - 1:
                        continue
                    delta = float(two_opt_delta(perm, mat, fwd, bwd, i, j))
                    rev_perm = perm.copy()
                    rev_perm[i : j + 1] = rev_perm[i : j + 1][::-1]
                    new_cost = _naive_tour_cost(rev_perm, mat)
                    assert delta == pytest.approx(new_cost - base_cost, rel=1e-11, abs=1e-11)


def test_two_opt_first_improvement_reaches_true_local_optimum() -> None:
    rng = np.random.default_rng(77)
    n = 30
    mat = rng.uniform(5.0, 150.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)

    perm = rng.permutation(n).astype(np.int64)
    orig_cost = float(tour_cost(perm, mat))

    opt_perm, opt_cost, n_checks, is_local_opt = two_opt_first_improvement(
        perm, mat, max_checks=100_000, start_i=3
    )

    assert _is_valid_perm(opt_perm, n)
    assert is_local_opt
    assert n_checks > 0
    assert opt_cost < orig_cost
    assert opt_cost == pytest.approx(float(tour_cost(opt_perm, mat)), rel=1e-12, abs=1e-12)

    # Verify NO single 2-opt move can improve opt_perm
    fwd, bwd = build_prefix_costs(opt_perm, mat)
    for i in range(n - 1):
        for j in range(i + 1, n):
            if i == 0 and j == n - 1:
                continue
            d = float(two_opt_delta(opt_perm, mat, fwd, bwd, i, j))
            assert d >= -1e-9


def test_ga_2opt_reaches_bruteforce_optimum_8_node_asymmetric() -> None:
    rng = np.random.default_rng(7)
    n = 8
    mat = rng.uniform(5.0, 100.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)

    best_exact = float("inf")
    for rest in itertools.permutations(range(1, n)):
        perm = np.array((0, *rest), dtype=np.int64)
        c = _naive_tour_cost(perm, mat)
        if c < best_exact:
            best_exact = c

    ev = Evaluator(mat, budget=2000)
    res = run_ga_2opt(ev, rng_seed=0, pop_size=50, elitism=2)

    assert _is_valid_perm(res.best_perm, n)
    assert res.best_cost == pytest.approx(best_exact, rel=1e-12, abs=1e-12)
    assert float(tour_cost(res.best_perm, mat)) == pytest.approx(best_exact)
    assert ev.n_evals <= ev.budget


def test_ga_2opt_never_exceeds_budget_and_is_deterministic() -> None:
    rng = np.random.default_rng(99)
    n = 20
    mat = rng.uniform(1.0, 80.0, size=(n, n))
    np.fill_diagonal(mat, 0.0)

    for budget in (15, 50, 123.5, 400):
        ev = Evaluator(mat, budget=budget)
        res = run_ga_2opt(ev, rng_seed=4, pop_size=20, elitism=2)
        assert _is_valid_perm(res.best_perm, n)
        assert ev.n_evals <= ev.budget + 1e-12
        assert res.best_cost == pytest.approx(float(tour_cost(res.best_perm, mat)))
        evals_hist = [h[0] for h in res.history]
        assert all(evals_hist[k] <= evals_hist[k + 1] + 1e-12 for k in range(len(evals_hist) - 1))
        assert evals_hist[-1] <= float(budget) + 1e-12

    res1 = run_ga_2opt(Evaluator(mat, budget=600), rng_seed=12345, ls_top_k=5)
    res2 = run_ga_2opt(Evaluator(mat, budget=600), rng_seed=12345, ls_top_k=5)
    assert np.array_equal(res1.best_perm, res2.best_perm)
    assert res1.best_cost == res2.best_cost
    assert res1.history == res2.history


def test_or_opt_delta_and_local_optimum_asymmetric() -> None:
    rng = np.random.default_rng(31415)
    for n in (5, 10, 18):
        mat = rng.uniform(2.0, 100.0, size=(n, n)) * rng.uniform(0.5, 1.5, size=(n, n))
        np.fill_diagonal(mat, 0.0)
        perm = rng.permutation(n).astype(np.int64)
        base_cost = _naive_tour_cost(perm, mat)

        for L in (1, 2, 3):
            if L > n - 2:
                continue
            for i in range(n - L + 1):
                prev_i = (i - 1) % n
                for p in range(n):
                    if p == prev_i or (i <= p <= i + L - 1):
                        continue
                    delta = float(or_opt_delta(perm, mat, i, L, p))
                    lst = perm.tolist()
                    block = lst[i : i + L]
                    del lst[i : i + L]
                    p_val = int(perm[p])
                    pos_after = lst.index(p_val) + 1
                    new_perm = np.array(lst[:pos_after] + block + lst[pos_after:], dtype=np.int64)
                    new_cost = _naive_tour_cost(new_perm, mat)
                    assert delta == pytest.approx(new_cost - base_cost, rel=1e-11, abs=1e-11)

    # Verify VND (2-opt + Or-opt) reaches joint local optimum and GA+Or-opt respects budget
    n = 25
    mat = rng.uniform(5.0, 120.0, size=(n, n)) * rng.uniform(0.6, 1.4, size=(n, n))
    np.fill_diagonal(mat, 0.0)
    perm = rng.permutation(n).astype(np.int64)
    opt_perm, opt_cost, checks, is_opt = vnd_2opt_or_opt(perm, mat, max_checks=200_000, max_block_len=3)
    assert _is_valid_perm(opt_perm, n)
    assert is_opt
    assert checks > 0
    assert opt_cost == pytest.approx(_naive_tour_cost(opt_perm, mat), rel=1e-12, abs=1e-12)

    fwd, bwd = build_prefix_costs(opt_perm, mat)
    for i in range(n - 1):
        for j in range(i + 1, n):
            if not (i == 0 and j == n - 1):
                assert float(two_opt_delta(opt_perm, mat, fwd, bwd, i, j)) >= -1e-9
    for L in (1, 2, 3):
        for i in range(n - L + 1):
            prev_i = (i - 1) % n
            for p in range(n):
                if p != prev_i and not (i <= p <= i + L - 1):
                    assert float(or_opt_delta(opt_perm, mat, i, L, p)) >= -1e-9

    ev = Evaluator(mat, budget=350.0)
    res = run_ga_2opt(ev, rng_seed=9, pop_size=15, elitism=2, use_or_opt=True)
    assert _is_valid_perm(res.best_perm, n)
    assert ev.n_evals <= ev.budget + 1e-12
    assert res.best_cost == pytest.approx(float(tour_cost(res.best_perm, mat)))

