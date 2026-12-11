---
id: "17"
title: "Slack induction by string removals for vehicle routing problems"
short: "SISR (string removal)"
authors: "Jan Christiaens, Greet Vanden Berghe"
year: 2020
venue: "Transportation Science"
day: 6
kind: core
read_min: 30
pdf: "papers/17_Christiaens_2020.pdf"
free: yes
figures: ["figures/17_ruin_recreate.svg", "figures/17_sa_acceptance.svg"]
---

> [!WHY]
> - Learn the second big family of SOTA routing heuristics: **ruin and recreate**. It is a rival to the HGS family (04, 06).
> - See that one tiny loop (break a solution, repair it, accept or reject) can match a large hybrid GA.
> - Learn why *which* customers you remove matters more than how many.
> - After this you can sketch an SISR-style solver for Level 2 and compare it with an HGS-style one.

> [!KNOW]
> You know local search and ILS-style perturbation (→ 09 perturbation, acceptance criterion) and the memetic idea (→ 02). If "accepting a worse solution" feels fuzzy, revise 09 first.

> [!WARN]
> The free Lirias file is the 2016 technical report of the same method (called ASB-RR, for CVRP only). The final journal paper adds more VRP variants and fleet minimization. The core algorithm below is the same.

## The problem in plain words
Take a CVRP (→ 01): a depot, customers with demands, vehicles with a capacity. Build routes at minimum distance. Say 12 customers, 2 routes, each truck holds 100 units.

A local search move (relocate, swap) changes 1 or 2 customers. It gets stuck in a local optimum: every small move makes things worse. We need a bigger jump that still keeps most of the solution.

## The big idea
**Ruin and recreate** (a form of LNS, large neighborhood search): destroy part of the solution, rebuild it greedily, and keep the result if it passes an acceptance test. Repeat millions of times.

==Remove customers that sit next to each other on the road, in a few short strings, from several nearby routes. That frees both space in the trucks and room to move between routes.==

The authors call this **slack**. Without slack, a customer has nowhere else to go.

## How it works, step by step
![Ruin and recreate on two routes](../figures/17_ruin_recreate.svg)
*Two strings are removed around a seed customer, then customers are reinserted one by one. Some end up in the other route.*

1. **Start** with the worst solution: one customer per vehicle. No smart start needed.
2. **Pick a random seed customer.** Take the list of all customers sorted by distance from the seed.
3. **Ruin.** Walk down that list. At the first customer on a route not yet ruined, remove a random **string** (a run of consecutive customers on that route) that contains it. Repeat until k routes are hit.
   - On average about 10 customers are removed; a string has 1 to 10 customers.
   - Half of the time a **split string** is used: a string with a few customers *kept* in the middle. This breaks a route in a different way.
4. **Recreate.** Sort the removed customers (random, by demand, far from depot first, or close first; random and demand are used most). Insert each one at its cheapest position in any route that has room. A new route is opened only if none fits.
5. **Blink.** While scanning insertion positions, skip each one with probability 1%. The best position is sometimes missed, so the second best gets a chance. This adds variety at no cost.
6. **Accept or reject** with **simulated annealing** (below). Go to step 2.

> [!KEY]
> **Simulated annealing (SA) acceptance.** A better solution is always kept. A worse one is kept with chance exp(-worsening / temperature). Read it as: big worsening and low temperature mean a small chance. The temperature starts high (explore) and falls steadily (settle).

![SA acceptance probability at three temperatures](../figures/17_sa_acceptance.svg)
*The same worsening is often accepted when hot and almost never when cold.*

Tiny example: new solution is 5 km worse. At T=5 the chance is about 37%. At T=0.7 it is about 0.1%.

## What is new here
- **Slack induction as a design rule.** Choose what to remove so that recreate can do inter-route moves. Random removal scatters slack. Radial removal (all customers near a point) often removes non-consecutive customers, so it creates little room.
- **String removal.** Consecutive customers leave a real gap in the route. Neighbouring routes get gaps next to each other, so customers can swap routes.
- **Blinks** instead of added noise on costs: simpler, and better in their tests.
- **One ruin method, one recreate method, one acceptance rule.** Earlier R&R solvers used many ruin and recreate operators with adaptive weights (ALNS, Adaptive LNS). Here few parameters, easy to reimplement.
- **Cost scales with the ruin size, not with the problem size.** Each iteration touches about 10 customers, so iterations are very cheap.

> [!RESULT]
> Tested on the 100 X-instances (100 to 1000 customers), 50 runs each, against ILS-SP and HGS (UHGS). Robust and competitive with the best heuristics; it improved about 40 best-known solutions in the report version. It used far fewer ideas than HGS.

> [!PROJECT]
> For your Level 2:
> - **Engine option B.** SISR is the simple alternative to an HGS-style memetic algorithm (→ 04). No population, no crossover, no Split. PyVRP's move to ILS (→ 09) is in the same spirit.
> - **Single vehicle.** "Strings from several routes" has no meaning with one route. Reinterpret: the long tour is cut into days, and each day is a route. Then strings come from neighbouring days, or from nearby agencies in one tour.
> - **Asymmetric times:** SISR itself does not care. "Adjacent customer" must use a travel-time list that you build once per seed; asymmetry only affects insertion cost.
> - **Time windows, hotels, driving limits:** insertion needs a fast feasibility and cost check (→ 05 time warp, → 14 HoS). Blind greedy insertion in a long calendar-based tour may need an exact decoder (→ 13).
> - **Multi-objective:** SA uses one number. You would need a scalarized cost or ε-constraint wrapper (→ 20).
> - Good fit as a **mutation or education operator inside HGS** too.

> [!LINKS]
> Builds on → 09 (ILS, perturbation, acceptance), 01 (CVRP). Leads to → 18 (LLM-evolved parts for HGS, the other family), 20 (MO via a strong single-objective solver).

## Key terms
ruin and recreate, LNS (large neighborhood search), ALNS (adaptive LNS, name only), string removal, split string, blink insertion, slack, simulated annealing
