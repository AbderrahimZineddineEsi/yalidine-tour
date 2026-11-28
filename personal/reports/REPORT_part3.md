# Part 3 report: Memetic GA + asymmetric 2-opt (and Or-opt)

Plain GA reached **15,567.49 km** at 200k evaluations and plateaued at **12,691.86 km** (at 955.6k evaluations) in a 2M-evaluation run, because Order Crossover breaks local road adjacencies and random mutations untangle crossings too slowly. This part pairs the GA with systematic local search (**memetic algorithm**).

---

## 1. Asymmetric 2-opt and O(1) delta evaluation

In a tour $\pi = (\pi_0, \dots, \pi_{n-1})$, **2-opt** reverses a contiguous segment $\pi[i..j]$ ($0 \le i < j \le n-1$, excluding $(0, n-1)$). Because road costs are **asymmetric** ($c(u, v) \neq c(v, u)$), reversing $[i..j]$ changes both the two boundary edges *and* the direction of every inner edge in $[i..j]$.

To avoid $O(n)$ recomputation per check, `build_prefix_costs` precomputes two cumulative arrays along $\pi$:
- `fwd[k]`: total cost from $\pi_0$ to $\pi_k$ going forward.
- `bwd[k]`: total cost from $\pi_k$ back to $\pi_0$ in reverse order.

Then `two_opt_delta` computes the exact cost change in **$O(1)$**:

$$\Delta(i,j) = \bigl(M[\pi_{\text{prev}}, \pi_j] + M[\pi_i, \pi_{\text{nxt}}] - M[\pi_{\text{prev}}, \pi_i] - M[\pi_j, \pi_{\text{nxt}}]\bigr) + \bigl(\text{bwd}[j] - \text{bwd}[i]\bigr) - \bigl(\text{fwd}[j] - \text{fwd}[i]\bigr)$$

### Worked 8-city asymmetric example
Suppose $\pi = [0, 1, 2, 3, 4, 5, 6, 7]$, and we test reversing $[2..4]$ (`i = 2, j = 4`, so `prev = 1`, `nxt = 5`):
- **Before:** $\dots \to 1 \to 2 \to 3 \to 4 \to 5 \to \dots$
- **After:**  $\dots \to 1 \to 4 \to 3 \to 2 \to 5 \to \dots$

Suppose the relevant edge costs are:
- Boundary removed: $M[1, 2] = 10$, $M[4, 5] = 12$ (sum = $22$)
- Boundary added:   $M[1, 4] = 6$,  $M[2, 5] = 7$  (sum = $13$)
- Inner forward:  $M[2, 3] = 8$,  $M[3, 4] = 9$  ($\text{fwd}[4] - \text{fwd}[2] = 17$)
- Inner backward: $M[3, 2] = 11$, $M[4, 3] = 10$ ($\text{bwd}[4] - \text{bwd}[2] = 21$)

Then $\Delta = (13 - 22) + (21 - 17) = -9 + 4 = \mathbf{-5}$. A symmetric formula would have wrongly reported $-9$ and missed the $+4$ asymmetry penalty on the reversed edges $4 \to 3 \to 2$.

---

## 2. Or-opt (direction-preserving relocation)

Because 2-opt reverses segments, it can break favorable one-way directions. **Or-opt** relocates a block of $L \in \{1, 2, 3\}$ consecutive cities $\pi[i..i+L-1]$ after another node $\pi[p]$ *without* reversing it. Only 3 edges are removed and 3 added, so `or_opt_delta` also runs in **$O(1)$**:

$$\Delta_{\text{Or}} = \bigl(M[u_{\text{prev}}, u_{\text{next}}] + M[u_p, \text{first}] + M[\text{last}, u_{p\text{+1}}]\bigr) - \bigl(M[u_{\text{prev}}, \text{first}] + M[\text{last}, u_{\text{next}}] + M[u_p, u_{p\text{+1}}]\bigr)$$

When enabled (`--or-opt`), `vnd_2opt_or_opt` alternates circular first-improvement 2-opt and Or-opt until neither improves the tour.

---

## 3. Memetic loop and budget rule

- **Where local search runs:** by default, circular first-improvement 2-opt runs on every initial tour and every offspring (`ls_prob = 1.0`, `ls_on_init = True`), using the same GA settings (`pop_size = 100`, `tournament_k = 3`, `OX1` with `pc = 0.9`, inversion with `pm = 0.3`, `elitism = 2`).
- **Fair budget rule:** every full tour evaluation charges **`1.0`** to `Evaluator`, and every $O(1)$ 2-opt or Or-opt move check charges **`1 / n`** (`1 / 201` on the real instance). Local search stops immediately if the remaining budget reaches zero.

---

## 4. Results on the 201 Yalidine agencies (seed 0, distance)

| Method | Budget (evals) | Best tour (km) | Runtime (s) | Last improvement eval |
|---|---:|---:|---:|---:|
| Nearest Neighbour (best of 201) | — | 14,035.00 | — | — |
| Plain GA | 200,000 | 15,567.49 | 0.80 | 199,530 |
| Plain GA | 2,000,000 | 12,691.86 | 7.62 | 955,600 |
| **GA + 2-opt** | **200,000** | **12,326.82** | **1.22** | 155,339 |
| **GA + 2-opt** | **2,000,000** | **12,239.37** | **10.74** | 1,731,085 |
| GA + 2-opt | 5,000,000 | 12,238.04 | 32.44 | 4,962,769 |
| GA + 2-opt + Or-opt (`L=1..3`) | 200,000 | 12,358.26 | 0.83 | — |
| GA + 2-opt + Or-opt (`L=1..3`) | 2,000,000 | 12,277.23 | 7.26 | 1,987,535 |

Figures & maps: `results/figures/ga_2opt_convergence_seed0.png`, `results/figures/ga_2opt_convergence_seed0_2m.png`, `results/maps/ga_2opt_seed0_2m.html`.

### Interpretation
1. **Huge win from 2-opt:** at **200k evals**, `GA + 2-opt` reaches **12,326.82 km** in 1.22 s — **3,241 km better** than plain GA at 200k and **365 km better** than plain GA at 2M.
2. **2M is near convergence:** plain GA plateaued before 1M, and `GA + 2-opt` gained only **1.33 km** (0.011%) from 2M (`12,239.37 km`) to 5M (`12,238.04 km`). So **200k** and **2M** cover both regimes.
3. **Why full Or-opt (`L=1..3`) scored worse at fixed budget:** verifying Or-opt across $L \in \{1, 2, 3\}$ takes ~120,000 checks (~600 evals) per child, leaving only ~18 GA generations in 2M evals vs. ~75 for 2-opt. Tuning lighter Or-opt (e.g., `L=1` or top-$k$) may avoid starving the GA.
4. **Wall-clock runtime at 2M:** after warm-up, Plain GA takes **7.62 s** (the old 25.47 s log was a cold-JIT artifact) and `GA + 2-opt` takes **5.76 s** (10.74 s in the first single run). Both run in Numba; `GA + 2-opt` does fewer per-generation array copies because 201 $O(1)$ delta checks count as 1 eval.

---

## 5. Verification & reproduction

- Tests: `uv run pytest -q` → **27 passed** (`tests/test_local_search.py` verifies exact 2-opt and Or-opt deltas against full recomputation on random asymmetric matrices, true local optimality, 8-node brute-force optimum, budget compliance, and determinism).
- Reproduce runs:
  ```bash
  uv run python scripts/run_ga_2opt.py --seed 0 --budget 200000
  uv run python scripts/run_ga_2opt.py --seed 0 --budget 2000000 --tag 2m
  uv run python scripts/run_ga_2opt.py --seed 0 --budget 2000000 --or-opt --tag 2m
  ```
