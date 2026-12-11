---
title: "Reading guide — Level 2 study week"
---

# Your Level 2 study week

**Goal of this week:** know the field well enough to **design the Level 2 solver yourself**: pick the encoding, the decoder, the search engine and the multi-objective strategy, and defend each choice in a discussion.
You do not need the math or the benchmark tables. You need the **ideas, the workflows and the trade-offs**.

> [!KEY]
> This guide replaces the old Gemini library. The papers were re-chosen from scratch for your goal. Some old ones stayed because they really are foundations, many were dropped, and new 2020–2026 ones were added. Every summary is written for you: it assumes only Level 1 plus what earlier days taught you.

## How each day works (≈ 4–5 h)
1. **Read** the day's summaries in order (site or PDF on your tablet). Each one starts with **"Why read this"**, so you know what to look for.
2. **Close it and write 3 lines** in your notes: *the problem, the big idea, what I'd take for Level 2*. If you can't, that's the part to re-read.
3. **Do the day quiz** in the site. It also brings back questions from earlier days (spaced review), so the important concepts (Split, SWAP*, time warp, labels…) keep coming back until they stick.
4. Anything fuzzy → **Glossary** search. Every term links to the paper that teaches it.

The original PDF is always one click away, but you don't need to open it. Open it only if a figure or a step makes you curious.

## The 7 days and why this order

| Day | Theme | After this day you can… |
|---|---|---|
| 1 | **Vocabulary + the backbone idea** | speak "VRP", and explain how one permutation becomes many routes (Split) |
| 2 | **The SOTA engine: HGS** | explain why HGS wins: diversity, infeasible search, SWAP*, time windows |
| 3 | **Time** | evaluate a fixed visiting order against opening hours, waiting and multiple windows; know why PyVRP moved to ILS |
| 4 | **Hotels / overnight stops** | model the night stops and know the main ways papers decide them |
| 5 | **The decoder + drivers** | design a labeling decoder that schedules days, hotels and breaks, and reason about 1 vs 2–3 drivers |
| 6 | **The other SOTA family + the frontier** | compare HGS with ruin-and-recreate (SISR), and judge LLM and neural claims honestly |
| 7 | **Multiple objectives** | choose between NSGA-II, ε-constraint and Pareto local search, and measure a front properly |

The order builds like a solver. First the **words**, then the **search engine**, then **time**, then **hotels**, then the **decoder** that joins them, then **alternatives**, then **many objectives**. The capstone on Day 7 puts all the pieces on one table as design options. **Try to draft your own architecture before reading it.**

Cards pages ("paywalled — written from the abstract") are papers you should *know exist* but can't read for free. **ESI SBA may give you access through SNDL** (Algeria's national online documentation system). Ask the library. If you get the PDFs, those summaries can be upgraded later.

## Papers still to get (don't forget)
These are summarized as **short cards** for now. When you reach that day, try to get the full text. Then tell me, and I'll upgrade the summary.

| Day | Item | Paper | Status | Where |
|---|---|---|---|---|
| 3 | 08 | Hoogeboom, Dullaert, Lai, Vigo 2020, *VRP with multiple time windows* (Transp. Sci.) | **free**, blocked for scripts | [Bologna PDF](https://cris.unibo.it/bitstream/11585/796614/4/VRPMTW_2018October4.pdf) · [CORE](https://core.ac.uk/download/387931279.pdf) → save as `study/papers/08_Hoogeboom_2020.pdf` |
| 4 | 12c | Lu, Benlic & Wu 2018, optimal hotel selection DP (C&OR) | paywalled | [doi 10.1016/j.cor.2017.09.008](https://doi.org/10.1016/j.cor.2017.09.008) |
| 4 | 12c | Baltz et al. 2015, TSP with multiple time windows & hotel selection (JORS) | paywalled | [doi 10.1057/jors.2014.17](https://doi.org/10.1057/jors.2014.17) |
| 4 | 12c | Sousa et al. 2021, hybrid ILS for TSPHS (C&OR) | paywalled | [doi 10.1016/j.cor.2021.105229](https://doi.org/10.1016/j.cor.2021.105229) |
| 4 | 12c | Roboredo et al. 2024, exact optima for TSPHS (C&IE) | paywalled; free preprint may exist | [doi 10.1016/j.cie.2024.110467](https://doi.org/10.1016/j.cie.2024.110467) · [SSRN](https://doi.org/10.2139/ssrn.4736943) |
| 6 | 17 | Christiaens & Vanden Berghe 2020, SISR: final journal version | we use the free 2016 tech report | [Lirias](https://lirias.kuleuven.be/retrieve/512754) (report) |
| 6 | 22 | Castro-Gutierrez, Landa-Silva, Moreno Pérez 2011, real-world MO vehicle routing | **free**, blocked for scripts | [Nottingham eprints](https://eprints.nottingham.ac.uk/32601) |
| 7 | 23c | Ataei, Divsalar, Saberi 2024, bi-objective OPHS (Inf. Tech. Manag.) | paywalled | [doi 10.1007/s10799-022-00377-5](https://doi.org/10.1007/s10799-022-00377-5) |
| 7 | 23c | Jozefowiez, Semet, Talbi 2008, MO vehicle routing survey (EJOR) | paywalled | [doi 10.1016/j.ejor.2007.05.055](https://doi.org/10.1016/j.ejor.2007.05.055) |

The original PDFs of the other papers are kept **on this computer only** (`study/papers/`), because the GitHub repo is public. Their links are in `study/papers/SOURCES.md`.

## Is this worth a week? (honest answer)
- **What already exists:** companies like Google (Route Optimization API), PTV, Descartes, OptimoRoute and Routific, and free libraries like **OR-Tools** and **PyVRP**, already solve delivery routing with time windows and driver breaks very well. A from-scratch student solver will **not** beat them on standard delivery problems, and a company would usually start from those tools.
- **Where your work can matter:** the *unusual structure* is multi-day, overnight-stop choice, local calendars, crew size and three conflicting costs. Off-the-shelf tools handle it poorly or need heavy custom modeling. Being the person who can **model a messy real problem and build or adapt the decoder and search for it** is the valuable skill, more than the code itself.
- **Career value:** this is the core skill set of **optimization / operations-research engineers** (logistics, e-commerce delivery, airlines and crew scheduling, field-service and technician planning, energy). It is rarer than "train a model", and it combines well with ML. In Algeria, delivery and field-service companies mostly plan manually or with generic tools. That is a real opportunity, but you would sell **modeling + integration** (often on top of OR-Tools/PyVRP), not a new algorithm.
- **Research value:** a well-built decoder plus an honest benchmark can become a paper or a strong master's or PhD application. We'll judge the "gap" after this week, once you know the field.

## Advice
- **Aim for "I can explain it", not "I read it".** If you can't explain a step in 2 sentences, re-read only that step.
- **Don't skip the quizzes**, especially the open questions. Recall is where the learning happens.
- Each summary ends with **"For your Level 2"**. Keep a running list in your notes: *ideas I'd use / ideas that don't transfer*. By Day 7, that list is your design document.
- Keep the old Gemini folders out of sight so you don't mix versions.
- After the week, come back and **tell me the architecture**. I'll challenge it, then we build.
