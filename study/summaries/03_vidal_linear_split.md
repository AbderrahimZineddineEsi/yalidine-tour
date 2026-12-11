---
id: "03"
title: "Technical Note: Split algorithm in O(n) for the capacitated vehicle routing problem"
short: "Linear Split"
authors: "Thibaut Vidal"
year: 2016
venue: "Computers & Operations Research (arXiv 1508.02759)"
day: 1
kind: method
read_min: 8
pdf: "papers/03_Vidal_2016.pdf"
free: yes
figures: ["figures/03_dominance.svg"]
---

> [!WHY]
> After this you can:
> - Explain why plain Split can become a bottleneck and what "linear" buys.
> - Explain **dominance** (drop options that are never better).
> - Add a **penalty** to Split so it accepts slightly infeasible routes.

> [!KNOW]
> Split as a shortest path on the auxiliary graph (→ 02). Revise the 5-customer example in 02 first.

## The problem in plain words
In 02, Split looks at every feasible arc. If a route can hold B customers, each node has about B outgoing arcs, so the work is about n times B. For short routes (10 customers) that is fine. For delivery tours with hundreds of stops per route, and Split called millions of times inside a GA, it dominates run time.

## The big idea
Walk the giant tour once. For each node, keep only the **predecessors** (earlier cut points) that could still be the best choice. Throw away the rest. ==The cost of extending a cut to a later customer shifts by the same amount for every end point, so predecessors can be compared once, not per end point.==

## How it works
1. Describe each possible previous cut by two numbers: a fixed cost (cost so far plus the start of its next route) and the load already served.
2. A cut **dominates** another if it is cheaper and reaches at least as far. Dominated cuts are deleted forever. (**Dominance**: an option is dominated if another option is at least as good in every way that matters.)
3. Keep the survivors in a **double-ended queue** (items added and removed at both ends in constant time). Their cost and reach both grow from front to back.
4. At each customer: the front of the queue is the best predecessor. Read the answer from it. Add the new cut at the back, deleting the dominated ones. Pop the front while it can no longer reach the next customer.
5. Every node enters and leaves the queue at most once, so total work is **O(n)** (work grows in direct proportion to the number of customers).

![Queue of non-dominated predecessors](../figures/03_dominance.svg)
*Green points stay in the queue. Red points can never be the best choice.*

## What is new here
- A simple linear algorithm. Linear methods existed for this graph, but nobody in the VRP community used them.
- **Limited fleet**: run it once per vehicle, O(n times m).
- **Soft constraints**: allow a route to exceed capacity and add a **penalty** per unit of excess (→ 04 uses this for infeasible solutions). Dominance still works, with a slightly more careful comparison. This is the part to remember.

> [!RESULT]
> Compared with classic Split on giant tours from 29 to 71,009 nodes, usually faster, speedups up to about 400 times with many stops per route. For small routes it is roughly equal. The author provides C++ code.

> [!PROJECT]
> For your Level 2:
> - With 201 agencies and a few days, classic Split is already fast. Do not optimize this first.
> - The trick **relies on arc cost = prefix sums**. Time windows, calendars, hotels and driver rules break it (the cost of a day depends on when it starts). Expect to use the slower, more general Split or labeling (→ 13).
> - Keep the penalty idea: letting a day slightly overrun, at a cost, is a natural soft constraint for your decoder.
> - Dominance returns in labeling with multiple resources (→ 13).

> [!LINKS]
> Builds on: 02. Leads to: 04 (penalties and HGS), 13 (labeling).

## Key terms
linear Split, Split with penalties (soft constraints), dominance.
