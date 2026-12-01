/**
 * Chapter 9: Experimental Methodology & Non-Parametric Statistics
 */

import { makeBadge, renderMathIn } from "../widgets/badges.js";
import { drawBandCurveChart, drawBoxPlot } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_9_META = {
  id: "ch9",
  title: "Ch 9 · 30-run statistics",
  sections: [
    { id: "ch9-protocol", title: "9.1 30 paired seeds & boxplots" },
    { id: "ch9-wilcoxon", title: "9.2 Wilcoxon, Mann-Whitney & Cliff's δ" },
    { id: "ch9-mini-exp", title: "9.3 Live 5-seed mini-experiment" },
  ],
};

export function renderChapter9(root, ctx) {
  const { recorded, markDone, navTo } = ctx;
  const ana30 = recorded.analysis_30runs;

  const chHead = document.createElement("div");
  chHead.id = "ch9";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 9</span>
    <h2>Experimental Methodology &amp; Non-Parametric Statistics</h2>
    <p>Why 1 run is luck, how 30 paired seeds give statistical power, and how Wilcoxon + Cliff's $\\delta$ prove significance and magnitude.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 9.1 30 Paired Seeds, Boxplots & Mean±Std Convergence
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch9-protocol";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>9.1 Why 30 Independent Seeds, Equal Budgets &amp; Boxplots / Convergence</h3>
      <span class="section-done-pill" data-done-pill="ch9-protocol">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why isn't running each algorithm once on seed 0 enough to conclude which algorithm is better?
    </div>

    <p>
      Stochastic metaheuristics can get lucky or unlucky on a single seed. Running <strong>30 independent seeds (<code>0..29</code>)</strong> at equal budgets (200k and 2M) lets us report
      <strong>best, mean, median, std, and worst</strong>—and pairing seed $s$ across methods removes initial-RNG luck when testing paired differences!
    </p>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Boxplot Budget
            <select id="c9BoxBudget">
              <option value="200k">200k evaluations</option>
              <option value="2m" selected>2M evaluations</option>
            </select>
          </label>
          <label>Convergence View
            <select id="c9CurveZoom">
              <option value="zoomed" selected>Zoomed (12,050–14,200 km)</option>
              <option value="full">Full (11,800–35,000 km)</option>
            </select>
          </label>
        </div>
      </div>
      <div class="split-2">
        <canvas id="c9BoxCanvas" class="chart-canvas" style="height:270px"></canvas>
        <canvas id="c9BandCanvas" class="chart-canvas" style="height:270px"></canvas>
      </div>
      <div class="badge-row" id="c9PlotBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch8-ladder">← Prev: Ch 8.5 Results Ladder</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch9-wilcoxon">Next: 9.2 Wilcoxon &amp; Cliff's δ →</button>
    </div>
  `;
  root.appendChild(sec1);

  let expData = null;
  function renderExpPlots() {
    if (!expData) return;
    const bTag = sec1.querySelector("#c9BoxBudget").value;
    const zoom = sec1.querySelector("#c9CurveZoom").value;
    drawBoxPlot(sec1.querySelector("#c9BoxCanvas"), {
      title: `30-Seed Cost Distribution (${bTag})`,
      yLabel: "Tour Cost (km)",
      hLines: [
        { y: 12237.53, label: "Best-known (12,237.5)", color: "#fbbf24" },
        { y: 12112.55, label: "LP LB (12,112.6)", color: "#94a3b8" },
      ],
      groups: [
        { label: "Plain GA", values: expData.costs[`ga_${bTag}`], color: "#38bdf8" },
        { label: "NSGA-II", values: expData.costs[`nsga2_${bTag}`], color: "#9467bd" },
        { label: "GA+2opt", values: expData.costs[`ga_2opt_${bTag}`], color: "#4ade80" },
        { label: "Mem NSGA-II", values: expData.costs[`memetic_nsga2_${bTag}`], color: "#ef4444" },
      ],
    });

    const c2m = expData.curves_2m;
    drawBandCurveChart(sec1.querySelector("#c9BandCanvas"), {
      title: `2M Convergence (Mean ± 1 Std, 30 seeds)`,
      yMin: zoom === "zoomed" ? 12050 : 11800,
      yMax: zoom === "zoomed" ? 14200 : 35000,
      hLines: [{ y: 12237.53, label: "Best-known (12,237.5)", color: "#fbbf24" }],
      series: [
        { name: "Plain GA", color: "#38bdf8", meanPts: c2m.ga.mean, upperPts: c2m.ga.upper, lowerPts: c2m.ga.lower },
        { name: "NSGA-II", color: "#9467bd", meanPts: c2m.nsga2.mean, upperPts: c2m.nsga2.upper, lowerPts: c2m.nsga2.lower },
        { name: "GA+2opt", color: "#4ade80", meanPts: c2m.ga_2opt.mean, upperPts: c2m.ga_2opt.upper, lowerPts: c2m.ga_2opt.lower },
      ],
    });
  }

  fetch("/api/recorded/experiments_data")
    .then((r) => r.json())
    .then((d) => {
      expData = d;
      renderExpPlots();
      sec1.querySelector("#c9PlotBadge").appendChild(
        makeBadge({ kind: "recorded", text: "Saved 30-run experiment archive", detail: "30 seeds per method/budget" })
      );
      runSelectedStats();
    });

  sec1.querySelector("#c9BoxBudget").addEventListener("change", () => { renderExpPlots(); markDone("ch9-protocol"); });
  sec1.querySelector("#c9CurveZoom").addEventListener("change", () => { renderExpPlots(); markDone("ch9-protocol"); });
  window.addEventListener("themechange", renderExpPlots);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch9-protocol",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In our 30-run 2M results, GA+2-opt had mean 12,251.77 ± 24.54 km while its median was 12,239.37 km (12.4 km lower!). What does mean > median tell you about those 30 runs?",
        options: [
          "Most seeds cluster near 12,239 km while a few stalled runs around 12,320 km skew right.",
          "More than half of the 30 seeds finished below the 12,112.55 km DFJ LP lower bound.",
          "The 30-seed variance was dominated by seed 3 reaching 12,237.53 km at 2M evals.",
        ],
        answer: 0,
        explanation: "Because tour cost has a hard floor near 12,237.5 km, occasional trapped runs create a positive upper tail—pulling the mean above the median and violating Gaussian symmetry.",
      },
    ],
  });

  // =========================================================================
  // 9.2 Wilcoxon Signed-Rank, Mann-Whitney U & Cliff's Delta
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch9-wilcoxon";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>9.2 Hypothesis Testing Step-by-Step: Wilcoxon, Mann–Whitney U &amp; Cliff's $\\delta$</h3>
      <span class="section-done-pill" data-done-pill="ch9-wilcoxon">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why use non-parametric rank tests instead of a Student's $t$-test—and what do $p = 1.86 \\times 10^{-9}$ and Cliff's $\\delta = -1.000$ actually mean?
    </div>

    <p>
      Tour costs near the lower bound are skewed and bounded below (not a symmetric bell curve), so a standard $t$-test can mislead—instead we use rank-based non-parametric tests:<br />
      • <strong>Null hypothesis $H_0$:</strong> the two methods have the same cost distribution (no systematic difference).<br />
      • <strong>$p$-value:</strong> probability of seeing a rank difference at least this extreme <em>if $H_0$ were actually true</em> (NOT "probability that $H_0$ is true").<br />
      • <strong>Wilcoxon signed-rank (paired):</strong> pairs run $s$ of Method A with run $s$ of Method B ($d_i = A_i - B_i$), ranks $|d_i|$, and sums positive ranks $W^+$ vs negative ranks $W^-$. If all 30 runs of A beat B ($W^+ = 0$), $p = 2 / 2^{30} = \\mathbf{1.863 \\times 10^{-9}}$!<br />
      • <strong>Mann–Whitney U (unpaired):</strong> pools all 30 runs of A and 30 runs of B without pairing by seed and checks whether A's ranks consistently sit lower than B's.<br />
      • <strong>Cliff's $\\delta$ (effect size):</strong> across all $30 \\times 30 = 900$ pairs, fraction where $A &gt; B$ minus $A &lt; B$. Significance ($p$) asks "is the gap real?"; effect size ($\\delta$) asks "how big is it?". $\\delta = -1.000$ means 100% of A's runs beat 100% of B's runs.
    </p>

    <div class="step-label">Play With It: Inspect All 30 Paired Differences &amp; Ranks Live via <code>/api/stats</code></div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Method A
            <select id="c9StatA">
              <option value="ga_2opt_200k">GA + 2-opt (200k)</option>
              <option value="ga_2opt_2m" selected>GA + 2-opt (2M)</option>
              <option value="memetic_nsga2_2m">Memetic NSGA-II (2M)</option>
              <option value="nsga2_2m">Plain NSGA-II (2M)</option>
            </select>
          </label>
          <span>vs</span>
          <label>Method B
            <select id="c9StatB">
              <option value="ga_200k">Plain GA (200k)</option>
              <option value="ga_2m" selected>Plain GA (2M)</option>
              <option value="nsga2_2m">Plain NSGA-II (2M)</option>
              <option value="memetic_nsga2_2m">Memetic NSGA-II (2M)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c9StatBtn">Compute Stats (scipy LIVE)</button>
        </div>
      </div>
      <div class="stat-grid" id="c9StatCards"></div>
      <div class="data-table-wrap" style="max-height:230px;overflow-y:auto">
        <table class="data-table">
          <thead><tr><th>Seed</th><th class="num">A (km)</th><th class="num">B (km)</th><th class="num">Diff (A−B)</th><th class="num">|Diff| Rank</th><th>Sign</th></tr></thead>
          <tbody id="c9StatTable"></tbody>
        </table>
      </div>
      <div class="badge-row" id="c9StatBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch9-protocol">← Prev: 9.1 Boxplots</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch9-mini-exp">Next: 9.3 Live 5-Seed Experiment →</button>
    </div>
  `;
  root.appendChild(sec2);

  async function runSelectedStats() {
    if (!expData) return;
    const ka = sec2.querySelector("#c9StatA").value;
    const kb = sec2.querySelector("#c9StatB").value;
    const resp = await fetch("/api/stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: expData.costs[ka], b: expData.costs[kb], name_a: ka, name_b: kb }),
    });
    const st = await resp.json();
    sec2.querySelector("#c9StatCards").innerHTML = `
      <div class="stat-card"><div class="stat-label">Mean Diff (A−B)</div><div class="stat-val">${st.mean_diff.toFixed(2)} km</div><div class="stat-sub">A=${st.mean_a.toFixed(1)} vs B=${st.mean_b.toFixed(1)}</div></div>
      <div class="stat-card"><div class="stat-label">Wilcoxon p-value</div><div class="stat-val">${st.wilcoxon.p_value.toExponential(3)}</div><div class="stat-sub">W+=${st.wilcoxon.w_plus}, W−=${st.wilcoxon.w_minus}</div></div>
      <div class="stat-card"><div class="stat-label">Mann–Whitney p</div><div class="stat-val">${st.mannwhitney.p_value.toExponential(3)}</div><div class="stat-sub">U = ${st.mannwhitney.u_stat}</div></div>
      <div class="stat-card"><div class="stat-label">Cliff's δ</div><div class="stat-val">${st.cliffs_delta.toFixed(3)}</div><div class="stat-sub">Magnitude: ${st.effect_magnitude}</div></div>
    `;
    sec2.querySelector("#c9StatTable").innerHTML = st.wilcoxon.steps
      .map(
        (r) => `<tr><td class="mono">${r.seed}</td><td class="num">${r.a.toFixed(2)}</td><td class="num">${r.b.toFixed(2)}</td><td class="num">${r.diff >= 0 ? "+" : ""}${r.diff.toFixed(2)}</td><td class="num">${r.rank}</td><td class="mono">${r.sign}</td></tr>`
      )
      .join("");
    const b = sec2.querySelector("#c9StatBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: st.source, detail: `${ka} vs ${kb} (30 seeds)` }));
  }

  sec2.querySelector("#c9StatBtn").addEventListener("click", () => { runSelectedStats(); markDone("ch9-wilcoxon"); });
  sec2.querySelector("#c9StatA").addEventListener("change", () => { runSelectedStats(); markDone("ch9-wilcoxon"); });
  sec2.querySelector("#c9StatB").addEventListener("change", () => { runSelectedStats(); markDone("ch9-wilcoxon"); });

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch9-wilcoxon",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "A p-value of 0.001 between Method A and Method B means:",
        options: [
          "There is a 0.1% probability that Method A and Method B have identical performance (H₀ is true).",
          "Assuming H₀ is true, seeing a rank difference this extreme by chance happens 0.1% of the time.",
          "Method A beats Method B by at least 99.9% in expected tour distance across future seeds.",
        ],
        answer: 1,
        explanation: "A p-value is P(data this extreme | H₀), NEVER P(H₀ | data) and NEVER a measure of effect magnitude—which is why we also report Cliff's δ.",
      },
      {
        prompt: "Comparing 2M GA+2-opt vs 2M Memetic NSGA-II (min dist) gives Wilcoxon p = 0.51 and Cliff's δ = −0.256. How should you defend this in an oral exam?",
        options: [
          "No significant min-distance gap (p=0.51), as Memetic NSGA-II optimizes both goals.",
          "30 paired seeds is statistically too small for Wilcoxon to detect any distance difference.",
          "Cliff's δ = −0.256 proves Memetic NSGA-II scores worse on hypervolume than GA+2-opt.",
        ],
        answer: 0,
        explanation: "Remember: failing to reject H₀ (p = 0.51) means both memetic methods reach virtually the same ~12,251 km distance quality, while Memetic NSGA-II also covers the ETA front!",
      },
    ],
  });

  // =========================================================================
  // 9.3 Live 5-Seed Mini-Experiment
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch9-mini-exp";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>9.3 Live 5-Seed Mini-Experiment (Small Sample Demo)</h3>
      <span class="section-done-pill" data-done-pill="ch9-mini-exp">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Can we reproduce a miniature paired experiment right now across seeds 0..4 and run scipy's tests on the live outputs?
    </div>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Budget per seed
            <select id="c9MiniBudget">
              <option value="100000" selected>100,000 evals (~3 s total for 10 runs)</option>
              <option value="200000">200,000 evals (~6 s total)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c9MiniBtn">Run 5 Paired Seeds (GA vs GA+2-opt LIVE)</button>
        </div>
      </div>
      <div id="c9MiniNote" style="font-size:13px;color:var(--rec-text);margin-bottom:8px">
        Note: n = 5 is a small live demo sample (minimum Wilcoxon two-sided p for n=5 is 2/32 = 0.0625)—that is why the real study used n = 30!
      </div>
      <div class="stat-grid" id="c9MiniStats"></div>
      <div class="badge-row" id="c9MiniBadge"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch9-wilcoxon">← Prev: 9.2 Wilcoxon &amp; Cliff's δ</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch10-story">Next: Ch 10 Putting It Together →</button>
    </div>
  `;
  root.appendChild(sec3);

  sec3.querySelector("#c9MiniBtn").addEventListener("click", async () => {
    const btn = sec3.querySelector("#c9MiniBtn");
    const budget = Number(sec3.querySelector("#c9MiniBudget").value);
    btn.disabled = true;
    btn.textContent = "Running 10 live runs…";
    try {
      const seeds = [0, 1, 2, 3, 4];
      const gaCosts = [];
      const memCosts = [];
      for (const s of seeds) {
        const [g, m] = await Promise.all([
          fetch("/api/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ algorithm: "ga", subset: "all", objective: "dist", seed: s, budget, params: { pop_size: 100 } }),
          }).then((r) => r.json()),
          fetch("/api/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ algorithm: "ga_2opt", subset: "all", objective: "dist", seed: s, budget, params: { pop_size: 30 } }),
          }).then((r) => r.json()),
        ]);
        gaCosts.push(g.best_cost);
        memCosts.push(m.best_cost);
      }
      const st = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ a: memCosts, b: gaCosts, name_a: "GA+2opt (5 seeds)", name_b: "Plain GA (5 seeds)" }),
      }).then((r) => r.json());
      sec3.querySelector("#c9MiniStats").innerHTML = `
        <div class="stat-card"><div class="stat-label">GA+2opt Mean (n=5)</div><div class="stat-val">${st.mean_a.toFixed(1)} km</div><div class="stat-sub">Small live sample</div></div>
        <div class="stat-card"><div class="stat-label">Plain GA Mean (n=5)</div><div class="stat-val">${st.mean_b.toFixed(1)} km</div><div class="stat-sub">Same seeds 0..4</div></div>
        <div class="stat-card"><div class="stat-label">Wilcoxon p (n=5)</div><div class="stat-val">${st.wilcoxon.p_value.toFixed(4)}</div><div class="stat-sub">Cliff's δ = ${st.cliffs_delta.toFixed(3)}</div></div>
      `;
      const b = sec3.querySelector("#c9MiniBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: "10 live runs + scipy.stats", detail: `5 paired seeds at ${(budget / 1000).toFixed(0)}k` }));
      markDone("ch9-mini-exp");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run 5 Paired Seeds (GA vs GA+2-opt LIVE)";
    }
  });

  for (const s of [sec1, sec2, sec3]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
