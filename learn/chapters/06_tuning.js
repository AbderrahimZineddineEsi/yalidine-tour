/**
 * Chapter 6: Parameter Tuning (Symmetric Pilot Studies & pop=30 vs pop=100 Interaction)
 */

import { makeBadge, renderMathIn } from "../widgets/badges.js";
import { drawHorizontalBarChart } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_6_META = {
  id: "ch6",
  title: "Ch 6 · Parameter tuning",
  sections: [
    { id: "ch6-protocol", title: "6.1 Symmetric pilot protocol" },
    { id: "ch6-interactive", title: "6.2 Tuning table & live 3-seed re-run" },
    { id: "ch6-pop30", title: "6.3 Why pop=30 flips between GA & GA+2-opt" },
  ],
};

export function renderChapter6(root, ctx) {
  const { recorded, markDone, navTo } = ctx;
  const tuning = recorded.tuning_summary;

  const chHead = document.createElement("div");
  chHead.id = "ch6";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 6</span>
    <h2>Parameter Tuning: Equal Effort &amp; Budget–Population Trade-offs</h2>
    <p>Why tuning effort must be symmetric, and why <code>pop=30</code> helps Plain GA at 200k yet hurts it at 2M—while winning everywhere for <code>GA + 2-opt</code>.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 6.1 Symmetric Pilot Protocol
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch6-protocol";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>6.1 Symmetric Pilot Protocol (123 Runs, Equal Effort)</h3>
      <span class="section-done-pill" data-done-pill="ch6-protocol">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why would tuning 20 configs for GA+2-opt while leaving Plain GA untuned invalidate the comparison?
    </div>

    <p>
      If you hand-tune one method and leave its rival on default parameters, any win might come from tuning effort rather than the algorithm!
      Starting from the baseline (<code>pop=100, k=3, pc=0.9, pm=0.3, inversion, elitism=2, skip_clones=True</code>), we tested the exact same <strong>13 GA configurations</strong> across seeds <code>0, 1, 2</code> at 200k evaluations on both Plain GA (39 runs) and GA+2-opt, <strong>plus 3 extra memetic-only local-search configs</strong> on GA+2-opt (13 + 3 = 16 configs = 48 runs, <em>not</em> 13 × 3). Then we verified top candidates at 2M evaluations—123 runs total in <code>${tuning?.total_wall_s ? tuning.total_wall_s.toFixed(1) : "74.4"} s</code>.
    </p>

    <details class="deeper-box">
      <summary>See all 13 shared GA configs + 3 memetic-only variants</summary>
      <div class="deeper-body">
        <strong>13 shared GA configs</strong> (each changes one knob from baseline): <code>default</code>, <code>pop30</code>, <code>pop50</code>, <code>pop200</code>, <code>pc0.7</code>, <code>pc1.0</code>, <code>pm0.1</code>, <code>pm0.5</code>, <code>pm0.8</code>, <code>mut_swap</code>, <code>mut_ins</code>, <code>k2</code>, <code>k5</code>.<br />
        <strong>+3 memetic-only configs</strong> (only apply to <code>GA + 2-opt</code> since Plain GA has no local search): <code>ls_topk20</code> (polish only top 20 children), <code>ls_prob0.5</code> (polish 50% of children), <code>oropt_L1</code> (add 1-city Or-opt alongside 2-opt).
      </div>
    </details>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-lab">← Prev: Ch 5.6 Memetic Lab</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch6-interactive">Next: 6.2 Tuning Bars &amp; Live Re-run →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch6-protocol",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why did we choose the final configurations from 2M verification runs rather than picking whichever config won the 200k pilot table?",
        options: [
          "pop=30 won Plain GA at 200k but collapsed early at 2M, losing to pop=100.",
          "200k pilot runs disabled skip_clones while 2M runs enabled clone skipping.",
          "Plain GA exceeded the 200k evaluation cap whenever pop_size dropped below 100.",
        ],
        answer: 0,
        explanation: "Optimal population size depends on budget length! Checking top pilot configs at 2M prevented choosing an over-greedy pop=30 for Plain GA.",
      },
    ],
  });

  // =========================================================================
  // 6.2 Interactive Tuning Bars + Live Seeds 0-2 Re-run
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch6-interactive";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>6.2 Recorded Pilot Tuning Results &amp; Live Seed 0–2 Re-run</h3>
      <span class="section-done-pill" data-done-pill="ch6-interactive">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Which parameters actually moved the needle at 200k vs 2M evaluations?
    </div>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Algorithm
            <select id="c6AlgoSel">
              <option value="ga">Plain GA</option>
              <option value="ga_2opt" selected>GA + 2-opt</option>
            </select>
          </label>
          <label>Budget
            <select id="c6BudgetSel">
              <option value="200k" selected>200k evaluations (13–16 configs)</option>
              <option value="2m">2M evaluations (top candidates)</option>
            </select>
          </label>
        </div>
        <div class="widget-controls">
          <label>Live Re-run (200k, seeds 0–2)
            <select id="c6CfgSel"></select>
          </label>
          <button type="button" class="btn btn-primary" id="c6RerunBtn">Re-run 3 Seeds Live</button>
        </div>
      </div>

      <canvas id="c6Chart" class="chart-canvas" style="height:310px"></canvas>
      <div id="c6LiveOut" class="stat-grid" style="margin-top:10px;display:none"></div>
      <div class="badge-row" id="c6BadgeRow"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch6-protocol">← Prev: 6.1 Protocol</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch6-pop30">Next: 6.3 Why pop=30 Flips →</button>
    </div>
  `;
  root.appendChild(sec2);

  function getRows() {
    if (!tuning) return [];
    const algo = sec2.querySelector("#c6AlgoSel").value;
    const bTag = sec2.querySelector("#c6BudgetSel").value;
    const raw = bTag === "200k" ? tuning.summary_200k : tuning.summary_2m;
    return (raw || []).filter((r) => r.algo === algo).sort((a, b) => a.mean_cost - b.mean_cost);
  }

  function renderTuningChart() {
    const rows = getRows();
    const algo = sec2.querySelector("#c6AlgoSel").value;
    const bTag = sec2.querySelector("#c6BudgetSel").value;
    const items = rows.map((r, idx) => ({
      label: r.name,
      value: r.mean_cost,
      valueText: `${r.mean_cost.toFixed(1)} ± ${r.std_cost.toFixed(1)}`,
      color: idx === 0 ? "#4ade80" : "#38bdf8",
    }));
    drawHorizontalBarChart(sec2.querySelector("#c6Chart"), {
      title: `Recorded Pilot Mean Cost (${algo}, ${bTag}, seeds 0–2) — shorter is better`,
      xLabel: "Mean Tour Cost (km)",
      items,
    });

    const cfgSel = sec2.querySelector("#c6CfgSel");
    const rows200 = (tuning?.summary_200k || []).filter((r) => r.algo === algo);
    cfgSel.innerHTML = rows200.map((r) => `<option value="${r.name}">${r.name} (${r.mean_cost.toFixed(0)} km)</option>`).join("");

    const b = sec2.querySelector("#c6BadgeRow");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "recorded", text: "Saved 123-run pilot tuning benchmark", detail: `${rows.length} configs shown` }));
  }

  sec2.querySelector("#c6AlgoSel").addEventListener("change", renderTuningChart);
  sec2.querySelector("#c6BudgetSel").addEventListener("change", renderTuningChart);
  requestAnimationFrame(renderTuningChart);
  window.addEventListener("themechange", renderTuningChart);

  sec2.querySelector("#c6RerunBtn").addEventListener("click", async () => {
    const algo = sec2.querySelector("#c6AlgoSel").value;
    const cfgName = sec2.querySelector("#c6CfgSel").value;
    const row = (tuning?.summary_200k || []).find((r) => r.algo === algo && r.name === cfgName);
    if (!row) return;
    const btn = sec2.querySelector("#c6RerunBtn");
    btn.disabled = true;
    btn.textContent = "Running seeds 0,1,2…";
    try {
      const runs = await Promise.all(
        [0, 1, 2].map((seed) =>
          fetch("/api/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ algorithm: algo, subset: "all", objective: "dist", seed, budget: 200000, params: row.cfg }),
          }).then((r) => r.json())
        )
      );
      const costs = runs.map((r) => r.best_cost);
      const mean = costs.reduce((a, b) => a + b, 0) / 3;
      const out = sec2.querySelector("#c6LiveOut");
      out.style.display = "grid";
      out.innerHTML = `
        <div class="stat-card"><div class="stat-label">Live 3-Seed Mean</div><div class="stat-val">${mean.toFixed(2)} km</div><div class="stat-sub">Recorded: ${row.mean_cost.toFixed(2)} km</div></div>
        <div class="stat-card"><div class="stat-label">Seeds 0 / 1 / 2</div><div class="stat-val" style="font-size:0.95rem">${costs.map((c) => c.toFixed(1)).join(" / ")}</div><div class="stat-sub">Exact reproducibility check</div></div>
      `;
      sec2.querySelector("#c6BadgeRow").appendChild(
        makeBadge({ kind: "live", text: `${algo} (${cfgName}) seeds 0–2`, detail: `mean ${mean.toFixed(2)} km` })
      );
      markDone("ch6-interactive");
    } finally {
      btn.disabled = false;
      btn.textContent = "Re-run 3 Seeds Live";
    }
  });

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch6-interactive",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In the 200k Plain GA pilot table, why did pop=200 (26,228 km) and k=2 (28,748 km) score over 11,000 km worse than default (14,550 km)?",
        options: [
          "Low pressure or huge pop_size left Plain GA stranded in random zig-zags at 200k.",
          "Both triggered clone-skipping stalls that froze the population after generation 10.",
          "pop=200 and k=2 automatically switched mutation from inversion to swap.",
        ],
        answer: 0,
        explanation: "With pop=200 you get half as many generations (~1,000), and with k=2 selection pressure is too weak to climb down from 98,000 km in 2,000 generations.",
      },
    ],
  });

  // =========================================================================
  // 6.3 Why pop=30 Flips Between Plain GA and GA + 2-opt
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch6-pop30";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>6.3 Why <code>pop=30</code> Helps Plain GA at 200k, Hurts at 2M, Yet Wins Both for <code>GA+2-opt</code></h3>
      <span class="section-done-pill" data-done-pill="ch6-pop30">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why did shrinking population size from 100 to 30 reverse its effect on Plain GA between 200k and 2M evaluations?
    </div>

    <div class="formula-box">
      <div data-tex="\\text{Budget} = \\text{pop\\_size} \\times \\text{cost\\_per\\_gen} \\times \\text{generations}" data-display="true"></div>
    </div>

    <p>
      <strong>1. Plain GA at 200k:</strong> <code>pop=100</code> only buys ~2,000 generations, so it finishes halfway down the hill (<code>14,550 km</code>). <code>pop=30</code> buys ~7,100 generations and descends faster (<code>13,536 km</code>).<br />
      <strong>2. Plain GA at 2M:</strong> With only 30 individuals and no local search, the whole population collapses into one valley early (<code>12,981 ± 283 km</code>). <code>pop=100</code> keeps diverse regional edges alive for OX1 to recombine (<code>12,825 ± 106 km</code>).<br />
      <strong>3. GA + 2-opt at both 200k &amp; 2M:</strong> Every 2-opt polish costs ~100 evals/child! At <code>pop=100</code> a single generation costs ~10,000 evals (~18 gens in 200k). Switching to <code>pop=30</code> gives <strong>3.5× more OX1 generations</strong> without premature collapse because 2-opt repairs every hybrid child into a brand-new local optimum (<code>12,238.23 ± 0.27 km</code> at 2M).
    </p>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch6-interactive">← Prev: 6.2 Tuning Table</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch7-dominance">Next: Ch 7.1 Pareto Dominance →</button>
    </div>
  `;
  root.appendChild(sec3);

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch6-pop30",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In GA + 2-opt, roughly how many generations fit inside 200,000 evaluations with pop=100 vs pop=30 (given ~100 evals per child for 2-opt)?",
        options: [
          "About 2,000 generations for pop=100 vs ~6,600 generations for pop=30",
          "About 18 generations for pop=100 vs ~65–70 generations for pop=30",
          "Exactly 100 generations for pop=100 vs 30 generations for pop=30",
        ],
        answer: 1,
        explanation: "Each child costs ~100 evals (1 tour eval + ~20,099/201 checks), so pop=100 spends ~10,000 evals/gen (~18 gens in 200k) while pop=30 spends ~2,800 evals/gen (~3.5× more generations).",
      },
    ],
  });

  for (const s of [sec1, sec2, sec3]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
