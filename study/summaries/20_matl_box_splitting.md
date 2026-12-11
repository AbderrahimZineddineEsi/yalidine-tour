---
id: "20"
title: "Leveraging single-objective heuristics to solve bi-objective problems: heuristic box splitting and its application to vehicle routing"
short: "ε-constraint & box splitting"
authors: "Piotr Matl, Richard F. Hartl, Thibaut Vidal"
year: 2019
venue: "Networks 73(4) (arXiv 1705.10174, first titled 'Heuristic Rectangle Splitting')"
day: 7
kind: core
read_min: 30
pdf: "papers/20_Matl_2019.pdf"
free: yes
figures: ["figures/20_ws_vs_eps.svg", "figures/20_box_splitting.svg"]
---

> [!WHY]
> After this you can:
> - explain why a weighted sum cannot find every good trade-off;
> - explain the ε-constraint idea: turn "two objectives" into "one objective + a limit";
> - see how a strong single-objective solver (like HGS) becomes a multi-objective solver almost for free;
> - judge this route against NSGA-II for your 3 objectives.

> [!KNOW]
> You know NSGA-II, Pareto fronts and dominance (→ 03 dominance, Level 1) and HGS with penalties (→ 04). If penalties feel fuzzy, revise 04 first.

## The problem in plain words
You have two objectives to minimize, say cost and time. No single solution is best at both. You want a **set** of trade-offs (the Pareto front).

Tiny example: five solutions as (cost, time): A(1,9), D(3,6.8), C(5,3), E(9,1), and a bad one (6,6). The bad one is dominated. The other four are the Pareto front. Question: how do you find them with a solver that only knows **one** objective?

## The big idea
Keep your best single-objective solver. Do not change its search. Call it many times, each time on a slightly different single-objective problem. ==Move the second objective into a limit ("time must be at most c") and minimize the first one.== This is the **ε-constraint method** (ε = the limit).

## First, two old tools
**Weighted sum**: minimize w1·cost + w2·time. Simple, but it only finds **supported** Pareto solutions. A supported solution lies on the convex hull (the "stretched rubber band") of the front. An **unsupported** solution is non-dominated but sits in a dent, above the band. No weights ever select it.

**ε-constraint**: minimize cost, subject to time ≤ c. Change c and you can reach supported **and** unsupported points.

![Weighted sum finds only hull points; ε-constraint also finds the dent point D](../figures/20_ws_vs_eps.svg)
*A weighted sum slides a line over the front and stops on A, C or E. A limit on time can stop on D.*

> [!WARN]
> A weighted sum can silently miss good trade-offs: every unsupported point. (→ 21 uses weighted sums only as a starting phase.)

## How it works, step by step
The classic ε-constraint steps c down by a fixed amount. With heuristics this has three problems: you must pick a step size, it is slow to show anything useful ("poor anytime behavior"), and a heuristic can miss, leaving holes. The paper fixes this with **heuristic box splitting**.

1. Solve min cost with no limit. This gives the extreme point with best cost.
2. Make a **box** (rectangle) in objective space: from that point to a lower bound on time. All unknown Pareto points are inside.
3. Take the **largest** box. Set the limit c halfway through its time range.
4. Solve min cost subject to time ≤ c. If infeasible or dominated, the half is empty: shrink the box.
5. Otherwise the new point X is added to the archive (the list of non-dominated solutions). The area X dominates is removed, and the box splits into smaller boxes.
6. Repeat from step 3 until time runs out.

![Box splitting: cut the largest box with a limit, solve, split](../figures/20_box_splitting.svg)
*Each solve removes a region of objective space. Effort goes where the front is least known.*

## What is new here
- **Only one solver, for one objective.** Classic box algorithms need two (one per extreme point). Here the second extreme is approached step by step with the same solver. Why it helps: state-of-the-art solvers are tuned to their one objective and rarely work well after swapping it.
- **Heuristic-safe updates.** A heuristic may find a point that later turns out to be dominated, so boxes are updated so no region is lost for good.
- **No ε step size.** Halving the biggest box adapts to the front shape, and good points appear early (good anytime behavior).
- **Warm starts.** The solver (HGS) keeps its population and adapted penalties for each box and restarts from a neighbouring one. Why: neighbouring trade-offs have similar solutions.
- **The limit goes in as a penalty.** HGS already allows infeasible solutions with an adaptive penalty (→ 04). The ε-limit is just one more penalized "constraint". Almost no new code.

> [!RESULT]
> Tested on the VRP with route balancing (second objective: balance between routes), with HGS inside. It beat the best earlier multi-objective metaheuristics on hypervolume and similar indicators (→ 23), with less computing time. On 20 small instances it averaged over 97% of the reference hypervolume.

> [!PROJECT]
> For your Level 2:
> - Strong fit. If your engine is HGS or ILS with a decoder, you can wrap it: objective = elapsed time, limits on km and money. No second algorithm to build.
> - The paper is **bi-objective**. For 3 objectives the box becomes 3D and the splitting is harder (the paper points to Laumanns et al. 2006 for the generalization; it is not worked out here). Check first whether your objectives are correlated (→ 22): maybe you have effectively two.
> - A limit like "km ≤ c" can be handled as a penalty, like the capacity penalty. Your decoder must report km and money cheaply per solution.
> - Cost: many independent solver runs. For 201 agencies each run is long, so warm starts matter.
> - Not decided: ε-constraint vs population methods (NSGA-II) vs PLS (→ 21). Compare them with indicators (→ 23).

> [!LINKS]
> Builds on → 04 HGS penalties, 03 dominance. Leads to → 21 (weighted sums + local search), 23 (how to measure the result).

## Key terms
weighted sum, ε-constraint method, supported solution, unsupported solution, multi-objective via single-objective solver, box splitting (heuristic rectangle splitting), archive
