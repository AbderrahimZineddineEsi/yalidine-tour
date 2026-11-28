"""NSGA-II multi-objective evolutionary algorithm for asymmetric TSP."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np
from numba import njit

from tsp.evaluate import BiEvaluator, tour_cost
from tsp.ga import MUTATION_CODES, _init_population
from tsp.local_search import two_opt_first_improvement
from tsp.operators import (
    mutate_insertion,
    mutate_inversion,
    mutate_swap,
    ox_crossover,
    seed_rng,
)


@dataclass
class NSGA2Result:
    """Result returned by :func:`run_nsga2`."""

    pareto_perms: np.ndarray  # (k, n) unique non-dominated permutations
    pareto_objs: np.ndarray  # (k, 2) [dist, dur]
    history: list[tuple[float, float, float, int, float]]  # (evals, min_obj0, min_obj1, n_front, hv)
    runtime_s: float


@njit(cache=True)
def _compute_ranks_numba(objs: np.ndarray) -> np.ndarray:
    """Fast O(m^2) non-dominated sorting returning rank per solution."""
    m = objs.shape[0]
    ranks = np.empty(m, dtype=np.int64)
    if m == 0:
        return ranks

    dom_count = np.zeros(m, dtype=np.int64)
    # Adjacency list stored in flat array (worst case m*m)
    dom_matrix = np.zeros((m, m), dtype=np.uint8)
    current_front = np.empty(m, dtype=np.int64)
    next_front = np.empty(m, dtype=np.int64)
    cur_len = 0

    for p in range(m):
        p0 = objs[p, 0]
        p1 = objs[p, 1]
        for q in range(m):
            if p == q:
                continue
            q0 = objs[q, 0]
            q1 = objs[q, 1]
            if (p0 <= q0 and p1 <= q1) and (p0 < q0 or p1 < q1):
                dom_matrix[p, q] = 1
            elif (q0 <= p0 and q1 <= p1) and (q0 < p0 or q1 < p1):
                dom_count[p] += 1
        if dom_count[p] == 0:
            ranks[p] = 0
            current_front[cur_len] = p
            cur_len += 1

    rank_idx = 0
    while cur_len > 0:
        nxt_len = 0
        for idx in range(cur_len):
            p = current_front[idx]
            for q in range(m):
                if dom_matrix[p, q] == 1:
                    dom_count[q] -= 1
                    if dom_count[q] == 0:
                        ranks[q] = rank_idx + 1
                        next_front[nxt_len] = q
                        nxt_len += 1
        for idx in range(nxt_len):
            current_front[idx] = next_front[idx]
        cur_len = nxt_len
        rank_idx += 1

    return ranks


def fast_non_dominated_sort(objs: np.ndarray) -> tuple[list[list[int]], np.ndarray]:
    """Partition ``objs`` ``(m, 2)`` into minimization Pareto fronts ``F0, F1, ...``."""
    m = objs.shape[0]
    if m == 0:
        return [], np.empty(0, dtype=np.int64)

    ranks = _compute_ranks_numba(np.ascontiguousarray(objs, dtype=np.float64))
    max_rank = int(ranks.max())
    fronts: list[list[int]] = [[] for _ in range(max_rank + 1)]
    for i in range(m):
        fronts[int(ranks[i])].append(i)
    return fronts, ranks


def crowding_distance(objs: np.ndarray, front: list[int]) -> np.ndarray:
    """Compute Deb's crowding distance for each index in ``front``."""
    k = len(front)
    if k == 0:
        return np.empty(0, dtype=np.float64)
    if k <= 2:
        return np.full(k, np.inf, dtype=np.float64)

    dist = np.zeros(k, dtype=np.float64)
    front_arr = np.asarray(front, dtype=np.int64)
    n_obj = objs.shape[1]

    for m in range(n_obj):
        vals = objs[front_arr, m]
        order = np.argsort(vals, kind="mergesort")
        dist[order[0]] = np.inf
        dist[order[-1]] = np.inf
        span = float(vals[order[-1]] - vals[order[0]])
        if span <= 1e-12:
            continue
        for pos in range(1, k - 1):
            if np.isfinite(dist[order[pos]]):
                dist[order[pos]] += float(vals[order[pos + 1]] - vals[order[pos - 1]]) / span

    return dist


def non_dominated_indices(objs: np.ndarray) -> np.ndarray:
    """Return indices of non-dominated points in ``objs`` ``(m, 2)``."""
    if objs.shape[0] == 0:
        return np.empty(0, dtype=np.int64)
    fronts, _ = fast_non_dominated_sort(objs)
    return np.asarray(fronts[0], dtype=np.int64)


def hypervolume_2d(
    points: np.ndarray,
    ref_point: tuple[float, float],
) -> float:
    """Exact 2D hypervolume (minimization) dominated by ``points`` w.r.t. ``ref_point``."""
    if points.shape[0] == 0:
        return 0.0
    rx, ry = float(ref_point[0]), float(ref_point[1])
    mask = (points[:, 0] < rx) & (points[:, 1] < ry)
    valid = points[mask]
    if valid.shape[0] == 0:
        return 0.0

    nd_idx = non_dominated_indices(valid)
    nd = valid[nd_idx]
    order = np.argsort(nd[:, 0], kind="mergesort")
    nd = nd[order]

    hv = 0.0
    prev_y = ry
    for x, y in nd:
        if y < prev_y:
            hv += (rx - float(x)) * (prev_y - float(y))
            prev_y = float(y)
    return float(hv)


def normalize_points(
    points: np.ndarray,
    ideal: tuple[float, float],
    nadir: tuple[float, float],
) -> np.ndarray:
    """Normalize 2D objective ``points`` to ``[0, 1]^2`` using ``ideal`` and ``nadir``."""
    if points.shape[0] == 0:
        return np.empty((0, 2), dtype=np.float64)
    ideal_arr = np.asarray(ideal, dtype=np.float64)
    nadir_arr = np.asarray(nadir, dtype=np.float64)
    spans = np.maximum(nadir_arr - ideal_arr, 1e-12)
    return (np.asarray(points, dtype=np.float64) - ideal_arr) / spans


def normalized_hypervolume_2d(
    points: np.ndarray,
    ideal: tuple[float, float],
    nadir: tuple[float, float],
) -> float:
    """Compute normalized 2D hypervolume w.r.t. ``ideal`` and ``nadir`` (ref ``(1, 1)``)."""
    norm_pts = normalize_points(points, ideal, nadir)
    return hypervolume_2d(norm_pts, (1.0, 1.0))


def spread_2d(
    points: np.ndarray,
    ideal: tuple[float, float],
    nadir: tuple[float, float],
    extreme_dist: tuple[float, float] | None = None,
    extreme_dur: tuple[float, float] | None = None,
) -> float:
    """Compute Deb's Delta spread metric in normalized ``[0, 1]^2`` objective space."""
    if points.shape[0] == 0:
        return 1.0
    nd_idx = non_dominated_indices(points)
    nd = points[nd_idx]
    order = np.argsort(nd[:, 0], kind="mergesort")
    nd = nd[order]
    norm_nd = normalize_points(nd, ideal, nadir)

    ext0 = extreme_dist if extreme_dist is not None else (float(nd[0, 0]), float(nd[0, 1]))
    ext1 = extreme_dur if extreme_dur is not None else (float(nd[-1, 0]), float(nd[-1, 1]))
    norm_ext = normalize_points(np.array([ext0, ext1], dtype=np.float64), ideal, nadir)

    d_f = float(np.linalg.norm(norm_nd[0] - norm_ext[0]))
    d_l = float(np.linalg.norm(norm_nd[-1] - norm_ext[1]))
    k = norm_nd.shape[0]
    if k <= 1:
        return 1.0 if (d_f + d_l) > 1e-12 else 0.0

    consec = np.linalg.norm(np.diff(norm_nd, axis=0), axis=1)
    d_bar = float(np.mean(consec))
    denom = d_f + d_l + float(k - 1) * d_bar
    if denom <= 1e-12:
        return 0.0
    numer = d_f + d_l + float(np.sum(np.abs(consec - d_bar)))
    return float(numer / denom)


def deduplicate_front(perms: np.ndarray, objs: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Keep unique non-dominated tours sorted by first objective ascending."""
    if perms.shape[0] == 0:
        return perms, objs
    nd_idx = non_dominated_indices(objs)
    nd_perms = perms[nd_idx]
    nd_objs = objs[nd_idx]

    order = np.argsort(nd_objs[:, 0], kind="mergesort")
    nd_perms = nd_perms[order]
    nd_objs = nd_objs[order]

    seen: set[bytes] = set()
    keep: list[int] = []
    for i in range(nd_perms.shape[0]):
        key = nd_perms[i].tobytes()
        if key not in seen:
            seen.add(key)
            keep.append(i)
    return nd_perms[keep], nd_objs[keep]


@njit(cache=True)
def _crowded_tournament(ranks: np.ndarray, crowd: np.ndarray) -> int:
    """Binary tournament preferring lower rank, then larger crowding distance."""
    m = ranks.shape[0]
    a = np.random.randint(0, m)
    b = np.random.randint(0, m)
    if ranks[a] < ranks[b]:
        return a
    if ranks[b] < ranks[a]:
        return b
    if crowd[a] > crowd[b]:
        return a
    if crowd[b] > crowd[a]:
        return b
    return a if np.random.random() < 0.5 else b


@njit(cache=True)
def _breed_nsga2_tracked(
    pop: np.ndarray,
    ranks: np.ndarray,
    crowd: np.ndarray,
    count: int,
    pc: float,
    pm: float,
    mutation_code: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Breed ``count`` NSGA-II offspring using crowded tournament + OX1 + mutation."""
    n = pop.shape[1]
    offspring = np.empty((count, n), dtype=np.int64)
    p1_indices = np.empty(count, dtype=np.int64)
    is_clone = np.zeros(count, dtype=np.uint8)

    for idx in range(count):
        p1 = _crowded_tournament(ranks, crowd)
        p1_indices[idx] = p1
        did_cross = np.random.random() < pc
        same_parent = False
        if did_cross:
            p2 = _crowded_tournament(ranks, crowd)
            same_parent = p2 == p1
            child = ox_crossover(pop[p1], pop[p2])
        else:
            child = pop[p1].copy()

        did_mut = np.random.random() < pm
        if did_mut:
            if mutation_code == 0:
                child = mutate_inversion(child)
            elif mutation_code == 1:
                child = mutate_swap(child)
            else:
                child = mutate_insertion(child)

        if (not did_mut) and ((not did_cross) or same_parent):
            is_clone[idx] = 1
        offspring[idx] = child

    return offspring, p1_indices, is_clone


def _compute_ranks_and_crowd(objs: np.ndarray) -> tuple[list[list[int]], np.ndarray, np.ndarray]:
    fronts, ranks = fast_non_dominated_sort(objs)
    crowd = np.zeros(objs.shape[0], dtype=np.float64)
    for front in fronts:
        cd = crowding_distance(objs, front)
        for pos, idx in enumerate(front):
            crowd[idx] = cd[pos]
    return fronts, ranks, crowd


def _environmental_selection(
    pop: np.ndarray,
    objs: np.ndarray,
    target_size: int,
) -> tuple[np.ndarray, np.ndarray, list[list[int]], np.ndarray, np.ndarray]:
    """Select ``target_size`` survivors from ``pop`` via (rank, crowding)."""
    fronts, _ = fast_non_dominated_sort(objs)
    selected: list[int] = []
    for front in fronts:
        if len(selected) + len(front) <= target_size:
            selected.extend(front)
        else:
            need = target_size - len(selected)
            cd = crowding_distance(objs, front)
            order = np.argsort(-cd, kind="mergesort")
            for pos in order[:need]:
                selected.append(front[int(pos)])
            break

    sel_idx = np.asarray(selected, dtype=np.int64)
    next_pop = pop[sel_idx]
    next_objs = objs[sel_idx]
    next_fronts, next_ranks, next_crowd = _compute_ranks_and_crowd(next_objs)
    return next_pop, next_objs, next_fronts, next_ranks, next_crowd


def run_nsga2(
    evaluator: BiEvaluator,
    rng_seed: int,
    pop_size: int = 100,
    pc: float = 0.9,
    pm: float = 0.3,
    mutation: str = "inversion",
    skip_clones: bool = True,
    hv_ref: tuple[float, float] | None = None,
    on_snapshot: Callable[[dict[str, Any]], bool | None] | None = None,
) -> NSGA2Result:
    """Run deterministic standard NSGA-II until ``evaluator`` budget is exhausted."""
    if mutation not in MUTATION_CODES:
        raise ValueError(
            f"Unknown mutation {mutation!r}; expected one of {sorted(MUTATION_CODES)}"
        )
    if pop_size < 2:
        raise ValueError(f"pop_size must be >= 2, got {pop_size}")
    if not (0.0 <= pc <= 1.0) or not (0.0 <= pm <= 1.0):
        raise ValueError("pc and pm must lie in [0, 1]")

    remaining = int(math.floor(evaluator.remaining))
    if remaining < 1:
        raise RuntimeError("Evaluator budget is already exhausted before NSGA-II start")

    mut_code = MUTATION_CODES[mutation]
    derived_seed = int(np.random.default_rng(rng_seed).integers(1, 2**31 - 1))
    seed_rng(derived_seed)

    t0 = time.perf_counter()

    n_nodes = evaluator.n
    n_init = min(pop_size, remaining)
    pop = _init_population(n_init, n_nodes)
    objs = evaluator.evaluate_batch(pop)
    fronts, ranks, crowd = _compute_ranks_and_crowd(objs)

    ref = hv_ref if hv_ref is not None else (
        float(np.max(objs[:, 0]) * 1.1),
        float(np.max(objs[:, 1]) * 1.1),
    )

    def _record_snapshot(cur_pop: np.ndarray, cur_objs: np.ndarray, f0_len: int) -> tuple[float, float, float, int, float]:
        hv = hypervolume_2d(cur_objs, ref)
        return (
            float(evaluator.n_evals),
            float(np.min(cur_objs[:, 0])),
            float(np.min(cur_objs[:, 1])),
            int(f0_len),
            float(hv),
        )

    history: list[tuple[float, float, float, int, float]] = [
        _record_snapshot(pop, objs, len(fronts[0]))
    ]
    gen = 0
    log_every = max(1, int(math.ceil((evaluator.budget / pop_size) / 250.0)))

    while evaluator.remaining >= 1.0 and not evaluator.exhausted:
        rem = int(math.floor(evaluator.remaining))
        if rem < 1:
            break
        if skip_clones and pc == 0.0 and pm == 0.0:
            break

        if not skip_clones:
            n_to_eval = min(pop_size, rem)
            offspring, _, _ = _breed_nsga2_tracked(
                pop, ranks, crowd, n_to_eval, pc, pm, mut_code
            )
            off_objs = evaluator.evaluate_batch(offspring)
            full_gen = n_to_eval == pop_size
        elif rem >= pop_size:
            offspring, p1_indices, is_clone = _breed_nsga2_tracked(
                pop, ranks, crowd, pop_size, pc, pm, mut_code
            )
            eval_mask = is_clone == 0
            eval_idx = np.flatnonzero(eval_mask)
            off_objs = np.empty((pop_size, 2), dtype=np.float64)
            if eval_idx.size > 0:
                off_objs[eval_idx] = evaluator.evaluate_batch(offspring[eval_idx])
            clone_idx = np.flatnonzero(~eval_mask)
            if clone_idx.size > 0:
                off_objs[clone_idx] = objs[p1_indices[clone_idx]]
            full_gen = True
        else:
            collected: list[np.ndarray] = []
            max_attempts = max(pop_size * 4, rem * 20)
            attempts = 0
            while len(collected) < rem and attempts < max_attempts:
                batch_sz = min(pop_size, max(rem - len(collected), 8))
                cand, _, is_clone = _breed_nsga2_tracked(
                    pop, ranks, crowd, batch_sz, pc, pm, mut_code
                )
                attempts += batch_sz
                for k in range(batch_sz):
                    if is_clone[k] == 0:
                        collected.append(cand[k])
                        if len(collected) >= rem:
                            break
            if not collected:
                break
            offspring = np.stack(collected, axis=0)
            off_objs = evaluator.evaluate_batch(offspring)
            full_gen = False

        combined_pop = np.vstack((pop, offspring))
        combined_objs = np.vstack((objs, off_objs))
        pop, objs, fronts, ranks, crowd = _environmental_selection(
            combined_pop, combined_objs, pop_size
        )
        gen += 1

        if (gen % log_every == 0) or (not full_gen) or evaluator.remaining < 1.0:
            history.append(_record_snapshot(pop, objs, len(fronts[0])))
            if on_snapshot is not None:
                f0 = fronts[0]
                if on_snapshot({"evals": float(evaluator.n_evals), "front_objs": objs[f0].tolist()}) is False:
                    break

        if (not full_gen) or evaluator.remaining < 1.0:
            break

    pareto_perms, pareto_objs = deduplicate_front(pop, objs)
    runtime_s = time.perf_counter() - t0
    return NSGA2Result(
        pareto_perms=pareto_perms,
        pareto_objs=pareto_objs,
        history=history,
        runtime_s=runtime_s,
    )


def _nn_tour_cost(matrix: np.ndarray) -> float:
    """Compute a fast nearest-neighbor tour cost from node 0 for scale estimation."""
    n = matrix.shape[0]
    if n <= 1:
        return 1.0
    visited = np.zeros(n, dtype=bool)
    perm = np.empty(n, dtype=np.int64)
    cur = 0
    visited[0] = True
    perm[0] = 0
    for step in range(1, n):
        row = matrix[cur]
        best_nxt = -1
        best_val = float("inf")
        for nxt in range(n):
            if not visited[nxt] and float(row[nxt]) < best_val:
                best_val = float(row[nxt])
                best_nxt = nxt
        cur = best_nxt
        visited[cur] = True
        perm[step] = cur
    return max(1e-12, float(tour_cost(perm, matrix)))


def _max_checks_with_eval_reserve(evaluator: BiEvaluator, n_nodes: int) -> int:
    """Return max 2-opt checks (1/n each) leaving at least 1.0 eval for objective check."""
    avail = evaluator.remaining - 1.0
    if n_nodes <= 0 or avail <= 0.0:
        return 0
    max_checks = int(math.floor((avail + 1e-12) * n_nodes))
    while max_checks > 0 and (max_checks / float(n_nodes)) > avail + 1e-12:
        max_checks -= 1
    return max(0, max_checks)


def run_memetic_nsga2(
    evaluator: BiEvaluator,
    rng_seed: int,
    pop_size: int = 30,
    pc: float = 0.9,
    pm: float = 0.3,
    mutation: str = "inversion",
    n_weights: int = 11,
    ideal: tuple[float, float] | None = None,
    ls_on_init: bool = True,
    skip_clones: bool = True,
    hv_ref: tuple[float, float] | None = None,
    on_snapshot: Callable[[dict[str, Any]], bool | None] | None = None,
) -> NSGA2Result:
    """Run deterministic memetic NSGA-II using scalarized 2-opt over a weight grid."""
    if mutation not in MUTATION_CODES:
        raise ValueError(
            f"Unknown mutation {mutation!r}; expected one of {sorted(MUTATION_CODES)}"
        )
    if pop_size < 2:
        raise ValueError(f"pop_size must be >= 2, got {pop_size}")
    if not (0.0 <= pc <= 1.0) or not (0.0 <= pm <= 1.0):
        raise ValueError("pc and pm must lie in [0, 1]")
    if n_weights < 1:
        raise ValueError(f"n_weights must be >= 1, got {n_weights}")

    remaining_int = int(math.floor(evaluator.remaining + 1e-12))
    if remaining_int < 1:
        raise RuntimeError("Evaluator budget is already exhausted before memetic NSGA-II start")

    mut_code = MUTATION_CODES[mutation]
    py_rng = np.random.default_rng(rng_seed)
    derived_seed = int(py_rng.integers(1, 2**31 - 1))
    seed_rng(derived_seed)

    t0 = time.perf_counter()

    n_nodes = evaluator.n
    if ideal is not None:
        d_scale = max(1e-12, float(ideal[0]))
        t_scale = max(1e-12, float(ideal[1]))
    else:
        d_scale = _nn_tour_cost(evaluator.matrix1)
        t_scale = _nn_tour_cost(evaluator.matrix2)

    d_norm = evaluator.matrix1 / d_scale
    t_norm = evaluator.matrix2 / t_scale
    weights = np.array([0.5], dtype=np.float64) if n_weights == 1 else np.linspace(0.0, 1.0, n_weights)
    w_matrices = [
        np.ascontiguousarray(w * d_norm + (1.0 - w) * t_norm, dtype=np.float64)
        for w in weights
    ]

    n_init = min(pop_size, remaining_int)
    pop = _init_population(n_init, n_nodes)
    pop_w_idx = np.full(n_init, -1, dtype=np.int64)
    pop_is_opt = np.zeros(n_init, dtype=bool)

    if ls_on_init and n_nodes >= 3 and remaining_int >= 2 * n_init:
        init_perms: list[np.ndarray] = []
        init_objs: list[tuple[float, float]] = []
        init_w: list[int] = []
        init_opt: list[bool] = []
        for idx in range(n_init):
            if evaluator.remaining < 1.0 - 1e-12:
                break
            w_idx = idx % len(w_matrices)
            start_i = int(py_rng.integers(0, max(1, n_nodes - 1)))
            max_checks = _max_checks_with_eval_reserve(evaluator, n_nodes)
            cand = pop[idx]
            is_opt = False
            used_w = -1
            if max_checks > 0:
                cand, _, n_checks, is_opt = two_opt_first_improvement(
                    cand, w_matrices[w_idx], max_checks, start_i=start_i
                )
                if n_checks > 0:
                    evaluator.add_evals(n_checks / float(n_nodes))
                used_w = w_idx
            c1, c2 = evaluator.evaluate(cand)
            init_perms.append(cand)
            init_objs.append((c1, c2))
            init_w.append(used_w)
            init_opt.append(bool(is_opt))
        pop = np.stack(init_perms, axis=0)
        objs = np.asarray(init_objs, dtype=np.float64)
        pop_w_idx = np.asarray(init_w, dtype=np.int64)
        pop_is_opt = np.asarray(init_opt, dtype=bool)
    else:
        objs = evaluator.evaluate_batch(pop)

    fronts, ranks, crowd = _compute_ranks_and_crowd(objs)
    ref = hv_ref if hv_ref is not None else (
        float(np.max(objs[:, 0]) * 1.1),
        float(np.max(objs[:, 1]) * 1.1),
    )

    def _record_snapshot(cur_objs: np.ndarray, f0_len: int) -> tuple[float, float, float, int, float]:
        hv = hypervolume_2d(cur_objs, ref)
        return (
            float(evaluator.n_evals),
            float(np.min(cur_objs[:, 0])),
            float(np.min(cur_objs[:, 1])),
            int(f0_len),
            float(hv),
        )

    history: list[tuple[float, float, float, int, float]] = [
        _record_snapshot(objs, len(fronts[0]))
    ]
    gen = 0
    log_every = max(1, int(math.ceil((evaluator.budget / (pop_size * 50.0)) / 250.0)))

    while evaluator.remaining >= 1.0 - 1e-12 and not evaluator.exhausted:
        cand_pop, p1_indices, is_clone = _breed_nsga2_tracked(
            pop, ranks, crowd, pop_size, pc, pm, mut_code
        )
        off_perms: list[np.ndarray] = []
        off_objs_list: list[tuple[float, float]] = []
        off_w_list: list[int] = []
        off_opt_list: list[bool] = []
        ran_any_new = False

        for idx in range(pop_size):
            w_idx = int(py_rng.integers(0, len(w_matrices)))
            start_i = int(py_rng.integers(0, max(1, n_nodes - 1)))
            p1 = int(p1_indices[idx])
            if (
                skip_clones
                and is_clone[idx] == 1
                and pop_is_opt[p1]
                and pop_w_idx[p1] == w_idx
            ):
                off_perms.append(cand_pop[idx])
                off_objs_list.append((float(objs[p1, 0]), float(objs[p1, 1])))
                off_w_list.append(w_idx)
                off_opt_list.append(True)
                continue

            if evaluator.remaining < 1.0 - 1e-12:
                break

            ran_any_new = True
            child = cand_pop[idx]
            is_opt = False
            used_w = -1
            max_checks = _max_checks_with_eval_reserve(evaluator, n_nodes)
            if n_nodes >= 3 and max_checks > 0:
                child, _, n_checks, is_opt = two_opt_first_improvement(
                    child, w_matrices[w_idx], max_checks, start_i=start_i
                )
                if n_checks > 0:
                    evaluator.add_evals(n_checks / float(n_nodes))
                used_w = w_idx

            c1, c2 = evaluator.evaluate(child)
            off_perms.append(child)
            off_objs_list.append((c1, c2))
            off_w_list.append(used_w)
            off_opt_list.append(bool(is_opt))

        if not off_perms or not ran_any_new:
            break

        full_gen = len(off_perms) == pop_size
        offspring = np.stack(off_perms, axis=0)
        off_objs = np.asarray(off_objs_list, dtype=np.float64)
        off_w_idx = np.asarray(off_w_list, dtype=np.int64)
        off_is_opt = np.asarray(off_opt_list, dtype=bool)

        combined_pop = np.vstack((pop, offspring))
        combined_objs = np.vstack((objs, off_objs))
        combined_w = np.concatenate((pop_w_idx, off_w_idx))
        combined_opt = np.concatenate((pop_is_opt, off_is_opt))

        sel_fronts, _ = fast_non_dominated_sort(combined_objs)
        selected: list[int] = []
        for front in sel_fronts:
            if len(selected) + len(front) <= pop_size:
                selected.extend(front)
            else:
                need = pop_size - len(selected)
                cd = crowding_distance(combined_objs, front)
                order = np.argsort(-cd, kind="mergesort")
                for pos in order[:need]:
                    selected.append(front[int(pos)])
                break

        sel_idx = np.asarray(selected, dtype=np.int64)
        pop = combined_pop[sel_idx]
        objs = combined_objs[sel_idx]
        pop_w_idx = combined_w[sel_idx]
        pop_is_opt = combined_opt[sel_idx]
        fronts, ranks, crowd = _compute_ranks_and_crowd(objs)
        gen += 1

        if (gen % log_every == 0) or (not full_gen) or evaluator.remaining < 1.0 - 1e-12:
            history.append(_record_snapshot(objs, len(fronts[0])))
            if on_snapshot is not None:
                f0 = fronts[0]
                if on_snapshot({"evals": float(evaluator.n_evals), "front_objs": objs[f0].tolist()}) is False:
                    break

        if (not full_gen) or evaluator.remaining < 1.0 - 1e-12:
            break

    pareto_perms, pareto_objs = deduplicate_front(pop, objs)
    runtime_s = time.perf_counter() - t0
    return NSGA2Result(
        pareto_perms=pareto_perms,
        pareto_objs=pareto_objs,
        history=history,
        runtime_s=runtime_s,
    )
