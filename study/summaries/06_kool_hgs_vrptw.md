---
id: "06"
title: "Hybrid Genetic Search for the VRPTW: a high-performance implementation"
short: "HGS-VRPTW (DIMACS)"
authors: "Kool, Olde Juninck, Roos, Cornelissen, Agterberg, van Hoorn, Visser"
year: 2022
venue: "DIMACS Implementation Challenge (short solver description)"
day: 2
kind: core
read_min: 20
pdf: "papers/06_Kool_2022.pdf"
free: yes
figures: ["figures/06_srex.svg"]
---

> [!WHY]
> After this you can:
> - say how HGS was adapted to time windows in practice;
> - explain SREX and why it suits time windows better than OX + Split;
> - name the small engineering tricks that made it a winner;
> - judge which of these ideas fit a one-vehicle, multi-day tour.

> [!KNOW]
> HGS loop, pools, SWAP*, granular search (→ 04). Time warp and fast move evaluation (→ 05). OX and Split (→ 02, 03).

## The problem in plain words
VRPTW (→ 01): trucks with capacity, and each customer has a time window. Minimize distance (here only distance, not number of vehicles). Example: 4 customers, each only open for a short time. A route that looks short can arrive too late at one of them.

The **DIMACS challenge** is a public competition. Teams submit solvers. All are run on the same standard instances (Solomon and Gehring-Homberger: 100 to 1000 customers). Ranking uses solution quality and how fast good solutions appear. This team (ORTEC) ranked 1st in Phase 1 of the VRPTW track.

## The big idea
Do not invent a new algorithm. Take HGS-CVRP (04), add time warp (05), then **tune and engineer** it. ==A well-built HGS beats fancier ideas.== Plus one new crossover: SREX.

## How it works, step by step
1. **Start pool.** 100 solutions. Besides random ones, 5% each from three simple builders: *nearest* (start routes from customers near the depot), *farthest*, and *sweep* (by angle around the depot). They give feasible solutions early.
2. **Time windows.** Time warp penalty (→ 05), weight starts at 1, adapted every 100 iterations: +20% if fewer than 15% feasible, -15% if more than 25%.
3. **Penalty booster.** If no feasible solution exists yet, double the penalty. Starting with a big penalty is worse: the search converges too fast to a poor area.
4. **Two crossovers per child.** Make one child with OX + Split, one with SREX. Keep the better by penalized cost.
5. **Local search.** relocate, swap, 2-opt, 2-opt*, with a granular neighborhood (→ 04). "Near" counts both space and time (an agency open at a very different hour is not near).
6. **Intensify** with probability theta: SWAP*-like moves between routes with overlapping sectors.
7. **Grow with time.** Population mu and neighborhood Gamma grow in steps (+5 every 10,000 iterations). Restart after 10,000 iterations without improvement.

![SREX crossover](../figures/06_srex.svg)
*SREX copies whole routes. OX would cut a giant tour and re-run Split.*

## What is new here
- **SREX (Selective Route Exchange).** Pick a few routes from parent A, replace them with similar routes from parent B. Duplicates are removed (two variants: from A's or B's side). Missing customers are inserted at the cheapest detour. Why it helps: Split ignores time windows, so OX + Split can destroy a good timing structure. SREX keeps routes whole.
- **Intensified SWAP\*.** Besides the distance-based version, a version that predicts time-warp change. With time windows the "top 3 insert positions" trick is no longer exact, so it is used as a heuristic.
- **Cached prefix/suffix data** for O(1) insert or remove checks (→ 05), plus a two-level scheme for relocations and swaps.
- **Cheap pre-checks:** if both routes have 0 time warp and a move does not cut distance, skip the costly timing check.
- **Speed tricks:** integer arithmetic (distances x10), flat arrays, no useless duration checks.
- **Instance-aware schedules:** long vs short routes, big vs small windows, change theta, Gamma, and growth.

> [!RESULT]
> Averaged over the challenge sets, the final gap to the reference solutions was about 0.004%, and it found new best known solutions for several large instances. Ranked 1st in phase 1 of the VRPTW track.

> [!PROJECT]
> For your Level 2:
> - **SREX needs several routes.** With one vehicle it only works if each day is a route. Then SREX swaps whole days between two parent tours. Interesting, but not yet a decision.
> - **Split ignoring windows** is exactly your decoder question: a cut that ignores opening hours needs repair by local search, or a smarter decoder.
> - **Penalty booster and adaptive weight** are simple and fit any soft violation (closed agency, fatigue).
> - **Near = space and time**: your granular list should use opening hours and travel direction (asymmetric).
> - **Engineering matters:** integers, flat arrays, caching. Relevant for Numba.
> - **Do not copy parameters.** They are tuned for 100-1000 customers, many routes.

> [!LINKS]
> Builds on → 04 (HGS-CVRP, SWAP*), 05 (time warp, O(1) evaluation). Leads to → 09 (PyVRP, which continues this code line).

## Key terms
SREX, DIMACS challenge, penalty booster (repair booster), TW-aware SWAP*
