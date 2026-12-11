---
id: "21"
title: "Two-phase Pareto local search for the biobjective traveling salesman problem"
short: "Two-phase Pareto local search"
authors: "Thibaut Lust, Jacques Teghem"
year: 2010
venue: "Journal of Heuristics 16:475–510"
day: 7
kind: core
read_min: 30
pdf: "papers/21_Lust_2010.pdf"
free: yes
figures: ["figures/21_two_phase.svg"]
---

> [!WHY]
> After this you can:
> - explain Pareto local search (PLS) as "hill climbing for several objectives";
> - explain why starting PLS from good weighted-sum solutions beats starting from random ones;
> - sketch a two-phase architecture for your 3-objective problem;
> - say what an archive is and why it is the heart of the method.

> [!KNOW]
> You know 2-opt and local search (Level 1), dominance and the Pareto front, and weighted sums (→ 20). Revise 20 first if "supported solution" is unclear.

## The problem in plain words
The bi-objective TSP: one tour, two costs on each edge (for example distance and time). You want all good trade-offs.

Tiny example: tours T1 = (distance 100, time 50), T2 = (90, 60), T3 = (95, 65). T3 is dominated by T2. T1 and T2 are both kept. The set you keep is the **archive**.

## The big idea
Two separate jobs, two tools. Job 1: find a few **excellent** tours at the extremes and in the middle of the front. A single-objective TSP solver can do that. Job 2: fill the gaps between them with cheap local search. ==Quality of the starting population decides the quality of the final front.==

## How it works, step by step
**Phase 1: strong supported solutions.**
1. Choose weights for the two costs, then combine them into one cost per edge (weighted sum, → 20).
2. Solve this ordinary TSP with a strong heuristic (Lin-Kernighan, a powerful TSP local search; the paper compares two implementations, chained LK and LKH).
3. Choose the next weight where the gap between known points is widest, and repeat. Result: a good approximation of the supported solutions.

**Phase 2: Pareto local search.**
4. Put all phase-1 tours in the archive. Mark each as "not explored".
5. Pick an unexplored tour. Try all its neighbours (here: 2-exchange moves, i.e. 2-opt).
6. A neighbour that is not dominated by anything in the archive is added; archive tours it dominates are removed. New tours are marked unexplored.
7. Mark the tour explored. Stop when none is unexplored: the archive is a **Pareto local optimum set**.

![Phase 1 finds hull points; phase 2 fills the gaps](../figures/21_two_phase.svg)
*Blue: weighted-sum tours. Orange: tours PLS adds between them.*

> [!KEY]
> PLS has no weights and no parameters. It is a hill-climber whose "current solution" is a whole set. It ends by itself.

## What is new here
- **Two phases combined.** PLS alone from one random start was known (Paquete et al.), but weak. Good starts make it very strong.
- **Weights do only half the job.** Weighted sums miss unsupported points (→ 20); PLS finds those in the dents.
- **Speed-ups for large instances.** The paper uses tricks so that neighbours are not re-tested needlessly. Details are not needed for design.
- **"Ideal set" and perturbation.** The authors define a very good reference set to judge results (→ 23), and show a cheap way to make near-efficient tours by slightly perturbing the data and re-solving.

> [!RESULT]
> On standard bi-objective TSP instances (random and clustered, up to several hundred cities and more), 2PPLS beat the best earlier methods (PD-TPLS, PLS-3opt) on several quality indicators, at a higher but reasonable running time.

> [!PROJECT]
> For your Level 2:
> - Natural fit with a HGS-style engine: phase 1 = run HGS with several weight vectors; phase 2 = PLS with your own moves (relocate, swap, hotel change, → 11).
> - **More than 2 objectives**: PLS itself works with any number of objectives. Phase 1 weights then form a grid on a triangle, and the number of archive points explodes. Watch archive size.
> - **Asymmetric TSP**: 2-opt reverses a path, which is costly on asymmetric costs (→ Level 1). Use Or-opt-style moves instead of plain 2-opt.
> - Neighbour evaluation in PLS needs all objectives per move. With calendars and hotels, a move may change days; you need fast incremental evaluation (→ 05, 07).
> - Compare with ε-constraint (→ 20): both start from a single-objective solver.

> [!LINKS]
> Builds on → 20 (weighted sums, supported solutions), 03 (dominance). Leads to → 23 (indicators to compare 2PPLS with NSGA-II).

## Key terms
Pareto local search (PLS), two-phase Pareto local search (2PPLS), archive, Pareto local optimum set
