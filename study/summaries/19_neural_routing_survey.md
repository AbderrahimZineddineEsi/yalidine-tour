---
id: "19"
title: "Survey on neural routing solvers"
short: "Neural routing survey (hype check)"
authors: "Yunpeng Ba, Xi Lin, Changliang Zhou, Ruihao Zheng, Zhenkun Wang, et al."
year: 2026
venue: "arXiv 2602.21761 (v2)"
day: 6
kind: frontier
read_min: 10
pdf: "papers/19_Ba_2026.pdf"
free: yes
figures: ["figures/19_eval_pipelines.svg"]
---

> [!WHY]
> - Get an honest answer to "should I use deep learning for this?".
> - Learn what a neural routing solver is and how it fails.
> - After this you can explain in one minute why Level 2 stays classical.

> [!KNOW]
> Classical solvers (→ 04 HGS, → 17 SISR) and constructive heuristics such as nearest neighbor (→ 01).

## The problem in plain words
A **neural routing solver** (NRS) is a deep network trained on many random instances. It then proposes routes for new ones, in milliseconds on a GPU. This is **neural combinatorial optimization**. A **constructive** solver builds the route one customer at a time. An **improvement-based** solver edits an existing route (a learned 2-opt, learned destroy and repair, etc.).

## The big idea
The survey sorts NRSs as *heuristics* (construction vs improvement) and then tests them in a stricter way. ==Under that test, many NRSs lose to nearest neighbor or random insertion.==

## How it works, step by step
![Two evaluation pipelines](../figures/19_eval_pipelines.svg)
*The conventional test is easy on neural solvers. The generalization-focused test is not.*

1. **Conventional test:** random uniform points, models retrained per size. Looks good.
2. **Generalization-focused test:** one trained model, many point distributions and benchmark instances, same inference setup, SOTA baselines (LKH-3, HGS).
3. **Generalization gap** (the drop when instances differ from the training data) is measured.

## What is new here
- A taxonomy by heuristic principle.
- The new test. It shows the old test is "overly optimistic".
- A check on baselines: some papers claiming wins use weak or short-budget heuristics.

> [!RESULT]
> NRSs generally underperform SOTA heuristics. In several cases, even simple constructive heuristics beat them. A few methods are good on TSP, and improvement-based ones that use LKH-3 or LNS ideas get close. The authors stay "cautiously optimistic": the cause may be narrow training data, and learning still has value. Most tests are plain TSP and CVRP.

> [!PROJECT]
> For your Level 2:
> - These solvers handle small constraint sets (capacity). Multiple time windows, calendars, hotels and driving rules are far outside them.
> - Multi-task models only handle attribute combinations known in training. Your rules are not in any list.
> - One realistic use: learned neighbor lists or learned move filters inside a classical solver (like NeuroLKH on LKH).
> - Mention in discussion: neural = fast and approximate; HGS or SISR = slower, strong, and flexible via a decoder.

> [!LINKS]
> Builds on → 04, 17, 18. Leads to → capstone (24).

## Key terms
neural combinatorial optimization, neural routing solver, constructive neural solver, improvement-based solver, generalization gap
