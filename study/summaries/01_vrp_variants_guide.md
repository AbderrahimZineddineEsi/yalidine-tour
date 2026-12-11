---
id: "01"
title: "A concise guide to existing and emerging vehicle routing problem variants"
short: "VRP variants map"
authors: "Thibaut Vidal, Gilbert Laporte, Piotr Matl"
year: 2020
venue: "European Journal of Operational Research (arXiv 1906.06750)"
day: 1
kind: map
read_min: 12
pdf: "papers/01_Vidal_2020.pdf"
free: yes
figures: ["figures/01_attribute_map.svg"]
---

> [!WHY]
> After this you can:
> - Say what a VRP is, and name its basic variants (CVRP, VRPTW).
> - Describe your Level 2 problem as a list of VRP "attributes".
> - Know which attributes the survey covers, and which later paper handles each one.

> [!KNOW]
> You know the TSP (one tour, one vehicle) and multi-objective search from Level 1 (NSGA-II, Pareto front). A VRP is a TSP with extra structure. No other background needed.

## The problem in plain words
A **VRP** (vehicle routing problem) asks: given a **depot** (the base where vehicles start and end) and a set of customers, build **routes** (one round trip from the depot per vehicle) so that every customer is visited once and the total cost is low.

Tiny example: depot D, 5 customers, 2 trucks. One solution is D-1-2-D and D-3-4-5-D. Two routes, five visits.

The classic base version is the **CVRP** (capacitated VRP): each customer wants some goods, each truck has a **capacity**, and a route cannot carry more than that. With one truck of infinite capacity, the CVRP becomes the TSP.

The paper's main message: real life adds many extra rules. Each rule is an **attribute** (a constraint, a decision or an objective added to the base problem). A problem with many attributes is called a **rich VRP**. The number of possible combinations grows fast, so there are hundreds of named variants. You do not need to learn them all. You need the map.

## The big idea
The authors do not list variants one by one. They group attributes by *why* you add them. ==A VRP model grows in three directions: better objectives, links to other decisions, and finer real-world details.==

![The three families of VRP attributes, with the ones your problem needs in orange](../figures/01_attribute_map.svg)
*The survey's three families. Your Level 2 problem touches all three.*

## How to read the map
1. **Objectives** (what you measure). Cost or distance is the default. Others: service quality, fairness between drivers, consistency, reliability, emissions. You can combine them with a weighted sum, a priority order (hierarchy) or a true multi-objective search. The survey stays short here. Multi-objective methods come later (→ 20, 21, 23).
2. **Integrated decisions** (routing inside a bigger plan). Routing is used to evaluate choices about depots, fleet size, or planning over several periods. A **multi-period** problem plans many days at once, so a decision on day 1 changes what is possible on day 2. Yours is multi-day.
3. **Refined details** (precise and usable plans). The three that matter most for you:
   - **Time windows.** A customer can only be served between two times. In the **VRPTW** (VRP with time windows) a **hard** window cannot be broken. A **soft** window can be broken, and you pay a penalty. **Service time** is how long the visit itself takes.
   - **Hours-of-service rules.** Laws limit driving hours and force breaks and rests, especially on multi-day trips (→ 14, 15).
   - **Intermediate stops.** The vehicle may stop on the way for a non-customer reason: recharging, resting. Your hotel nights are this (→ 10).
4. **Other refinements, quickly.** Time-dependent travel times (traffic), several vehicle types, loading and packing, worker skills. Not your problem now.

## What is new here
- A **structure** instead of a catalogue: three families, so a new variant can be placed in seconds.
- Honest "what is missing" notes: the authors point out where algorithms are weak. Examples: time-dependent travel and parking rules are poorly handled in practice, and drivers' break decisions are sometimes better simulated than optimized.
- A reminder that the attribute space grows exponentially, so ==solvers must be flexible across attributes, not tuned for one variant==. This is why Vidal later built generic solvers (→ 04, 09).

## Vocabulary you need for the next papers
- **Benchmark instance**: a standard test problem that everybody solves, so results can be compared.
- **BKS** (best known solution): the best solution ever found on an instance, often not proven optimal.
- **Gap %**: how far your cost is above the BKS, as a percentage. A 0.5% gap means you are half a percent worse.

> [!RESULT]
> This is a survey: no experiments, no score. It covers sixty years of work in a few dozen pages. Its value is the map and the list of open challenges.

> [!PROJECT]
> For your Level 2:
> - Name your problem in this vocabulary: asymmetric, multi-period, multiple time windows (opening hours, closures), hours-of-service rules, intermediate stops (hotels), multi-objective.
> - The survey treats these as separate attributes. Combining all of them in one solver is rare. That gap is your design space.
> - There is **no capacity** in your problem (no goods). Capacity is the main constraint in most VRP papers. Later papers use a *different* constraint (time, day length) in its place. Keep this in mind when you read them.
> - You have one vehicle, so many "route" ideas will map to "one day" instead.
> - Do not spend time on the rest of the survey (loading, drones, districting).

> [!LINKS]
> Builds on: nothing. Leads to: 02 (the first GA for the VRP), 07-08 (time windows), 10 (intermediate stops), 14 (driver rules).

## Key terms
VRP, depot, route, CVRP, VRPTW, attribute, rich VRP, hard time window, soft time window, service time, multi-period, intermediate stop, benchmark instance, BKS, gap %.
