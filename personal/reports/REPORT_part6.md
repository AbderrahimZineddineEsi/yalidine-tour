# Part 6 report: Best-known tours, lower bounds, and budget comparison

We computed a **proven lower bound** (Dantzig–Fulkerson–Johnson LP relaxation with max-flow subtour cuts) and a **Multi-Start ILS tour**, then compared all methods at **200k, 500k, 1M, and 2M** evaluations.

---

## 1. Reference methods (offline, zero external dependencies)

1. **Exact DFJ LP Lower Bound (`src/tsp/reference.py`):** solves the assignment LP ($\sum_j x_{ij} = 1$, $\sum_i x_{ij} = 1$, $0 \le x_{ij} \le 1$) with HiGHS and adds subtour cuts ($\sum_{i,j \in S} x_{ij} \le |S| - 1$) via $s$-$t$ max-flow. No valid tour can beat `LB`.
2. **Multi-Start ILS (`solve_atsp_ils`):** polishes 26 Nearest-Neighbour and 20 random tours with VND (`2-opt + Or-opt L=1..3`), then runs **30 s** of Ruin-and-Recreate + Double-Bridge + VND on the top 5 basins.

---

## 2. Best-known tours vs. lower bounds (`results/reference_comparison.json`)

| Objective | DFJ LP Lower Bound | Best-Known Tour | Max Gap to Opt. | Cross-objective |
|---|---:|---:|---:|---|
| **Distance (km)** | **12,112.554 km** (279 cuts, 20.4 s) | **12,237.528 km** | ≤ 1.03% | ETA = `207.97 h` |
| **ETA Duration (h)** | **203.986 h** (290 cuts, 20.9 s) | **205.569 h** | ≤ 0.78% | Dist = `12,531.88 km` |

The best-known distance (`12,237.528 km`) was found independently by LKH-3, our ILS, and `GA + 2-opt` (seed 3). It is not proven optimal: the LP bound (`12,112.55 km`) means the optimum is at most `1.03%` lower. Same for duration (`205.569 h`, LKH-3 and ILS; LP bound `203.986 h`, at most `0.78%` lower). The extremes span **294.4 km vs. 2.40 h**.

---

## 3. Multi-budget & runtime comparison (`seed = 0`, distance)

| Method (`seed=0`) | 200k km (time) | 500k km | 1M km | 2M km (time) | Gap vs. best-known | Gap vs. LP LB |
|---|---:|---:|---:|---:|---:|---:|
| Plain GA (baseline, `pop100`) | 15,567.49 (0.80 s) | 14,004.57 | 12,691.86 | 12,691.86 (7.62 s) | +3.713% | +4.78% |
| Plain GA (tuned, `skip_clones`) | 15,258.45 (0.93 s) | 12,974.72 | 12,691.86 | 12,691.86 (9.43 s) | +3.713% | +4.78% |
| NSGA-II (min dist, `pop100`) | 14,503.25 (4.44 s) | 13,100.41 | 12,814.81 | 12,796.77 (50.46 s) | +4.570% | +5.65% |
| GA + 2-opt (`pop100`) | 12,326.82 (1.22 s) | 12,279.86 | 12,254.59 | 12,239.37 (10.74 s) | +0.015% | +1.05% |
| **GA + 2-opt (tuned, `pop30`)** | **12,285.16 (0.65 s)** | **12,238.04** | **12,238.04** | **12,238.04 (5.89 s)** | **+0.004%** | **+1.04%** |
| GA + 2-opt + Or-opt (`L=1..3`) | 12,358.26 (0.83 s) | 12,358.26 | 12,332.93 | 12,277.23 (7.26 s) | +0.324% | +1.36% |

Figure: `results/figures/budget_and_runtime_comparison.png`.

### Interpretation
1. **`GA + 2-opt (pop30)` is within 0.004% (0.51 km) of the best-known tour:** it hits `12,238.04 km` by **500k evals** (~1.5 s) and finishes 2M in **5.89 s** (vs. 9.43 s for tuned Plain GA, 50.46 s for NSGA-II).
2. **What clone-skipping actually does:** with `skip_clones=True`, Plain GA breeds the same children and stops charging evaluations for clones. It reaches the same `12,691.86 km` tour in fewer charged evals (`879.6k` vs. `955.6k`), improving 200k and 500k checkpoints. At 2M evals it runs more generations, so warm runtime is slightly slower (**9.43 s** vs. **7.62 s** for `skip_clones=False`; 3-repeat medians after warm-up).
3. **Optimality gap:** since `12,112.55 km` is an exact lower bound, `GA + 2-opt (pop30)` is guaranteed at most **1.04%** above the true optimum.

---

## 4. Verification & reproduction

- `uv run pytest -q` → **32 passed** (including `tests/test_reference.py`, which checks the DFJ bound and ILS exactness on an 8-node asymmetric instance).
- Reproduce: `uv run python scripts/run_reference.py --time-limit 30`
