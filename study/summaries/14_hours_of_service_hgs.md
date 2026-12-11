---
id: "14"
title: "Hours of Service Regulations in Road Freight Transport: An Optimization-Based International Assessment"
short: "Hours of service + HGS"
authors: "Asvin Goel, Thibaut Vidal"
year: 2014
venue: "Transportation Science (local PDF is the 2012 CIRRELT working paper)"
day: 5
kind: core
read_min: 30
pdf: "papers/14_GoelVidal_2014.pdf"
free: yes
figures: ["figures/14_timeline.svg", "figures/14_plugin.svg"]
---

> [!WHY]
> - You learn what driving-time rules look like to an algorithm, and what a **schedule checker** must track.
> - You see the cleanest example of "HGS plus a plug-in route evaluator".
> - You learn the engineering tricks that keep millions of slow route evaluations affordable.
> - You get the exact rule on lateness and rest extension, which is easy to misread.

> [!KNOW]
> HGS and its parts (→ 04), time warp and fast move evaluation (→ 05), the timing subproblem (→ 07), multiple time windows (→ 08), Split (→ 02, 03). If "route evaluation" is unclear, revise 07.

## The problem in plain words
Law limits how long a truck driver may drive and work without stopping. These are **hours-of-service (HoS) rules**. Example, EU rules in simple form:

- After 4.5 h of driving, take a 45 min **break**.
- At most 9 h of driving between two daily **rests**.
- A daily rest of 11 h, started within 24 h of the last one.
- Weekly limits too (56 h of driving, 60 h of work).

Breaks and rests also have split versions (a break can be 15 + 30 min; a rest can be 3 h + 9 h), and a rest can be shortened to 9 h or driving extended to 10 h a limited number of times.

Why does an optimizer care? Take a route A, B, C with customer time windows. Without the rules, the driver reaches C at 14:00. With a 45 min break forced before C, he arrives at 14:45, but C closes at 14:30. Rules change which routes are feasible.

The **truck driver scheduling problem (TDSP)**: given a fixed visiting order, decide where to put breaks, rests and waiting so that all rules hold and service is as early (or as little late) as possible. Goel and Vidal embed this check in a VRP search. The resulting problem is the VRP with truck driver scheduling.

## The big idea
Treat the rules as a **separate module**. The search (HGS-ADC, → 04, 05) only asks, "what is the cost of this route?" A **forward labeling** schedule checker answers by building the best HoS-compliant schedule. ==Change the checker and the same solver handles US, Canadian, EU or Australian rules.==

## How it works, step by step
1. HGS runs as usual: Split, local search (education), repair, population management.
2. For every candidate route, the checker is called. It builds partial schedules node by node (the same idea as the labels in → 13).
3. At each node, each kept schedule is extended with driving, work and off-duty periods. For the US rules, a schedule gets two children: with or without an extra rest right before the next service.
4. Time windows are **soft** (penalized lateness). Rule: **no voluntary increase of lateness** at a customer to save lateness later. Waiting and **extending breaks or rests** are allowed when needed (for example to wait for a window to open). Only pushing a customer later on purpose is banned.
5. Dominance prunes schedules. It compares completion time, driving since the last rest, and time since the last rest. For EU rules, the number of kept schedules per node is also **capped at 5**, evenly spaced by completion time. That makes it a heuristic.
6. The checker returns lateness, and the route cost is computed from it.

![A driver day under EU rules, and how a time window can lengthen a rest](../figures/14_timeline.svg)
*Top: reference day. Bottom: a day shaped by a time window. Breaks and rests can be lengthened freely, but not to make a customer later on purpose.*

![Schedule checker inside HGS](../figures/14_plugin.svg)
*Split, local search and repair all call the same route evaluator. A hash table remembers results.*

## What is new here
- **Plug-and-play rules.** One HGS, many regulations. This lets them compare countries fairly.
- **Memories to save evaluations.** A route evaluation is now slow, so they avoid repeats. Partial schedules for shared route prefixes are reused across 2-opt* moves. A move is not re-evaluated if its routes have not changed. A global hash table stores whole route evaluations, and the half least used entries are dropped at 5 million. Speed-up: 2 to 10 times.
- **Pruning the search.** Local search moves only between nearby customers (granular, → 04). The EU schedule tree is thinned (cap of 5).
- **Many time windows per node** are handled inside the checker, as in the earlier Goel and Kok work.

> [!WARN]
> The rule is "no voluntary lateness", not "no idling". Extra waiting or longer rests are legal and often needed.

> [!RESULT]
> On 56 benchmark instances (100 customers, from Solomon's VRPTW set), the method is competitive with the previous best method (column generation plus LNS) under EU rules. Comparing laws, the regulations raise total distance by roughly 2% to 5% against a no-rules baseline. The EU variant without split rests is the strictest. Optional EU rules (split rest, 9 h rest) reduce the damage.

> [!PROJECT]
> For your Level 2:
> - **Same architecture is a candidate:** HGS or ILS outside, a schedule checker as route evaluator. For one vehicle, the "route" is the whole tour, so one evaluation is longer than in VRP. Caching prefixes pays off more.
> - **Your rules:** driving limit per day by crew size, meals, nights at hotels. This is simpler than full EU HoS. The same label ideas (driving since last rest, time since last rest, clock time) apply (→ 13).
> - **Differences:** your rests must happen at a hotel, and your "night" is not just a duration but a place and price. Opening hours and closures are multiple windows over a calendar (→ 08).
> - **Soft vs hard:** they penalize lateness. You may prefer to keep opening hours hard, because arriving at a closed agency is useless.
> - **Heuristic cap:** a thinned label set (5 per node) trades exactness for speed. You can use this idea in the inner loop (as 13 recommends).
> - **Not transferable:** multiple vehicles, fleet size minimization, and the international comparison.

> [!LINKS]
> Builds on → 04, 05, 07, 08, 13. Leads to → 15 (EU schedule checkers in detail), 16 (single vs team).

## Key terms
hours-of-service (HoS), truck driver scheduling problem (TDSP), break and rest scheduling, route-evaluation caching
