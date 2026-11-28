"""Numba-accelerated permutation genetic operators for asymmetric TSP."""

from __future__ import annotations

import numpy as np
from numba import njit


@njit(cache=True)
def seed_rng(seed: int) -> None:
    """Seed Numba's internal random number generator."""
    np.random.seed(seed)


@njit(cache=True)
def random_permutation(n: int) -> np.ndarray:
    """Return a random permutation of ``0..n-1``."""
    return np.random.permutation(n).astype(np.int64)


@njit(cache=True)
def tournament_selection(costs: np.ndarray, k: int) -> int:
    """Select the index of the lowest-cost individual among ``k`` random samples."""
    pop_size = costs.shape[0]
    n_picks = k if k >= 1 else 1
    best_idx = np.random.randint(0, pop_size)
    best_cost = costs[best_idx]
    for _ in range(1, n_picks):
        idx = np.random.randint(0, pop_size)
        c = costs[idx]
        if c < best_cost:
            best_cost = c
            best_idx = idx
    return best_idx


@njit(cache=True)
def ox_crossover(parent1: np.ndarray, parent2: np.ndarray) -> np.ndarray:
    """Order Crossover (OX1) returning a valid permutation of ``0..n-1``."""
    n = parent1.shape[0]
    if n <= 1:
        return parent1.copy()

    i = np.random.randint(0, n)
    j = np.random.randint(0, n)
    if i > j:
        i, j = j, i

    child = np.empty(n, dtype=np.int64)
    used = np.zeros(n, dtype=np.uint8)

    for idx in range(i, j + 1):
        val = parent1[idx]
        child[idx] = val
        used[val] = 1

    write_pos = (j + 1) % n
    for offset in range(n):
        read_pos = (j + 1 + offset) % n
        val = parent2[read_pos]
        if used[val] == 0:
            child[write_pos] = val
            used[val] = 1
            write_pos = (write_pos + 1) % n

    return child


@njit(cache=True)
def mutate_inversion(perm: np.ndarray) -> np.ndarray:
    """Return a copy of ``perm`` with a random segment reversed."""
    out = perm.copy()
    n = out.shape[0]
    if n < 2:
        return out
    i = np.random.randint(0, n)
    j = np.random.randint(0, n - 1)
    if j >= i:
        j += 1
    if i > j:
        i, j = j, i
    left = i
    right = j
    while left < right:
        out[left], out[right] = out[right], out[left]
        left += 1
        right -= 1
    return out


@njit(cache=True)
def mutate_swap(perm: np.ndarray) -> np.ndarray:
    """Return a copy of ``perm`` with two distinct positions swapped."""
    out = perm.copy()
    n = out.shape[0]
    if n < 2:
        return out
    i = np.random.randint(0, n)
    j = np.random.randint(0, n - 1)
    if j >= i:
        j += 1
    out[i], out[j] = out[j], out[i]
    return out


@njit(cache=True)
def mutate_insertion(perm: np.ndarray) -> np.ndarray:
    """Return a copy of ``perm`` with one element moved to another position."""
    out = perm.copy()
    n = out.shape[0]
    if n < 2:
        return out
    i = np.random.randint(0, n)
    j = np.random.randint(0, n - 1)
    if j >= i:
        j += 1
    val = out[i]
    if i < j:
        for k in range(i, j):
            out[k] = out[k + 1]
    else:
        for k in range(i, j, -1):
            out[k] = out[k - 1]
    out[j] = val
    return out
