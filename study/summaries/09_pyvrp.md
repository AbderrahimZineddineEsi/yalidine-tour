---
id: "09"
title: "PyVRP: a high-performance VRP solver package"
short: "PyVRP"
authors: "Niels A. Wouda, Leon Lan, Wouter Kool"
year: 2024
venue: "INFORMS Journal on Computing"
day: 3
kind: method
read_min: 20
pdf: "papers/09_Wouda_2024.pdf"
free: yes
figures: ["figures/09_modules.svg", "figures/09_hgs_vs_ils.svg"]
---

> [!WHY]
> - After this you can name the parts of a modern VRP solver and what each does.
> - You can explain what changed when PyVRP moved from HGS to ILS (iterated local search).
> - You can tell perturbation from mutation, and describe an acceptance rule.
> - You have a real architecture to copy from or compare with.

> [!KNOW]
> HGS, population, penalties, granular search, SWAP*, SREX (→ 04, 06). Time windows via concatenation (→ 05). If the HGS loop is fuzzy, revise 04.

## The problem in plain words
PyVRP is open-source software, not a new algorithm. It packages the HGS solver that won the DIMACS VRPTW challenge (→ 06) in Python plus C++. The question here is: how do you organize a solver so it is fast, but easy to change?

## The big idea
==Keep the hot loop (local search and cost evaluation) in C++, and keep everything else (main loop, data, stopping, plotting) in replaceable Python parts.== Because the parts are separate, the team could later swap the whole outer algorithm without rewriting the search.

## How it works, step by step
1. **Model / ProblemData.** You describe clients, depots, vehicle types, time windows, capacities. Time windows and capacities are soft inside the search: violations are penalized.
2. **Search module (C++).** Local search with granular neighborhoods (only nearby clients). *Node operators* (relocate, swap segments, 2-opt) and *route operators* (SWAP*). First improvement: apply a move as soon as it helps. This takes 80–90% of the runtime.
3. **Penalty manager.** Adjusts penalty weights so a target share of searches ends feasible (→ 04).
4. **Outer loop (original paper).** Genetic algorithm: pick two parents, crossover (SREX), local search, insert into population, drop the worst by quality and diversity.
5. **Stopping criteria.** Max time, max iterations, or no improvement for N iterations.
6. **Extending.** New constraint → new data field, new cost evaluation, new move deltas, caching (important for time costs).

![PyVRP modules](../figures/09_modules.svg)
*Search and penalties stay; the population part was removed in v0.13.*

> [!WARN]
> **Update (verified from the GitHub release notes for v0.13.0, 15 Jan 2026).** The paper above describes the HGS version. v0.13 "dropped the genetic algorithm and related components (population management, crossover, diversity)", removed the repair booster and the `pyvrp.repair` module, and replaced them with **iterated local search**. Stated reason: better solutions on short runs (up to a few minutes) and large instances (already from 500 clients). Other changes: warm start from an initial solution, late acceptance hill-climbing added, a full search when a new best is found. The release notes do not describe the perturbation details; check the docs before copying them.

## What is new here
- **ILS.** Keep ONE current solution. Loop: **perturb** it (a deliberate partial damage, e.g. remove and reinsert some clients), run **local search**, then apply an **acceptance criterion** to decide: keep the new solution or go back. Lighter than HGS (no population, no crossover).
- **Perturbation vs mutation.** Mutation in a GA is a small random change to an offspring. A perturbation in ILS is stronger and aimed at escaping a local optimum; it is the only source of new structure, since there is no second parent.
- **Acceptance.** "Only better" gets stuck. Rules like simulated annealing or late acceptance hill-climbing (accept if not worse than the solution some steps ago) allow some worse solutions. Late acceptance is the one named in the release.
- **Why ILS can win:** HGS needs many iterations to fill and use its population. With short budgets or very large instances, the cheaper loop gets more local-search rounds per second.

![HGS versus ILS](../figures/09_hgs_vs_ils.svg)
*Same local search in both; only the loop around it changes.*

> [!RESULT]
> Paper: PyVRP is within about 0.1% of the DIMACS reference solver on 1000-client VRPTW instances (gap 0.40% vs 0.29%) and competitive on CVRP. It is the polished version of the DIMACS winner. The ILS claim is from the release notes, not from this paper.

> [!PROJECT]
> For your Level 2:
> - Copy the idea of **separable parts**: decoder/timing, local search, penalties, outer loop, stopping. Swap the outer loop (GA, ILS) without touching the rest.
> - ILS is a simpler first outer loop for one long tour than a population. A hybrid is still your decision.
> - Penalized soft constraints (late arrival, fatigue) fit your hotel and sleep-in-car penalties.
> - PyVRP is built for many vehicles and routes. SREX and route operators assume several routes; one vehicle makes them useful only if each day is a route.
> - No asymmetric-time issue: PyVRP uses a general distance matrix. Multiple windows over a calendar and hotel stops are not built in; you would extend it (→ 08, 10).

> [!LINKS]
> Builds on → 04, 05, 06. Leads to → 17 (ruin and recreate, a common perturbation), 18.

## Key terms
solver architecture, node operator, route operator, penalty manager, iterated local search (ILS), perturbation, acceptance criterion, late acceptance hill-climbing
