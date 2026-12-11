---
id: "07"
title: "Timing problems and algorithms: Time decisions for sequences of activities"
short: "Timing problems"
authors: "Thibaut Vidal, Teodor Gabriel Crainic, Michel Gendreau, Christian Prins"
year: 2015
venue: "Networks"
day: 3
kind: method
read_min: 20
pdf: "papers/07_Vidal_2015.pdf"
free: yes
figures: ["figures/07_duration_shift.svg"]
---

> [!WHY]
> - After this you can say what a **timing subproblem** is and why every route-based solver contains one.
> - You can explain why a good start time can cut waiting, and so cut duration.
> - You can list the "features" (multiple windows, breaks, time-dependent travel) you must price into your decoder.
> - You see why fast re-evaluation of timing decides if a solver is fast or slow.

> [!KNOW]
> VRPTW, time windows, waiting (→ 01); time warp and O(1) move evaluation by concatenating subsequences (→ 05). If those feel fuzzy, revise 05 first. This paper is the general theory behind 05.

## The problem in plain words
The paper is long (a survey of 100+ papers). Here is only the core.

Search decides the **order** of visits. A **timing subproblem** then answers: given this fixed order, at what time do we do each visit? Is the order feasible? What does it cost?

Tiny example. Order: A, B, C. Travel A→B is 1h, B→C is 1h. A opens 8:00–9:30, B opens 11:00–14:00, C opens 14:30–16:00. Starting at 8:00, we reach B at 9:00 and wait until 11:00. Then we wait again for C. All that waiting is wasted time. Starting later removes some of it.

## The big idea
Every rich routing or scheduling problem is the same two layers: a **sequence search** on top, and a **timing algorithm** underneath that is called millions of times. ==The speed of the timing algorithm often decides whether the whole solver works.== So you should (1) know which timing problem your features create, and (2) use a fast method that re-uses work between similar sequences.

## How it works, step by step
1. **Fix the sequence.** Activities (visits) in order, each with a duration.
2. **Add features.** Each feature is a constraint or a cost on the visit dates: time windows, deadlines, lateness cost, total duration, idle time, time-dependent travel, and so on.
3. **Earliest-start pass.** Go forward, visit each activity as early as allowed (wait if you arrive before opening). This gives feasibility and the earliest finish. With plain windows, it is O(n): one pass over n visits.
4. **Duration minimization.** If cost is total duration (paid driver time), earliest start is not best. Compute the earliest dates, the total waiting, and the "forward slack" (how far the whole plan can be shifted later without breaking a window). Then shift the start later by the smaller of slack and waiting. Still O(n) for one window per visit.
5. **Harder features** need more: with multiple windows per visit, the method keeps several candidate schedules and shifts visits to later windows one by one (one algorithm in the paper does this). With time-dependent travel, you need the FIFO rule (leaving later never means arriving earlier) to keep things simple.
6. **Re-optimization.** Local search tests many neighbors that share long subsequences. Store data per subsequence and combine them by concatenation (→ 05). This is the second half of the paper.

![Shifting the start later removes waiting](../figures/07_duration_shift.svg)
*Same order, same windows: starting later cuts the duration without breaking any window.*

## What is new here
- **A unified view.** More than 26 algorithms from scheduling, routing and statistics turn out to be a few general approaches. You can reuse ideas across fields.
- **A classification of features** (what to ask of the timing step) and their complexity. Easy: windows alone. Harder: duration + windows, multiple windows, flexible durations.
- **Re-optimization by concatenation** as a general framework, not only for one problem.
- **Message for design:** "hard" features are often hard because of how you look up the data (e.g. travel time at time t), not only the math.

> [!RESULT]
> This is a survey and framework paper, not a benchmark paper. Its result is the map: which timing problems are solvable in O(n) or near it, and which need heavy methods.

> [!PROJECT]
> For your Level 2:
> - Your **decoder** (order → day-by-day schedule) is a timing algorithm. Name it that way when you talk about it.
> - Calendar opening hours, lunch closures and Fridays are **multiple time windows**; → 08 gives the exact method.
> - Daily driving limits, meal breaks and hotel nights are extra features; hours-of-service rules come in → 14.
> - Minimizing elapsed time = duration minimization: start-time choice matters, e.g. leave HQ later to avoid arriving on a closed day.
> - Asymmetric travel times cause no trouble here; time-of-day traffic would (time-dependent).
> - Not transferable as is: the paper times each route separately. Your single long tour with nights is one timing problem over many days.

> [!LINKS]
> Builds on → 05 (time warp, concatenation). Leads to → 08 (multiple windows), 14 (hours of service), 13 (decoders).

## Key terms
timing subproblem, route evaluation vs route search, waiting time, duration minimization, forward time slack, multiple time windows (intro), time-dependent travel time, FIFO, resource
