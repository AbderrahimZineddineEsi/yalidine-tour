"""Numba-accelerated tour cost evaluation and budget-enforcing Evaluator."""

from __future__ import annotations

import numpy as np
from numba import njit


@njit(cache=True)
def tour_cost(perm: np.ndarray, M: np.ndarray) -> float:
    """Compute closed asymmetric tour cost for permutation ``perm`` on matrix ``M``."""
    n = perm.shape[0]
    if n == 0:
        return 0.0
    total = 0.0
    for k in range(n - 1):
        total += M[perm[k], perm[k + 1]]
    total += M[perm[n - 1], perm[0]]
    return total


@njit(cache=True)
def evaluate_batch_numba(pop: np.ndarray, M: np.ndarray) -> np.ndarray:
    """Evaluate a 2D batch of permutations ``(batch_size, n)`` on matrix ``M``."""
    m = pop.shape[0]
    costs = np.empty(m, dtype=np.float64)
    for i in range(m):
        costs[i] = tour_cost(pop[i], M)
    return costs


class Evaluator:
    """Objective evaluator that wraps a cost matrix and enforces an evaluation budget."""

    def __init__(self, matrix: np.ndarray, budget: float) -> None:
        if budget < 0:
            raise ValueError(f"budget must be non-negative, got {budget}")
        mat = np.ascontiguousarray(matrix, dtype=np.float64)
        if mat.ndim != 2 or mat.shape[0] != mat.shape[1]:
            raise ValueError(f"matrix must be square 2D, got shape {mat.shape}")
        self.matrix: np.ndarray = mat
        self.budget: float = float(budget)
        self.n_evals: float = 0.0

    @property
    def n(self) -> int:
        """Number of nodes in the cost matrix."""
        return int(self.matrix.shape[0])

    @property
    def remaining(self) -> float:
        """Remaining evaluation budget."""
        rem = self.budget - self.n_evals
        return rem if rem > 0.0 else 0.0

    @property
    def exhausted(self) -> bool:
        """Return True once the evaluation budget has been reached or exceeded."""
        return self.n_evals >= self.budget

    def add_evals(self, delta: float) -> None:
        """Account for fractional or full evaluations without exceeding budget."""
        if delta < 0:
            raise ValueError(f"delta must be non-negative, got {delta}")
        if self.n_evals + delta > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + {delta} > {self.budget}"
            )
        self.n_evals = min(self.budget, self.n_evals + float(delta))

    def evaluate(self, perm: np.ndarray) -> float:
        """Evaluate one full tour (cost 1.0) and increment ``n_evals``."""
        if self.n_evals + 1.0 > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + 1.0 > {self.budget}"
            )
        arr = np.asarray(perm, dtype=np.int64)
        cost = float(tour_cost(arr, self.matrix))
        self.n_evals += 1.0
        return cost

    def evaluate_batch(self, pop: np.ndarray) -> np.ndarray:
        """Evaluate a batch of ``m`` full tours (cost ``m * 1.0``) within budget."""
        arr = np.ascontiguousarray(pop, dtype=np.int64)
        m = arr.shape[0]
        if m == 0:
            return np.empty(0, dtype=np.float64)
        if self.n_evals + m > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + {m} > {self.budget}"
            )
        costs = evaluate_batch_numba(arr, self.matrix)
        self.n_evals += float(m)
        return costs


class BiEvaluator:
    """Bi-objective evaluator counting one evaluation per pair of objectives."""

    def __init__(self, matrix1: np.ndarray, matrix2: np.ndarray, budget: float) -> None:
        if budget < 0:
            raise ValueError(f"budget must be non-negative, got {budget}")
        m1 = np.ascontiguousarray(matrix1, dtype=np.float64)
        m2 = np.ascontiguousarray(matrix2, dtype=np.float64)
        if m1.ndim != 2 or m1.shape[0] != m1.shape[1]:
            raise ValueError(f"matrix1 must be square 2D, got shape {m1.shape}")
        if m2.shape != m1.shape:
            raise ValueError(f"matrix2 shape {m2.shape} != matrix1 shape {m1.shape}")
        self.matrix1: np.ndarray = m1
        self.matrix2: np.ndarray = m2
        self.budget: float = float(budget)
        self.n_evals: float = 0.0

    @property
    def n(self) -> int:
        """Number of nodes in the cost matrices."""
        return int(self.matrix1.shape[0])

    @property
    def remaining(self) -> float:
        """Remaining evaluation budget."""
        rem = self.budget - self.n_evals
        return rem if rem > 0.0 else 0.0

    @property
    def exhausted(self) -> bool:
        """Return True once the evaluation budget has been reached or exceeded."""
        return self.n_evals >= self.budget

    def add_evals(self, delta: float) -> None:
        """Account for fractional or full evaluations without exceeding budget."""
        if delta < 0:
            raise ValueError(f"delta must be non-negative, got {delta}")
        if self.n_evals + delta > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + {delta} > {self.budget}"
            )
        self.n_evals = min(self.budget, self.n_evals + float(delta))

    def evaluate(self, perm: np.ndarray) -> tuple[float, float]:
        """Evaluate both objectives for one tour (cost 1.0)."""
        if self.n_evals + 1.0 > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + 1.0 > {self.budget}"
            )
        arr = np.asarray(perm, dtype=np.int64)
        c1 = float(tour_cost(arr, self.matrix1))
        c2 = float(tour_cost(arr, self.matrix2))
        self.n_evals = min(self.budget, self.n_evals + 1.0)
        return c1, c2

    def evaluate_batch(self, pop: np.ndarray) -> np.ndarray:
        """Evaluate both objectives for a batch of ``m`` tours (cost ``m * 1.0``)."""
        arr = np.ascontiguousarray(pop, dtype=np.int64)
        m = arr.shape[0]
        if m == 0:
            return np.empty((0, 2), dtype=np.float64)
        if self.n_evals + m > self.budget + 1e-12:
            raise RuntimeError(
                f"Evaluation budget exceeded: {self.n_evals} + {m} > {self.budget}"
            )
        c1 = evaluate_batch_numba(arr, self.matrix1)
        c2 = evaluate_batch_numba(arr, self.matrix2)
        self.n_evals = min(self.budget, self.n_evals + float(m))
        return np.column_stack((c1, c2))
