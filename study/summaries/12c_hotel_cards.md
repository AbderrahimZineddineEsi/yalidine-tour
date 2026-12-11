---
id: "12c"
title: "Hotel-selection papers: four cards"
short: "Hotel cards"
authors: "Lu, Benlic, Wu; Baltz et al.; Sousa et al.; Roboredo et al."
year: 2024
venue: "C&OR; JORS; C&OR; C&IE"
day: 4
kind: cards
read_min: 8
pdf: ""
free: no
figures: []
---

> [!WHY]
> Four papers that sit closest to your project. All are paywalled, so these cards come from abstracts and public records only. Read them to know what exists and which one to ask the library for first.

> [!WARN]
> **Access.** Your university (ESI SBA) may give access through **SNDL**, Algeria's national online documentation system. Ask the library. One paper (Roboredo) also has a free preprint on SSRN (doi 10.2139/ssrn.4736943).

## Card 1. Lu, Benlic & Wu (2018) — optimal hotels for a fixed order
*Computers & Operations Research 90.* doi 10.1016/j.cor.2017.09.008. **Paywalled — written from the abstract.**

Title: "A hybrid dynamic programming and memetic algorithm to the Traveling Salesman Problem with Hotel Selection". The idea: if the customer order is fixed, **dynamic programming** finds the best hotel sequence and day cuts exactly. This DP is placed inside a memetic algorithm, with dedicated crossovers and two local-search phases. Tested on the standard TSPHS benchmark (about 131 instances), it improved some best-known results and matched most others. **Why you care:** this is the "giant tour, then optimal cut with hotels" decoder you plan, in the exact TSPHS form (→ 11 Split, → 02). First card to chase.

## Card 2. Baltz et al. (2015) — hotels with multiple time windows
*Journal of the Operational Research Society 66(4).* doi 10.1057/jors.2014.17. **Paywalled — written from the abstract.**

Title: "Exact and heuristic algorithms for the Travelling Salesman Problem with Multiple Time Windows and Hotel Selection" (Baltz, El Ouali, Jäger, Sauerland, Srivastav). A salesperson visits customers over several days with overnight hotels. Customers have multiple time windows. Cost = wages + hotel + travel + penalty fees for customers left out. They give a MILP, solvable on small instances, and a heuristic (cheapest insertion, 2-opt, random restarts) that matches it on most small cases and scales. Real data came from a German service company. **Why you care:** the closest published problem to yours (→ 08 multiple windows, → 11 hotels). Read it for the model and the cost terms.

## Card 3. Sousa, González, Ochi & Martins (2021) — hybrid ILS for TSPHS
*Computers & Operations Research 129.* doi 10.1016/j.cor.2021.105229. **Paywalled — written from the abstract.**

Title: "A hybrid iterated local search heuristic for the traveling salesperson problem with hotel selection". An ILS (→ 09) mixed with other ideas listed in the abstract and keywords: tabu search, multi-start, VND, path relinking, simulated annealing, and a data-mining strategy. It reports new best-known solutions on 129 benchmark instances. **Why you care:** the strongest heuristic for TSPHS found in our review, and a model of ILS for hotel problems. Use as the heuristic baseline, with Castro (→ 11) as the simple one.

## Card 4. Roboredo, Lima, Silva & Uchoa (2024) — exact optima
*Computers & Industrial Engineering.* doi 10.1016/j.cie.2024.110467. **Paywalled — written from the abstract.**

Title: "Branch-cut-and-price algorithms for two routing problems with hotel selection" (TSPHS and OPHS). Built in VRPSolver. The abstract says it beats earlier exact methods and solves most of the open benchmark instances to optimality. Exact counts are not in the abstract. **Why you care:** optimal values let you test your solver with calendars turned off, and measure real gaps instead of gaps to best-known (→ 01 BKS, gap %). Use it to validate, not to copy.

> [!LINKS]
> Builds on → 11, 12, 10. Leads to → 13 (labeling decoder), 23c (multi-objective hotel problems).

## Key terms
(none new; cards use terms from 11 and 12)
