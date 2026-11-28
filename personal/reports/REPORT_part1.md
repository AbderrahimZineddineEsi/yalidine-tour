# Part 1 report: data, road matrices, and the baseline genetic algorithm

This report covers everything done so far: what problem we're solving, where the data came from, how the road distances and travel times were obtained, how the genetic algorithm (GA) works line by line, and what the first run produced. The GA (section 5) is the most detailed part.

Every number below comes from files in the repository. Section 10 gives the commands to reproduce it.

---

## 1. The problem

### 1.1 The scenario
The CEO of Yalidine wants to personally visit **every one of the company's 201 agencies** in Algeria, then return to the starting point. In what order should the agencies be visited so that the total trip is as short as possible?

### 1.2 The formal model: the Travelling Salesman Problem (TSP)
- We have **n = 201 nodes** (agencies), numbered 0 to 200.
- For every ordered pair (i, j), a cost **c(i, j)** is the road distance in km (or the travel time) from agency i to agency j.
- A **tour** is an ordering of all 201 agencies, visited once each, returning to the first one at the end.
- The **cost of a tour** π = (π₀, π₁, …, π₂₀₀) is

  `cost(π) = c(π₀,π₁) + c(π₁,π₂) + … + c(π₁₉₉,π₂₀₀) + c(π₂₀₀,π₀)`

- Goal: find the tour of minimum cost.

### 1.3 Why it is *asymmetric*
On real roads, going from A to B is not always the same as going from B to A: one-way streets, highway exits, a different route back. So c(i, j) ≠ c(j, i) in general. This is called the **asymmetric TSP (ATSP)**. In our data the difference is small on average (about 1%), but it exists, and it matters for some operators (sections 5.6 and 9).

### 1.4 Why we need a metaheuristic
The number of distinct tours of an ATSP with n cities is (n − 1)!, because fixing the start city removes the rotations. For n = 201 that is **200! ≈ 7.9 × 10³⁷⁴** tours. Even at a billion evaluations per second, enumerating them would take far longer than the age of the universe. So we use a **genetic algorithm**: it does not guarantee the optimum, but it finds good tours with a limited number of evaluations.

---

## 2. Data collection: the 201 agencies

### 2.1 Source
- The page `https://yalidine.com/nos-agences/` redirects to `https://yalidine-express.com.dz/nos-agences/`. It contains a **public HTML table** of all the group's "stop desks" (agencies).
- Each row has: stop-desk ID, wilaya, commune, agency name, address, and a **Google Maps link containing the GPS coordinates** (`...?q=lat,lon`).
- So 200 out of 201 coordinates come **directly from Yalidine's own data**, not from guessing.

### 2.2 How it was extracted (`scripts/collect_agencies.py`)
1. Download the page once and cache it in `data/cache/nos-agences.html`, so the site isn't hit again on reruns.
2. Parse each `<tr>` (table row) and its `<td>` cells with regular expressions.
3. Extract latitude and longitude from the Maps link with the pattern `q=([-\d.]+),([-\d.]+)`.
4. The wilaya code is taken from the stop-desk ID, and the canonical wilaya name from `data/wilayas.csv` (58 wilaya capitals with coordinates). This fixes spelling differences such as "Bordj Bou Arreridj" vs "Bordj Bou Arréridj".
5. **Sanity check:** any agency more than 500 km from its own wilaya's capital is considered corrupted and re-geocoded (address → coordinates) with **Nominatim**, OpenStreetMap's free geocoder. The script respects its rule of at most 1 request per second.
6. Sort by (wilaya code, name), assign `id` = 0…200, and write `data/agencies.csv`.

The `id` is important: **agency `id` = row and column index in the distance matrices.**

### 2.3 What was collected
`data/agencies.csv`, with 201 rows and these columns:

| column | meaning |
|---|---|
| `id` | 0–200, index in the matrices |
| `name` | agency name, with the brand in brackets |
| `wilaya_code`, `wilaya_name` | administrative region |
| `commune`, `address` | location text |
| `lat`, `lon` | GPS coordinates (WGS84) |
| `source` | `yalidine_site` (200 rows) or `nominatim` (1 row) |

**Brands:** the 201 agencies belong to the Yalidine group's brands: Yalidine (102), Guepex (72), EasyAndSpeed (15), Zimou Express (9), Yalitec (1), and GHANZOH Express (1).

**Geography:**
- 161 agencies are in the north (latitude ≥ 35°), 22 in the highlands (32°–35°), and 18 in the south (< 32°).
- Alger alone has 26 agencies. Most wilayas have 1 to 10.
- **55 of 58 wilayas are covered.** Bordj Badji Mokhtar, Béni Abbès and In Guezzam have no agency.

### 2.4 Validation (`scripts/validate_agencies.py`)
| check | result |
|---|---|
| row count | 201 |
| all points inside Algeria's bounding box (lat 18.9–37.2, lon −8.7–12.0) | yes |
| duplicates (two agencies within 50 m) | 0 |
| far from own wilaya capital (> 100 km) | 3, all genuine: Aoulef and Reggane (Adrar), and In Amenas (Illizi). Saharan wilayas are huge. |

Problems found and how they were handled:
- **Agency `id=23`** ("Guepex Biskra Centre Ville") had coordinates in **Illizi**, 964 km from Biskra. This is an error on Yalidine's website. It was re-geocoded from its address (Quartier El Menchi, Biskra) to (34.837, 5.718).
- Agency `id=97` (El Eulma) has a longitude with only 3 decimals. That's about ±50 m of precision, which is acceptable.
- Agency `id=14` (Barika) says "Annaba" in its address text, but its wilaya, commune and coordinates are all correct (Batna). It was kept as is.

A map of all agencies is in `results/agencies_map.html`. Open it in a browser.

---

## 3. Road distances and travel times

The GA needs **c(i, j) for all 201 × 201 = 40,401 pairs**. We have no money, so the plan was:
- **OSRM** (free) gives the **full** matrix.
- **Google** (free tier only) gives a **sample**, used to check how good OSRM is.

### 3.1 OSRM, the full matrix (`scripts/fetch_osrm.py`)
**What OSRM is:** the Open Source Routing Machine, a routing engine that runs on **OpenStreetMap** road data. Its `table` service takes a list of points and returns the road distance and the travel time between every pair.

**How it estimates travel time:** each road type has a default speed in its "car profile" (motorway, national road, residential street, and so on), plus penalties for turns and traffic lights. **It does not know real traffic.**

**How we called it:**
- We used the free public server `router.project-osrm.org`. It accepts at most about 100 coordinates per request.
- So the 201 agencies were split into **blocks of 50**. Each request sends 50 origins and 50 destinations: ⌈201/50⌉ = 5 blocks per axis, giving 5 × 5 = 25 blocks. The last one is 1 × 1 (agency 200 to itself = 0), so it was filled locally, and **24 requests** were made.
- The script waits 1 s between requests (to be polite to the free server), retries on errors, and caches each response in `data/cache/osrm/`, so it can resume after a failure.
- **Snapping:** OSRM moves each point to the nearest road. The largest snap distance was 116 m (Aïn Témouchent), so every agency sits on the road network.

**Results:**
- `data/osrm_distance_km.npy` and `data/osrm_duration_s.npy` are two 201 × 201 numpy arrays.
- **0 missing pairs**: every agency can be reached from every other by road.
- Distances range from 0.6 km to **2,746 km**. The longest pairs are between the far north-west or north-east and the deep Sahara. The median is 417 km.
- The longest travel time is **38.9 hours**, and the median speed across all pairs is about 74 km/h.
- Asymmetry: on average |c(i,j) − c(j,i)| / c(i,j) = 0.9% for distance and 1.1% for time.

### 3.2 Google, the validation sample (`scripts/fetch_google_sample.py`)
**API used:** Google **Routes API**, method `computeRouteMatrix`, with travel mode `DRIVE` and `TRAFFIC_UNAWARE`. That setting means no live traffic, so results are reproducible and use the cheaper "Essentials" pricing.

**Free tier:** about 10,000 "elements" per month for free. **1 element = 1 origin–destination pair**, and every pair in the request is billed, including a point to itself.

**Hard budget guard:** the script keeps a counter in `data/google_usage.json`. Before **every** request it adds that request's element count and saves the file, then sends the request. If the total would pass **9,000**, it refuses. That leaves a safety margin of 1,000 under the free tier.

**Sample design (stratified):** we can't afford all 40,401 pairs, so we chose **90 origins × 100 destinations = 9,000 pairs**, picked so the sample represents the whole country:
- Agencies are split into three **strata** by latitude: north, highlands, south.
- Each set takes roughly proportional numbers from each stratum, with **at least 15 southern agencies**. The south has only 18 agencies, and long Saharan trips matter a lot for the tour.
- One agency per wilaya is picked first, so all 55 wilayas appear in both sets.
- The random seed is 42, so the same sample is chosen every time.
- Origins: 66 north, 9 highlands, 15 south. Destinations: 75 north, 10 highlands, 15 south.

Why a rectangular block (90 × 100) instead of 9,000 random pairs? The API bills origins × destinations per request, so a block is the only way to get 9,000 *useful* pairs for 9,000 elements. Random pairs would need many tiny requests.

**What happened during the fetch:**
1. A first 3 × 3 test request worked (9 elements).
2. The full run went in sub-blocks of 25 × 25 = 625 elements, the maximum per request.
3. After 5,625 pairs, Google refused several times in a row (probably a per-minute rate limit), and the script stopped ("retries exhausted").
4. I resumed it. The guard had already counted the failed request (625 elements), so the counter reached 8,875, and the guard **refused the last 375-element block**. The guard worked as designed.
5. **Final: 8,250 pairs fetched, all with status `ROUTE_EXISTS`.** Of these, 45 are an agency to itself, because the origin and destination sets overlap. That leaves **8,205 usable pairs**, about 20% of all pairs.

Billing note: the real billed count is between 8,250 and 8,875, under the 10,000 free cap, as long as the earlier 58-wilaya session didn't use much this month. **Don't make more Google calls this month.**

### 3.3 Comparing OSRM with Google (`scripts/compare_sources.py`)
Metrics used, computed over the 8,205 pairs. Here x is OSRM and y is Google:
- **MAE** (mean absolute error) = mean of |x − y|. This is the typical error in km or minutes.
- **MAPE** (mean absolute percentage error) = mean of |x − y| / y × 100. This is the typical error in %.
- **Median ratio** = median of x / y. Above 1, OSRM overestimates; below 1, it underestimates.
- **Pearson r** = linear correlation, where 1 means a perfect straight-line relationship. Note that **r can be 0.99 while the values are still 10% off**, for example if OSRM is always 10% too high. r measures whether the values move together, not whether they're equal.

**Results:**

| | MAE | MAPE | median OSRM/Google | Pearson r |
|---|---|---|---|---|
| **Distance** | 20.0 km | **3.6%** | 0.991 | 0.998 |
| **Duration** | 48.0 min | **9.6%** | 1.043 | 0.995 |

**Distance:** OSRM and Google agree closely. Both use the same physical roads, so this is expected.

**Duration:** there's an error of about 10%, but it is **systematic** (it follows a pattern):

| trip length | median OSRM / Google duration |
|---|---|
| < 50 km | 0.76 (OSRM is 24% too fast) |
| 50–200 km | 0.94 |
| 200–500 km | 1.02 |
| 500–1,000 km | 1.07 |
| > 1,000 km | 1.11 (OSRM is 11% too slow) |

By region, trips that touch the highlands or the south are 10–17% slower in OSRM than in Google.

Likely explanations (hypotheses, not proven):
- **Short urban trips:** OSRM underestimates city delays. Google's data comes from real phone traces.
- **Long Saharan trips:** OSRM applies conservative default speeds to roads that are poorly tagged in OpenStreetMap, while Google knows that cars actually drive fast on these empty desert national roads.

Because the error depends on measurable things (trip length, region), **a machine-learning model can learn to correct it.** This is the proposed next step (section 9).

**Also measured inside OSRM:** the correlation between distance and duration across all 40,200 pairs is **r = 0.991**. That means *the shortest route is almost always also the fastest*. This is a warning for the bi-objective part (NSGA-II, distance vs time): the two objectives barely conflict, so the Pareto front will probably be very thin. See section 9.

Figures: `results/figures/osrm_vs_google_duration.png` and `results/figures/osrm_google_ratio_vs_distance.png`.

---

## 4. Code structure

```
data/                     inputs (agencies, matrices, Google sample)
scripts/                  one-off programs: collect, fetch, compare, run
src/tsp/
  instance.py             loads agencies + matrices into an Instance object
  evaluate.py             tour_cost() and the Evaluator (counts evaluations)
  operators.py            selection, crossover, mutations
  ga.py                   the genetic algorithm loop
tests/test_tsp.py         automated checks
results/                  runs (JSON), figures (PNG), maps (HTML)
archive/docs/tasks/       (private, not on GitHub) the task specs given to agy + its reports
```

The hot loops are compiled with **numba** (`@njit`). Numba translates Python functions into machine code, so evaluating a tour runs at close to C speed. That's why 200,000 evaluations take under a second.

---

## 5. The genetic algorithm, in detail

### 5.1 The idea
A GA imitates natural evolution:
1. Keep a **population** of candidate solutions (here, tours).
2. Measure how good each one is: its **fitness**.
3. Let the better ones **reproduce** more often: **selection**.
4. Children combine their parents' features (**crossover**) and get small random changes (**mutation**).
5. Repeat for many **generations**. Good features spread, and the population drifts toward better tours.

A note on the word "training": **a GA is not trained** the way a neural network is. There is no dataset and no learning of weights. It is a **search procedure**: each run starts from random tours and searches until it runs out of budget. What *can* be tuned are its **parameters** (population size, rates, and so on). For this first run they're standard textbook values and have **not been tuned yet**.

### 5.2 Representation: how a tour is encoded
A tour is stored as a **permutation** of 0…200, a numpy array of length 201 where each agency id appears exactly once. Example with 8 agencies:

```
[3, 0, 6, 1, 7, 2, 5, 4]   means   3 → 0 → 6 → 1 → 7 → 2 → 5 → 4 → (back to 3)
```

This encoding guarantees that every agency is visited exactly once, *as long as the operators always return valid permutations*. All operators below are designed to do that, and a test checks it 1,000 times.

### 5.3 Fitness: evaluating a tour (`evaluate.py`)
`tour_cost(perm, M)` adds up `M[perm[k], perm[k+1]]` for k = 0…199, plus the closing edge `M[perm[200], perm[0]]`. `M` is either the distance matrix (km) or the duration matrix (seconds). **Lower is better.** The order of indices matters (`M[a,b]`, not `M[b,a]`) because the problem is asymmetric.

### 5.4 The evaluation budget (`Evaluator`)
The assignment requires comparing algorithms "with a comparable computing budget based on the number of evaluations". So instead of stopping after N generations or N seconds, every algorithm stops after the **same number of tour evaluations**.
- The `Evaluator` wraps the matrix and counts every evaluation (`n_evals`).
- It **raises an error** if anything tries to evaluate beyond the budget, so no algorithm can cheat.
- The counter is a decimal number, not an integer, on purpose. Later, 2-opt will check thousands of small moves, each much cheaper than a full tour evaluation, and each move check will count as a fraction (about 1/n) of an evaluation.

Why evaluations and not time? Time depends on the computer and on how well each algorithm is coded. An evaluation count is a **hardware-independent** measure of effort, and it's the standard in the evolutionary-computation literature.

### 5.5 Selection: tournament selection (`tournament_selection`)
To choose a parent:
1. Pick **k = 3** individuals from the population uniformly at random (repeats are possible).
2. The one with the **lowest cost wins** and becomes a parent.

Why tournament selection?
- It only compares costs, so it doesn't care about their scale (km or seconds).
- **k controls the selection pressure.** With k = 1 the choice is purely random (no pressure). With large k, the best individual almost always wins (strong pressure, and the population can lose diversity too fast). k = 3 is moderate.
- With a population of 100, the single best individual wins a tournament with probability about 1 − (99/100)³ ≈ 3%. The worst individual wins only if it's picked all three times, with probability 1 in a million. Good tours become parents much more often, but weaker ones still get a chance occasionally.

### 5.6 Crossover: Order Crossover, OX1 (`ox_crossover`)
Crossover builds one child from two parents. The usual "cut and paste" crossover does **not** work on permutations: it would create tours that visit some agencies twice and skip others. OX is designed for permutations. It keeps a **slice of parent 1 in place** and fills the rest **in the order the cities appear in parent 2**.

**Worked example** (8 agencies):

```
P1 = [0, 1, 2, 3, 4, 5, 6, 7]
P2 = [3, 7, 5, 1, 6, 0, 2, 4]
random cut points i = 2, j = 4
```

1. Copy P1[2..4] = `[2, 3, 4]` into the child at the same positions:
   `child = [_, _, 2, 3, 4, _, _, _]`
2. Read P2 **starting just after the slice** (position 5) and wrapping around: `0, 2, 4, 3, 7, 5, 1, 6`.
3. Skip the cities already in the child (2, 3, 4). What remains, in order: `0, 7, 5, 1, 6`.
4. Write them into the empty positions, also starting at position 5 and wrapping around: positions 5, 6, 7, 0, 1.
   `child = [1, 6, 2, 3, 4, 0, 7, 5]`

The child inherits a **block of consecutive cities** from P1 and the **relative order** of the other cities from P2. It is always a valid permutation.

In our GA, crossover happens with probability **pc = 0.9**. In the other 10% of cases, the child is a copy of parent 1.

### 5.7 Mutation: inversion (`mutate_inversion`)
After crossover, with probability **pm = 0.3**, the child is mutated. Mutation keeps diversity and lets the GA reach tours that crossover alone can't produce. The default is **inversion**: pick two positions and reverse everything between them.

```
before: [0, 1, 2, 3, 4, 5, 6, 7]     reverse positions 2..5
after:  [0, 1, 5, 4, 3, 2, 6, 7]
```

Why inversion suits the TSP: in a **symmetric** TSP, reversing a segment changes only **two edges** of the tour (here 1→2 and 5→6 become 1→5 and 2→6). Everything else keeps the same neighbors, so it's a small, "smart" change. This is exactly the 2-opt move, applied at random instead of systematically.

In our **asymmetric** case, the edges inside the segment are also traversed backwards (2→3→4→5 becomes 5→4→3→2), so their costs change slightly too. Our asymmetry is only about 1%, so inversion still behaves almost like in the symmetric case. This detail becomes very important for 2-opt (section 9).

Two alternative mutations are also implemented, though not used in this run:
- **swap:** exchange two cities. `[0,1,2,3] → [0,3,2,1]`. This changes up to 4 edges.
- **insertion:** move one city to another position. `[0,1,2,3] → [0,2,3,1]`. This changes 3 edges.

### 5.8 Replacement and elitism
The GA is **generational**: each generation, the whole population is replaced by children, **except the 2 best individuals (elitism = 2)**, which are copied unchanged.
- Without elitism, the best tour found so far could be lost if its children are all worse.
- With elitism, the best cost **can never get worse** from one generation to the next.

### 5.9 The full loop (`ga.py`, `run_ga`)

```
seed the random generator with the run's seed
population ← 100 random permutations
evaluate all 100                                   (100 evaluations)
best ← the best of them

while the budget is not exhausted:
    elites ← the 2 best individuals of the population
    repeat 98 times:                               (98 children)
        p1 ← tournament(k=3)
        with prob. 0.9:  p2 ← tournament(k=3);  child ← OX(p1, p2)
        otherwise:       child ← copy of p1
        with prob. 0.3:  child ← inversion(child)
    evaluate the 98 children                        (98 evaluations)
    update best if a child beats it
    record (evaluations used, best cost) in history
    population ← elites + children
```

**Budget arithmetic:** 100 initial evaluations + 98 per generation means 200,000 evaluations is about **2,040 generations**. If the remaining budget is smaller than a full generation, only that many children are evaluated, then the GA stops, so the budget is never exceeded.

**Reproducibility:** the same seed gives exactly the same run. A test checks this. For the final experiments, seeds 0–29 will give 30 independent but reproducible runs.

### 5.10 Parameters used in the first run

| parameter | value | role |
|---|---|---|
| population size | 100 | number of tours kept at once |
| tournament k | 3 | selection pressure |
| crossover rate pc | 0.9 | share of children made by OX |
| mutation rate pm | 0.3 | share of children mutated |
| mutation type | inversion | small segment reversal |
| elitism | 2 | best tours always kept |
| budget | 200,000 evaluations | stopping criterion |
| objective | distance (km) | duration (seconds) is also available |
| initialization | random permutations | no heuristic help |

One inefficiency to keep in mind: about 0.1 × 0.7 = **7% of children are exact copies of a parent** (no crossover and no mutation). They're re-evaluated anyway and waste about 7% of the budget. We can fix that in the tuning step.

---

## 6. First run: results

Command: `uv run python scripts/run_ga.py --seed 0 --budget 200000` (distance objective).

| | |
|---|---|
| best tour length | **15,567.5 km** |
| evaluations | 200,000 / 200,000 |
| generations | 2,040 |
| runtime | 0.8 s |
| tour validity | checked: 201 distinct agencies, cost recomputed independently = 15,567.5 |

**Convergence** (best cost so far, against evaluations used):

| evaluations | best tour (km) |
|---|---|
| 100 (random start) | 97,734 |
| 20,000 (10%) | 40,552 |
| 50,000 (25%) | 29,228 |
| 100,000 (50%) | 20,655 |
| 150,000 (75%) | 17,168 |
| 180,000 (90%) | 16,099 |
| 200,000 (100%) | **15,567** |

Plot: `results/figures/ga_convergence_seed0.png`. Map of the tour: `results/maps/ga_seed0.html`.

### 6.1 How good is 15,567 km?
For comparison, I computed a very simple greedy method, **nearest neighbour**: from the current agency, always go to the closest unvisited one. Run from each of the 201 possible starts, its best tour is **14,035 km**.

**So the baseline GA is about 11% worse than a simple greedy heuristic.** This is normal for a plain GA on a TSP of this size, and it's a real finding, not a bug. The reasons:
1. **Random start:** a random tour is about 98,000 km, so the GA spends most of its budget just removing absurd zig-zags across the country.
2. **OX preserves order, not adjacency:** what makes a tour good is its *edges* (which agency follows which). OX passes on the relative order of cities but breaks many good edges in the process.
3. **It's still improving at the end:** the last improvement was 470 evaluations before the budget ran out, so the run hasn't converged.
4. **No local search:** the GA never systematically checks "would reversing this segment help?". It only tries random inversions.

Point 4 is exactly what the next step (GA + 2-opt) fixes. The gap between the plain GA and the hybrid should be large, which makes a good comparison for the report.

---

## 7. Automated tests (`tests/test_tsp.py`)
`uv run pytest -q` gives **7 passed**.

| test | what it guarantees |
|---|---|
| tour_cost vs plain Python | the fast numba cost function computes the right value, in the right direction |
| operators, 1,000 random trials | crossover and all mutations always return valid permutations |
| GA on an 8-agency random asymmetric instance | the GA finds the true optimum, checked by brute force over all 7! = 5,040 tours |
| budget never exceeded | the Evaluator and GA respect the budget, even with awkward budgets (25, 40, 105, 500) |
| determinism | same seed gives an identical result |
| NaN handling | an unroutable pair (NaN) is replaced by a large penalty, with a warning |
| real instance loads | the 201 × 201 matrices load and are finite |

---

## 8. Who did what
- **agy** (Gemini) wrote the code from task specs. They are kept in the private `archive/docs/tasks/` folder (not on GitHub).
- **Claude** wrote the specs, reviewed the code, ran the paid Google fetch itself after checking the budget guard, independently re-checked the dataset and the GA tour, and computed the nearest-neighbour baseline.

---

## 9. Open points and next steps
1. **ETA correction model (optional, to decide together).** Train a model that predicts Google's travel time from OSRM features: OSRM duration, distance, average speed, region of origin and destination, and straight-line distance. Use the 8,205 Google pairs, with part of them held out for testing, then apply it to all 40,200 pairs. Start with a linear correction, then try gradient boosting. Expected improvement: error from about 10% down to roughly 4–6%. This is a guess, to be checked.
2. **GA + 2-opt (memetic algorithm).** 2-opt tries all segment reversals systematically and keeps the improving ones. Because our problem is asymmetric, the cost of a reversal must include the reversed inner edges. The cheap symmetric formula would be wrong. Each move check will count as about 1/n of an evaluation.
3. **GA tuning:** a small study of population size, pc, pm, the mutation type, and avoiding re-evaluating clones.
4. **NSGA-II:** distance vs duration. Because r = 0.991, expect a thin front. Level 2 (working hours, hotels) is what will create a real trade-off.
5. **A reference solution:** run the LKH-3 or OR-Tools solver once, to know how far each method is from the best known tour.

---

## 10. How to reproduce
```bash
uv sync                                         # install dependencies
uv run python scripts/collect_agencies.py       # agencies (uses cached HTML)
uv run python scripts/validate_agencies.py      # checks + map
uv run python scripts/fetch_osrm.py             # OSRM matrices (uses cache)
uv run python scripts/fetch_google_sample.py --dry-run   # do NOT run --full again
uv run python scripts/compare_sources.py        # OSRM vs Google
uv run pytest -q                                # tests
uv run python scripts/run_ga.py --seed 0 --budget 200000
```
