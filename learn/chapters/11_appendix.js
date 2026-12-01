/**
 * Appendix: Full Glossary, Formula Cheat Sheet, File Map & Reproduction Commands
 */

import { GLOSSARY } from "../glossary.js";
import { renderMathIn } from "../widgets/badges.js";

export const APPENDIX_META = {
  id: "appendix",
  title: "Appendix · Reference",
  sections: [
    { id: "app-glossary", title: "A.1 Full glossary" },
    { id: "app-formulas", title: "A.2 Formula cheat sheet" },
    { id: "app-filemap", title: "A.3 Repository source map (optional)" },
  ],
};

export function renderAppendix(root, ctx) {
  const { markDone, navTo } = ctx;

  const chHead = document.createElement("div");
  chHead.id = "appendix";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Appendix</span>
    <h2>Glossary, Formula Cheat Sheet &amp; Optional Repository Map</h2>
    <p>Quick reference for oral defense, every formula in KaTeX, and an optional code map if you explore the repository files.</p>
  `;
  root.appendChild(chHead);

  // A.1 Glossary
  const sec1 = document.createElement("section");
  sec1.id = "app-glossary";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>A.1 Full Project Glossary</h3>
      <span class="section-done-pill" data-done-pill="app-glossary">Completed</span>
    </div>
    <div class="glossary-list" style="max-height:none">
      ${GLOSSARY.map(
        (g) => `
        <article class="glossary-entry">
          <h4>${g.term}</h4>
          <p><strong>Short:</strong> ${g.short}</p>
          <p style="margin-top:4px">${g.detail}</p>
        </article>`
      ).join("")}
    </div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch10-level2">← Prev: Ch 10.3 Level 2</button>
      <button type="button" class="btn btn-primary" data-nav-target="app-formulas">Next: A.2 Formula Cheat Sheet →</button>
    </div>
  `;
  root.appendChild(sec1);
  markDone("app-glossary");

  // A.2 Formula Cheat Sheet
  const sec2 = document.createElement("section");
  sec2.id = "app-formulas";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>A.2 Formula Cheat Sheet</h3>
      <span class="section-done-pill" data-done-pill="app-formulas">Completed</span>
    </div>

    <div class="formula-box">
      <strong>1. Tour Cost &amp; Search Space:</strong>
      <div data-tex="\\text{cost}(\\pi) = \\sum_{k=0}^{n-2} M[\\pi_k, \\pi_{k+1}] + M[\\pi_{n-1}, \\pi_0], \\qquad |\\mathcal{T}_n| = (n - 1)!" data-display="true"></div>
    </div>
    <div class="formula-box">
      <strong>2. ETA Log-Ratio Target:</strong>
      <div data-tex="y = \\log\\!\\left(\\frac{t_{\\text{Google}}}{t_{\\text{OSRM}}}\\right), \\qquad \\hat{t}_{\\text{ETA}} = t_{\\text{OSRM}} \\cdot \\operatorname{clip}(e^{\\hat{y}}, 0.5, 2.0)" data-display="true"></div>
    </div>
    <div class="formula-box">
      <strong>3. O(1) Asymmetric 2-opt Delta:</strong>
      <div data-tex="\\Delta(i,j) = \\bigl(M[\\pi_{\\text{prev}}, \\pi_j] + M[\\pi_i, \\pi_{\\text{nxt}}] - M[\\pi_{\\text{prev}}, \\pi_i] - M[\\pi_j, \\pi_{\\text{nxt}}]\\bigr) + (\\text{bwd}[j] - \\text{bwd}[i]) - (\\text{fwd}[j] - \\text{fwd}[i])" data-display="true"></div>
    </div>
    <div class="formula-box">
      <strong>4. O(1) Or-opt Relocation Delta &amp; Budget Rule:</strong>
      <div data-tex="\\Delta_{\\text{Or}} = \\bigl(M[u_{\\text{prev}}, u_{\\text{next}}] + M[u_p, \\text{first}] + M[\\text{last}, u_{p+1}]\\bigr) - \\bigl(M[u_{\\text{prev}}, \\text{first}] + M[\\text{last}, u_{\\text{next}}] + M[u_p, u_{p+1}]\\bigr), \\qquad \\text{move cost} = \\frac{1}{n}" data-display="true"></div>
    </div>
    <div class="formula-box">
      <strong>5. DFJ Subtour Cut &amp; Cliff's Delta:</strong>
      <div data-tex="\\sum_{i,j \\in S,\\, i \\neq j} x_{ij} \\le |S| - 1, \\qquad \\delta = \\frac{\\#(a_i > b_j) - \\#(a_i < b_j)}{n_A n_B}" data-display="true"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="app-glossary">← Prev: A.1 Glossary</button>
      <button type="button" class="btn btn-primary" data-nav-target="app-filemap">Next: A.3 File Map →</button>
    </div>
  `;
  root.appendChild(sec2);
  markDone("app-formulas");

  // A.3 File Map & Reproduction
  const sec3 = document.createElement("section");
  sec3.id = "app-filemap";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>A.3 Concept → Code → Report File Map &amp; Reproduction</h3>
      <span class="section-done-pill" data-done-pill="app-filemap">Completed</span>
    </div>

    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Concept</th><th>Source / Script</th><th>Report &amp; Result File</th></tr></thead>
        <tbody>
          <tr><td>Agencies &amp; OSRM matrices</td><td><code>scripts/collect_agencies.py</code>, <code>fetch_osrm.py</code>, <code>src/tsp/instance.py</code></td><td><code>personal/reports/REPORT_part1.md</code>, <code>results/source_comparison.json</code></td></tr>
          <tr><td>ETA ML calibration</td><td><code>src/tsp/eta.py</code>, <code>notebooks/04_eta_model.ipynb</code></td><td><code>personal/reports/REPORT_part2.md</code>, <code>results/eta_model_metrics.json</code></td></tr>
          <tr><td>Evaluation &amp; Plain GA</td><td><code>src/tsp/evaluate.py</code>, <code>operators.py</code>, <code>ga.py</code></td><td><code>personal/reports/REPORT_part1.md</code>, <code>results/runs/ga_seed0.json</code></td></tr>
          <tr><td>2-opt, Or-opt &amp; Memetic GA</td><td><code>src/tsp/local_search.py</code>, <code>src/tsp/memetic.py</code></td><td><code>personal/reports/REPORT_part3.md</code>, <code>results/runs/ga_2opt_seed0_2m.json</code></td></tr>
          <tr><td>Clone-skipping &amp; Tuning</td><td><code>scripts/tune_ga.py</code></td><td><code>personal/reports/REPORT_part4.md</code>, <code>results/tuning_summary.json</code></td></tr>
          <tr><td>NSGA-II &amp; Memetic NSGA-II</td><td><code>src/tsp/nsga2.py</code>, <code>scripts/run_nsga2.py</code></td><td><code>personal/reports/REPORT_part5.md</code>, <code>results/runs/memetic_nsga2_seed0_2m.json</code></td></tr>
          <tr><td>DFJ LB, ILS, LKH-3, OR-Tools</td><td><code>src/tsp/reference.py</code>, <code>scripts/run_lkh3.py</code>, <code>run_ortools.py</code></td><td><code>personal/reports/REPORT_part6.md</code>, <code>results/reference_comparison.json</code></td></tr>
          <tr><td>30-run Experiments &amp; Stats</td><td><code>scripts/run_experiments.py</code>, <code>scripts/analyze_experiments.py</code></td><td><code>personal/reports/REPORT_part7.md</code>, <code>results/analysis_30runs.json</code></td></tr>
        </tbody>
      </table>
    </div>

    <pre class="formula-box" style="font-family:var(--font-mono);font-size:12.5px">uv run pytest -q
uv run python scripts/serve_learn.py --port 8770
uv run --offline python scripts/run_experiments.py --n-seeds 30 --budgets 200000 2000000
uv run --offline python scripts/analyze_experiments.py</pre>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="app-formulas">← Prev: A.2 Formulas</button>
      <button type="button" class="btn btn-primary" data-nav-target="project-map">Back to Project Map ↑</button>
    </div>
  `;
  root.appendChild(sec3);
  markDone("app-filemap");

  for (const s of [sec1, sec2, sec3]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
