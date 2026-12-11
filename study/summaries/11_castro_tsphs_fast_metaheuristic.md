---
id: "11"
title: "A fast metaheuristic for the travelling salesperson problem with hotel selection"
short: "Fast TSPHS metaheuristic"
authors: "Marco Castro, Kenneth Sörensen, Pieter Vansteenwegen, Peter Goos"
year: 2015
venue: "4OR 13"
day: 4
kind: core
read_min: 30
pdf: "papers/11_Castro_2015.pdf"
free: yes
figures: ["figures/11_trips_tour.svg", "figures/11_moves.svg"]
---

> [!WHY]
> - Learn the cleanest published model of "multi-day tour with a hotel each night".
> - See how Split (→ 02) is extended so it also picks hotels.
> - Learn two hotel-specific moves, **ChangeHotels** and **JoinTrips**.
> - After this you can sketch a hotel-aware decoder and a local search around it.

> [!KNOW]
> Giant tour, Split and the auxiliary graph are from → 02. Penalising a violated limit is from → 03. ILS is from → 09. VND you used in Level 1 (first-improvement); here it is best-improvement. Hotel stops as a family: → 10.

## The problem in plain words
A salesperson must visit every customer once, starting and ending at a home hotel. Each day (a **trip**) she may travel at most **L** time units, including service time. Each trip starts and ends at a hotel, and each trip starts where the last one ended. A full plan is a **tour**: a chain of connected trips.

The **TSP with hotel selection (TSPHS)** asks: which hotel each night, and which customers each day? Goal, in strict order: fewest trips, then shortest total length.

Tiny example: 6 customers, 3 hotels, L = 10. A pure TSP tour is 24 long. It must be cut into at least 3 trips. Where you cut, and which hotel is nearby, changes the length.

![A tour made of three trips](../figures/11_trips_tour.svg)
*Each trip lies between two hotels. Trip 2 starts at the hotel where trip 1 ended.*

## The big idea
Solve it like Prins (→ 02): make a customer order first, then cut it into trips. ==The cut points are chosen by Split on a graph whose nodes are (position, hotel) pairs, so the cut and the hotel are picked together, optimally.== Then improve with local search that also knows about hotels.

## How it works, step by step
1. **Order first.** Build a normal TSP tour with Lin-Kernighan (a strong TSP heuristic), ignoring L. It is almost always too long for one day.
2. **Hotel-aware Split.** Build the auxiliary graph. A node means "stay at hotel h before customer number i". An arc means "one feasible trip from hotel p, over customers i to j, to hotel q". Two numbers ride along each path: trips used and length. A shortest-path run (Dijkstra) gives the fewest trips, then the shortest length, with hotels chosen.
3. **Local search (VND).** Four neighbourhoods, tried in this order, each searched fully and the best move taken:
   - Relocate and Exchange customers between two trips (inter-trip moves, → 02).
   - **ChangeHotels**: for each night hotel, test the other hotels, keep the best.
   - **JoinTrips**: try to drop a hotel to cut the number of trips.
   After every gain, 2-opt and Or-opt tidy each trip.
4. **Soft limit.** During search a trip may exceed L. Excess is charged by a big penalty (→ 03), so the search can pass through infeasible states and come back.
5. **Perturb (ILS, → 09).** Two kicks: randomly relocate 30% of customers; randomly change 10% of the night hotels. Repeat 20 times. These values came from a statistical design (ANOVA), not guesses.

![ChangeHotels and JoinTrips](../figures/11_moves.svg)
*Left: ChangeHotels swaps one night hotel. Right: JoinTrips merges trips 1 and 3 by reversing trip 3, so 4 trips become 3.*

> [!WARN]
> This paper assumes a **symmetric** graph: A to B costs the same as B to A. JoinTrips **reverses** a trip, and also changes the direction of other trips to rebuild a valid chain. That is harmless only when reversing keeps length and feasibility. With asymmetric times (your case) or opening hours, a reversed trip can be longer or can miss a time window. You would have to re-evaluate each reversed trip, or drop that move. The same holds for 2-opt inside a trip (→ 02 on 2-opt).

## What is new here
- **Set-partitioning model over whole trips.** It suits column generation, an exact method family.
- **Hotel-aware Split.** Extends Prins' Split with hotel nodes. It solves trip cuts and hotel choice jointly for a fixed order.
- **Hotel moves in the VND.** Normal VRP moves never touch the hotel between two days.
- **Simple and fast on purpose.** A memetic algorithm (population search) gave the best results before, but was too slow for near-real-time use.

> [!RESULT]
> On 16 benchmark instances (48 to 288 customers), average gap 0.33% from the earlier memetic algorithm, in 0.5 s instead of 108 s. It matched the best known on 3 of 16; worst gap 1.15%. It found all optima on small instances (10 and 15 customers). The older local search had a 2.64% gap.

> [!PROJECT]
> For your Level 2:
> - **Reuse:** the (position, hotel) Split graph. It is your day-cut-plus-hotel decoder skeleton.
> - **Change:** the arc weight must now come from a day simulation with opening hours and the calendar, not a plain length (→ 07, 08). The state needs a day count or clock, so the graph grows.
> - **Does not transfer:** the symmetric graph, Dijkstra on only (trips, length), and JoinTrips as written.
> - Their hotel goal (fewest trips) differs from yours: three objectives with money, and "sleep in the car" as an extra cheap choice.
> - Their time limit L is the same for all days. Yours depends on the number of drivers.
> - Soft-limit penalty plus ILS: easy to copy.

> [!LINKS]
> Builds on → 02 (Split), 03 (penalties), 09 (ILS). Leads to → 12 (hotels with scores), 12c (exact DP over hotels, hybrid ILS), 13 (labeling decoder).

## Key terms
TSPHS, trip, tour, day length limit (L), hotel-aware Split, ChangeHotels, JoinTrips, VND (best-improvement, hotel context)
