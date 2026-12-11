---
id: "05"
title: "A hybrid genetic algorithm with adaptive diversity management for a large class of vehicle routing problems with time windows"
short: "HGSADC: time windows"
authors: "Vidal, Crainic, Gendreau, Prins"
year: 2013
venue: "Computers & Operations Research"
day: 2
kind: method
read_min: 25
pdf: "papers/05_Vidal_2013.pdf"
free: yes
figures: ["figures/05_timeline.svg", "figures/05_subsequences.svg"]
---

> [!WHY]
> After this you can:
> - explain time warp and why it is a good way to penalize late arrival;
> - explain how a move is checked in O(1) with stored route pieces;
> - say what HGSADC adds beyond the 2022 version (04).

> [!KNOW]
> VRPTW, hard vs soft time windows, service time (→ 01). Penalized infeasible solutions (→ 03). HGS pools and local search (→ 04).

## The problem in plain words
Each customer allows service only between an earliest time and a latest time (a **time window**). Tiny example: customer A opens at 9:00 and closes at 10:00. The truck arrives at 8:30. It waits 30 min. If it arrives at 10:20, it is late.

Time windows make local search hard. After moving one customer, **all later arrival times in the route change**. Checking a move by walking the route costs O(n) (time grows with route length n). Local search tries millions of moves, so this is too slow.

## The big idea
Treat lateness as a **soft** violation, and compute the cost of any move from **pre-stored data on route pieces**. ==Gluing two stored pieces takes constant time, so a move costs O(1), whatever the route length.==

## How it works, step by step
1. **Allow late arrival, with a price: time warp.** If the vehicle arrives after the window closes, pretend it "travels back in time" to the closing time. The size of the jump is the time warp. The route is feasible only if total time warp is 0. (Idea from Nagata 2007, used in Nagata et al. 2010. Vidal adopted it.)
2. **Penalize.** Cost = distance + (weight x time warp) + other penalties. Waiting is free. The weight adapts to keep about a fixed share of feasible children (→ 04).
3. **Store data on pieces.** For a piece of a route (a subsequence) keep: duration, time warp, earliest and latest possible start, distance, load. For one customer these are trivial.
4. **Concatenate.** Data of piece A + piece B gives data of "A then B" with a few additions and max/min. Any classic move (relocate, swap, 2-opt*, ...) rebuilds routes from a **few pieces** glued together.
5. **Evaluate in O(1).** Before the local search, compute prefix and suffix data (and short pieces). Each move is then a handful of gluing steps.

![Waiting and time warp](../figures/05_timeline.svg)
*Early arrival means waiting (free). Late arrival means time warp (penalized).*

![Subsequence data](../figures/05_subsequences.svg)
*A move is priced by gluing stored pieces. Nobody walks the route.*

> [!WARN]
> Time warp is a **relaxation** used inside the search. A solution with time warp > 0 is not valid. It is a stepping stone.

## What is new here
- **Constant-time evaluation for many moves** under time windows (and route duration limits). Older work only had it for a few moves (Nagata did 2-opt*, swap-like moves).
- **Temporal penalties** inside the same adaptive-penalty framework as capacity (→ 04). One mechanism for all soft rules.
- **ADC (adaptive diversity control)** is the early form of 04's biased fitness: rank by cost plus a diversity contribution. 04 is the simplified, cleaned version.
- **Beyond 04:** it also covers multi-depot, periodic (choose visit days) and site-dependent variants, and uses decomposition for big instances. We skip these here, except the pattern idea: choosing days for visits looks like your multi-day calendar.

> [!RESULT]
> On the standard VRPTW sets (Solomon, Gehring-Homberger) and several variants, it matched or beat the best methods of that time and found new best known solutions (→ 01 BKS).

> [!PROJECT]
> For your Level 2:
> - **Closest match to your hours and calendar.** Opening hours are time windows. Time warp is a clean soft penalty for arriving at a closed agency.
> - **Your windows are multiple** (several per day, closed Fridays). The simple one-window gluing rules here do not cover that. Later papers do (07, 08).
> - **Waiting is free here.** For you waiting costs time, an objective. Check what you penalize.
> - **Asymmetric times are fine:** the formulas use the travel time from the exact previous stop.
> - **Single vehicle:** O(1) evaluation still helps a lot, because the route is long (201 stops) and pieces are the point.

> [!LINKS]
> Builds on → 04 (HGS, penalties), 03 (penalties in Split). Leads to → 06 (modern HGS for time windows), 07 (timing problems).

## Key terms
time warp, O(1) move evaluation, subsequence concatenation, penalized time-window violation
