---
id: "08"
title: "Efficient neighborhood evaluations for the vehicle routing problem with multiple time windows"
short: "VRP with multiple time windows"
authors: "Maaike Hoogeboom, Wout Dullaert, David Lai, Daniele Vigo"
year: 2020
venue: "Transportation Science"
day: 3
kind: method
read_min: 5
pdf: ""
free: no
figures: ["figures/08_calendar_windows.svg"]
---

> [!WHY]
> Know the VRPMTW and why a weekly calendar is a multiple-time-window problem. Card style: the free manuscript (Bologna repository, VU portal) blocked download, so this comes from the abstract and project notes. Read the paper before relying on details. **It is free, just not downloadable by a script.** Open it in your browser and save it as `study/papers/08_Hoogeboom_2020.pdf`: [Bologna repository PDF](https://cris.unibo.it/bitstream/11585/796614/4/VRPMTW_2018October4.pdf) or [CORE copy](https://core.ac.uk/download/387931279.pdf).

> [!KNOW]
> Time windows, waiting, move evaluation (→ 05, 07).

## The problem in plain words
In the **VRPMTW** a customer has several opening intervals, e.g. a shop open 8–12 and 14–18. The visit must fall in **one** of them. Arrive at 12:30 and you wait until 14:00.

## The big idea
Choosing a window for each customer gives many combinations (t windows, m customers: up to t^m). The paper gives an ==exact polynomial-time method for the best start times, minimizing route duration==, cheaper than earlier exact methods. It speeds up local-search move evaluation, and a simple metaheuristic using it found many new best-known solutions.

![Opening windows across a week](../figures/08_calendar_windows.svg)
*A weekly calendar is a list of windows. Arriving just after one closes means waiting for the next.*

> [!PROJECT]
> - Agency hours, closed Fridays and holidays are MTW over many days. Waiting can last a weekend.
> - Use an exact MTW timing step inside the decoder (→ 07 gives the general method).
> - Not verified from the full text: exact complexity, how it handles a multi-day horizon.

> [!LINKS]
> Builds on → 07. Leads to → 13, 14.

## Key terms
VRPMTW, exact MTW evaluation, piecewise-linear duration functions
