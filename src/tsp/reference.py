"""Reference ATSP solvers: exact DFJ LP lower bound (HiGHS) and Numba ILS upper bound."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import csr_matrix, lil_matrix, vstack
from scipy.sparse.csgraph import connected_components, maximum_flow

from tsp.evaluate import tour_cost
from tsp.local_search import vnd_2opt_or_opt


@dataclass
class ReferenceResult:
    """Result returned by :func:`solve_atsp_ils`."""

    perm: np.ndarray
    cost: float
    runtime_s: float
    iterations: int


@dataclass
class LowerBoundResult:
    """Result returned by :func:`compute_dfj_lower_bound`."""

    lower_bound: float
    iterations: int
    n_cuts: int
    runtime_s: float


def compute_dfj_lower_bound(
    matrix: np.ndarray,
    max_iters: int = 35,
    callback: Callable[[dict[str, Any]], bool | None] | None = None,
) -> LowerBoundResult:
    """Compute a proven DFJ subtour-elimination LP lower bound using SciPy HiGHS.

    Solves the assignment LP relaxation and iteratively separates violated
    subtour inequalities using connected components and exact s-t max-flow cuts.
    """
    mat = np.asarray(matrix, dtype=np.float64)
    n = int(mat.shape[0])
    if mat.ndim != 2 or mat.shape[0] != mat.shape[1]:
        raise ValueError(f"Expected square matrix, got {mat.shape}")
    if n < 3:
        val = float(mat[0, 1] + mat[1, 0]) if n == 2 else 0.0
        return LowerBoundResult(lower_bound=val, iterations=0, n_cuts=0, runtime_s=0.0)

    t0 = time.perf_counter()
    pairs = [(i, j) for i in range(n) for j in range(n) if i != j]
    idx_map = {p: k for k, p in enumerate(pairs)}
    m_vars = len(pairs)
    c = np.array([mat[i, j] for i, j in pairs], dtype=np.float64)

    A_eq = lil_matrix((2 * n, m_vars), dtype=np.float64)
    for k, (i, j) in enumerate(pairs):
        A_eq[i, k] = 1.0
        A_eq[n + j, k] = 1.0
    A_eq_csc = A_eq.tocsc()
    b_eq = np.ones(2 * n, dtype=np.float64)

    ub_rhs: list[float] = []
    A_ub = None
    scale = 100_000
    last_obj = 0.0
    iters_done = 0

    for it in range(1, max_iters + 1):
        iters_done = it
        res = linprog(
            c,
            A_ub=A_ub,
            b_ub=np.array(ub_rhs, dtype=np.float64) if ub_rhs else None,
            A_eq=A_eq_csc,
            b_eq=b_eq,
            bounds=(0.0, 1.0),
            method="highs",
        )
        if not res.success:
            raise RuntimeError(f"LP relaxation failed: {res.message}")
        last_obj = float(res.fun)

        adj = np.zeros((n, n), dtype=np.int64)
        for k, (i, j) in enumerate(pairs):
            if res.x[k] > 1e-6:
                adj[i, j] = int(round(res.x[k] * scale))

        cuts: set[tuple[int, ...]] = set()
        n_comp, labels = connected_components(csr_matrix(adj + adj.T), directed=False)
        if n_comp > 1:
            for cid in range(n_comp):
                S = tuple(int(x) for x in np.where(labels == cid)[0])
                if 2 <= len(S) <= n - 2:
                    cuts.add(S)
        else:
            adj_csr = csr_matrix(adj)
            for sink in range(1, n):
                for mf, src in (
                    (maximum_flow(adj_csr, 0, sink), 0),
                    (maximum_flow(adj_csr, sink, 0), sink),
                ):
                    if mf.flow_value < scale - 500:
                        cap = adj - mf.flow.toarray()
                        vis = [False] * n
                        q = [src]
                        vis[src] = True
                        while q:
                            u = q.pop()
                            for v in np.where(cap[u] > 0)[0]:
                                if not vis[v]:
                                    vis[v] = True
                                    q.append(int(v))
                        S = tuple(i for i in range(n) if vis[i])
                        if 2 <= len(S) <= n - 2:
                            cuts.add(S)

        if not cuts:
            if callback is not None:
                nz_edges = [
                    (pairs[k][0], pairs[k][1], float(res.x[k]))
                    for k in range(m_vars)
                    if res.x[k] > 1e-4
                ]
                callback({"iter": it, "obj": last_obj, "n_cuts_added": 0, "total_cuts": len(ub_rhs), "edges": nz_edges})
            break

        if callback is not None:
            nz_edges = [
                (pairs[k][0], pairs[k][1], float(res.x[k]))
                for k in range(m_vars)
                if res.x[k] > 1e-4
            ]
            if callback({"iter": it, "obj": last_obj, "n_cuts_added": len(cuts), "total_cuts": len(ub_rhs) + len(cuts), "edges": nz_edges}) is False:
                break

        new_rows = lil_matrix((len(cuts), m_vars), dtype=np.float64)
        for r_i, S in enumerate(cuts):
            for a in S:
                for b_node in S:
                    if a != b_node:
                        new_rows[r_i, idx_map[(a, b_node)]] = 1.0
            ub_rhs.append(len(S) - 1.0)
        new_csr = new_rows.tocsr()
        A_ub = new_csr if A_ub is None else vstack([A_ub, new_csr], format="csr")

    return LowerBoundResult(
        lower_bound=last_obj,
        iterations=iters_done,
        n_cuts=len(ub_rhs),
        runtime_s=time.perf_counter() - t0,
    )


def _nearest_neighbour_tour(matrix: np.ndarray, start: int) -> np.ndarray:
    n = matrix.shape[0]
    vis = np.zeros(n, dtype=bool)
    tour = np.empty(n, dtype=np.int64)
    cur = start
    tour[0] = cur
    vis[cur] = True
    for step in range(1, n):
        row = matrix[cur]
        best_j = -1
        best_v = np.inf
        for j in range(n):
            if not vis[j] and row[j] < best_v:
                best_v = row[j]
                best_j = j
        tour[step] = best_j
        vis[best_j] = True
        cur = best_j
    return tour


def solve_atsp_ils(
    matrix: np.ndarray,
    time_limit_s: float = 20.0,
    seed: int = 42,
    callback: Callable[[dict[str, Any]], bool | None] | None = None,
) -> ReferenceResult:
    """Solve an ATSP using Multi-Start Ruin-and-Recreate + Double-Bridge + VND ILS."""
    mat = np.ascontiguousarray(matrix, dtype=np.float64)
    n = int(mat.shape[0])
    if mat.ndim != 2 or mat.shape[0] != mat.shape[1]:
        raise ValueError(f"Expected square matrix, got {mat.shape}")
    if n <= 2:
        perm = np.arange(n, dtype=np.int64)
        return ReferenceResult(perm=perm, cost=float(tour_cost(perm, mat)), runtime_s=0.0, iterations=0)

    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)

    # Multi-start: evenly spaced Nearest-Neighbour + random starts polished with VND
    starts: list[tuple[float, np.ndarray]] = []
    step_nn = max(1, n // 25)
    for s in range(0, n, step_nn):
        nn = _nearest_neighbour_tour(mat, s)
        p, c, _, _ = vnd_2opt_or_opt(nn, mat, max_checks=500_000, max_block_len=3)
        starts.append((float(c), p))
    for _ in range(20):
        rp = rng.permutation(n).astype(np.int64)
        p, c, _, _ = vnd_2opt_or_opt(rp, mat, max_checks=500_000, max_block_len=3)
        starts.append((float(c), p))

    starts.sort(key=lambda item: item[0])
    best_cost = starts[0][0]
    best_perm = starts[0][1].copy()
    pool = [(c, p.copy()) for c, p in starts[: min(5, len(starts))]]
    if callback is not None:
        callback({"iter": 0, "elapsed_s": time.perf_counter() - t0, "best_cost": float(best_cost)})

    it = 0
    while (time.perf_counter() - t0) < time_limit_s:
        it += 1
        idx = it % len(pool)
        base_c, base_p = pool[idx]

        if n >= 8 and it % 2 == 0:
            cuts = np.sort(rng.choice(np.arange(1, n), size=4, replace=False))
            a, b, cc, d = int(cuts[0]), int(cuts[1]), int(cuts[2]), int(cuts[3])
            kicked = np.concatenate(
                [base_p[:a], base_p[cc:d], base_p[b:cc], base_p[a:b], base_p[d:]]
            )
        else:
            k_rem = min(n - 3, int(rng.integers(max(2, min(6, n // 2)), max(3, min(16, n - 2)))))
            rem_pos = {int(x) for x in rng.choice(n, size=k_rem, replace=False)}
            removed = [int(base_p[pos]) for pos in rem_pos]
            cur_list = [int(base_p[pos]) for pos in range(n) if pos not in rem_pos]
            for city in removed:
                best_pos = 0
                best_delta = float("inf")
                L = len(cur_list)
                for pos in range(L):
                    u = cur_list[pos]
                    v = cur_list[(pos + 1) % L]
                    d_ins = mat[u, city] + mat[city, v] - mat[u, v]
                    if d_ins < best_delta:
                        best_delta = d_ins
                        best_pos = pos + 1
                cur_list.insert(best_pos, city)
            kicked = np.array(cur_list, dtype=np.int64)

        cand, cand_c, _, _ = vnd_2opt_or_opt(
            kicked,
            mat,
            max_checks=500_000,
            max_block_len=3,
            start_i=int(rng.integers(0, max(1, n - 1))),
        )
        if cand_c < best_cost - 1e-9:
            best_cost = float(cand_c)
            best_perm = cand.copy()
            if callback is not None:
                if callback({"iter": it, "elapsed_s": time.perf_counter() - t0, "best_cost": float(best_cost)}) is False:
                    break
        elif callback is not None and it % 50 == 0:
            if callback({"iter": it, "elapsed_s": time.perf_counter() - t0, "best_cost": float(best_cost)}) is False:
                break
        if cand_c < base_c - 1e-9:
            pool[idx] = (float(cand_c), cand.copy())
        elif it % 50 == 0:
            pool[idx] = (best_cost, best_perm.copy())

    return ReferenceResult(
        perm=best_perm,
        cost=float(tour_cost(best_perm, mat)),
        runtime_s=time.perf_counter() - t0,
        iterations=it,
    )
