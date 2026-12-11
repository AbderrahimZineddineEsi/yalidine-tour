---
id: "23"
title: "A tutorial on multiobjective optimization: fundamentals and evolutionary methods"
short: "MO tutorial: indicators & comparison"
authors: "Michael T. M. Emmerich, André H. Deutz"
year: 2018
venue: "Natural Computing 17:585–609"
day: 7
kind: method
read_min: 20
pdf: "papers/23_Emmerich_2018.pdf"
free: yes
figures: ["figures/23_hv_igd.svg"]
---

> [!WHY]
> After this you can:
> - say which indicator to use to compare two fronts, and what it needs (a reference point, normalization);
> - design a fair experiment: many runs, medians, a statistical test;
> - say in one line what MOEA/D and NSGA-III are, and whether you need them with 3 objectives.

> [!KNOW]
> NSGA-II, non-dominated sorting, crowding distance and the Pareto front (Level 1). Correlated objectives (→ 22). Algorithms to compare: (→ 20), (→ 21).

Read only section 6 (algorithms) and section 7 (performance assessment) of the tutorial. The rest is theory.

## The problem in plain words
Two algorithms return two sets of points. Which set is better? With one objective you compare two numbers. Here you compare two **clouds**. You need one number per cloud (an **indicator**), and a fair protocol.

Example: A = {(1,8),(4,4),(8,1)}, B = {(2,9),(5,5),(9,2)}. B is clearly worse (each B point is dominated by an A point). Harder case: A is dense in the middle, B has the two extremes. You need an indicator for that.

## Key tools
**Hypervolume (HV).** The area (volume in 3D) dominated by your front, cut off by a **reference point**: a bad point worse than all your solutions. Bigger is better. It rewards both closeness and spread. Weak point: the result depends on the reference point you choose.

**Normalization.** Cost in euros and time in hours have different scales, so HV would be dominated by one objective. Rescale each objective, usually to 0–1 using the ideal and worst values (taken over all runs of all algorithms). Choose the reference point after this, for example (1.1, 1.1, 1.1).

**IGD / IGD+.** You need a **reference front** (the true front, or the union of all fronts found by all algorithms). For each reference point, take the distance to the nearest point of your front; average them. Smaller is better. **IGD+** counts a distance only where your point is worse, so a solution that dominates the reference point is not penalized. Weak point: the answer depends on the reference front. (The tutorial itself mostly discusses HV, the epsilon indicator and the Hausdorff distance; IGD is the standard variant you will meet in papers.)

![Hypervolume (area) and IGD (average distance to a reference front)](../figures/23_hv_igd.svg)
*Left: hypervolume. Right: IGD distances.*

> [!WARN]
> The tutorial notes that no single indicator tells the whole story. HV and IGD can disagree. Report at least two, and plot the fronts.

**Attainment surface.** Run the algorithm many times. For each region of the objective space, count the fraction of runs whose front reaches it. The "median attainment curve" is the line reached by half the runs. It shows the typical front and the variation between runs in one picture.

## How to compare algorithms
1. Same time budget (or same number of evaluations) for every algorithm.
2. At least 20–30 independent runs with different seeds; indicators are random numbers.
3. Normalize, compute HV (and IGD+) for each run.
4. Compare the **distributions** (medians, boxplots), not one run.
5. Apply a **Wilcoxon-type test** (rank-sum for independent runs): it asks "is it likely that this difference is just luck?" It does not assume a bell curve. Report the p-value, not just "better".
(Steps 3–5 are common practice; the tutorial covers indicators and attainment curves, not the tests.)

## Algorithms in one line each
- **MOEA/D**: splits the problem into many weighted single-objective sub-problems (→ 20 weighted sum/Chebychev) and lets neighbouring sub-problems share solutions.
- **NSGA-III**: NSGA-II with a set of spread-out reference directions to keep diversity when there are many objectives.

> [!KEY]
> With **3 objectives**, NSGA-II is usually fine, and the tutorial reserves "many-objective" for 4 or more. Crowding distance gets weaker as the number of objectives grows, so NSGA-III or MOEA/D start to help around 4+. Hypervolume is still computable for 3 (fast algorithms exist).

> [!PROJECT]
> For your Level 2:
> - Normalize km, hours and money before any comparison; fix a common reference point.
> - Use HV plus IGD+ (with the union of all fronts as the reference). Run 20+ seeds, apply Wilcoxon.
> - Test fairness: NSGA-II vs ε-constraint (→ 20) vs 2PPLS (→ 21) with the same time.
> - If two of your three objectives are strongly correlated (→ 22), HV hides it. Check this before choosing 3D methods.
> - Not covered: how a human picks one solution from the front (decision making).

> [!LINKS]
> Builds on → 03 dominance, Level 1 NSGA-II. Leads to → 24 (architecture options).

## Key terms
hypervolume, reference point, normalization, IGD, IGD+, attainment surface, Wilcoxon test, MOEA/D, NSGA-III, many-objective optimization, approximation set
