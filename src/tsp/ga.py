"""Baseline generational genetic algorithm for asymmetric TSP."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np
from numba import njit

from tsp.evaluate import Evaluator
from tsp.operators import (
    mutate_insertion,
    mutate_inversion,
    mutate_swap,
    ox_crossover,
    random_permutation,
    seed_rng,
    tournament_selection,
)

MUTATION_CODES = {
    "inversion": 0,
    "swap": 1,
    "insertion": 2,
}


@dataclass
class Result:
    """Result returned by :func:`run_ga`."""

    best_perm: np.ndarray
    best_cost: float
    history: list[tuple[float, float]]
    runtime_s: float


@njit(cache=True)
def _init_population(pop_size: int, n: int) -> np.ndarray:
    pop = np.empty((pop_size, n), dtype=np.int64)
    for i in range(pop_size):
        pop[i] = random_permutation(n)
    return pop


@njit(cache=True)
def _breed_offspring_tracked(
    pop: np.ndarray,
    costs: np.ndarray,
    count: int,
    tournament_k: int,
    pc: float,
    pm: float,
    mutation_code: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Breed ``count`` offspring, returning ``(offspring, p1_indices, is_clone)``."""
    n = pop.shape[1]
    offspring = np.empty((count, n), dtype=np.int64)
    p1_indices = np.empty(count, dtype=np.int64)
    is_clone = np.zeros(count, dtype=np.uint8)
    for idx in range(count):
        p1 = tournament_selection(costs, tournament_k)
        p1_indices[idx] = p1
        did_cross = np.random.random() < pc
        same_parent = False
        if did_cross:
            p2 = tournament_selection(costs, tournament_k)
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


@njit(cache=True)
def _breed_offspring(
    pop: np.ndarray,
    costs: np.ndarray,
    count: int,
    tournament_k: int,
    pc: float,
    pm: float,
    mutation_code: int,
) -> np.ndarray:
    offspring, _, _ = _breed_offspring_tracked(
        pop, costs, count, tournament_k, pc, pm, mutation_code
    )
    return offspring


def run_ga(
    evaluator: Evaluator,
    rng_seed: int,
    pop_size: int = 100,
    tournament_k: int = 3,
    pc: float = 0.9,
    pm: float = 0.3,
    mutation: str = "inversion",
    elitism: int = 2,
    skip_clones: bool = True,
    on_generation: Callable[[dict[str, Any]], bool | None] | None = None,
) -> Result:
    """Run a deterministic generational GA until ``evaluator`` budget is exhausted."""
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

    remaining = int(math.floor(evaluator.remaining))
    if remaining < 1:
        raise RuntimeError("Evaluator budget is already exhausted before GA start")

    mut_code = MUTATION_CODES[mutation]
    derived_seed = int(np.random.default_rng(rng_seed).integers(1, 2**31 - 1))
    seed_rng(derived_seed)

    t0 = time.perf_counter()

    n_nodes = evaluator.n
    n_init = min(pop_size, remaining)
    pop = _init_population(n_init, n_nodes)
    costs = evaluator.evaluate_batch(pop)

    best_idx = int(np.argmin(costs))
    best_perm = pop[best_idx].copy()
    best_cost = float(costs[best_idx])
    history: list[tuple[float, float]] = [(float(evaluator.n_evals), best_cost)]
    gen = 0
    if on_generation is not None:
        if on_generation({"gen": gen, "n_evals": float(evaluator.n_evals), "best_cost": best_cost, "pop": pop, "costs": costs}) is False:
            return Result(best_perm=best_perm, best_cost=best_cost, history=history, runtime_s=time.perf_counter() - t0)

    n_elite = min(elitism, n_init)
    n_offspring_full = pop_size - n_elite

    while evaluator.remaining >= 1.0 and not evaluator.exhausted:
        rem = int(math.floor(evaluator.remaining))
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
            full_gen = n_to_eval == n_offspring_full
        elif rem >= n_offspring_full:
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
            if eval_idx.size > 0:
                offspring_costs[eval_idx] = evaluator.evaluate_batch(offspring[eval_idx])
            clone_idx = np.flatnonzero(~eval_mask)
            if clone_idx.size > 0:
                offspring_costs[clone_idx] = costs[p1_indices[clone_idx]]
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
            offspring = np.stack(collected, axis=0)
            offspring_costs = evaluator.evaluate_batch(offspring)
            full_gen = False

        gen_best_idx = int(np.argmin(offspring_costs))
        gen_best_cost = float(offspring_costs[gen_best_idx])
        if gen_best_cost < best_cost:
            best_cost = gen_best_cost
            best_perm = offspring[gen_best_idx].copy()

        history.append((float(evaluator.n_evals), best_cost))

        if (not full_gen) or evaluator.remaining < 1.0:
            break

        next_pop = np.empty((pop_size, n_nodes), dtype=np.int64)
        next_costs = np.empty(pop_size, dtype=np.float64)
        if n_elite > 0:
            next_pop[:n_elite] = pop[order[:n_elite]]
            next_costs[:n_elite] = costs[order[:n_elite]]
        next_pop[n_elite:] = offspring
        next_costs[n_elite:] = offspring_costs
        pop = next_pop
        costs = next_costs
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
