---
id: "04"
title: "Hybrid Genetic Search for the CVRP: Open-source implementation and SWAP* neighborhood"
short: "HGS-CVRP & SWAP*"
authors: "Thibaut Vidal"
year: 2022
venue: "Computers & Operations Research"
day: 2
kind: core
read_min: 35
pdf: "papers/04_Vidal_2022.pdf"
free: yes
figures: ["figures/04_biased_fitness.svg", "figures/04_population.svg", "figures/04_swapstar.svg", "figures/04_granular.svg"]
---

> [!WHY]
> After this you can:
> - list the parts of HGS and say what each part is for;
> - explain why HGS keeps bad (infeasible) solutions on purpose;
> - explain "biased fitness": why a worse solution can survive;
> - describe SWAP* and why it is cheap to search;
> - say which parts could be reused for a one-vehicle, multi-day tour.

> [!KNOW]
> You know the memetic GA, Split and giant tours (→ 02), Split with penalties (→ 03), and the moves relocate, swap, 2-opt* (→ 02). If these are fuzzy, revise 02 first.

## The problem in plain words
CVRP (→ 01) means: a depot, customers with demands, trucks with a capacity. Build routes so every customer is served once, no truck is overloaded, and total distance is small.

Tiny case: 6 customers, each demand 1, capacity 3. You need at least 2 routes. Is it better to put customers {1,2,3} and {4,5,6} together, or {1,2,4} and {3,5,6}? That is the search. The number of choices explodes with n, so we use a metaheuristic (a general search method that gives good, not proven-best, answers).

HGS-CVRP is the **reference open-source solver** for this. It is the method other papers compare against. This paper describes it cleanly and adds one new neighborhood, SWAP*.

## The big idea
Take the memetic algorithm of 02 and make it much more careful about **population management**. A solution is judged by two things: its cost and how much **new genetic material** it brings. ==The population must stay diverse, otherwise the GA collapses into copies of one solution.== Add a smarter local search (granular moves + SWAP*), and allow infeasible solutions with an adaptive penalty (→ 03).

## How it works, step by step
1. **Start.** Make 4 x mu random giant tours, cut each with Split (→ 02), improve each with local search. Put each in the feasible or infeasible pool.
2. **Select parents.** Binary tournament: pick 2 random solutions, the better *biased fitness* wins. Do it twice.
3. **Crossover.** Ordered crossover (OX) on the giant tours of the two parents, then Split to rebuild routes. One child.
4. **Education** (local search, → 02). Moves: relocate, swap, 2-opt, 2-opt*, and SWAP*. Only **granular** moves are tried (see below). Overloaded routes are allowed but penalized.
5. **Repair.** If the child is still infeasible, with 50% chance run local search again with penalties 10 times higher.
6. **Insert** the child in the matching pool. If a pool reaches mu + lambda solutions, **survivor selection**: remove clones first, then the worst biased fitness, one by one, until mu remain. (Defaults: mu = 25, lambda = 40.)
7. **Penalty adaptation.** Watch how many children are feasible after local search. Target: 20%. Too few → raise the penalty; too many → lower it.
8. **Stop / restart.** After 20,000 iterations without improvement, stop (or restart with a fresh population if time remains).

![Biased fitness ranking](../figures/04_biased_fitness.svg)
*Each solution gets two ranks. The biased fitness mixes them, so a different-looking solution can beat a slightly cheaper twin.*

**Diversity contribution.** For a solution, take its 5 closest others in the population. The average distance to them is its diversity contribution. Distance is the **broken-pairs distance**: the share of customers whose next customer differs between the two solutions. Count them: 0 = same edges, 1 = nothing in common.

**Biased fitness.** Rank all solutions by cost, and by diversity contribution. Combine the two ranks. For the 4 elite (best cost) solutions the diversity rank counts less, so the best are never lost.

![Two subpopulations](../figures/04_population.svg)
*Feasible and infeasible solutions live in separate pools. Penalty feedback keeps about 20% of children feasible.*

## What is new here
- **SWAP\*.** Classic swap puts customer u in v's old slot and the other way round. SWAP* swaps **between two routes** but puts each customer in its **best position** in the other route, not necessarily the old slot. This finds improvements that swap, relocate and 2-opt* all miss.
- **Why it is cheap.** Naively, SWAP* has about n^4 moves. Key fact: after removing one customer, the best place to insert another is among its **3 best positions**, or the freed slot. So precompute the top 3 per customer once, then each pair is quick. Only route pairs with **overlapping polar sectors** (angle around the depot) are tested.
- **Granular neighborhood.** Try a move only if the two customers are among each other's Gamma = 20 nearest. Most long-distance moves are useless, so skipping them saves time with little loss.
- **Two pools.** Infeasible solutions let the search cross "walls" between feasible regions. The penalty adapts by itself, so no hand tuning.
- **Diversity management** is part of fitness, not an add-on. Clones are removed first.
- **Simplicity.** Fewer parts than older HGS versions: no extra diversification phase, few parameters.

![SWAP* between two routes](../figures/04_swapstar.svg)
*u and v change routes, and each lands where it fits best.*

![Granular neighborhood](../figures/04_granular.svg)
*Only the nearest Gamma customers are move partners.*

> [!RESULT]
> On 100 standard CVRP instances (100 to 1000 customers), it reaches an average gap of about 0.11% to the best known solutions (→ 01 BKS), better than the other compared algorithms, and solves the small ones near-optimally. SWAP* adds clear gains on top of the basic moves.

> [!PROJECT]
> For your Level 2:
> - **Reuse:** the loop (crossover, local search, pool, survivor selection), biased fitness, clone removal, and adaptive penalty. They do not depend on the problem.
> - **Reuse the idea of two pools** if your decoder can produce schedules that break a soft rule (e.g. late arrival, driving limit). Penalize and adapt (→ 03).
> - **SWAP\* does not transfer directly.** It exchanges customers between two routes. You have one vehicle. It only fits if each day is treated as a route (see 06).
> - **Granular search needs a proximity measure.** With asymmetric times, define "near" as min of both directions, as 06 does. Opening hours matter too (→ 05).
> - **Broken-pairs distance** works unchanged for one big tour. It is a cheap diversity measure you can keep.
> - **Split does not fit as is:** it cuts by capacity. For you the cut points are nights/hotels, which needs a different decoder (later papers).

> [!LINKS]
> Builds on → 02 (memetic GA, giant tour, Split), 03 (linear Split, penalties). Leads to → 05 (time windows with penalties), 06 (HGS for time windows, winner of a challenge).

## Key terms
HGS, biased fitness, diversity contribution, broken-pairs distance, feasible/infeasible subpopulations, penalty adaptation, granular neighborhood, SWAP*, survivor selection, clone, restart
