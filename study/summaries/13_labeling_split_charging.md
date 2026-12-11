---
id: "13"
title: "Where to Split and When to Charge: Optimal Route Construction from Customer Permutations in Electric Vehicle Routing"
short: "Labeling decoder: split + charge"
authors: "Leon Stjepan Uroić, Marko Đurasević"
year: 2026
venue: "arXiv 2605.26816 (preprint)"
day: 5
kind: core
read_min: 30
pdf: "papers/13_Uroic_2026.pdf"
free: yes
figures: ["figures/13_labels.svg", "figures/13_insert.svg"]
---

> [!WHY]
> - You see how to turn a plain permutation into a full schedule **exactly**, with stops inserted.
> - You learn what a label is and why dominance keeps the search small.
> - You get the closest template for your Level 2 decoder: charging stations play the role of hotels.
> - You learn when an exact decoder is worth its time, and when a cheaper one is the better choice.

> [!KNOW]
> Builds on Split as a shortest path over a giant tour (→ 02, 03), dominance as a general idea (→ 03), and intermediate stops such as recharge or hotel (→ 10, 11). If "dominance" feels fuzzy, revise 03 first.

## The problem in plain words
Many metaheuristics keep a **permutation** of customers. A permutation is not yet a solution. A **decoder** must turn it into real routes. For electric vehicles the decoder makes two linked decisions:

1. Where to cut the permutation into routes (each return to the depot refills the cargo space **and** the battery).
2. Where to insert charging-station visits so the battery never runs out.

Tiny example: customers A, B, C, D in this order. Battery lasts 10 distance units, the truck holds 10 units of goods. Going A to B to C uses 8 battery units. A charger between B and C costs 3 extra km, but it resets the battery. A depot visit costs 5 extra km, and it resets both battery and load. Which is cheaper depends on the next customers. So you cannot decide "split first, charge later" without losing options.

The paper calls this the **Fixed-Permutation Splitting and Charging Problem (FPSCP)**. The order of customers must stay the same. Only depot visits and charger visits are added. Goal: minimum total distance.

## The big idea
Walk along the permutation from left to right. Keep, for each customer, a small set of **partial solutions** called **labels**. At each step, extend every label in three ways (direct, via chargers, via depot). Delete every label that is beaten by another one. ==Dominance pruning keeps the set small, so the exact answer is fast enough to be useful.==

## How it works, step by step
1. A **label** is a snapshot of a partial solution ending at customer i. It holds three numbers: distance so far (d), load since last depot visit (q), battery used since last charge or depot (b). It also stores a back-pointer to rebuild the route.
2. Start with one label (0, 0, 0) at the depot.
3. For the next customer, extend each label in up to three ways (see figure 2):
   - **Direct:** drive on. d, q, b all grow.
   - **Charging detour:** go to charger f_in, follow the cheapest charger-to-charger path, leave from f_out. Battery resets. Load keeps growing.
   - **Depot detour:** same, but passing through the depot. Battery **and** load reset. This is the split.
4. Drop any extension that breaks capacity or battery.
5. **Dominance:** label X dominates label Y if X is no worse on d, q **and** b (and strictly better on one). Delete Y.
6. Repeat to the end. The cheapest final label is the optimal decoding. Follow the back-pointers to get the routes.

![Labels grow along the giant tour and dominated ones are deleted](../figures/13_labels.svg)
*Four labels after customer B. One is worse on every number than another, so it dies. The purple one is more expensive but has the best load, so it stays.*

![The three ways to extend a label](../figures/13_insert.svg)
*Direct, charging detour, depot detour. Only the last one cuts the permutation into a new route.*

## What is new here
- **Joint decoding.** Splitting and charging are solved together, not in two phases. This matters because a depot visit is also a charge.
- **Precomputed station paths.** Between two chosen stations, the best sequence of in-between stations does not depend on the rest of the route. The paper shows it is just a shortest path (Floyd-Warshall, done once). So each step only chooses the pair (f_in, f_out).
- **A clean hierarchy of decoders.** The authors also test two cheaper versions: split first and charge after (**FR**), and the same with at most one station between customers (**SS-FR**). This lets you measure exactly what each simplification costs.
- **Exact decoder as a reference.** For any permutation you know the true optimum, so you can judge a heuristic decoder fairly.

> [!KEY]
> A decoder that returns "no solution" for a permutation silently removes part of the search space. Decoder **success rate** matters as much as speed.

> [!RESULT]
> Tested on the WCCI-2020 EV routing benchmark and random instances, using permutations from a nearest-neighbour generator. The exact decoder stays tractable, with under a second per permutation on tested instances. The one-station-per-gap variant runs near heuristic speed with much higher success rate and better quality. Simplifications lose a little quality, but systematically. This is a decoder study, not a full solver result.

> [!PROJECT]
> For your Level 2:
> - **Mapping:** charger = hotel, battery = hours driven since last rest, depot visit = a night at a hotel that resets the day clock. Cargo capacity has no twin, so drop that label field. This is the same idea as hotel-aware Split (→ 11) but with a proper exact DP.
> - **Missing in the paper:** time windows (listed as future work). Your agencies have opening hours, closures and holidays, so a label also needs the **clock time**. That adds a dimension to dominance (earlier is better, but not if it forces waiting).
> - **Three objectives:** dominance on a single distance is easy. With time, km and money, labels must keep vectors of costs. Sets grow. Consider decoding for a weighted sum, or for one objective at a time.
> - **Asymmetric times:** the DP itself does not care. The station shortest-path step already works on directed graphs. Their code and tests are Euclidean, so check that part.
> - **Design choice for you:** use the cheap variant (one hotel between consecutive agencies) inside the search loop, and the exact one to polish the final tour. The paper recommends exactly this.
> - **One vehicle:** there is just one "route" per tour but many days. Days play the part of the routes that Split creates.

> [!LINKS]
> Builds on → 02, 03 (Split), 10, 11 (stops, hotels). Leads to → 14 (same labeling idea, with driving-time rules) and 24 (architecture options).

## Key terms
labeling algorithm, label, dominance rule (in labeling), exact decoder vs greedy decoder, Fixed-Permutation Splitting and Charging Problem
