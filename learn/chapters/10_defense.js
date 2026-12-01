/**
 * Chapter 10: Putting It Together — Summary, Oral Defense Q&A & Level 2 Future Work
 */

import { makeBadge, renderMathIn } from "../widgets/badges.js";

export const CHAPTER_10_META = {
  id: "ch10",
  title: "Ch 10 · Defense & synthesis",
  sections: [
    { id: "ch10-story", title: "10.1 The story in 5 sentences" },
    { id: "ch10-qa", title: "10.2 Explain it to your teacher (20 Q&As)" },
    { id: "ch10-level2", title: "10.3 Limitations & Level 2 (not done yet)" },
  ],
};

const ORAL_QA = [
  { cat: "Problem & Data", q: "Why is this an Asymmetric TSP instead of a regular symmetric TSP?", a: "Real road matrices have one-way streets and different highway ramps (0.91% distance, 1.09% OSRM time asymmetry), and our ML-calibrated ETA model raises travel-time asymmetry to 3.16%." },
  { cat: "Problem & Data", q: "How did you verify the coordinates scraped from Yalidine's website?", a: "200/201 GPS links came directly from Yalidine's table, checked by a 500 km sanity rule against wilaya capitals. That caught agency #23 (Biskra) mispinned 964 km away in Illizi, which we re-geocoded via Nominatim at 1 req/s." },
  { cat: "Problem & Data", q: "Why use OSRM + an 8,205-pair Google sample instead of calling Google for all 40,200 pairs?", a: "Google Routes API's free tier caps at 10,000 elements/month. We used free OSRM for the full 201×201 matrix and designed a stratified 90×100 Google sample (8,205 usable off-diagonal pairs) under a hard 9,000-element guard." },
  { cat: "ETA & Leakage", q: "Why predict log(google / osrm) instead of raw travel seconds?", a: "Trips span 5 minutes to 39 hours. Raw-second MSE ignores short urban hops, whereas log-ratio balances relative percentage error across all scales. Predictions are clipped to [0.5, 2.0]." },
  { cat: "ETA & Leakage", q: "Why did you use GroupKFold by origin/destination instead of standard K-Fold?", a: "In our 90×100 grid, each city appears ~91 times. Random K-Fold leaks city-specific coordinates and snap distances across train/test. GroupKFold holds out entire cities together, proving generalization from 9.64% to 3.91% MAPE." },
  { cat: "ETA & Leakage", q: "How much did ETA calibration change a real tour?", a: "On our baseline seed-0 Plain GA tour, total driving time rose from 242.42 h (OSRM) to 262.99 h (+20.57 h, +8.5%) because OSRM was ~24% too fast on the tour's many short northern urban hops." },
  { cat: "GA & Memetic", q: "Why count evaluations instead of wall-clock seconds?", a: "Wall-clock time depends on CPU, implementation language, and cold-JIT artifacts (25.47 s cold vs 7.62 s warm). Counting evaluations (1.0 per full tour, 1/n per O(1) move check) makes comparisons hardware-independent and reproducible." },
  { cat: "GA & Memetic", q: "Why did Plain GA lose to simple Nearest Neighbour at 200k evaluations?", a: "Plain GA starts from ~98,000 km random tours and OX1 preserves relative order while breaking local road edges, so 200k evals only reaches 15,567 km vs NN's 14,035 km. Adding 2-opt fixes this immediately (12,295 km mean at 200k)." },
  { cat: "GA & Memetic", q: "Why did inversion beat swap and insertion mutations?", a: "Inversion reverses a segment, altering only 2 boundary links (a random 2-opt untangling move), whereas insertion breaks 3 links and swap breaks up to 4 links—destroying twice as many good road legs." },
  { cat: "GA & Memetic", q: "Why did skip_clones=True save 438 km on Plain GA?", a: "With pc=0.9 and pm=0.3, (1−0.9)(1−0.3)=7% of children (plus same-parent picks) are exact parent copies. Inheriting parent cost for free puts those saved evals into genuinely new tours." },
  { cat: "GA & Memetic", q: "Why can't you use the symmetric 2-opt delta formula on an ATSP?", a: "Reversing segment [i..j] also reverses every inner edge inside [i..j]. We precompute cumulative fwd (forward) and bwd (backward) prefix arrays so our 2-opt delta check computes both boundary and inner asymmetry changes in O(1) time." },
  { cat: "GA & Memetic", q: "Why does each 2-opt check cost 1/n evaluations?", a: "A full tour evaluation sums n=201 edges (cost 1.0). An O(1) delta check inspects a constant handful of edges (~1/n of a full tour), making the 1/n charge fair under the shared evaluation budget." },
  { cat: "GA & Memetic", q: "Why did GA + 2-opt + Or-opt score worse than GA + 2-opt at 200k/2M?", a: "Full Or-opt (L=1..3) costs ~120,000 checks (~600 evals) per child, starving the GA down to ~18 generations in 2M evals vs ~75 for 2-opt alone." },
  { cat: "GA & Memetic", q: "Why did pop=30 help Plain GA at 200k, hurt it at 2M, yet win at both for GA+2-opt?", a: "At 200k, pop=30 buys 3× more generations; at 2M without local search, pop=30 collapses prematurely into one valley. In GA+2-opt, 2-opt repairs every OX1 hybrid into a distinct local optimum, so pop=30 buys 3.5× more generations without collapsing." },
  { cat: "NSGA-II", q: "Why is the Level 1 Pareto front relatively small?", a: "OSRM distance and calibrated ETA have correlation r = 0.9890—short routes are usually also fast. Even so, LKH-3 extremes span 294.4 km vs 2.40 h, and Memetic NSGA-II recovers HV_norm = 0.990 (vs 0.602 for Plain NSGA-II on seed 0)." },
  { cat: "NSGA-II", q: "How does Memetic NSGA-II run 2-opt when there are two objectives?", a: "It precomputes 11 normalized scalarized matrices W_w = w·D_norm + (1−w)·T_norm for w ∈ {0, 0.1, ..., 1}. Each child picks a random w for O(1) 2-opt, then evaluates both true objectives." },
  { cat: "Bounds & Stats", q: "Why not just use LKH-3 instead of writing a GA?", a: "LKH-3 is a specialized ATSP solver (our reference yardstick, hitting 12,237.528 km). The project goal is to study evolutionary/memetic search—and Level 2's complex multi-day schedule constraints cannot be fed straight into standard LKH-3, whereas our GA + decoder handles them naturally." },
  { cat: "Bounds & Stats", q: "What does '+1.03% from the DFJ lower bound' actually prove?", a: "Because 12,112.554 km is a proven LP relaxation lower bound, no valid 201-agency tour can be shorter. Therefore 12,237.528 km (hit by LKH-3, ILS, and GA+2-opt seed 3) is guaranteed at most 1.03% above the true global optimum." },
  { cat: "Bounds & Stats", q: "Why use Wilcoxon and Mann–Whitney instead of a t-test, and why report Cliff's δ?", a: "Tour costs near the lower bound are skewed and bounded, violating normality. Non-parametric rank tests handle skewness, and Cliff's δ reports effect magnitude (−1.000 = complete dominance) separately from p-value significance." },
  { cat: "Bounds & Stats", q: "Is your comparison with OR-Tools fair?", a: "Yes—when we tuned OR-Tools to CHRISTOFIDES + 10,000 scaling it reached 12,280.76 km (better than default 12,513 km). It trails specialized ATSP solvers slightly because OR-Tools is a general VRP toolkit designed for rich constraints." },
];

export function renderChapter10(root, ctx) {
  const { recorded, markDone, navTo } = ctx;
  const ana30 = recorded.analysis_30runs;
  const refCmp = recorded.reference_comparison;

  const chHead = document.createElement("div");
  chHead.id = "ch10";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 10</span>
    <h2>Putting It Together &amp; Defending Your Project</h2>
    <p>The entire project narrative in 5 sentences, 20 oral-exam questions with model answers, and Level 2 future work.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 10.1 The Story in 5 Sentences
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch10-story";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>10.1 The Story in 5 Sentences</h3>
      <span class="section-done-pill" data-done-pill="ch10-story">In progress</span>
    </div>

    <div class="widget-box" style="line-height:1.75">
      <p style="margin:0 0 8px"><strong>1. Real Data:</strong> We built a clean 201-agency, 55-wilaya Algerian ATSP dataset with OSRM road matrices and calibrated OSRM travel times against an 8,205-pair Google sample using a leak-free <code>GroupKFold</code> GBM (cutting origin-CV MAPE from <strong>9.64% to 3.91%</strong>).</p>
      <p style="margin:0 0 8px"><strong>2. Why Plain GA Struggles:</strong> Because OX1 breaks local road edges, Plain GA at 200k evals (15,238 km 30-seed mean) trails even greedy Nearest Neighbour (14,035 km) and plateaus around 13,010 km at 2M.</p>
      <p style="margin:0 0 8px"><strong>3. Memetic Breakthrough:</strong> Hybridizing the GA with $O(1)$ prefix-sum asymmetric 2-opt (charged fairly at $1/n$ evals per check) and tuning <code>pop=30</code> slashes cost to <strong>12,251.77 km mean</strong> at 2M, with seed 3 hitting <strong>${ana30?.table?.find((r) => r.budget_tag === "2m" && r.method === "ga_2opt")?.best_km?.toFixed(2) ?? "12,237.53"} km</strong>.</p>
      <p style="margin:0 0 8px"><strong>4. Proven Yardsticks:</strong> An exact DFJ cutting-plane LP lower bound (<strong>${refCmp?.ils_dist?.dfj_lp_lb_km?.toFixed(2) ?? "12,112.55"} km</strong>) and independent reference solvers (LKH-3 &amp; Multi-Start ILS at <strong>12,237.53 km</strong>) prove our memetic GA is within <strong>1.03%–1.15%</strong> of the unknown global optimum (Wilcoxon $p = 1.86 \\times 10^{-9}$, Cliff's $\\delta = -1.000$).</p>
      <p style="margin:0"><strong>5. Multi-Objective Trade-off:</strong> Memetic NSGA-II over 11 scalarized weights recovers the full <strong>294 km / 2.40 h</strong> Level 1 trade-off (aggregated <code>HV_norm = 0.9977</code>), completely dominating Plain NSGA-II.</p>
    </div>

    <div class="badge-row">${makeBadge({ kind: "recorded", text: "Saved 30-run & reference benchmark", detail: "Verified project summary" }).outerHTML}</div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch9-mini-exp">← Prev: Ch 9.3 Mini-Experiment</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch10-qa">Next: 10.2 Teacher Q&amp;A →</button>
    </div>
  `;
  root.appendChild(sec1);
  markDone("ch10-story");

  // =========================================================================
  // 10.2 Explain It to Your Teacher (20 Q&As)
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch10-qa";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>10.2 "Explain It to Your Teacher": 20 Oral-Exam Questions</h3>
      <span class="section-done-pill" data-done-pill="ch10-qa">In progress</span>
    </div>
    <p style="color:var(--text-secondary)">Try answering each question out loud first, then click to reveal the exact project-backed explanation.</p>
    <div class="widget-toolbar">
      <div class="widget-controls">
        <label>Topic filter
          <select id="c10QaCat">
            <option value="all" selected>All 20 questions</option>
            <option value="Problem & Data">Problem &amp; Data</option>
            <option value="ETA & Leakage">ETA &amp; Leakage</option>
            <option value="GA & Memetic">GA &amp; Memetic</option>
            <option value="NSGA-II">NSGA-II</option>
            <option value="Bounds & Stats">Bounds &amp; Stats</option>
          </select>
        </label>
        <button type="button" class="btn btn-chip" id="c10ExpandAll">Expand All</button>
      </div>
    </div>
    <div id="c10QaList"></div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch10-story">← Prev: 10.1 Story</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch10-level2">Next: 10.3 Limitations &amp; Level 2 →</button>
    </div>
  `;
  root.appendChild(sec2);

  function renderQAs() {
    const cat = sec2.querySelector("#c10QaCat").value;
    const list = ORAL_QA.filter((item) => cat === "all" || item.cat === cat);
    const wrap = sec2.querySelector("#c10QaList");
    wrap.innerHTML = list
      .map(
        (item, idx) => `
      <details class="deeper-box">
        <summary><span class="toc-milestone-tag" style="margin-right:6px">${item.cat}</span> ${idx + 1}. ${item.q}</summary>
        <div class="deeper-body">${item.a}</div>
      </details>`
      )
      .join("");
    wrap.querySelectorAll("details").forEach((d) => {
      d.addEventListener("toggle", () => { if (d.open) markDone("ch10-qa"); });
    });
  }
  sec2.querySelector("#c10QaCat").addEventListener("change", renderQAs);
  sec2.querySelector("#c10ExpandAll").addEventListener("click", () => {
    sec2.querySelectorAll("#c10QaList details").forEach((d) => { d.open = true; });
    markDone("ch10-qa");
  });
  renderQAs();

  // =========================================================================
  // 10.3 Limitations & Level 2 (NOT DONE YET)
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch10-level2";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>10.3 Limitations &amp; Level 2 Multi-Day Schedule (NOT DONE YET)</h3>
      <span class="section-done-pill" data-done-pill="ch10-level2">In progress</span>
    </div>

    <div class="predict-box">
      <strong>Status Warning — NOT DONE YET:</strong> Everything implemented and measured in this repo so far is <strong>Level 1</strong> (pure asymmetric TSP). Level 2 below is the planned next phase (not implemented in this repo).
    </div>

    <p>
      <strong>Current Level 1 Limitations:</strong>
    </p>
    <ul>
      <li>Google's <code>TRAFFIC_UNAWARE</code> sample models free-flow / typical travel without live rush-hour congestion.</li>
      <li>Level 1 assumes the CEO drives non-stop for 206+ hours without sleeping, service stops, or agency closing hours.</li>
    </ul>

    <p>
      <strong>Planned Level 2 Architecture (Future Work):</strong> Keep the exact permutation chromosome, and add a <em>route-first, split-second decoder</em> incorporating daily driving limits, per-agency service times, opening hours, Algerian weekends (Friday/Saturday), and overnight hotel stops (including Saharan stops), optimizing <strong>total days vs total km</strong> with NSGA-II.
    </p>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch10-qa">← Prev: 10.2 Teacher Q&amp;A</button>
      <button type="button" class="btn btn-primary" data-nav-target="app-glossary">Next: Appendix &amp; Cheat Sheet →</button>
    </div>
  `;
  root.appendChild(sec3);
  markDone("ch10-level2");

  for (const s of [sec1, sec2, sec3]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
