---
id: "02"
title: "A Simple and Effective Evolutionary Algorithm for the Vehicle Routing Problem"
short: "Prins: giant tour + Split GA"
authors: "Christian Prins"
year: 2001
venue: "MIC 2001, 4th Metaheuristics International Conference (journal version: Computers & Operations Research, 2004)"
day: 1
kind: foundation
read_min: 20
pdf: "papers/02_Prins_2001.pdf"
free: yes
figures: ["figures/02_split.svg", "figures/02_ga_loop.svg"]
---

> [!WHY]
> After this you can:
> - Explain why a GA on routes was hard, and how the **giant tour** fixes it.
> - Run **Split** by hand on a small example.
> - Describe the full memetic loop: crossover, Split, local search, replacement.
> - See that your Level 1 permutation GA is already 80% of this paper.

> [!KNOW]
> You built a permutation GA with order crossover, tournament selection and 2-opt/Or-opt (→ Level 1). If shortest paths on a DAG (a graph with no cycles) feel fuzzy, revise that first. VRP words: → 01.
> Note: the PDF is the 2001 conference paper. The better-known journal version is 2004. Later papers cite "Prins 2004" for the same idea.

## The problem in plain words
Take the CVRP (→ 01). Depot, customers with demands, trucks of capacity Q. You want routes with minimum total distance.

Tiny example, Q = 10, five customers with demands 4, 3, 3, 4, 2. Which customers share a truck? That is the hard part. A GA needs a chromosome (the encoding of one solution). The obvious one is a list of routes. But crossing two lists of routes breaks things: customers appear twice or vanish, and trucks overflow. In 2001, tabu search beat every GA on this problem.

## The big idea
Encode a solution as **one permutation of all customers, with no depot in it**. This is the **giant tour**: imagine one vehicle serving everyone in turn. Then a cheap algorithm, **Split**, cuts the giant tour optimally into feasible routes. This is **route-first, cluster-second** (first order the customers, then group them into routes).

==The GA only searches for a good order. Split handles capacity and route borders.== So you can use plain TSP crossovers.

## How it works, step by step
**Split** (the new core). Number the giant tour's customers 1..n.
1. Make nodes 0..n.
2. Add an arc from i to j if customers i+1..j, taken as one route, respect capacity. The arc weight is that route's cost (depot, those customers, depot).
3. Find the shortest path from node 0 to node n. This graph has no cycles, so a simple DP (Bellman) does it, in time roughly n squared.
4. Each arc on the path is one route. The path cost is the solution cost.

![Split on a 5-customer giant tour](../figures/02_split.svg)
*Giant tour, auxiliary graph, shortest path, routes. Split beats "fill the truck until full" (27 vs 28).*

**The GA around it.**

![The memetic loop](../figures/02_ga_loop.svg)
*One iteration. Split is the evaluation function and the repair step.*

5. **Initial population.** 3 solutions from classic constructive heuristics (Clarke-Wright and two others), turned into permutations by gluing their routes, plus random permutations. Population size is small: 30.
6. **Selection.** Binary tournament (pick 2 at random, the cheaper wins), twice, for two parents.
7. **Crossover.** OX (order crossover). Keep one child only, chosen at random.
8. **Mutation = local search.** With probability 0.05, take the child's routes (from Split's path) and improve them with 9 simple moves, first improvement, repeated until none helps. Then glue the routes back into a permutation and Split again.
9. **Replacement.** Replace a random individual from the worse half, *only if* the cost differs enough from all others. The best solution is never lost.
10. **Stop** after a maximum number of crossovers, or too many without improvement. Then restart a few times, replacing 25% of the population with random solutions.

## What is new here
- **Giant tour + Split.** Removes route structure from the chromosome. Many different route sets collapse to the same permutation, so the search space is smaller, and every permutation decodes to a feasible solution.
- **Local search as mutation (education).** A GA that applies local search to its offspring is a **memetic algorithm** (a GA with local search inside). Prins' local search is simple on purpose: the GA covers its weakness.
- **Inter-route moves.** Moves that touch two routes at once: **relocate** (move a customer elsewhere), **swap** (exchange two customers), **2-opt\*** (cut two routes and swap their tails). 2-opt\* is why local search can fix route balance, which plain 2-opt inside one route cannot.
- **Steady-state replacement.** Only one individual changes per iteration, and a good child can be a parent immediately. (Compare your generational GA.)
- **Cost-spacing diversity.** No clone detection (slow). Instead, any two solutions must differ in cost by at least a small constant. Cheap, crude, effective. HGS later replaces this with a better diversity measure (→ 04).

> [!WARN]
> Split changes the solution you evaluate. After local search the child is re-Split, so what is stored can differ from what local search produced. Both are valid.

> [!RESULT]
> On 14 classic Euclidean instances (50-199 customers) it ended on average 0.08% above the best known with several settings, 0.23% with one setting. Only 1 of the 10 tabu searches it was compared with did better. It was the first GA competitive with tabu search on the VRP. About 20 minutes per run on average, on a 2001 PC.

> [!PROJECT]
> For your Level 2:
> - Your Level 1 chromosome is already a giant tour. The Level 2 equivalent is "a visiting order of 201 agencies", and the **decoder** turns it into days.
> - Your Split cuts into **days** (and nights at hotels), not into capacity-limited trucks. The arc test changes from "load fits" to "the day is feasible".
> - Time windows and calendars make an arc's cost depend on when the day starts. Plain Split cannot do that. Later papers fix it (→ 03, 13).
> - Prins assumes symmetric distances. The Split idea does not need symmetry, but his 2-opt\* and the reversal moves must be checked on directed arcs.
> - The population size 30 and the steady-state style are a cheap starting design for you.

> [!LINKS]
> Builds on: 01 (problem vocabulary). Leads to: 03 (faster Split, penalties), 04 (HGS, a much stronger descendant), 13 (labeling Split for hotels).

## Key terms
giant tour, route-first cluster-second, Split, memetic algorithm, local search as mutation (education), inter-route moves (relocate, swap, 2-opt*), steady-state GA, cost-spacing diversity.
