---
id: "15"
title: "Scheduling truck drivers with interdependent routes under European Union regulations"
short: "EU driver scheduling (labels)"
authors: "Carlo S. Sartori, Pieter Smet, Greet Vanden Berghe"
year: 2022
venue: "European Journal of Operational Research"
day: 5
kind: method
read_min: 15
pdf: "papers/15_Sartori_2022.pdf"
free: yes
figures: ["figures/15_branch.svg"]
---

> [!WHY]
> - You see how EU break rules turn into a small labeling algorithm.
> - You learn why one schedule per node is not enough: you must keep several.
> - You see which extra bookkeeping (slack) is needed when timing must stay flexible.

> [!KNOW]
> Hours of service and the schedule checker (→ 14), labels and dominance (→ 13), timing and waiting (→ 07).

## The problem in plain words
Several trucks must meet at transfer points (for example a cross-dock, where goods move between vehicles). The paper calls this the truck driver scheduling problem with **interdependent routes**. One truck must arrive before the other leaves. Each driver must also follow EU rules: a 45 min break after 4.5 h of driving, no more than 6 h of work without a break, 9 h of daily driving, and a maximum route duration. Breaks may be taken only at customer nodes (a driver cannot always find a parking spot).

Tiny example (ours, not from the paper): route A (2 h drive), B (2 h), C (2.5 h). The driver has driven 4 h at B and 6.5 h at C, so a break is needed at A or B. "As late as possible" picks B. But if A opens late, the driver waits at A anyway, and a break there costs nothing. A break at B delays C and may miss C's window. You cannot tell without trying both.

## The big idea
At every node, create **two labels**: one with a break after the visit, and one without. Keep both, prune with dominance. ==A single "break as late as possible" rule is not enough==, because a later break can push a window or a partner route out of reach. This is why a set of labels, not one schedule, must travel along the route.

## How it works, step by step
1. Order all nodes of all routes in one list that respects the "arrive before" dependencies.
2. Start with one label: all drivers at their origins.
3. For each next node, make two children: **direct** and **break after the previous node**.
4. Check feasibility: time window, driving limit since last break, work limit.
5. Check that the maximum route duration can still be met. Routes may be started later (**postponed**) to remove idle time. So each label keeps a **slack** value: how far a route's start can still move.
6. Remove dominated labels. Label A beats B if it is earlier, has driven and worked less since the last break, and has at least as much slack.
7. When labels reach all route ends, a feasible schedule exists. Otherwise the instance is infeasible.

![Two labels per step](../figures/15_branch.svg)
*Each node can branch into "break" or "no break". Most branches die by dominance or infeasibility.*

## What is new here
- **Interdependence** between routes is handled inside the labels, which no earlier driver-scheduling algorithm did.
- **Slack values** keep the possibility of delaying a route start without losing feasible solutions.
- The algorithm is **exact** (finds a feasible schedule or proves none exists) and beat a MIP formulation in speed on their tests.

> [!RESULT]
> It schedules large numbers of interdependent routes quickly and faster than their mixed-integer model. ==The proof that greedy fails is measured, not just argued:== a naive one-label method ("breaks as late as possible", after Goel) misses many feasible schedules even on **single routes**, and misses more as routes depend on each other. The multi-label method finds them all. It is a feasibility tool, not a full routing solver. The paper suggests thinning labels to a small subset (as in → 14) for use inside heuristics.

> [!PROJECT]
> For your Level 2:
> - **Lesson:** keep several labels per node. Branch on "stop here / drive on", then prune. A greedy rule can miss a feasible plan.
> - **Breaks only at agencies:** same as your meal breaks (assume the break happens at a stop, not on the road).
> - **Not needed:** interdependent routes. You have one vehicle.
> - **Useful:** slack and postponement. Your tour start time is free, and shifting it may fix a closed agency (→ 07 duration minimization).
> - **Caveat:** the exact algorithm may be heavy inside a search loop. Plan for a capped label set.

> [!LINKS]
> Builds on → 14, 13, 07. Leads to → 16 (adds a second driver).

## Key terms
EU driving rules (brief), why greedy "break as late as possible" fails
