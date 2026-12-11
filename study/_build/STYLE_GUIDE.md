# Writer's guide for the Level 2 study pack (internal; for writer agents)

Read all of this before writing. It is the contract that keeps 25 summaries consistent.

## 1. The reader
- A CS student (ESI SBA, Algeria). English is a second language → **plain, short sentences, simple words**. Define every jargon word the first time it appears (or link to an earlier paper that defined it).
- Already built Level 1: a **201-city asymmetric TSP** solved with a permutation **GA** (crossover, mutation, tournament selection, elitism), **2-opt** and **Or-opt** local search inside a **VND** (first-improvement), **NSGA-II** (non-dominated sorting, crowding distance, Pareto front), OR-Tools as a reference, an LP lower bound (DFJ). Knows basic graphs, shortest paths, DP basics, Python/Numba.
- Does **not** yet know VRP vocabulary, Split, HGS, time windows, penalties for infeasibility, labeling algorithms, MO quality indicators, etc. — those are taught in the order below.
- Goal: understand **main concepts, innovations, and the step-by-step workflow** well enough to be the **architect** of a SOTA solver and discuss design deeply. NOT the math, NOT proofs, NOT benchmark tables.
- Hates: padding, long text, repeated analogies, "results" walls, reference/related-work sections, being thrown into a problem without being told what the problem is.

## 2. The project (what "For your Level 2" refers to)
One vehicle (a crew of 1–3 drivers + passengers) must visit **201 agencies** across Algeria from a fixed depot (HQ) over many days and return. Asymmetric road times. Each agency has **opening hours**, weekly closures (most closed Friday; some Friday+Saturday) and public holidays → effectively **multiple time windows over a calendar**. Daily **driving limit depends on number of drivers**. Every night the crew must sleep in **one of ≤3 nearby hotels** (different prices/detours), or sleep in the car (fatigue penalty). Meal breaks. **3 objectives**: elapsed time, km, money. Planned engine: an HGS-style memetic algorithm (or ILS/SISR) + a decoder that turns a visiting order into a day-by-day schedule + a multi-objective layer. Architecture is NOT decided — present options, don't decide for him. The story (CEO tour) is a placeholder; focus on the algorithmic structure.

## 3. Reading order and concept ownership
Each concept is **taught once**, in the paper that "owns" it. Later papers just use it with a link back: `(→ 04 SWAP*)`. Don't re-explain an owned concept; at most half a sentence reminder.

| ID | Day | Paper | Owns these concepts (teach + glossary entry) |
|---|---|---|---|
| 01 | 1 | Vidal, Laporte, Matl 2020 "A concise guide to existing and emerging VRP variants" (EJOR; arXiv 1906.06750) — read only the parts on attributes relevant to us | VRP, depot, route, CVRP, VRPTW, attribute / rich VRP, hard vs soft time window, service time, multi-period, intermediate stops (name only), BKS, gap %, benchmark instance |
| 02 | 1 | Prins 2004/2001 route-first cluster-second hybrid GA (local PDF) | giant tour, route-first cluster-second, Split (as shortest path on auxiliary graph), memetic algorithm, local search as mutation ("education"), inter-route moves (relocate, swap, 2-opt*), steady-state GA, cost-spacing diversity |
| 03 | 1 | Vidal 2016 "Split algorithm in O(n)" (local PDF) — SHORT summary | linear Split, Split with penalties (soft constraints), dominance (general idea) |
| 04 | 2 | Vidal 2022 HGS-CVRP + SWAP* (local) | HGS, biased fitness, diversity contribution, broken-pairs distance, feasible/infeasible subpopulations, penalty adaptation (target feasible ratio), granular neighborhood, SWAP*, survivor selection & clones, restart |
| 05 | 2 | Vidal et al. 2013 HGSADC for VRPTW (local) — focus ONLY on time-window handling & diversity | time warp (credit: Nagata 2007/2010, Vidal adopted it), O(1) move evaluation, subsequence concatenation (forward/backward data), penalized time-window violation |
| 06 | 2 | Kool et al. 2022 HGS-VRPTW, DIMACS winner (local) | SREX crossover, repair booster, DIMACS challenge, TW-aware SWAP*. NOTE: SREX needs multiple routes; on a 1-vehicle problem only if each day = a route |
| 07 | 3 | Vidal, Crainic, Gendreau, Prins 2015 "Timing problems and algorithms" (Networks; free CIRRELT working paper) — selected parts | timing subproblem, route evaluation vs route search, waiting time, duration minimization (choosing start time), multiple time windows (intro), time-dependent travel time, resource |
| 08 | 3 | Hoogeboom, Dullaert, Lai, Vigo 2020 VRP with multiple time windows (Transp. Sci.; free preprint) | VRPMTW, exact MTW evaluation, piecewise-linear duration functions (intuition only) → link to weekly calendar |
| 09 | 3 | Wouda, Lan, Kool 2024 PyVRP (local) + note: PyVRP v0.13 (Jan 2026) replaced HGS with ILS | solver architecture (modules: search, crossover, population, penalty manager), ILS, perturbation (vs mutation), acceptance criterion |
| 10 | 4 | Schiffer, Schneider, Walther, Laporte 2019 review "VRP with intermediate stops" (Transp. Sci.; free accepted version) | intermediate stop (IS), VRPIS, refuel/recharge/rest/hotel as IS, where IS decisions are made |
| 11 | 4 | Castro, Sörensen, Vansteenwegen, Goos 2015 fast TSPHS metaheuristic (4OR; local) | TSPHS, trip vs tour, day length limit, hotel-aware Split, ChangeHotels, JoinTrips, VND (in hotel context). WARN: their graph is symmetric; JoinTrips reverses trips |
| 12 | 4 | Divsalar, Vansteenwegen, Cattrysse 2014 memetic for OPHS (local) — shorter | orienteering problem (OP), OPHS, hotel-first decomposition, OPHS-TW (name) |
| 12c | 4 | CARDS page: Lu, Benlic & Wu 2018 (optimal hotel selection DP for a fixed order; C&OR); Baltz et al. 2015 (TSP with multiple TW & hotel selection; JORS); Sousa et al. 2021 (hybrid ILS SOTA for TSPHS; C&OR 129, doi 10.1016/j.cor.2021.105229); Roboredo et al. 2024 (exact optima for TSPHS benchmarks; C&IE doi 10.1016/j.cie.2024.110467) | (cards only: each 120–200 words from abstract/public info, marked "paywalled – from abstract") |
| 13 | 5 | Uroić & Đurasević 2026 (arXiv 2605.26816) labeling split + stop insertion | labeling algorithm, label, dominance rule (in labeling), exact decoder vs greedy decoder |
| 14 | 5 | Goel & Vidal 2014 Hours-of-service + HGS (Transp. Sci.; local) | hours-of-service (HoS), truck driver scheduling problem, break/rest scheduling, route-evaluation caching |
| 15 | 5 | Sartori, Smet, Vanden Berghe 2022 EU truck driver scheduling (EJOR; local) — shorter | EU driving rules (brief), why greedy "break as late as possible" fails |
| 16 | 5 | Goel, Vidal, Kok 2021 "To team up or not" (FSMJ; PDF on Vidal's site) | team driving, single vs team trade-off |
| 17 | 6 | Christiaens & Vanden Berghe 2020 SISR (Transp. Sci.; free Lirias) | ruin & recreate, LNS, ALNS (name), string removal, blink insertion, simulated-annealing acceptance |
| 18 | 6 | Malik et al. 2026 PyVRP+ (AAMAS; local) — short | LLM-evolved heuristics, stratified parent selection |
| 19 | 6 | Ba et al. 2026 survey on neural routing solvers (arXiv 2602.21761) — short, hype check | neural combinatorial optimization, constructive neural solver, generalization gap |
| 22 | 6 | Castro-Gutierrez, Landa-Silva, Moreno Pérez — real-world multi-objective VRPTW / objective conflict (free Nottingham eprints) — short | correlated/redundant objectives, objective conflict analysis |
| 20 | 7 | Matl, Hartl, Vidal (arXiv 1705.10174) ε-constraint with a strong heuristic | weighted sum, ε-constraint, supported vs unsupported Pareto solutions, "MO via single-objective solver" |
| 21 | 7 | Lust & Teghem 2010 two-phase Pareto local search (J. Heuristics; free) | Pareto local search (PLS), 2PPLS, archive |
| 23 | 7 | Emmerich & Deutz 2018 "A tutorial on multiobjective optimization" (Natural Computing, open access) — selected: indicators & comparisons | hypervolume, IGD / IGD+, reference point, normalization, attainment surface, Wilcoxon test (idea), MOEA/D & NSGA-III (one line each) |
| 23c | 7 | CARDS page: Ataei, Divsalar, Saberi 2024 bi-objective OPHS (closest MO hotel problem); Jozefowiez, Semet, Talbi 2008 MO-VRP survey (EJOR) | cards only |
| 24 | 7 | Capstone "Putting it together: architecture options for Level 2" (written later, not a paper) | — |

If a paper uses an important concept not in this table and not owned earlier, teach it briefly and add a glossary entry with `"unplanned": true`.

## 4. File outputs (per paper, `NN` = ID)
Root: `/home/zeno/Documents/work/new_projects/ga_mini_project/study/`
- `papers/NN_Author_Year.pdf` — the original paper (copy local ones with `cp`; download free ones). Never touch `research_papers/`.
- `summaries/NN_slug.md` — the summary (template below).
- `figures/NN_*.svg` — diagrams (see §6).
- `data/glossary/NN.json`, `data/quiz/NN.json` (schemas §7).
Use scratch space `/tmp/claude-1000/s/144726997661/scratchpad/<your-agent-name>/` for extracted text (`pdftotext -layout`).

If no free full text can be found for a paper: do NOT invent content. Write a card-style summary (≤250 words, from the abstract and the notes files) with `free: no` and report it.

Useful existing notes (URLs, DOIs, verified facts): `/home/zeno/Documents/work/new_projects/ga_mini_project/research_papers/research_notes/Level 2 paper review and gaps/*.md` (grep them; don't read all).

## 5. Summary template (Markdown + callouts)
Front matter, then sections in this order. Callouts use `> [!TYPE]` on the first line of a blockquote.

```
---
id: "04"
title: "Hybrid Genetic Search for the CVRP: Open-source implementation and SWAP* neighborhood"
short: "HGS-CVRP & SWAP*"
authors: "Thibaut Vidal"
year: 2022
venue: "Computers & Operations Research"
day: 2
kind: core            # foundation | core | method | map | frontier | cards
read_min: 35          # honest estimate for the summary
pdf: "papers/04_Vidal_2022.pdf"
free: yes
figures: ["figures/04_biased_fitness.svg", "figures/04_swapstar.svg"]
---

> [!WHY]
> Why read this and what to get out of it (3–5 bullets, "After this you can …").

> [!KNOW]
> What you already know that this builds on (1–2 lines with → links). "If X feels fuzzy, revise 02 first."

## The problem in plain words
Set up the problem from zero, with a **tiny concrete example** (e.g. 5 customers, numbers). Never assume he knows the problem.

## The big idea
2–5 sentences. One **==key insight==** highlighted.

## How it works, step by step
Numbered workflow of the algorithm as the paper applies it. Include at least one figure here.

## What is new here
Bullets: the innovations, and why each one helps (the "why" matters more than the "what").

> [!RESULT]
> Their score, in one breath: tested on what, how good (e.g. "best known on 85% of 100 standard instances, within 0.1%"), and why that is impressive or not. Max 4 lines. No tables.

> [!PROJECT]
> For your Level 2: what to take, what does NOT transfer and why (asymmetric times, single vehicle, hotels, calendars). 3–6 bullets.

> [!LINKS]
> One or two lines: builds on → … ; leads to → … .

## Key terms
Comma-separated list of the terms this paper owns (they are in its glossary file).
```

Other callouts allowed in the body: `[!EXAMPLE]` (worked example), `[!KEY]` (one crucial idea), `[!WARN]` (common confusion/trap). Use `==text==` for highlights and **bold** for important words — sparingly (≤1 highlight per section).

Length (words, excluding front matter): **core/foundation 900–1400**, method/map 600–900, short ones 350–600, cards 120–250 each. If you go over, cut. Readability beats completeness: if a detail doesn't help him design or discuss the solver, drop it.

Style rules:
- Short sentences. Active voice. No "In this paper, the authors…" filler. No hype words.
- **Analogies: at most ONE per summary**, only when it makes an abstract idea click, and never the same analogy as another paper. Prefer **tiny numeric examples** and pictures. Do not use the Yalidine/CEO story as an analogy.
- No math notation beyond the trivially readable (e.g. "O(n)" is fine with one sentence explaining it). No formulas.
- Never invent claims. If unsure about a number, leave it out. Credit ideas correctly.
- Explain jargon in parentheses the first time, e.g. "granular search (only try moves between nearby customers)".

## 6. Figures (very important — the reader explicitly asked for visuals)
- **1–3 SVG figures per core/method paper**, 1 for short ones, 0 for cards. Each must teach something a sentence cannot: e.g. giant tour being cut by Split into routes; the auxiliary graph; a timeline with time windows, waiting and time warp; SWAP* moving customers between two routes; biased fitness ranking; a population split into feasible/infeasible; hotel trips across days; a label tree being pruned by dominance; a Pareto front with hypervolume shaded; ruin & recreate before/after.
- Hand-write clean SVG: `viewBox` set, width ~720, readable font (`font-family: system-ui, sans-serif; font-size 14px`), white/transparent background, max ~6 colors from this palette: blue `#2563eb`, orange `#ea580c`, green `#16a34a`, purple `#7c3aed`, red `#dc2626`, gray `#6b7280`, light fills at ~15% opacity. Label everything; include a short caption below in the Markdown: `![Split cuts the giant tour into routes](../figures/02_split.svg)` then an italic one-line caption.
- Keep each SVG simple (< ~150 elements). Check it is valid XML (`python3 -c "import xml.dom.minidom,sys;xml.dom.minidom.parse(sys.argv[1])" file.svg`).
- Path in Markdown: `../figures/NN_name.svg` (relative to `summaries/`).

## 7. Data schemas
`data/glossary/NN.json` — list of entries for concepts this paper OWNS:
```json
[{"term": "SWAP*", "aliases": ["swap star"], "short": "One-sentence definition a beginner understands.",
  "more": "2–4 sentences: how it works and why it matters.", "paper": "04", "see_also": ["granular neighborhood", "relocate"]}]
```

`data/quiz/NN.json` — 8–12 questions per core/foundation paper, 5–7 for method/short, 2–3 per card:
```json
[{"id": "04-01", "paper": "04", "concepts": ["SWAP*"], "core": true, "type": "mcq",
  "q": "Question text", "options": ["A", "B", "C", "D"], "answer": 2,
  "explain": "Why the answer is right and why the tempting wrong one is wrong (1–3 sentences)."},
 {"id": "04-07", "paper": "04", "concepts": ["biased fitness"], "core": false, "type": "open",
  "q": "Explain in your own words …", "model_answer": "2–4 sentences."}]
```
Types: `mcq` (4 options), `tf` (`options: ["True","False"]`), `open` (self-graded, with `model_answer`). Mix: ~60% mcq, 15% tf, 25% open. Test **understanding and design judgment** ("Why would X break with asymmetric travel times?", "Which component would you change to handle Fridays?"), not trivia (no years, author names, benchmark numbers). Mark `core: true` for questions about concepts that recur later (they will be used for spaced review). Distractors must be plausible.

## 8. When you finish
Validate JSON (`python3 -m json.tool`), SVG (XML parse), and word counts (`wc -w`). Report back in ≤15 lines: files written, word counts, any paper without free full text, any unplanned concepts added, anything uncertain. Do not paste the summaries in your reply.
