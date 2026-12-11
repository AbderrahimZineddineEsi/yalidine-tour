# Routing Optimization Study Pack: Multi-Day Tours, Hotels, Time Windows, Multiple Objectives

A one-week, self-paced study plan covering the state of the art in metaheuristics for rich vehicle routing problems. It is built to prepare the design of a multi-day solver: one vehicle, opening hours, overnight hotel stops, driving limits and 3 objectives.

**26 short summaries** of foundational and 2020–2026 papers, written in plain English with diagrams. It also includes **quizzes with spaced review** and a **searchable glossary**.

## Start here
1. Open **[`site/index.html`](site/index.html)** in any browser. It is one offline file that works on a laptop or tablet.
   - **Plan**: 7 days, with checkboxes and progress.
   - **Papers**: each summary, with tap-to-define glossary terms.
   - **Quiz**: the day's session, review of earlier days, "my mistakes".
   - **Glossary**: search any concept and jump to the paper that teaches it.
2. Read **[`READING_GUIDE.md`](READING_GUIDE.md)**: how each day works, why this order, and the papers still to get.
3. For annotating on a tablet, use the PDFs in **[`pdf/`](pdf/)**. `ALL_IN_READING_ORDER.pdf` has everything in one file.

## What's inside
| Folder | Content |
|---|---|
| `summaries/` | the 26 summaries (Markdown), one per paper, with a "why read this" box on top |
| `figures/` | SVG diagrams used by the summaries |
| `data/quiz/`, `data/glossary/` | quiz questions and glossary entries, one file per paper |
| `site/` | the built study site (single HTML file) |
| `pdf/` | built PDFs: reading guide, every summary, glossary, all-in-one |
| `papers/` | original paper PDFs, **kept local only** (copyright). [`papers/SOURCES.md`](papers/SOURCES.md) has a link for each one |
| `_build/` | build script, styles, and the writer's style guide |

## Rebuild after editing
From this folder:
```
uv run --with markdown --with weasyprint python _build/build.py
```
This regenerates `site/index.html` and `pdf/`. Quiz progress is stored in the browser (localStorage), so each device keeps its own.

## Notes
- The summaries are study aids, not replacements for the papers. They skip the math and the benchmark tables on purpose, and point to the original for details.
- Items marked **"Paywalled — written from the abstract"** are short cards. They are listed in the reading guide so they can be read later.
