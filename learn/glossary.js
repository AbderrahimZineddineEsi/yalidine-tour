/**
 * Project glossary definitions used by inline tooltips, search, and the Glossary drawer.
 */

export const GLOSSARY = [
  {
    id: "atsp",
    term: "ATSP (Asymmetric TSP)",
    aliases: ["asymmetric tsp", "atsp", "tsp"],
    short: "Travelling Salesman Problem where going A→B can have a different cost than B→A.",
    detail: "On real roads, one-way streets, highway ramps, and learned ETA asymmetries mean c(i, j) ≠ c(j, i). Unlike symmetric TSP, reversing a tour segment changes the direction (and cost) of every edge inside that segment.",
  },
  {
    id: "permutation",
    term: "Permutation encoding",
    aliases: ["permutation", "tour"],
    short: "An ordered list π = (π₀, π₁, …, πₙ₋₁) containing each agency ID 0..n−1 exactly once.",
    detail: "Using a permutation guarantees every tour visits all 201 agencies once and returns from πₙ₋₁ to π₀ without duplicate or skipped stops.",
  },
  {
    id: "tour_cost",
    term: "Tour cost",
    aliases: ["tour cost", "cost(π)"],
    short: "Sum of matrix weights along all n directed legs of a closed tour.",
    detail: "Computed by src/tsp/evaluate.py::tour_cost(perm, M): ∑ M[πₖ, πₖ₊₁] + M[πₙ₋₁, π₀]. Objective can be OSRM km, OSRM seconds, or calibrated ETA seconds.",
  },
  {
    id: "evaluation_budget",
    term: "Evaluation budget",
    aliases: ["evaluation budget", "evaluator", "budget"],
    short: "Fixed allowance of tour evaluations (e.g. 200k or 2M) enforced by Evaluator.",
    detail: "Counting evaluations instead of wall-clock seconds makes comparisons hardware-independent and fair across Plain GA, GA + 2-opt (1/n per move check), and NSGA-II.",
  },
  {
    id: "wilaya",
    term: "Wilaya",
    aliases: ["wilaya", "wilayas"],
    short: "Administrative province of Algeria (58 total; 55 have Yalidine agencies).",
    detail: "Bordj Badji Mokhtar, Béni Abbès, and In Guezzam have no agency in the dataset. Alger alone has 26 agencies.",
  },
  {
    id: "stratum",
    term: "Geographic stratum",
    aliases: ["stratum", "strata", "north", "highlands", "south"],
    short: "Latitude band classifying agencies into North (≥35°), Highlands (32°–35°), or South (<32°).",
    detail: "Used both to stratify the 90×100 Google validation sample (ensuring 15 southern agencies) and as features in the ETA correction model.",
  },
  {
    id: "osrm",
    term: "OSRM",
    aliases: ["osrm"],
    short: "Open Source Routing Machine — free routing engine built on OpenStreetMap road data.",
    detail: "Used to compute the full 201×201 road distance and baseline duration matrices in 24 batched table requests. Accurate on distance (3.6% MAPE vs Google) but biased on travel times (9.6% MAPE).",
  },
  {
    id: "eta",
    term: "Calibrated ETA",
    aliases: ["eta", "eta model"],
    short: "Travel-time matrix produced by our ML model correcting OSRM durations toward Google Routes.",
    detail: "A HistGradientBoostingRegressor predicting log(google_dur / osrm_dur) reduces origin-CV MAPE from 9.64% to 3.91% and raises directional asymmetry from 1.09% to 3.16%.",
  },
  {
    id: "asymmetry",
    term: "Directional asymmetry",
    aliases: ["asymmetry", "asymmetric"],
    short: "Relative difference |c(i,j) − c(j,i)| / c(i,j) between opposite travel directions.",
    detail: "Mean pairwise asymmetry across the 40,200 off-diagonal pairs is 0.91% for distance, 1.09% for OSRM duration, and 3.16% for calibrated ETA duration.",
  },
  {
    id: "combinatorial_explosion",
    term: "Combinatorial explosion",
    aliases: ["combinatorial explosion", "(n-1)!"],
    short: "Factorial growth of possible tours: (n−1)! distinct directed tours for n cities.",
    detail: "Fixing the start city removes n cyclic rotations, leaving (n−1)! tours. At n=201, 200! ≈ 7.89 × 10³⁷⁴ tours—impossible to brute-force.",
  },
  {
    id: "np_hard",
    term: "NP-hard",
    aliases: ["np-hard", "np-hardness"],
    short: "Class of optimization problems with no known polynomial-time exact algorithm.",
    detail: "Finding the guaranteed global optimum of ATSP requires worst-case exponential effort, motivating fast heuristics and metaheuristics plus LP lower bounds to measure quality.",
  },
  {
    id: "heuristic",
    term: "Constructive heuristic",
    aliases: ["heuristic", "nearest neighbour", "nearest neighbor"],
    short: "Fast rule-of-thumb algorithm that builds one tour greedily without guaranteeing optimality.",
    detail: "Nearest Neighbour repeatedly picks the closest unvisited agency in O(n²) time. Best of all 201 starts is 14,034.86 km (starting at agency 40 in Tamanrasset).",
  },
  {
    id: "metaheuristic",
    term: "Metaheuristic",
    aliases: ["metaheuristic", "genetic algorithm"],
    short: "High-level iterative search strategy (like GA, Memetic GA, ILS) that explores and refines populations of solutions.",
    detail: "Unlike greedy construction, a metaheuristic escapes poor early choices by recombining or perturbing tours until a budget is spent.",
  },
  {
    id: "jit",
    term: "Numba JIT & cold-JIT artifact",
    aliases: ["jit", "numba", "cold-jit"],
    short: "Just-In-Time compilation of Python loops to machine code; first call includes compile time.",
    detail: "In this project, a cold-JIT 2M GA run appeared to take 25.47 s vs 7.62 s warm. This server warms up Numba at startup so live timings reflect steady-state compute.",
  },
  {
    id: "local_optimum",
    term: "Local optimum",
    aliases: ["local optimum", "local optima"],
    short: "A tour where no single move in a local neighbourhood improves the cost.",
    detail: "Every 2-opt local optimum is locally untangled, yet global crossover or double-bridge kicks can reach even better basins.",
  },
  {
    id: "vnd",
    term: "VND (Variable Neighbourhood Descent)",
    aliases: ["vnd", "or-opt", "2-opt"],
    short: "Alternating between multiple local-search neighbourhoods (e.g. 2-opt + Or-opt) until no move in any neighbourhood improves.",
    detail: "Used in our 30s Multi-Start ILS reference solver (vnd_2opt_or_opt). Inside a fixed-eval GA, Or-opt L=1..3 took ~600 evals/child and starved generations.",
  },
];

export const GLOSSARY_BY_ID = Object.fromEntries(GLOSSARY.map((g) => [g.id, g]));
