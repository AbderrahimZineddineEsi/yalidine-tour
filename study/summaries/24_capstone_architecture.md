---
id: "24"
title: "Putting it together: architecture options for Level 2"
short: "Capstone: design options"
authors: "Study pack"
year: 2026
venue: "—"
day: 7
kind: core
read_min: 30
pdf: ""
free: yes
figures: ["figures/24_layers.svg"]
---

> [!WHY]
> This is not a paper. It maps the design space you now know.
> - After this you can name the **five layers** of the solver and the options for each.
> - You can say what each option costs, and which paper taught it.
> - You can answer the hard questions a reviewer or supervisor will ask.
> - Nothing here is decided. You choose, and you defend the choice.

> [!KNOW]
> Everything from 01 to 23. If one layer feels fuzzy, go back to its paper: decoder (→ 02, 13), engine (→ 04, 17), multi-objective (→ 20, 21, 23).

## The solver as layers

Your Level 1 solver was one block: a GA on a permutation. Level 2 has calendars, hotels and three objectives, so it must be split into layers. Each layer has options. Most good solvers differ only in these choices.

![The solver layers and data flow](../figures/24_layers.svg)
*A giant tour goes into the decoder. The decoder returns a schedule and a cost vector. The search engine and the multi-objective layer use it to propose better orders.*

==The decoder is the heart of the design.== It turns an order into real days. Everything else asks it questions.

## Layer (a): Representation

| Option | How it works | Pros | Cons | Learned in |
|---|---|---|---|---|
| Giant tour + decoder | Genome is one order of 201 agencies. A decoder cuts it into days. | Simple. Plain TSP operators work. | All day logic lives in the decoder. | 02, 11, 13 |
| Explicit days as routes | Genome is a list of days, each a short route. | SREX and SWAP* become usable. Moves between days are natural. | One vehicle: days must be linked in time. More repair work. | 06, 09 |
| Hotel-first | Choose the night towns first, then fill each day. | Small hotel search. | You must visit all 201, so day contents are tightly forced. | 12 |

## Layer (b): Decoder

| Option | How it works | Pros | Cons | Learned in |
|---|---|---|---|---|
| Greedy day-filling | Drive until a limit is hit, then sleep. | Fast. Easy to code. | Can miss feasible schedules and cheaper hotels. | 15 |
| Exact labeling DP | Keep partial schedules (labels). Delete dominated ones. | Optimal for a fixed order. | Slow. Labels grow with 3 objectives and a clock. | 13, 14, 03 |
| Thinned labeling | Same, but keep only a few labels per node. | Much faster. | No guarantee. | 13, 14 |
| Hotel genes | Genome also carries hotel choices. | Decoder stays simple. | Bigger search space. Mutations can break a day. | 11, 12 |

A middle road from 13: cheap decoder inside the loop, exact decoder to polish the final tours.

## Layer (c): Search engine

| Option | How it works | Pros | Cons | Learned in |
|---|---|---|---|---|
| HGS-style memetic | Population, crossover, local search, biased fitness. | Strong. Keeps diversity. | Many parts to build. Crossover is weaker on one long tour. | 04, 05, 06 |
| ILS / SISR | One solution. Perturb or ruin, repair, accept. | Simple. Fast. Matches PyVRP's new direction. | No population. One objective at a time. | 09, 17 |
| Hybrid | ILS or ruin-and-recreate as the education step of a GA. | Mix of both. | More tuning. | 04, 17 |

## Layer (d): Constraint handling

| Option | How it works | Pros | Cons | Learned in |
|---|---|---|---|---|
| Penalties + two pools | Allow late or tired schedules, add a penalty, adapt it. | Search crosses infeasible gaps. | Penalty weights need care. | 04, 05 |
| Strict feasibility | Reject any broken schedule. | Clean results. | Search gets stuck. A closed agency is hard to repair. | 08, 14 |
| Mixed | Opening hours hard, fatigue and driving overrun soft. | Matches reality. | Two rules to maintain. | 14, 22 |

## Layers (e) and (f): Multi-objective and evaluation

| Option | How it works | Pros | Cons | Learned in |
|---|---|---|---|---|
| Memetic NSGA-II (Level 1) | One population evolves the whole front. | You know it. One run. | Weak local search per objective. | Level 1 |
| ε-constraint / box splitting | Minimize one objective with limits on the others. Repeat. | Reuses any strong engine. | Many long runs. Harder in 3D. | 20 |
| Pareto local search | Start from good tours, improve all objectives, keep an archive. | Fills gaps cheaply. | Archive can explode. | 21 |
| Evaluation | HV and IGD+ with normalization. Many seeds, Wilcoxon. | Fair comparison. | Needs a shared reference point. | 23 |
| Conflict check | Correlate objectives on random tours. | Saves you from a fake 3D front. | Must be done early. | 22 |

## How to use this page

Do not pick the best row in each table. Layers depend on each other, so pick **combinations**. Three examples:

- **Lean:** giant tour, thinned labeling decoder, ILS engine, ε-constraint wrapper. Fewest parts. Needs many runs for the front.
- **Classic:** giant tour, exact decoder for final polish, HGS-style engine with two pools, memetic NSGA-II on top. Closest to Level 1.
- **Two-phase:** HGS or ILS with several weights, then Pareto local search with hotel moves. Good if the conflict check shows only two real objectives.

Whatever you choose, build the decoder first and test it on small tours by hand. Then add the engine. The multi-objective layer comes last, because it only wraps what is below it.

## Questions you must answer as the architect

1. **Where is the hotel decision made:** in the genome, in the decoder, or in a separate level?
2. **What does a label carry?** Clock, driving hours since rest, cost vector, hotel? Which fields can you drop?
3. **What does dominance mean** once you have time, km and money together?
4. **How do you define "near"** for granular search with asymmetric times and opening hours?
5. **Is time vs km a real conflict?** Level 1 says no (r = 0.989). Which pair does conflict?
6. **Which rules are hard and which soft?** Is a closed agency ever acceptable?
7. **What is a "route" for SREX or SWAP\*?** A day? If not, drop them.
8. **Can the engine afford the decoder?** Each evaluation covers a 201-stop tour. What do you cache?
9. **Does local search undo clever swaps?** Plain 2-opt may break a closing-time order.
10. **How will you prove it works?** Which baseline, which indicator, how many seeds?

## Known traps

> [!WARN]
> - **JoinTrips reverses trips.** That assumes symmetric times. Yours are asymmetric (→ 11).
> - **SREX needs several routes.** With one vehicle, only if each day is a route (→ 06).
> - **PyVRP 0.13 or later uses ILS, not HGS.** Do not cite it as HGS (→ 09).
> - **"Break as late as possible" misses feasible schedules** (→ 15).
> - **Do not claim "asymmetric" as your novelty.** Hotels, calendars and three objectives together are the case for novelty, not asymmetry.
> - **Plain Split ignores clock time.** An arc cost depends on when the day starts (→ 02, 03).
> - **A 3-objective method on 2 real objectives** wastes effort (→ 22).

> [!LINKS]
> Builds on: all of 01–23. Leads to: your own design decision and the first code.

## Key terms
decoder
