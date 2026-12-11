---
id: "10"
title: "Vehicle Routing and Location Routing with Intermediate Stops: A Review"
short: "Intermediate stops review"
authors: "Maximilian Schiffer, Michael Schneider, Grit Walther, Gilbert Laporte"
year: 2019
venue: "Transportation Science 53(2)"
day: 4
kind: map
read_min: 15
pdf: "papers/10_Schiffer_2019.pdf"
free: yes
figures: ["figures/10_landscape.svg"]
---

> [!WHY]
> - Get a map of the "optional stop" family of problems, so hotels do not feel like a one-off.
> - Learn the shared vocabulary: intermediate stop, intra-route facility, and a four-letter code for variants.
> - See the usual ways solvers decide *where* to stop.
> - After this you can say which sub-family your project belongs to and which papers to trust.

> [!KNOW]
> Intermediate stops were only named in → 01. Route, depot and time windows are from → 01. Timing ideas are in → 07. If "route" feels fuzzy, revise 01 first. The PDF is the free accepted manuscript (University of Bath).

## The problem in plain words
A vehicle must serve customers. But sometimes it must also stop somewhere that is **not** a customer, just to stay able to work. A truck refuels. A van unloads waste. A driver sleeps.

The paper defines an **intermediate stop (IS)**: an optional stop en route, not for service, but needed to keep the vehicle operational. It happens at an **intra-route facility** (a station, dump site, or hotel at the same level as customers). Do not mix this with "intermediate facility" in multi-echelon logistics (hubs and depots). Those are excluded.

Tiny example: customers A, B, C. A truck can drive 100 km per charge. A to B to C is 160 km. It must add a charging station S between B and C. The stop is a choice: which station, and when.

## The big idea
Replenishing goods, refueling and resting look different. They share one structure: **a resource runs down along the route, and a stop restores it**. ==Once you see the resource, you see which stop decisions you must model and which known tricks apply.==

![Three families of intermediate stops](../figures/10_landscape.svg)
*The three application families. Rest and hotel stops are the youngest and closest to our project.*

## How the landscape is organised
1. **Three families.** Replenish or unload goods (oldest, waste collection, heating oil). Refuel or recharge (booming after 2010, electric vehicles). Idle for rest (hours-of-service rules, and multi-day tours with hotels).
2. **A code for each variant (VRPIS vocabulary).** Four choices:
   - Time limits: none, maximum route duration (MRD), or time windows (TW).
   - Replenishment time: depends on the amount (D) or not (I).
   - Full or partial replenishment (F / P).
   - Resource used per node (N, like freight) or per arc (A, like fuel or time).
   Hotel and rest problems are all **arc-based** (the resource is time). Most use MRD or TW, about 42% each.
3. **Two modelling styles in rest problems.** Vehicle routing with driver rules (truck fleets, many vehicles, cost objectives) and TSP or orienteering with hotels (one tourist or salesperson, trips per day).

## Where the stop decision is made
The review shows the same three answers again and again:
- **Stops are search variables.** Hotels are nodes the local search can swap, add or drop. This is the TSPHS style (→ 11).
- **A DP picks stops after the order is fixed.** The review says that adding "dynamic programming components to optimally locate intermediate stops on routes in metaheuristics" is an effective technique. Charging-station insertion is also done by a greedy rule or a small MIP.
- **Exact pricing.** Branch-and-price solves stop choice inside a resource-constrained shortest path, with labeling (→ 13).

## What is new here
- One definition and one code that cut across waste, electric and hotel papers.
- A fair account of methods: genetic algorithms, ALNS and VNS give the best metaheuristic results; matheuristics (column generation plus a heuristic) are strong for rest rules.
- A public instance collection (listed by the authors) and a list of open gaps: uncertainty, travel-time variation and real case studies.

> [!RESULT]
> A literature review, so no score. In its rest-and-break section, 37% of papers are case studies, and none treats uncertain data. All are deterministic.

> [!PROJECT]
> For your Level 2:
> - Your hotel nights are **arc-based, time-resource, TW-constrained** stops. Calendar opening hours put you at the harder end (TW).
> - The review lists hotel work only up to 2017. It names Baltz et al. (hotels with multiple time windows) as the closest relative. See the cards in 12c.
> - "DP after order" is the stop strategy that fits a giant-tour and Split design (→ 02), because the order stays a plain permutation.
> - Sleeping in the car with a fatigue penalty is a soft stop. The review has no counterpart. Expect to design it yourself.
> - Skip refueling and waste sections. Read only Section 4 and the conclusion.

> [!LINKS]
> Builds on → 01 (variants), 07 (timing). Leads to → 11 (TSPHS), 12 (OPHS), 14 (hours-of-service), 13 (labeling).

## Key terms
intermediate stop (IS), intra-route facility, VRPIS / RPIS, replenishment, hours of service (name only, taught in 14)
