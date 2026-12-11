---
id: "22"
title: "Nature of real-world multi-objective vehicle routing with evolutionary algorithms"
short: "Real-world MO-VRPTW objectives"
authors: "Marco Castro-Gutierrez, Dario Landa-Silva, José A. Moreno Pérez"
year: 2011
venue: "IEEE SMC 2011"
day: 6
kind: method
read_min: 5
pdf: ""
free: no
figures: ["figures/22_objective_conflict.svg"]
---

> [!WHY]
> - Understand why a multi-objective run can give a very thin Pareto front.
> - Know which objective pairs usually conflict in VRPTW.
> - Free full text could not be downloaded (host blocked it), so this is a card from the abstract.

> [!WARN]
> **Get this paper:** it is free but blocked for scripts. Download it from [Nottingham eprints](https://eprints.nottingham.ac.uk/32601) and save it as `study/papers/22_CastroGutierrez_2011.pdf`. This card is based on the abstract only.

> [!KNOW]
> NSGA-II and the Pareto front from your Level 1 (distance vs time, r=0.989).

## What it says (from the abstract only)
Most multi-objective VRPTW work uses Solomon-style benchmarks, built for one objective. They assume one unit of travel time equals one unit of distance, so two objectives are the same number and nothing conflicts. The authors build instances from a real distribution company, plus a generator, and run NSGA-II. They report stronger multi-objective behaviour. A later paper describes the set as 45 instances with five objectives: vehicles, distance, makespan, waiting time, delay.

![Correlated vs conflicting objectives](../figures/22_objective_conflict.svg)
*Illustration, not from the paper: correlated objectives give one winner, conflicting ones give a front.*

> [!PROJECT]
> For your Level 2:
> - Your Level 1 result (r=0.989) is the same effect: time and distance are almost one objective.
> - **Money** (hotels, tolls, fuel prices) and **elapsed days** (waiting for opening hours, Friday closures) are better candidates for real conflict. Test their correlation on random tours before building the MO layer.
> - Drop or merge correlated objectives, or use a weighted sum for them (→ 20).
> - Waiting time and delay (the paper's objectives) map to your calendar waiting and fatigue penalty.
> - Which objectives conflict most was not verified from the full text.

> [!LINKS]
> Builds on → 01 (VRPTW). Leads to → 20, 23 (MO methods, indicators).

## Key terms
correlated objectives, objective conflict analysis
