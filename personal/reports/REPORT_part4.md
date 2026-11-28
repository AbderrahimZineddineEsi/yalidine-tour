# Part 4 report: Clone-skipping & symmetric pilot tuning

Before running the 30-seed experiments (Step 6) and multi-objective NSGA-II (Step 4), we eliminated wasted clone evaluations and ran a symmetric pilot tuning study across Plain GA and `GA + 2-opt`.

---

## 1. How each mechanism actually causes an improvement

### 1.1 Why skipping unchanged clones (`skip_clones=True`) helps
In every generation, crossover runs with probability $p_c = 0.9$ (so $10\%$ of children skip crossover) and mutation runs with probability $p_m = 0.3$ (so $70\%$ skip mutation). Together, $0.10 \times 0.70 = 7\%$ of children — plus ~2–5% where tournament picks the *same* parent twice without mutation — are **exact copies** of their parent.
- **Before:** the algorithm paid `1.0` full evaluation (and in `GA + 2-opt`, ~100 extra evaluations of 2-opt checks!) just to rediscover the exact cost we *already* knew from the parent.
- **After (`skip_clones=True`):** the child inherits `costs[p1]` (and `is_ls_opt[p1]`) for free. Those saved evaluations go directly into evaluating *genuinely new* tours — raising Plain GA's 200k 3-seed mean from **14,988.55 km** to **14,550.34 km** (**−438 km** without changing the search logic at all).

### 1.2 Why `pop=30` helps Plain GA at 200k, yet *hurts* it at 2M
Think of `budget = pop_size × generations`:
- **At 200k evaluations (short budget):** `pop=100` only gets ~2,000 generations, so the GA is still halfway down the hill when the budget ends (`14,550 km`). `pop=30` runs ~7,100 generations in the same 200k budget, climbing much faster to **13,536 km**.
- **At 2M evaluations (long budget):** `pop=30` runs out of diverse tours too early — all 30 tours become near-duplicates around a mediocre valley (`12,981 ± 283 km`, huge variance across seeds). Meanwhile **`pop=100`** keeps enough different regional routes alive for OX1 crossover to recombine, beating `pop=30` at **12,825 ± 106 km**.

### 1.3 Why `pop=30` wins at *both* 200k and 2M for `GA + 2-opt`
In `GA + 2-opt`, 2-opt immediately repairs every new child down to a local optimum (~100 evaluations per child):
- With `pop=100`, a *single* generation costs ~10,000 evaluations, so 200k evals only allows ~18 generations!
- With **`pop=30`**, a generation costs only ~2,800 evaluations — giving **3.5× more OX1 crossover generations** inside the same budget.
- And unlike Plain GA, `pop=30` does **not** collapse prematurely here because every time OX1 splices two different local optima, 2-opt immediately polishes the hybrid into a *brand-new* valid local optimum. Result: **`12,282.83 ± 5.10 km`** at 200k and **`12,238.23 ± 0.27 km`** at 2M (matching the 5M `pop=100` score in **5.89 s** on seed 0).

### 1.4 Why `inversion` beats `swap` and `insertion`, and why partial 2-opt stalls
- **Mutation type (Plain GA 200k):** `inversion` (`14,550 km`) reverses one segment, changing only **2 road links** (an untangling move). `insertion` (`18,713 km`) changes **3 links**, and `swap` (`18,454 km`) changes **4 links** — breaking twice as many good links per mutation.
- **High mutation (`pm=0.5` or `0.8`):** destroys good sub-tours faster than selection can keep them (`23,016 km` / `26,672 km` on Plain GA).
- **Partial 2-opt (`ls_topk20`):** running 2-opt only on the best 20 of 98 children looked competitive at 200k (`12,323 km`), but stalled at **12,309 km** at 2M because the remaining 78 unpolished tours pollute the gene pool that parents are drawn from.

---

## 2. Symmetric tuning protocol

- **Equal effort per method:** 13 identical GA configurations around `pop_size=100, pc=0.9, pm=0.3, mutation="inversion", tournament_k=3, elitism=2` across **seeds 0, 1, 2** at **200k evals** (`scripts/tune_ga.py`), plus 3 memetic variants (`ls_top_k=20`, `ls_prob=0.5`, `Or-opt L=1`).
- **2M verification:** top candidates verified across **seeds 0, 1, 2** at **2M evals**. Total wall-clock time for all 123 runs on 8 cores: **74.9 s**.

---

## 3. Pilot results (`results/tuning_summary.json`, `results/figures/tuning_comparison.png`)

### 3.1 Selected 200k pilot results (mean ± std over seeds 0–2)

| Config | Plain GA (km) | GA + 2-opt (km) |
|---|---:|---:|
| **`pop30`** | **13,536.17 ± 320.75** | **12,282.83 ± 5.10** |
| `pop50` | 13,670.49 ± 312.65 | 12,335.17 ± 51.54 |
| `default` (`pop100`) | 14,550.34 ± 559.11 | 12,385.24 ± 43.84 |
| `pop200` | 26,227.89 ± 884.93 | 12,399.37 ± 44.38 |
| `k5` | 14,079.18 ± 370.41 | 12,375.22 ± 30.21 |
| `k2` | 28,747.64 ± 137.23 | 12,389.19 ± 27.24 |
| `pc0.7` | 14,226.36 ± 128.38 | 12,363.23 ± 50.49 |
| `pm0.5` | 23,016.02 ± 1,146.90 | 12,387.40 ± 40.21 |
| `mut_swap` | 18,454.44 ± 1,525.49 | 12,387.60 ± 37.80 |
| `mut_ins` | 18,712.50 ± 660.51 | 12,391.31 ± 34.43 |
| `ls_topk20` (`pop100`) | — | 12,323.09 ± 32.09 |
| `ls_prob0.5` (`pop100`) | — | 12,355.49 ± 37.78 |
| `oropt_L1` (`pop100`) | — | 12,428.72 ± 29.79 |

### 3.2 Verification at 2M evaluations (mean ± std over seeds 0–2)

| Method & Config | 2M Mean ± Std (km) | 2M Min (km) | Mean Runtime |
|---|---:|---:|---:|
| **Plain GA (`default`, `pop=100`)** | **12,824.81 ± 106.31** | 12,691.86 | 15.14 s |
| Plain GA (`pop50`) | 12,947.44 ± 26.33 | 12,920.96 | 15.77 s |
| Plain GA (`pop30`) | 12,980.72 ± 282.84 | 12,669.38 | 20.43 s |
| Plain GA (`k5`) | 13,264.17 ± 243.77 | 13,013.49 | 14.02 s |
| **GA + 2-opt (`pop30`)** | **12,238.23 ± 0.27** | **12,238.04** | 11.20 s |
| GA + 2-opt (`pop50`) | 12,239.12 ± 0.36 | 12,238.60 | 8.16 s |
| GA + 2-opt (`default`, `pop=100`) | 12,240.79 ± 1.01 | 12,239.37 | 11.39 s |
| GA + 2-opt (`ls_topk20`) | 12,309.35 ± 17.11 | 12,285.51 | 8.89 s |

---

## 4. Final selected configurations

- **Plain GA:** `pop_size=100, tournament_k=3, pc=0.9, pm=0.3, mutation="inversion", elitism=2, skip_clones=True`.
- **GA + 2-opt:** `pop_size=30, tournament_k=3, pc=0.9, pm=0.3, mutation="inversion", elitism=2, ls_prob=1.0, skip_clones=True`.
- **Budgets:** **2,000,000 evaluations**, also reporting **200,000** (and intermediate milestones) from the same runs.
