---
id: "18"
title: "PyVRP+: LLM-driven metacognitive heuristic evolution for Hybrid Genetic Search"
short: "PyVRP+ (LLM-evolved HGS)"
authors: "Manuj Malik, Jianan Zhou, Shashank Reddy Chirra, Zhiguang Cao"
year: 2026
venue: "AAMAS 2026 (arXiv 2604.07872)"
day: 6
kind: frontier
read_min: 10
pdf: "papers/18_Malik_2026.pdf"
free: yes
figures: ["figures/18_mep_loop.svg"]
---

> [!WHY]
> - See how a large language model (LLM) is used to improve a classical solver, not to replace it.
> - Learn which HGS parts they changed and what the LLM-written parent selection does.
> - Know how much to trust the claims.

> [!KNOW]
> HGS parts: parent selection, survivor selection, penalty update (→ 04); PyVRP as a modular library (→ 09).

## The problem in plain words
HGS (→ 04) has hand-designed parts, tuned by experts over years. Example: how to pick two parents. Can an LLM write a better version of one part, as Python code?

## The big idea
Use an LLM inside a small evolutionary loop. The things evolved are **code snippets**, not routes. Each snippet is scored by running PyVRP with it. ==The LLM is asked to reason about *why* parent code failed before writing new code.==

## How it works, step by step
![The MEP loop](../figures/18_mep_loop.svg)
*Domain notes feed a Reason, Act, Reflect cycle; each new function is scored inside PyVRP.*

1. Pick one HGS component (e.g. `select_parents`) and fix its function signature.
2. Give the LLM **domain notes**: common pitfalls, known fixes, VRP traps.
3. Each generation, take two good functions. LLM **reasons** about their weak points, **acts** (writes new code), **reflects** (explains its code in comments).
4. Score the new function by plugging it into PyVRP. Keep the best 5. Run 10 generations, 10 offspring each, 5 seeds.
5. Combine the best evolved parent selection, survivor selection and penalty update into one solver, "PyVRP+".

The winning parent selector splits the population into cost bands and applies different diversity pressure per band (the paper's name for it: stratified selection).

## What is new here
- The target is a **SOTA solver**, not a toy greedy rule on TSP.
- The **Reason-Act-Reflect + domain notes** prompt. Their ablation: without notes or without the cycle, gains shrink or turn negative.
- Evolved on small TSP instances, then **tested on six other VRP variants** (60 instances each).

> [!RESULT]
> Up to 2.70% lower cost on VRPTW and over 45% less time on one variant (PCVRPTW), versus stock PyVRP. Cost per component about 100 LLM calls, $15 to 20, 3 to 4 hours on one GPU. Small gains on other components (0.3% range).

> [!WARN]
> Caveats. No stopping budget (time limit or iteration count) is stated for the PyVRP runs, so "equal effort" cannot be checked. No significance tests are given. The best of 5 evolution runs is reported. The baseline is the PyVRP of that time, not the newest ILS version (→ 09).

> [!PROJECT]
> For your Level 2:
> - Do not use it as a base. Treat it as a **tuning idea**: later, you could evolve one component (e.g. parent selection) of your own solver.
> - Their tests have no calendars, no hotels, no multiple objectives, and no asymmetric-time focus.
> - The useful lesson: parent selection and diversity are real levers (→ 04 biased fitness).
> - A cheaper alternative is plain parameter tuning with a tool like irace or Optuna.

> [!LINKS]
> Builds on → 04, 09. Leads to → 19 (hype check on neural/LLM solvers).

## Key terms
LLM-evolved heuristics, metacognitive evolutionary programming (MEP), stratified parent selection
