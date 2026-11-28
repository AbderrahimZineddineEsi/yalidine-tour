"""Memetic algorithm (GA + asymmetric 2-opt) for asymmetric TSP."""

from __future__ import annotations

import math
import time
from typing import Any, Callable

import numpy as np

from tsp.evaluate import Evaluator
from tsp.ga import MUTATION_CODES, Result, _breed_offspring_tracked, _init_population
from tsp.local_search import two_opt_first_improvement, vnd_2opt_or_opt
from tsp.operators import seed_rng


def _max_checks_for_budget(evaluator: Evaluator) -> int:
    """Return max local-search move checks (cost 1/n each) fitting inside ``evaluator``."""
    n = evaluator.n
    if n <= 0:
        return 0
    max_checks = int(math.floor((evaluator.remaining + 1e-12) * n))
    while max_checks > 0 and (max_checks / float(n)) > evaluator.remaining + 1e-12:
        max_checks -= 1
    return max(0, max_checks)


def _apply_local_search_with_budget(
    perm: np.ndarray,
    evaluator: Evaluator,
    start_i: int,
    use_or_opt: bool = False,
    or_opt_max_len: int = 3,
) -> tuple[np.ndarray, float, int, bool]:
    """Run local search within ``evaluator`` budget and charge ``n_checks / n``."""
    max_checks = _max_checks_for_budget(evaluator)
    if max_checks <= 0:
        return perm, float(evaluator.matrix[0, 0]), 0, False
    if use_or_opt:
        improved, exact_cost, n_checks, is_opt = vnd_2opt_or_opt(
            perm,
            evaluator.matrix,
            max_checks,
            max_block_len=or_opt_max_len,
            start_i=start_i,
        )
    else:
        improved, exact_cost, n_checks, is_opt = two_opt_first_improvement(
            perm, evaluator.matrix, max_checks, start_i=start_i
        )
    if n_checks > 0:
        evaluator.add_evals(n_checks / float(evaluator.n))
    return improved, float(exact_cost), n_checks, bool(is_opt)


def run_ga_2opt(
    evaluator: Evaluator,
    rng_seed: int,
    pop_size: int = 100,
    tournament_k: int = 3,
    pc: float = 0.9,
    pm: float = 0.3,
    mutation: str = "inversion",
    elitism: int = 2,
    ls_prob: float = 1.0,
    ls_top_k: int | None = None,
    ls_on_init: bool = True,
    use_or_opt: bool = False,
    or_opt_max_len: int = 3,
    skip_clones: bool = True,
    on_generation: Callable[[dict[str, Any]], bool | None] | None = None,
) -> Result:
    """Run a deterministic memetic GA (GA + first-improvement asymmetric 2-opt).

    Each full tour evaluation costs 1.0 evaluation, and each 2-opt move check
    costs ``1 / n`` evaluations through ``evaluator``.
    """
    if mutation not in MUTATION_CODES:
        raise ValueError(
            f"Unknown mutation {mutation!r}; expected one of {sorted(MUTATION_CODES)}"
        )
    if pop_size < 2:
        raise ValueError(f"pop_size must be >= 2, got {pop_size}")
    if not (0 <= elitism < pop_size):
        raise ValueError(f"elitism must satisfy 0 <= elitism < pop_size, got {elitism}")
    if tournament_k < 1:
        raise ValueError(f"tournament_k must be >= 1, got {tournament_k}")
    if not (0.0 <= pc <= 1.0) or not (0.0 <= pm <= 1.0):
        raise ValueError("pc and pm must lie in [0, 1]")
    if not (0.0 <= ls_prob <= 1.0):
        raise ValueError(f"ls_prob must lie in [0, 1], got {ls_prob}")
    if ls_top_k is not None and ls_top_k < 0:
        raise ValueError(f"ls_top_k must be >= 0 or None, got {ls_top_k}")

    remaining_int = int(math.floor(evaluator.remaining + 1e-12))
    if remaining_int < 1:
        raise RuntimeError("Evaluator budget is already exhausted before GA+2-opt start")

    mut_code = MUTATION_CODES[mutation]
    py_rng = np.random.default_rng(rng_seed)
    derived_seed = int(py_rng.integers(1, 2**31 - 1))
    seed_rng(derived_seed)

    t0 = time.perf_counter()

    n_nodes = evaluator.n
    n_init = min(pop_size, remaining_int)
    pop = _init_population(n_init, n_nodes)
    costs = evaluator.evaluate_batch(pop)
    is_ls_opt = np.zeros(n_init, dtype=bool)

    best_idx = int(np.argmin(costs))
    best_perm = pop[best_idx].copy()
    best_cost = float(costs[best_idx])
    history: list[tuple[float, float]] = [(float(evaluator.n_evals), best_cost)]

    if ls_on_init and n_nodes >= 3:
        for idx in range(n_init):
            if _max_checks_for_budget(evaluator) <= 0:
                break
            if ls_prob < 1.0 and float(py_rng.random()) >= ls_prob:
                continue
            start_i = int(py_rng.integers(0, max(1, n_nodes - 1)))
            improved, imp_cost, n_checks, is_opt = _apply_local_search_with_budget(
                pop[idx],
                evaluator,
                start_i=start_i,
                use_or_opt=use_or_opt,
                or_opt_max_len=or_opt_max_len,
            )
            if n_checks > 0:
                pop[idx] = improved
                costs[idx] = imp_cost
                is_ls_opt[idx] = is_opt
                if imp_cost < best_cost:
                    best_cost = imp_cost
                    best_perm = improved.copy()
                    history.append((float(evaluator.n_evals), best_cost))

        if history[-1][0] < float(evaluator.n_evals):
            history.append((float(evaluator.n_evals), best_cost))

    n_elite = min(elitism, n_init)
    n_offspring_full = pop_size - n_elite
    gen = 0
    if on_generation is not None:
        if on_generation({"gen": gen, "n_evals": float(evaluator.n_evals), "best_cost": best_cost, "pop": pop, "costs": costs}) is False:
            return Result(best_perm=best_perm, best_cost=best_cost, history=history, runtime_s=time.perf_counter() - t0)

    while evaluator.remaining >= 1.0 - 1e-12 and not evaluator.exhausted:
        rem = int(math.floor(evaluator.remaining + 1e-12))
        if rem < 1:
            break
        if skip_clones and pc == 0.0 and pm == 0.0:
            break

        order = np.argsort(costs, kind="mergesort")

        if not skip_clones:
            n_to_eval = min(n_offspring_full, rem)
            offspring, _, _ = _breed_offspring_tracked(
                pop,
                costs,
                n_to_eval,
                tournament_k,
                pc,
                pm,
                mut_code,
            )
            offspring_costs = evaluator.evaluate_batch(offspring)
            offspring_is_opt = np.zeros(n_to_eval, dtype=bool)
            full_gen = n_to_eval == n_offspring_full
        elif rem >= n_offspring_full:
            n_to_eval = n_offspring_full
            offspring, p1_indices, is_clone = _breed_offspring_tracked(
                pop,
                costs,
                n_offspring_full,
                tournament_k,
                pc,
                pm,
                mut_code,
            )
            eval_mask = is_clone == 0
            eval_idx = np.flatnonzero(eval_mask)
            offspring_costs = np.empty(n_offspring_full, dtype=np.float64)
            offspring_is_opt = np.zeros(n_offspring_full, dtype=bool)
            if eval_idx.size > 0:
                offspring_costs[eval_idx] = evaluator.evaluate_batch(offspring[eval_idx])
            clone_idx = np.flatnonzero(~eval_mask)
            if clone_idx.size > 0:
                offspring_costs[clone_idx] = costs[p1_indices[clone_idx]]
                offspring_is_opt[clone_idx] = is_ls_opt[p1_indices[clone_idx]]
            full_gen = True
        else:
            if pc == 0.0 and pm == 0.0:
                break
            collected: list[np.ndarray] = []
            max_attempts = max(n_offspring_full * 4, rem * 20)
            attempts = 0
            while len(collected) < rem and attempts < max_attempts:
                batch_sz = min(n_offspring_full, max(rem - len(collected), 8))
                cand, _, is_clone = _breed_offspring_tracked(
                    pop,
                    costs,
                    batch_sz,
                    tournament_k,
                    pc,
                    pm,
                    mut_code,
                )
                attempts += batch_sz
                for k in range(batch_sz):
                    if is_clone[k] == 0:
                        collected.append(cand[k])
                        if len(collected) >= rem:
                            break
            if not collected:
                break
            n_to_eval = len(collected)
            offspring = np.stack(collected, axis=0)
            offspring_costs = evaluator.evaluate_batch(offspring)
            offspring_is_opt = np.zeros(n_to_eval, dtype=bool)
            full_gen = False

        for idx in range(n_to_eval):
            c = float(offspring_costs[idx])
            if c < best_cost:
                best_cost = c
                best_perm = offspring[idx].copy()

        # Determine which offspring receive local search
        if n_nodes >= 3 and _max_checks_for_budget(evaluator) > 0:
            if ls_top_k is not None:
                k_ls = min(ls_top_k, n_to_eval)
                ls_indices = np.argsort(offspring_costs, kind="mergesort")[:k_ls]
            else:
                ls_indices = np.arange(n_to_eval)

            for idx in ls_indices:
                if skip_clones and offspring_is_opt[idx]:
                    continue
                if _max_checks_for_budget(evaluator) <= 0:
                    break
                if ls_prob < 1.0 and float(py_rng.random()) >= ls_prob:
                    continue
                start_i = int(py_rng.integers(0, max(1, n_nodes - 1)))
                improved, imp_cost, n_checks, is_opt = _apply_local_search_with_budget(
                    offspring[idx],
                    evaluator,
                    start_i=start_i,
                    use_or_opt=use_or_opt,
                    or_opt_max_len=or_opt_max_len,
                )
                if n_checks > 0:
                    offspring[idx] = improved
                    offspring_costs[idx] = imp_cost
                    offspring_is_opt[idx] = is_opt
                    if imp_cost < best_cost:
                        best_cost = imp_cost
                        best_perm = improved.copy()
                        history.append((float(evaluator.n_evals), best_cost))

        if history[-1][0] < float(evaluator.n_evals):
            history.append((float(evaluator.n_evals), best_cost))

        if (not full_gen) or evaluator.remaining < 1.0 - 1e-12:
            break

        next_pop = np.empty((pop_size, n_nodes), dtype=np.int64)
        next_costs = np.empty(pop_size, dtype=np.float64)
        next_is_opt = np.zeros(pop_size, dtype=bool)
        if n_elite > 0:
            next_pop[:n_elite] = pop[order[:n_elite]]
            next_costs[:n_elite] = costs[order[:n_elite]]
            next_is_opt[:n_elite] = is_ls_opt[order[:n_elite]]
        next_pop[n_elite:] = offspring
        next_costs[n_elite:] = offspring_costs
        next_is_opt[n_elite:] = offspring_is_opt
        pop = next_pop
        costs = next_costs
        is_ls_opt = next_is_opt
        gen += 1
        if on_generation is not None:
            if on_generation({"gen": gen, "n_evals": float(evaluator.n_evals), "best_cost": best_cost, "pop": pop, "costs": costs}) is False:
                break

    runtime_s = time.perf_counter() - t0
    return Result(
        best_perm=best_perm,
        best_cost=best_cost,
        history=history,
        runtime_s=runtime_s,
    )
