# Yalidine Tour

**One competitor, 201 Yalidine agencies, one scattered puzzle of Algeria. Who collects every piece first?**

This is a university AI mini-project (genetic algorithms) taken further than the brief: instead of the 58 wilaya capitals, the tour visits **all 201 real Yalidine agencies** over **real road data** (OSRM), with an **asymmetric** cost matrix (A→B is not B→A), a **machine-learning ETA correction** trained on a Google Routes sample, and a **proven lower bound** to judge how good the tours really are.

![dashboard](docs/media/dashboard.png)

## The story

Yalidine runs a competition: *the first to reassemble the great puzzle of Algeria wins.* It has **196 jigsaw pieces** (14 × 14), hidden in parcels across the **201 agencies** (5 parcels are decoys with keepsakes instead of pieces, and nobody says which). So you must visit **every** agency **once** and come back to the start line. The shortest, fastest tour wins.

Why this is a real optimisation problem, not just a game:

- **201 stops ≈ 10³⁷⁵ tours**: brute force is impossible, so we *evolve* tours (genetic algorithm).
- **Roads are asymmetric** (one-way streets, climbs, traffic): the asymmetric TSP (ATSP).
- **Two goals disagree**: fewer km (fuel) vs fewer hours (the deadline) → NSGA-II and a Pareto front.
- **The puzzle has a rule**: a piece only snaps next to a piece you already hold, so lonely pieces wait in a tray until a neighbour arrives. The route decides *when* chains merge.
- **How good is "good"?** A **lower bound (LB)** says no tour can be shorter than 12,112.55 km; our best tour **(REF)** is 12,237.53 km, at most 1.03 % above the true optimum.

## Quick start

```bash
uv sync                                    # Python >= 3.12
uv run python scripts/serve_all.py         # dashboard on :8765 + learning site on :8770
```

`ffmpeg` is needed only for MP4 export. Everything else is free and offline-capable (maps fall back to a built-in vector Algeria).

| Command | What it opens |
|---|---|
| `uv run python scripts/serve_all.py` | both sites, sharing one training engine |
| `uv run python scripts/serve_ui.py` | the **Yalidine Tour dashboard** only (default port 8765) |
| `uv run python scripts/serve_learn.py` | the **learning site** only (default port 8770) |

## What the dashboard does

| | |
|---|---|
| **▶ Play** | The courier drives the chosen tour on a real-road map while the 14 × 14 puzzle assembles (loose tray, chain merges, 5 special drops). |
| **🧪 Lab → Model library** | Every model trained in this project (plain GA, GA + 2-opt, + Or-opt, NSGA-II, memetic NSGA-II, ILS-VND, LKH-3, OR-Tools; budgets 200k / 2M / 5M; tuned or not) plus the best / median / worst seed of each 30-run study. Each shows its **gap to REF and to LB**. |
| **🧪 Lab → Train live** | Pick an algorithm, edit every parameter (population, tournament k, pc, pm, mutation, elites, 2-opt probability, Or-opt, clone skipping, objective, **budget up to 5M evaluations for the GAs**, seed) and press **Train now**. It runs the real code in `src/tsp/` in seconds, streams the convergence curve, and the result plays on the map immediately. Presets re-create recorded runs and confirm the result is **identical** (same seed, same tour). |
| **🧪 Lab → LB & REF** | The lower bound and the best-known tour, with an option to recompute the DFJ lower bound live (about 20 s). |
| **⚖ Compare** | Any two runs (recorded or live): three maps (A, B, and a difference map of shared / A-only / B-only roads), a metric table (km, ETA, speed, gaps, shared links), a convergence overlay with LB and REF lines, and a **comparison MP4** export. |
| **🎬 Export MP4** | Renders the current run as a 720p video (vector, OSM, Esri dark or satellite background). |
| **📖 Story** | The mission briefing. |

![lab](docs/media/lab_train.png)

![compare](docs/media/compare.png)

## The journey in videos

Each preview is a GIF of the real MP4 in [`results/videos/`](results/videos) (click the title for the full 24 s video).

**1. Plain GA, 200k evaluations** ([MP4](results/videos/ga_seed0_puzzle.mp4)): 15,567 km, wandering across the Sahara.

![plain GA](docs/media/gif/01_plain_ga.gif)

**2. Plain GA vs GA + 2-opt, 2M evaluations** ([MP4](results/videos/compare_ga_vs_2opt_2m_puzzle.mp4)): local search removes the crossings.

![GA vs GA+2-opt](docs/media/gif/02_ga_vs_ga2opt.gif)

**3. Plain GA vs NSGA-II (distance + duration)** ([MP4](results/videos/compare_ga_vs_nsga2_2m_maps.mp4)).

![GA vs NSGA-II](docs/media/gif/03_ga_vs_nsga2.gif)

**4. GA + 2-opt vs the REF tour** ([MP4](results/videos/compare_2opt_vs_ref_puzzle.mp4)): 12,239 km vs 12,237.5 km.

![GA+2-opt vs REF](docs/media/gif/04_ga2opt_vs_ref.gif)

**5. OR-Tools vs GA + 2-opt** ([MP4](results/videos/compare_ortools_vs_2opt_maps.mp4)).

![OR-Tools vs GA+2-opt](docs/media/gif/05_ortools_vs_ga2opt.gif)

More videos: all runs in [`results/videos/`](results/videos); regenerate any with `scripts/render_video.py` or from the dashboard.

## Results (30 seeds, equal evaluation budget)

Best-known tour **REF = 12,237.53 km**, proven lower bound **LB = 12,112.55 km**. Gap = mean over 30 seeds vs REF. Full analysis, tests and Pareto fronts: [`results/analysis_30runs.json`](results/analysis_30runs.json) and [`personal/reports/REPORT_part7.md`](personal/reports/REPORT_part7.md).

| Budget | Method | Best (km) | Mean ± std (km) | Gap to REF | Time |
|---|---|---:|---:|---:|---:|
| 200k | Plain GA | 13,891.6 | 15,237.7 ± 672.6 | +24.5 % | 1.8 s |
| 200k | NSGA-II | 12,819.5 | 13,835.6 ± 400.1 | +13.1 % | 9.4 s |
| 200k | Memetic NSGA-II | 12,252.5 | 12,313.7 ± 34.8 | +0.62 % | 1.5 s |
| 200k | **GA + 2-opt** | 12,243.1 | 12,295.4 ± 40.0 | **+0.47 %** | 1.3 s |
| 2M | Plain GA | 12,512.0 | 13,010.0 ± 320.6 | +6.3 % | 18.2 s |
| 2M | NSGA-II | 12,362.6 | 12,691.9 ± 165.6 | +3.7 % | 108 s |
| 2M | Memetic NSGA-II | 12,237.5 | 12,250.5 ± 25.7 | +0.11 % | 14.9 s |
| 2M | **GA + 2-opt** | 12,237.5 | 12,251.8 ± 24.5 | **+0.12 %** | 12.7 s |

Reference solvers: **LKH-3** 12,237.53 km, **ILS-VND** (ours) 12,237.53 km, **OR-Tools GLS** 12,280.76 km (30 s and 10 min). The ETA model (gradient boosting on log duration ratio, grouped cross-validation) cuts the duration error from 9.6 % to 3.9 % MAPE.

## Learn the concepts

The **learning site** (`scripts/serve_learn.py`, or `serve_all.py`) teaches every idea of the project, visual first, with 49 sections: the ATSP, the data, the ETA model, the GA, 2-opt and Or-opt, tuning, NSGA-II, lower bounds and reference solvers, statistics, and an oral-defence chapter. Every widget runs the project's real code on the real data and marks results **LIVE** (computed now) or **RECORDED** (from `results/`).

## Level 2 study pack

Level 2 (a multi-day tour with opening hours, hotels, driving limits and 3 objectives) starts with a one-week study plan: **26 short, personalized paper summaries with diagrams, a quiz with spaced review, and a searchable glossary**.

| What | Where |
|---|---|
| Interactive study site (offline, one file) | [`study/site/index.html`](study/site/index.html). Download it and open it in any browser. Or clone the repo and open it locally, so the PDF buttons work too. |
| Reading guide (start here) | [`study/READING_GUIDE.md`](study/READING_GUIDE.md) |
| Summary PDFs for tablet notes | [`study/pdf/`](study/pdf/), with `ALL_IN_READING_ORDER.pdf` as one file |
| Summaries (Markdown) and diagrams | [`study/summaries/`](study/summaries/), [`study/figures/`](study/figures/) |
| Papers still to get (paywalled or blocked) | "Papers still to get" section of the reading guide |
| Original paper PDFs | local only (not in the repo); links in [`study/papers/SOURCES.md`](study/papers/SOURCES.md) |
| Level 2 plan and decisions | [`docs/LEVEL2_PLAN.md`](docs/LEVEL2_PLAN.md) (local) |

Rebuild the site and PDFs after editing a summary:
`uv run --offline --with markdown --with weasyprint python study/_build/build.py`

Quiz progress is saved in the browser (localStorage), so it stays on the device you study with.

## Repository map

```
src/tsp/            the algorithms: instance, evaluate, operators, ga, local_search, memetic,
                    nsga2, reference (DFJ bound, ILS), eta (ML model), lab (model catalog),
                    web_data, road_geometry, video_renderer
scripts/            data collection, experiments, serve_ui / serve_learn / serve_all, render_video
web/                the Yalidine Tour dashboard (Lab, Compare, Story)
learn/              the interactive learning site
study/              Level 2 study pack: summaries, figures, quiz/glossary data, site, PDFs
data/               agencies, OSRM matrices, Google sample, calibrated ETA matrix
results/            runs, 30-seed experiments, figures, maps, videos, analysis JSON
tests/              pytest suite (algorithms, server, JS/Python parity, Lab)
personal/reports/   the step-by-step learning reports (Parts 1-7)
notebooks/          ETA model exploration
docs/media/         README screenshots and GIF previews
```

## Reproduce

```bash
uv run python scripts/run_ga.py --seed 0                    # one plain GA run
uv run python scripts/run_ga_2opt.py --seed 0               # memetic GA + 2-opt
uv run python scripts/run_nsga2.py --seed 0                 # bi-objective NSGA-II
uv run python scripts/run_experiments.py --n-seeds 30       # the 30-seed study
uv run python scripts/analyze_experiments.py                # tables, tests, figures
uv run python scripts/run_reference.py                      # ILS-VND reference + DFJ lower bound
uv run python scripts/run_ortools.py                        # OR-Tools GLS
uv run pytest -q                                            # test suite
```

Add `--help` to any script for its options. LKH-3 (`scripts/run_lkh3.py`) needs the external LKH binary, which is not included. The Google Routes API key (`.env`, git-ignored) was only used once to fetch the validation sample in `data/google_sample.csv`; nothing in the project calls Google any more.

## Scope and honesty

*Independent student project. Not affiliated with or endorsed by Yalidine; the agency locations are public data.*

This is **Level 1**: a pure asymmetric TSP with distance and ETA objectives. Working hours, opening hours and hotels (a multi-day scheduling layer) are not implemented. The NSGA-II front is thin because OSRM distance and duration are 0.991 correlated; the reports discuss this. OSRM, Esri and OpenStreetMap map tiles are fetched from the network when selected (the vector map is fully offline).
