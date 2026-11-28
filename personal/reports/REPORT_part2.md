# Part 2 report: ETA calibration model (OSRM to Google durations)

In Part 1, OSRM road distances matched Google Routes closely (3.6% MAPE), while OSRM travel times had a **9.6% MAPE** (48.0 min MAE) with a systematic pattern: OSRM is too fast on short urban legs and too slow on long Saharan highways. This part builds and validates a machine-learning correction model so duration-based optimization uses realistic travel times without extra API calls.

---

## 1. Approach and leak-free validation

- **Target:** instead of predicting raw seconds, we predict the multiplicative log-ratio `y = log(google_dur / osrm_dur)` across the **8,205** off-diagonal Google pairs (90 origins × 100 destinations), then map back with `osrm_dur * clip(exp(yhat), 0.5, 2.0)`. This keeps relative errors balanced across 5-minute city hops and 30-hour Saharan legs.
- **Features (18):** `log_osrm_dur`, `log_osrm_dist`, `osrm_speed_kmh`, `haversine_km`, `detour_ratio`, origin/destination `lat` and `lon`, one-hot geographic strata (`north`, `highlands`, `south`), `same_wilaya`, and OSRM snap distances (`orig_snap_m`, `dest_snap_m`).
- **Leak-free cross-validation (`GroupKFold`, k = 5):** a random train/test split of pairs would leak because the same cities appear in both train and test. Instead, we evaluate under two grouped schemes:
  1. **Origin-grouped CV:** all trips starting from a held-out set of origins are tested together.
  2. **Destination-grouped CV:** all trips arriving at a held-out set of destinations are tested together.

---

## 2. Models compared

1. **Identity:** raw OSRM (`yhat = 0`, baseline).
2. **Global scale:** single median `google_dur / osrm_dur` multiplier.
3. **Linear (`Ridge`):** `StandardScaler` + Ridge regression (`alpha = 1.0`).
4. **GBM (`HistGradientBoostingRegressor`):** `max_depth = 5`, `learning_rate = 0.05`, `max_iter = 400`, early stopping, `l2_regularization = 1.0`, `random_state = 42`.

---

## 3. Cross-validated results (`results/eta_model_metrics.json`)

| Model | Origin-CV MAE (min) | Origin-CV MAPE (%) | Origin-CV Median APE (%) | Dest-CV MAE (min) | Dest-CV MAPE (%) |
|---|---:|---:|---:|---:|---:|
| `identity` (raw OSRM) | 48.0 ± 10.7 | 9.64 ± 0.61% | 7.80% | 48.0 ± 5.1 | 9.64 ± 0.28% |
| `global_scale` | 35.7 ± 7.4 | 8.52 ± 0.39% | 5.83% | 35.6 ± 3.2 | 8.52 ± 0.44% |
| `linear` (Ridge) | 23.9 ± 2.6 | 6.05 ± 0.34% | 4.53% | 24.7 ± 3.8 | 6.15 ± 0.51% |
| **`gbm` (chosen)** | **13.5 ± 1.4** | **3.91 ± 0.37%** | **2.46%** | **15.2 ± 3.0** | **4.19 ± 0.32%** |

Key figures: `results/figures/eta_cv_mape_comparison.png`, `results/figures/eta_error_breakdown.png`, `results/figures/eta_pred_vs_google.png`, and `results/figures/eta_gbm_feature_importance.png`.

---

## 4. Full 201 × 201 matrix & impact on the tour

Fitting `gbm` on all 8,205 pairs produces `data/eta_duration_s.npy` (loaded via `load_instance(source="eta")`):
- **Sanity checks:** 201 × 201, zero diagonal, all off-diagonals finite and positive; correction factors span `0.770` to `2.000` (median `0.972`, 5th–95th percentile `0.868–1.300`).
- **Asymmetry increases:** mean directional asymmetry `|c(i,j) - c(j,i)| / c(i,j)` rises from **1.09%** (OSRM) to **3.16%** (ETA), reflecting asymmetric urban/regional effects learned from Google.
- **Distance vs. duration correlation:** Pearson `r` drops only slightly from **0.9914** (OSRM) to **0.9890** (ETA). Shortest-distance and fastest-time routes are still strongly aligned for Level 1 ATSP; real distance-vs-time trade-offs will emerge in Level 2 (working hours and overnight rules).
- **Effect on the baseline GA tour (`ga_seed0.json`):** total driving time increases from **242.42 hours** (raw OSRM) to **262.99 hours** (+20.57 h, +8.5%) because the tour has many short northern urban hops where OSRM was overly optimistic.

---

## 5. Limitations & reproduction

- Google's `TRAFFIC_UNAWARE` durations are themselves model estimates (no live congestion) and come from a 90 × 100 sample.
- Google's Terms of Service restrict building derivative datasets; for this academic mini-project the sample is cited and used solely for validation/calibration.
- **Reproduce:** `uv run pytest -q tests/test_eta.py` and run `notebooks/04_eta_model.ipynb` top-to-bottom under `.venv`.
