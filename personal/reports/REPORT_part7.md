# Part 7 report: 30-run analysis, convergence, and Pareto fronts

We ran **30 seeds (0–29)** for **Plain GA** (`pop=100`), **GA + 2-opt** (`pop=30`), **Plain NSGA-II** (`pop=100`), and **Memetic NSGA-II** (`pop=30`) at **200k** and **2M** evaluations (240 runs total).

---

## 1. Statistical performance (`results/analysis_30runs.json`)

Best-known tours: **distance = `12,237.528 km`** (found by LKH-3, ILS, and `GA+2-opt` seed 3; DFJ LP bound = `12,112.554 km`, so optimum is ≤ `1.03%` lower), **duration = `205.569 h`** (LKH-3 and ILS; LP bound = `203.986 h`, ≤ `0.78%` lower).

| Budget | Method | Best | Mean±Std | Median | Worst | Gap | Time |
|---|---|---:|---:|---:|---:|---:|---:|
| 200k | Plain GA | 13,891.58 | 15,237.68±672.58 | 15,316.07 | 16,597.32 | +24.52% | 1.78 s |
| 200k | Plain NSGA-II | 12,819.49 | 13,835.61±400.14 | 13,802.55 | 14,521.32 | +13.06% | 9.36 s |
| 200k | Memetic NSGA-II | 12,252.53 | 12,313.71±34.85 | 12,306.73 | 12,384.84 | +0.62% | 1.50 s |
| 200k | **GA + 2-opt** | **12,243.06** | **12,295.39±39.97** | **12,290.60** | **12,362.78** | **+0.47%** | **1.29 s** |
| 2M | Plain GA | 12,512.02 | 13,010.00±320.59 | 12,961.74 | 13,879.14 | +6.31% | 18.16 s |
| 2M | Plain NSGA-II | 12,362.59 | 12,691.95±165.58 | 12,676.50 | 13,218.42 | +3.71% | 108.22 s |
| 2M | **Memetic NSGA-II** | **12,237.53** | **12,250.50±25.68** | **12,239.37** | **12,340.69** | **+0.11%** | **14.92 s** |
| 2M | **GA + 2-opt** | **12,237.53** | **12,251.77±24.54** | **12,239.37** | **12,322.62** | **+0.12%** | **12.66 s** |

- Both `GA+2-opt` (seed 3) and `Memetic NSGA-II` (seed 1) hit `12,237.53 km` (not proven optimal).
- **OR-Tools (GLS, our settings):** using `CHRISTOFIDES` + `10,000` scaling (zero rounding loss), OR-Tools reached **12,280.76 km** in 30 s and **12,280.76 km** in 10 min (stalled at 14.7 s; `PATH_CHEAPEST_ARC` + `1,000` scaling gave 12,513.45 km in 30 s and 12,374.82 km in 10 min).
- **LKH-3 (10 runs, `scripts/run_lkh3.py`):** `12,237.528 km` (9.47 s) and `205.569 h` (9.27 s, `12,531.88 km`).

---

## 2. Pairwise tests (distance, 30 paired seeds)

Paired Wilcoxon signed-rank, Mann-Whitney U, and Cliff's $\delta$ ($\delta = -1.000$: all 30 runs of A beat B):

| Budget | Comparison | Mean Diff (km) | Wilcoxon $p$ | MWU $p$ | Cliff's $\delta$ |
|---|---|---:|---:|---:|---:|
| 200k | `GA+2-opt` vs. `Plain GA` | −2,942.29 | 1.86e-9 | 3.02e-11 | **−1.000** |
| 200k | `GA+2-opt` vs. `Plain NSGA-II` | −1,540.22 | 1.86e-9 | 3.02e-11 | **−1.000** |
| 200k | `Plain NSGA-II` vs. `Plain GA` | −1,402.07 | 9.31e-9 | 1.17e-9 | −0.916 |
| 2M | `GA+2-opt` vs. `Plain GA` | −758.23 | 1.86e-9 | 2.93e-11 | **−1.000** |
| 2M | `GA+2-opt` vs. `Plain NSGA-II` | −440.18 | 1.86e-9 | 2.93e-11 | **−1.000** |
| 2M | `Plain NSGA-II` vs. `Plain GA` | −318.05 | 3.45e-5 | 1.87e-5 | −0.644 |

`Memetic NSGA-II` also beats `Plain NSGA-II` on 30/30 seeds ($p = 1.86\times 10^{-9}$, $\delta = -1.000$) and ties `GA + 2-opt` at 2M ($p = 0.510$).

---

## 3. Pareto fronts & trade-off (Plain vs. Memetic NSGA-II)

There is a small but real trade-off (**294.4 km** vs. **2.40 h**). Plain NSGA-II missed it without local search; Memetic NSGA-II recovers the full front between both LKH-3 extremes (ideal `(12,237.53 km, 205.57 h)`, pooled nadir `(14,588.51 km, 243.39 h)`):

| Method & Scope | `|F|` | `HV_norm` | Spread $\Delta$ | Distance (km) | ETA (h) |
|---|---:|---:|---:|---|---|
| Plain NSGA-II (200k mean) | 6.8 | 0.1413±0.1199 | 0.999±0.003 | — | — |
| Memetic NSGA-II (200k mean) | 8.9 | **0.9354±0.0172** | **0.854±0.086** | — | — |
| Plain NSGA-II (2M mean) | 61.6 | 0.6675±0.0997 | 0.976±0.025 | — | — |
| Memetic NSGA-II (2M mean) | 26.3 | **0.9831±0.0129** | **0.607±0.101** | — | — |
| Plain NSGA-II (2M agg) | 62 | 0.9041 | 0.936 | `[12,362.59, 12,417.34]` | `[207.27, 208.24]` |
| **Memetic NSGA-II (2M agg)** | **77** | **0.9977** | **0.714** | **`[12,237.53, 12,531.88]`** | **`[205.57, 207.97]`** |

- **HV Wilcoxon test (30 seeds):** Memetic beats Plain on 30/30 seeds at 200k and 2M ($p = 1.86\times 10^{-9}$).
- **Dominance (2M):** Memetic agg (`77` pts) dominates **62/62** Plain agg points (`0/77` reversed) and **29/30** `GA+2-opt` runs (tying seed 3). `GA+2-opt` dominates **27/62** Plain agg points vs. **0/77** Memetic.
- **Memetic compromises:** Shortest `12,237.53 km / 207.97 h`, Knee `12,332.10 km / 206.37 h`, Fastest `12,531.88 km / 205.57 h`.
- Figures & map: `results/figures/exp_convergence_2m.png`, `results/figures/exp_boxplots_200k_2m.png`, `results/figures/exp_aggregated_pareto_2m.png`, `results/maps/nsga2_aggregated_compromise_tours.html`.

---

## 4. Reproduction

```bash
uv run --offline python scripts/run_experiments.py --n-seeds 30 --budgets 200000 2000000
uv run --offline python scripts/analyze_experiments.py
uv run python scripts/run_lkh3.py
uv run python scripts/run_ortools.py --objective both --time-limit 30
```