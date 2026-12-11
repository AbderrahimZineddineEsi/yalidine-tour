---
id: "12"
title: "A memetic algorithm for the orienteering problem with hotel selection"
short: "Memetic OPHS"
authors: "Aliakbar Divsalar, Pieter Vansteenwegen, Kenneth Sörensen, Dirk Cattrysse"
year: 2014
venue: "European Journal of Operational Research 237"
day: 4
kind: method
read_min: 20
pdf: "papers/12_Divsalar_2014.pdf"
free: yes
figures: ["figures/12_hotel_crossover.svg"]
---

> [!WHY]
> - Meet the **orienteering problem** (choose which customers to visit) and its hotel version.
> - See a different way to split work: the genetic part handles **hotels only**, local search handles customers.
> - Learn why the number of possible hotel sequences decides how hard an instance is.

> [!KNOW]
> TSPHS, trips and tours: → 11. Memetic algorithm and local search as "education": → 02. VND: → 11.

## The problem in plain words
In the **orienteering problem (OP)** you cannot visit everybody. Each place has a score. You have a time budget. You pick places and an order to maximise total score.

The **OPHS** adds hotels. A fixed number D of days (trips). Each trip has its own time budget and starts and ends at a hotel. Hotel 0 starts the tour and hotel 1 ends it. You collect score, visiting each place at most once.

Tiny example: 2 days, 3 hotels (H0, H1, X), 10 places. The only open choice for the middle night is which hotel. Choose X or H0 or H1, then fill each day with the best-score places that fit its budget.

## The big idea
Decompose by level. ==First pick the sequence of hotels (a short list). Then fill each trip with customers using local search.== A good hotel sequence means each day starts and ends in a useful place, and the rest is a small orienteering problem per day.

## How it works, step by step
1. **Pair scores.** For every pair of hotels and every trip, quickly solve a small OP with a greedy heuristic. This gives a "potential score" for travelling hotel a to hotel b on day d.
2. **Initial population.** Build random feasible hotel sequences, choosing the next hotel with probability proportional to those scores. Then local search fills the trips.
3. **Crossover on hotels only.** Pick a pivot trip. Take parent 1's hotels up to the pivot's start, and parent 2's from the pivot's end. Check the pivot trip still fits its budget.
4. **Two variants.** Crossover I re-chooses hotels and refills trips with stored solutions. Crossover II keeps the customers of parent 1 for the pivot trip and removes the worst score-per-time ones if too long.
5. **Mutation.** Change one hotel between two trips, using the pair scores. A tabu list stops the same hotel being reused for a while.
6. **Local search (VND, → 11).** Six moves: Insert, Move-Best, Two-Opt, Swap-Best, Extract-Insert, Extract2-Insert. These add and remove customers as well as reorder them.
7. **Population management.** Keep the best solutions. Fill the rest by taking those with a different hotel sequence, to protect diversity. This is simpler than a distance measure (→ 04).

![One-point crossover on hotel sequences](../figures/12_hotel_crossover.svg)
*Parents are only hotel sequences. The child is checked for feasibility, then filled by local search.*

## What is new here
- Hotel sequences as the "chromosome". The earlier method (a skewed variable neighbourhood search, SVNS) listed all feasible sequences first. That fails when there are hundreds of billions of them. Here genetic operators search that space.
- 176 new, bigger benchmark instances made from known optimal orienteering solutions.
- A finding: the **total number of feasible hotel sequences** predicts difficulty better than the number of customers.

> [!RESULT]
> On 400 instances (224 old, 176 new) with known optima. Over 3 runs, the memetic algorithm found 174 optima in its best run, but only **125 on average per run**, which equals SVNS. Average gap 1.82% (mean run) and 1.24% (best of 3), versus 3.98% for SVNS. SVNS found **no feasible solution within 360 s** on some large instances.

> [!PROJECT]
> For your Level 2:
> - **Not your problem:** you must visit all 201 agencies. Scores and selection do not apply. A later extension, **OPHS-TW** (time windows), is only named in their future work.
> - **Idea to keep:** hotel sequence as a separate, small search level. With ≤3 hotels per night, your choices are tiny compared with their instances, so a DP (→ 12c) beats a genetic search over hotels.
> - Their travel times are symmetric (→ 11 warning).
> - Pair scores precomputed per trip also work for you, per day and per hotel pair.

> [!LINKS]
> Builds on → 11 (TSPHS, VND), 02 (memetic). Leads to → 12c (exact DP over hotels), 23c (bi-objective OPHS).

## Key terms
orienteering problem (OP), OPHS, hotel-first decomposition, OPHS-TW (name only), hotel sequence
