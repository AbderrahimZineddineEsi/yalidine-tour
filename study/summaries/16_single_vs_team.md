---
id: "16"
title: "To team up or not: single versus team driving in European road freight transport"
short: "Single vs team driving"
authors: "Asvin Goel, Thibaut Vidal, A. Leendert Kok"
year: 2021
venue: "Flexible Services and Manufacturing Journal"
day: 5
kind: method
read_min: 20
pdf: "papers/16_GoelVidalKok_2021.pdf"
free: yes
figures: ["figures/16_crew.svg"]
---

> [!WHY]
> - You learn how crew size changes the daily driving limit and the schedule.
> - You see crew size treated as a **decision inside the search**, not as an input.
> - You get a simple rule to check when a team beats a single driver.

> [!KNOW]
> EU rules and schedule checker (→ 14, 15), HGS with route evaluation (→ 04, 14), labeling (→ 13).

## The problem in plain words
One driver in the EU may drive 9 h a day, then must rest 11 h. The truck sits parked for most of the day. A **team** of two drivers can swap seats, so the truck moves up to 18 h, then both rest at least 9 h (together, and within 30 h of the last rest). The truck covers more distance per day, but you pay two drivers.

Tiny example: a trip of 20 h of driving. Single: 3 days. Team: 2 days. If the team saves days, the extra driver may pay for itself.

## The big idea
Which crew is better depends on the route: its driving time, customer time windows, service times. So solve it together. ==Evaluate every route twice, as single and as team, and keep the cheaper.== The search then builds a **mix** of single and team routes.

## How it works, step by step
1. Compare normal schedules first. A single driver drives 9 h per day. A team drives about 18 h per day, then rests 9 h. Because 18 + 9 is 27 h, the team's rest drifts 3 h later each day (sleep pattern issue).
2. Cost of a route: truck cost per day plus one or two driver wages per day plus cost per km.
3. Cost rule: team costs more per day, so it only pays if it saves enough days. If the team halves the days or better, it wins. In between it depends on the ratio of driver wage to truck cost (the paper gives a short formula and table).
4. Real routes have time windows and service work, so the rule is not enough. Use an HGS (→ 04, 14) on the combined problem.
5. For each route, the schedule checker (→ 14) runs for a single driver and for a team. Keep the cheaper cost and remember the crew type.
6. Speed: the single-driver check is about 20 times slower than the team check. A team's duration is always a lower bound on a single driver's. So the team check runs first, and the costly single check is skipped when the lower bound already shows it cannot win. This filters about 90% of single-driver evaluations.

![Single driver vs team in the same 18 hours](../figures/16_crew.svg)
*The single driver's truck waits for the rest. The team keeps it moving, then rests together.*

## What is new here
- **Crewing as a decision** in the same optimization as routing and scheduling, with the usual HGS.
- A **lower-bound filter** between the two schedulers.
- A clear finding: neither pure strategy is best.

> [!RESULT]
> On real-case and artificial instances, a mix of single and team routes had the lowest cost. This differs from common practice, where many firms use only single drivers. Team driving helped most when service tasks could be shared, but still paid off when they could not.

> [!PROJECT]
> For your Level 2:
> - **Maps well:** you choose 1 to 3 drivers. Treat it as a global choice for the whole tour, or as a per-day choice. Evaluate the schedule for each option, keep the cheapest. With 3 options and one vehicle, you can simply decode three times.
> - **Money objective:** the cost rule gives you the driver-wage versus time trade-off. With 3 objectives, you may not get one "cheaper" option. The options can be Pareto trade-offs (more drivers = fewer days, more money).
> - **Hotels:** a team rests together at 9 h minimum, so hotel need and room count change with crew size (more rooms for more people).
> - **Not transferred:** the fleet-level mix (some trucks single, some team) does not apply to one vehicle.
> - **Check:** the paper uses EU truck rules (9 h, 18 h). Your Algerian crew limits come from your own assumptions. Use this as a template, not a rule source.

> [!LINKS]
> Builds on → 14, 15, 13. Leads to → 24 (architecture options).

## Key terms
team driving, single vs team trade-off
