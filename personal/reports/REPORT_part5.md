# Part 5 report: NSGA-II & Memetic NSGA-II (distance vs. ETA duration)

To explore the trade-off between **road distance** (`data/osrm_distance_km.npy`) and **calibrated ETA duration** (`data/eta_duration_s.npy`), we implemented **NSGA-II** (Deb et al., 2002) and **Memetic NSGA-II** using `BiEvaluator` (**1.0 eval** per tour).

---

## 1. How NSGA-II and Memetic NSGA-II work

NSGA-II ranks tours by **Pareto dominance**: $A$ dominates $B$ if $A$ is no worse on both objectives and strictly better on at least one.

1. **Non-dominated sorting (`fast_non_dominated_sort`):** splits the pool into fronts $F_0, F_1, \dots$ ($F_0$ = non-dominated).
2. **Crowding distance (`crowding_distance`):** gives $\infty$ to endpoints and the normalized neighbor gap sum to interior points.
3. **Selection & $(\mu+\lambda)$ survival:** binary tournament prefers lower rank, then larger crowding distance.
4. **Memetic NSGA-II (`run_memetic_nsga2`):** precomputes 11 normalized matrices $W_w = w \cdot D/D_{\text{ideal}} + (1 - w) \cdot T/T_{\text{ideal}}$ for $w \in \{0, 0.1, \dots, 1\}$. Each child draws a $w$, runs first-improvement asymmetric 2-opt on $W_w$ (`1/n` eval per check), then evaluates both objectives (`1.0` eval).

### Small example
On $A=(1, 5)$, $B=(2, 3)$, $C=(4, 1)$, $D=(2, 5)$: $F_0 = \{A, B, C\}$ and $F_1 = \{D\}$ (dominated by $A, B$). In $F_0$, $A, C$ get $\infty$ and $B$ gets $(4-1)/3 + (5-1)/4 = 2.0$.

---

## 2. Parameters & normalized metrics

- **Plain NSGA-II:** `pop_size = 100`, `pc = 0.9`, `pm = 0.3`, `mutation = "inversion"`, `skip_clones = True`.
- **Memetic NSGA-II tuning (`seed = 0`):** `pop_size = 30` beat `100` at 200k (`HV = 0.9183` vs. `0.8603`) and 2M (`0.9900` vs. `0.9801`).
- **Normalized HV:** scaled by LKH-3 ideal $(12{,}237.53\text{ km},\ 205.57\text{ h})$ and fixed nadir $(14{,}588.51\text{ km},\ 243.39\text{ h})$ (pooled worst + 2% span), with reference $(1, 1)$.
- **Spread ($\Delta$):** measures how evenly the front covers the gap between both LKH-3 extremes in normalized space ($0$ = ideal uniform coverage).

---

## 3. Results on the 201 agencies (`seed = 0`, `eta` durations)

| Method & Budget | `|F|` | Distance (km) | ETA (h) | `HV_norm` | Spread $\Delta$ | Time |
|---|---:|---|---|---:|---:|---:|
| Plain NSGA-II (200k) | 9 | `[14,503.25, 14,532.50]` | `[241.37, 241.91]` | 0.0018 | 0.9998 | 4.44 s |
| Plain NSGA-II (2M) | 31 | `[12,796.77, 12,826.85]` | `[213.53, 213.83]` | 0.6017 | 0.9959 | 50.46 s |
| **Memetic NSGA-II (200k)** | 10 | `[12,293.13, 12,410.00]` | `[207.80, 209.35]` | **0.9183** | 0.9360 | 0.64 s |
| **Memetic NSGA-II (2M)** | 28 | **`[12,239.37, 12,452.68]`** | **`[205.86, 207.92]`** | **0.9900** | **0.5367** | 6.87 s |

Figures: `results/figures/nsga2_pareto_seed0_2m.png`, `results/figures/memetic_nsga2_pareto_seed0_2m.png`.

### Interpretation
1. **The trade-off is real (~294 km vs. ~2.4 h), and Plain NSGA-II missed it:** LKH-3 spans **294.4 km / 2.40 h** (`12,237.53 km / 207.97 h` to `12,531.88 km / 205.57 h`). Plain NSGA-II's seed-0 front spanned only **30.1 km / 0.30 h** because without local search it never converged (~560 km above optimal at 2M). Memetic NSGA-II reaches near both extremes (`12,239.37 km`, `205.86 h`), recovering a **213.3 km / 2.06 h** trade-off (`HV_norm = 0.9900`).
2. **Elitism helps without local search:** at 200k, Plain NSGA-II (`14,503 km`) beats Plain GA (`15,258 km`).
3. **Numba speedup:** `@njit` sorting cut Plain NSGA-II 200k runtime from 73.2 s to **4.44 s**.

---

## 4. Verification & reproduction

- `uv run pytest -q tests/test_nsga2.py` → **6 passed**.
- Commands:
  ```bash
  uv run python scripts/run_nsga2.py --seed 0 --budget 2000000 --tag 2m
  uv run python scripts/run_nsga2.py --memetic --pop-size 30 --seed 0 --budget 2000000 --tag 2m
  ```