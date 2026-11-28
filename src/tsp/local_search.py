"""Numba-accelerated local search operators for asymmetric TSP."""

from __future__ import annotations

import numpy as np
from numba import njit

from tsp.evaluate import tour_cost


@njit(cache=True)
def build_prefix_costs(perm: np.ndarray, matrix: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Build cumulative forward and backward path-cost arrays along ``perm``.

    ``fwd[k]`` is the cost from ``perm[0]`` to ``perm[k]`` along the tour.
    ``bwd[k]`` is the cost from ``perm[k]`` back to ``perm[0]`` in reverse order.
    """
    n = perm.shape[0]
    fwd = np.empty(n, dtype=np.float64)
    bwd = np.empty(n, dtype=np.float64)
    fwd[0] = 0.0
    bwd[0] = 0.0
    for k in range(n - 1):
        u = perm[k]
        v = perm[k + 1]
        fwd[k + 1] = fwd[k] + matrix[u, v]
        bwd[k + 1] = bwd[k] + matrix[v, u]
    return fwd, bwd


@njit(cache=True)
def two_opt_delta(
    perm: np.ndarray,
    matrix: np.ndarray,
    fwd: np.ndarray,
    bwd: np.ndarray,
    i: int,
    j: int,
) -> float:
    """Compute exact asymmetric cost change of reversing segment ``perm[i..j]``.

    Requires ``0 <= i < j <= n - 1`` and ``not (i == 0 and j == n - 1)``.
    Runs in O(1) time using precomputed ``fwd`` and ``bwd`` prefix sums.
    """
    n = perm.shape[0]
    prev_idx = n - 1 if i == 0 else i - 1
    next_idx = 0 if j == n - 1 else j + 1

    u_prev = perm[prev_idx]
    u_i = perm[i]
    u_j = perm[j]
    u_next = perm[next_idx]

    boundary_delta = (
        (matrix[u_prev, u_j] + matrix[u_i, u_next])
        - (matrix[u_prev, u_i] + matrix[u_j, u_next])
    )
    inner_delta = (bwd[j] - bwd[i]) - (fwd[j] - fwd[i])
    return boundary_delta + inner_delta


@njit(cache=True)
def _reverse_segment(perm: np.ndarray, i: int, j: int) -> None:
    """Reverse ``perm[i..j]`` in place."""
    left = i
    right = j
    while left < right:
        perm[left], perm[right] = perm[right], perm[left]
        left += 1
        right -= 1


@njit(cache=True)
def two_opt_first_improvement(
    perm: np.ndarray,
    matrix: np.ndarray,
    max_checks: int,
    start_i: int = 0,
) -> tuple[np.ndarray, float, int, bool]:
    """Run circular first-improvement asymmetric 2-opt up to ``max_checks`` tests.

    Returns ``(improved_perm, exact_cost, n_checks, is_local_optimum)``.
    """
    out = perm.copy()
    n = out.shape[0]
    cost = tour_cost(out, matrix)
    if n < 3 or max_checks <= 0:
        return out, cost, 0, n < 3

    n_pairs = (n * (n - 1)) // 2 - 1
    if n_pairs <= 0:
        return out, cost, 0, True

    fwd, bwd = build_prefix_costs(out, matrix)

    i = start_i % (n - 1)
    j = i + 1
    if i == 0 and j == n - 1:
        i = 1
        j = 2

    n_checks = 0
    checks_since_improve = 0
    tol = 1e-10 * (cost if cost > 1.0 else 1.0)

    while n_checks < max_checks and checks_since_improve < n_pairs:
        delta = two_opt_delta(out, matrix, fwd, bwd, i, j)
        n_checks += 1
        if delta < -tol:
            _reverse_segment(out, i, j)
            cost += delta
            tol = 1e-10 * (cost if cost > 1.0 else 1.0)
            fwd, bwd = build_prefix_costs(out, matrix)
            checks_since_improve = 0
        else:
            checks_since_improve += 1

        j += 1
        if j >= n or (i == 0 and j == n - 1):
            i += 1
            if i >= n - 1:
                i = 0
            j = i + 1

    exact_cost = tour_cost(out, matrix)
    is_local_opt = checks_since_improve >= n_pairs
    return out, exact_cost, n_checks, is_local_opt


@njit(cache=True)
def or_opt_delta(
    perm: np.ndarray,
    matrix: np.ndarray,
    i: int,
    block_len: int,
    p: int,
) -> float:
    """Compute exact asymmetric delta of relocating ``perm[i:i+block_len]`` after ``perm[p]``.

    Requires ``0 <= i <= n - block_len``, ``1 <= block_len <= n - 2``, and
    ``p`` not in ``{(i - 1) % n, i, ..., i + block_len - 1}``. Runs in O(1).
    """
    n = perm.shape[0]
    prev_i = n - 1 if i == 0 else i - 1
    next_i = (i + block_len) % n
    next_p = 0 if p == n - 1 else p + 1

    u_prev = perm[prev_i]
    first = perm[i]
    last = perm[i + block_len - 1]
    u_next = perm[next_i]
    u_p = perm[p]
    u_pnext = perm[next_p]

    removed = matrix[u_prev, first] + matrix[last, u_next] + matrix[u_p, u_pnext]
    added = matrix[u_prev, u_next] + matrix[u_p, first] + matrix[last, u_pnext]
    return added - removed


@njit(cache=True)
def _relocate_block(perm: np.ndarray, i: int, block_len: int, p: int) -> None:
    """Relocate ``perm[i:i+block_len]`` to immediately follow ``perm[p]`` in place."""
    buf = np.empty(block_len, dtype=np.int64)
    for k in range(block_len):
        buf[k] = perm[i + k]

    if p >= i + block_len:
        shift_count = p - (i + block_len) + 1
        for k in range(shift_count):
            perm[i + k] = perm[i + block_len + k]
        insert_at = p + 1 - block_len
        for k in range(block_len):
            perm[insert_at + k] = buf[k]
    else:
        # p < i - 1
        shift_count = i - (p + 1)
        for k in range(shift_count - 1, -1, -1):
            perm[p + 1 + block_len + k] = perm[p + 1 + k]
        for k in range(block_len):
            perm[p + 1 + k] = buf[k]


@njit(cache=True)
def or_opt_first_improvement(
    perm: np.ndarray,
    matrix: np.ndarray,
    max_checks: int,
    max_block_len: int = 3,
    start_i: int = 0,
) -> tuple[np.ndarray, float, int, bool]:
    """Run first-improvement asymmetric Or-opt (block lengths ``1..max_block_len``).

    Returns ``(improved_perm, exact_cost, n_checks, is_local_optimum)``.
    """
    out = perm.copy()
    n = out.shape[0]
    cost = tour_cost(out, matrix)
    if n < 4 or max_checks <= 0 or max_block_len < 1:
        return out, cost, 0, n < 4

    max_L = max_block_len if max_block_len <= n - 2 else n - 2
    n_checks = 0
    tol = 1e-10 * (cost if cost > 1.0 else 1.0)
    improved_any = True
    full_pass_clean = False

    while improved_any and n_checks < max_checks:
        improved_any = False
        full_pass_clean = True
        for L in range(1, max_L + 1):
            n_starts = n - L + 1
            s_off = start_i % n_starts
            for s in range(n_starts):
                i = (s_off + s) % n_starts
                prev_i = n - 1 if i == 0 else i - 1
                end_i = i + L - 1
                for p in range(n):
                    if p == prev_i or (i <= p <= end_i):
                        continue
                    if n_checks >= max_checks:
                        full_pass_clean = False
                        break
                    delta = or_opt_delta(out, matrix, i, L, p)
                    n_checks += 1
                    if delta < -tol:
                        _relocate_block(out, i, L, p)
                        cost += delta
                        tol = 1e-10 * (cost if cost > 1.0 else 1.0)
                        improved_any = True
                        full_pass_clean = False
                        break
                if improved_any or n_checks >= max_checks:
                    break
            if improved_any or n_checks >= max_checks:
                break

    exact_cost = tour_cost(out, matrix)
    return out, exact_cost, n_checks, full_pass_clean


@njit(cache=True)
def vnd_2opt_or_opt(
    perm: np.ndarray,
    matrix: np.ndarray,
    max_checks: int,
    max_block_len: int = 3,
    start_i: int = 0,
) -> tuple[np.ndarray, float, int, bool]:
    """Alternate asymmetric 2-opt and Or-opt until reaching a joint local optimum."""
    out = perm.copy()
    n = out.shape[0]
    cost = tour_cost(out, matrix)
    if n < 3 or max_checks <= 0:
        return out, cost, 0, n < 3

    total_checks = 0
    is_opt_2 = False
    is_opt_or = False

    while total_checks < max_checks:
        out, cost, c2, is_opt_2 = two_opt_first_improvement(
            out, matrix, max_checks - total_checks, start_i=start_i
        )
        total_checks += c2
        if total_checks >= max_checks or not is_opt_2:
            is_opt_or = False
            break

        before_or = cost
        out, cost, cor, is_opt_or = or_opt_first_improvement(
            out,
            matrix,
            max_checks - total_checks,
            max_block_len=max_block_len,
            start_i=start_i,
        )
        total_checks += cor
        if not is_opt_or:
            break
        # If Or-opt made no further improvement after 2-opt converged, we are at joint optimum
        if cost >= before_or - 1e-10 * (before_or if before_or > 1.0 else 1.0):
            break

    return out, cost, total_checks, (is_opt_2 and is_opt_or)

