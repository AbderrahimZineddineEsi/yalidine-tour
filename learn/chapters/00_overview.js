/**
 * Map of the Project + Chapter 0: How to use this site
 */

import { badgeHTML, renderMathIn, termLink } from "../widgets/badges.js";
import { renderPipelineSVG } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_0_META = {
  id: "ch0",
  title: "Ch 0 · How to use this site",
  sections: [
    { id: "ch0-guide", title: "0.1 LIVE vs RECORDED & 60s tour" },
  ],
};

export function renderProjectMapAndCh0(root, ctx) {
  const { recorded, health, markDone, navTo } = ctx;
  const srcCmp = recorded.source_comparison;
  const refCmp = recorded.reference_comparison;
  const ana30 = recorded.analysis_30runs;
  const etaMet = recorded.eta_model_metrics;

  const row2mGa2opt = ana30?.table?.find((r) => r.budget_tag === "2m" && r.method === "ga_2opt");
  const row2mGa = ana30?.table?.find((r) => r.budget_tag === "2m" && r.method === "ga");
  const row2mMemNsga = ana30?.table?.find((r) => r.budget_tag === "2m" && r.method === "memetic_nsga2");
  const lbKm = refCmp?.ils_dist?.dfj_lp_lb_km;
  const refKm = refCmp?.ils_dist?.cost;
  const gbmOriginMape = etaMet?.cv_summary?.origin?.gbm?.mape_pct_mean;
  const osrmOriginMape = etaMet?.cv_summary?.origin?.identity?.mape_pct_mean;

  const hero = document.createElement("section");
  hero.id = "project-map";
  hero.className = "hero-card";
  hero.innerHTML = `
    <span class="hero-kicker">Interactive Project Defense Guide</span>
    <h1>Optimizing a 201-Agency Tour Across Algeria</h1>
    <p class="hero-lead">
      Every concept in this AI mini-project is taught visually first and backed by the real Python code in
      <code>src/tsp/</code> and the real 201-agency Yalidine dataset. Click any stage in the pipeline to jump straight to it.
    </p>
    <div id="pipelineDiagramWrap" class="pipeline-wrap"></div>
    <div class="badge-row" style="margin-top:12px">
      ${badgeHTML({
        kind: "recorded",
        text: "Pipeline metrics loaded from results/*.json",
        detail: `Best-known ${refKm ? refKm.toFixed(2) : "—"} km · LP LB ${lbKm ? lbKm.toFixed(2) : "—"} km`,
      })}
    </div>
  `;
  root.appendChild(hero);

  const pipelineNodes = [
    { chapterLabel: "Ch 1", title: "1. ATSP Problem", metric: "201 agencies · 55 wilayas", targetId: "ch1-scenario", ready: true },
    { chapterLabel: "Ch 2", title: "2. Road Matrices", metric: `${srcCmp?.osrm_full_matrix?.valid_off_diagonal_pairs?.toLocaleString() || "40,200"} OSRM pairs`, targetId: "ch2-agencies", ready: true },
    { chapterLabel: "Ch 3", title: "3. ETA Model", metric: `MAPE ${osrmOriginMape?.toFixed(2) || "9.64"}% → ${gbmOriginMape?.toFixed(2) || "3.91"}%`, targetId: "ch3-target", ready: true },
    { chapterLabel: "Ch 4", title: "4. Plain GA", metric: `2M mean ${row2mGa ? Math.round(row2mGa.mean_km).toLocaleString() : "13,010"} km`, targetId: "ch4-foundations", ready: true },
    { chapterLabel: "Ch 5", title: "5. GA + 2-opt", metric: `2M mean ${row2mGa2opt ? row2mGa2opt.mean_km.toFixed(1) : "12,251.8"} km`, targetId: "ch5-landscape", ready: true },
    { chapterLabel: "Ch 6", title: "6. Pilot Tuning", metric: "pop=30 vs pop=100", targetId: "ch6-protocol", ready: true },
    { chapterLabel: "Ch 7", title: "7. NSGA-II", metric: `Memetic HV ${row2mMemNsga ? row2mMemNsga.mean_hv_norm.toFixed(3) : "0.983"}`, targetId: "ch7-dominance", ready: true },
    { chapterLabel: "Ch 8", title: "8. LB & REF", metric: `Gap ≤ ${refCmp?.ils_dist?.gap_to_lb_pct?.toFixed(2) || "1.03"}%`, targetId: "ch8-yardstick", ready: true },
    { chapterLabel: "Ch 9", title: "9. 30-Run Stats", metric: "Wilcoxon & Cliff's δ", targetId: "ch9-protocol", ready: true },
    { chapterLabel: "Ch 10", title: "10. Defense Q&A", metric: "Oral exam prep", targetId: "ch10-story", ready: true },
  ];
  renderPipelineSVG(hero.querySelector("#pipelineDiagramWrap"), pipelineNodes, (tid) => navTo(tid));

  // Chapter 0 Header
  const chHead = document.createElement("div");
  chHead.id = "ch0";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 0</span>
    <h2>How to Use This Site</h2>
    <p>Nothing here is a fake animation: every Run button calls the real solver or an exact JS port.</p>
  `;
  root.appendChild(chHead);

  const sec = document.createElement("section");
  sec.id = "ch0-guide";
  sec.className = "lesson-section";
  sec.innerHTML = `
    <div class="section-head">
      <h3>0.1 LIVE vs RECORDED &amp; The Project in 60 Seconds</h3>
      <span class="section-done-pill" data-done-pill="ch0-guide">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How can I tell whether a number or plot on this page was just computed for me or loaded from the saved 30-run experiments?
    </div>

    <p>
      Every widget and result table carries one of two badges so you always know its source:
    </p>
    <div class="badge-row">
      ${badgeHTML({
        kind: "live",
        text: "computed just now by src/tsp/...",
        detail: `Numba JIT warmed in ${health?.jit_warmup_s ?? "—"} s`,
      })}
      ${badgeHTML({
        kind: "recorded",
        text: "from results/analysis_30runs.json",
        detail: "180 runs · 30 seeds × 2 budgets",
      })}
    </div>
    <p>
      <strong>LIVE</strong> means the local Python server (<code>scripts/serve_learn.py</code>) or an exact JS port just executed the code on your inputs.
      <strong>RECORDED</strong> means the result was read straight from <code>results/*.json</code> for experiments too slow to re-run in the browser (like the 180-run 30-seed suite or 10-minute OR-Tools runs).
    </p>

    <details class="deeper-box">
      <summary>Go deeper: Why did the server warm up Numba JIT at startup?</summary>
      <div class="deeper-body">
        Our hot loops in <code>src/tsp/evaluate.py</code> and <code>src/tsp/local_search.py</code> use ${termLink("jit", "Numba JIT")} (<code>@njit</code>).
        The very first call compiles Python to machine code—in Report 3, a cold-JIT 2M GA run appeared to take <strong>25.47 s</strong> instead of <strong>7.62 s</strong> warm!
        <code>serve_learn.py</code> runs a tiny dummy warmup on startup (taking <code>${health?.jit_warmup_s ?? "—"} s</code>) so your live runs measure true compute speed.
      </div>
    </details>

    <div class="step-label">The Project in 60 Seconds (Loaded Live from JSON)</div>
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-label">Network</div>
        <div class="stat-val">201</div>
        <div class="stat-sub">Yalidine agencies · 55 wilayas</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">ETA Calibration</div>
        <div class="stat-val">${osrmOriginMape ? osrmOriginMape.toFixed(2) : "9.64"}% → ${gbmOriginMape ? gbmOriginMape.toFixed(2) : "3.91"}%</div>
        <div class="stat-sub">Origin-CV MAPE (OSRM → GBM)</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Plain GA (2M mean)</div>
        <div class="stat-val">${row2mGa ? row2mGa.mean_km.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "13,010.0"} km</div>
        <div class="stat-sub">30 seeds · pop=100</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">GA + 2-opt (2M mean)</div>
        <div class="stat-val">${row2mGa2opt ? row2mGa2opt.mean_km.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "12,251.77"} km</div>
        <div class="stat-sub">Seed 3 hit ${row2mGa2opt ? row2mGa2opt.best_km.toFixed(2) : "12,237.53"} km</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">DFJ Lower Bound</div>
        <div class="stat-val">${lbKm ? lbKm.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "12,112.55"} km</div>
        <div class="stat-sub">Optimality gap ≤ ${refCmp?.ils_dist?.gap_to_lb_pct?.toFixed(2) ?? "1.03"}%</div>
      </div>
    </div>

    <details class="deeper-box">
      <summary>How to launch &amp; keyboard shortcuts</summary>
      <div class="deeper-body">
        Launch anytime with: <code>uv run python scripts/serve_learn.py --port 8770</code>.<br />
        Your progress checkmarks (✓) and light/dark theme preference are saved locally in <code>localStorage</code>.
        Hover or focus any <dfn class="term" tabindex="0" data-term="atsp">dotted term</dfn> to see its glossary definition, or press <strong>Glossary</strong> in the top bar.
      </div>
    </details>

    <div data-quiz-slot></div>

    <div class="section-nav">
      <span></span>
      <button type="button" class="btn btn-primary" data-nav-target="ch1-scenario">Next: Ch 1.1 The 201 Agencies →</button>
    </div>
  `;
  root.appendChild(sec);

  sec.querySelector("[data-nav-target]").addEventListener("click", (e) => {
    navTo(e.currentTarget.getAttribute("data-nav-target"));
  });

  mountQuiz({
    container: sec.querySelector("[data-quiz-slot]"),
    sectionId: "ch0-guide",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "A classmate reports two 2M-evaluation Plain GA runs: Run A took 25.47 s and Run B took 7.62 s on the exact same machine and seed. What is the most likely explanation?",
        options: [
          "Run A used raw OSRM durations while Run B used the smaller calibrated ETA matrix.",
          "Run A included Numba's one-time @njit compilation overhead on the initial call.",
          "Run B skipped clone evaluations while Run A re-evaluated every elite individual.",
          "Run A hit Evaluator's budget exception and re-executed from generation zero.",
        ],
        answer: 1,
        explanation: "Both runs execute identical work; the ~18 s difference came from cold Numba JIT compilation on the very first run, which is why serve_learn.py warms up @njit functions at startup.",
      },
      {
        prompt: "Why does the site display RECORDED badges for the 30-run tables instead of running all 180 runs live when you click a button?",
        options: [
          "Running 180 runs across 200k and 2M budgets takes ~10 minutes, so results/*.json keeps the UI fast.",
          "The browser limits /api/run to one call per session, so multi-seed curves must be pre-cached.",
          "The 30-run JSONs came from Google's cloud solver and cannot be reproduced locally offline.",
        ],
        answer: 0,
        explanation: "Heavy multi-seed experiments (~10 minutes on 8 cores) are loaded from results/*.json and explicitly badged RECORDED, whereas single runs and small samples execute LIVE.",
      },
    ],
  });

  renderMathIn(sec);
}
