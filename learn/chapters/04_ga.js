/**
 * Chapter 4: Genetic Algorithms (Core Chapter)
 */

import { AlgeriaMapWidget } from "../widgets/algeria_map.js";
import { makeBadge, renderMathIn, termLink } from "../widgets/badges.js";
import { drawGroupedBarChart, drawLineChart } from "../widgets/charts.js";
import {
  mutateInsertionAt,
  mutateInversionAt,
  mutateSwapAt,
  oxCrossoverWithCuts,
  tourCost,
  tournamentSelectionWithIndices,
} from "../widgets/core/tsp_core.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_4_META = {
  id: "ch4",
  title: "Ch 4 · Genetic algorithms",
  sections: [
    { id: "ch4-foundations", title: "4.1 Evolution, encoding & budget" },
    { id: "ch4-selection", title: "4.2 Tournament selection" },
    { id: "ch4-crossover", title: "4.3 OX1 crossover step-by-step" },
    { id: "ch4-mutation", title: "4.4 Inversion vs Swap vs Insertion" },
    { id: "ch4-loop", title: "4.5 Elitism & one live generation" },
    { id: "ch4-diversity", title: "4.6 Exploration, diversity & clones" },
    { id: "ch4-lab", title: "4.7 Run the real GA Lab" },
  ],
};

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function renderChapter4(root, ctx) {
  const { instance, markDone, navTo } = ctx;
  const agencies = instance.agencies;

  const chHead = document.createElement("div");
  chHead.id = "ch4";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 4 (Core)</span>
    <h2>Genetic Algorithms for Asymmetric TSP</h2>
    <p>How natural selection, Order Crossover (OX1), and inversion mutation search 200! possible tours under a strict evaluation budget.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 4.1 Foundations, Encoding & Evaluation Budget
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch4-foundations";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>4.1 Evolution Metaphor, Permutation Encoding &amp; Evaluation Budget</h3>
      <span class="section-done-pill" data-done-pill="ch4-foundations">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why do we cap a GA by <em>number of evaluations</em> instead of wall-clock seconds, and why is a GA not "trained"?
    </div>

    <p>
      Unlike a neural network, a GA has no training dataset and learns no weights: it starts from a <strong>100% random initial population</strong> of ${termLink("permutation", "permutations")} (e.g. <code>pop_size = 100</code> complete tours held at once) and searches iteratively until its ${termLink("evaluation_budget", "evaluation budget")} (e.g. 200,000 or 2,000,000 tour scorings across the whole run) runs out.
      Counting evaluations—where <strong>1 evaluation = scoring 1 full tour</strong> (summing all 201 legs in km for our single-objective runs, or seconds if optimizing time)—makes algorithm comparisons hardware-independent and fair.
    </p>

    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Evolution Concept</th><th>Our TSP Implementation</th><th>Plain Meaning</th></tr></thead>
        <tbody>
          <tr><td>Individual / Chromosome</td><td>Permutation of 201 agency IDs <code>0..200</code></td><td>One complete candidate route</td></tr>
          <tr><td>Population (<code>pop_size = 100</code>)</td><td>100 tours kept per generation</td><td>Pool of candidate routes evolving together</td></tr>
          <tr><td>Fitness (minimize)</td><td>Closed tour cost <code>cost(π)</code></td><td>Sum of all 201 road legs (km or s)</td></tr>
          <tr><td>Selection</td><td>Tournament of size <code>k</code> (default <code>k=3</code>)</td><td>Pick 3 random tours, keep cheapest parent</td></tr>
          <tr><td>Crossover</td><td>Order Crossover (OX1, <code>pc = 0.9</code>)</td><td>Copy slice from Parent 1, fill order from Parent 2</td></tr>
          <tr><td>Mutation</td><td>Segment inversion (<code>pm = 0.3</code>)</td><td>Reverse one random slice <code>[i..j]</code></td></tr>
          <tr><td>Reproducibility</td><td>Fixed seed → deterministic run</td><td>Exact same sequence every time you re-run</td></tr>
        </tbody>
      </table>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-heuristics">← Prev: Ch 1.5 Nearest Neighbour</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-selection">Next: 4.2 Tournament Selection →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-foundations",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Our GA inner loops are compiled to machine code via Numba @njit for speed. Why does the solver explicitly seed the compiled Numba RNG state instead of using Python's built-in random module?",
        options: [
          "Numba @njit functions use an internal compiled PRNG state separate from Python's stdlib random.",
          "Python's stdlib random module cannot sample integers uniformly above 201 indices.",
          "Seeding Numba resets the evaluation budget counter back to zero at each generation.",
        ],
        answer: 0,
        explanation: "@njit loops execute compiled C-level machine code that uses Numba's own internal random state; seeding it explicitly guarantees bit-identical reproducibility.",
      },
    ],
  });

  // =========================================================================
  // 4.2 Tournament Selection
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch4-selection";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>4.2 Initialization &amp; Tournament Selection ($k = 2, 3, 5$)</h3>
      <span class="section-done-pill" data-done-pill="ch4-selection">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How strongly does tournament size $k$ favour the best tours over average or weak ones?
    </div>

    <p>
      To pick one parent from a population of $N=100$ tours, <strong>tournament selection</strong> picks $k$ tours uniformly at random (repeats allowed) and returns the cheapest one.
      <strong>Why Tournament instead of Roulette selection?</strong> Roulette gives every tour a spinning-wheel slice sized by its numerical fitness (e.g. <code>1 / cost</code>), which changes whenever you rescale units (km vs seconds) or shift costs by a constant.
      Tournament only compares <em>who is smaller</em> (<code>A &lt; B</code>), needs no fitness conversion for minimization, and gives one clean knob <code>k</code> to tune selection pressure!
    </p>

    <div class="step-label">Play With It: Run 1,000 Tournaments on a Sorted 100-Tour Population</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Tournament size $k$
            <select id="c4SelK">
              <option value="1">k = 1 (purely random)</option>
              <option value="2">k = 2 (gentle pressure)</option>
              <option value="3" selected>k = 3 (default)</option>
              <option value="5">k = 5 (strong pressure)</option>
              <option value="10">k = 10 (very greedy)</option>
            </select>
          </label>
          <label>Seed <input id="c4SelSeed" type="number" value="42" min="0" max="9999" style="width:76px" /></label>
          <button type="button" class="btn btn-primary" id="c4RunSelBtn">Run 1,000 Tournaments</button>
        </div>
      </div>
      <div class="stat-grid" id="c4SelStats"></div>
      <canvas id="c4SelCanvas" class="chart-canvas"></canvas>
      <div class="badge-row" id="c4SelBadge"></div>
    </div>

    <div class="formula-box">
      <div data-tex="P(\\text{best individual wins}) = 1 - \\left(\\frac{N - 1}{N}\\right)^k \\;\\xrightarrow{N=100,\\, k=3}\\; 1 - 0.99^3 \\approx 2.97\\%" data-display="true"></div>
      <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-secondary)">
        Meanwhile, the single worst tour wins only if picked all 3 times: probability $(1/100)^3 = 10^{-6}$ (one in a million).
      </p>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-foundations">← Prev: 4.1 Foundations</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-crossover">Next: 4.3 OX1 Crossover →</button>
    </div>
  `;
  root.appendChild(sec2);

  function runTournaments() {
    const k = Number(sec2.querySelector("#c4SelK").value);
    const seed = Number(sec2.querySelector("#c4SelSeed").value) || 0;
    const rng = mulberry32(seed);
    const N = 100;
    const costs = Array.from({ length: N }, (_, i) => 12000 + i * 50);
    const bins = new Array(10).fill(0); // 10 deciles of rank 0..99
    let bestWins = 0;
    let top20Wins = 0;
    const trials = 1000;
    for (let t = 0; t < trials; t++) {
      const picks = [];
      for (let p = 0; p < k; p++) picks.push(Math.floor(rng() * N));
      const winner = tournamentSelectionWithIndices(costs, picks);
      bins[Math.floor(winner / 10)] += 1;
      if (winner === 0) bestWins += 1;
      if (winner < 20) top20Wins += 1;
    }
    const theoBest = (1 - Math.pow((N - 1) / N, k)) * 100;
    sec2.querySelector("#c4SelStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Rank #0 Wins</div><div class="stat-val">${(bestWins / 10).toFixed(1)}%</div><div class="stat-sub">Theory: ${theoBest.toFixed(2)}%</div></div>
      <div class="stat-card"><div class="stat-label">Top-20% Ranks</div><div class="stat-val">${(top20Wins / 10).toFixed(1)}%</div><div class="stat-sub">Picked from ranks 0..19</div></div>
      <div class="stat-card"><div class="stat-label">Bottom-20% Ranks</div><div class="stat-val">${((bins[8] + bins[9]) / 10).toFixed(1)}%</div><div class="stat-sub">Picked from ranks 80..99</div></div>
    `;
    drawGroupedBarChart(sec2.querySelector("#c4SelCanvas"), {
      title: `1,000 Tournaments (N=100, k=${k}) — Winners by Rank Decile`,
      labels: ["0-9", "10-19", "20-29", "30-39", "40-49", "50-59", "60-69", "70-79", "80-89", "90-99"],
      yLabel: "Wins (out of 1,000)",
      series: [{ name: `k=${k}`, color: "#38bdf8", values: bins }],
    });
    const b = sec2.querySelector("#c4SelBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS port tournamentSelectionWithIndices", detail: `1,000 trials, k=${k}` }));
  }

  sec2.querySelector("#c4RunSelBtn").addEventListener("click", () => { runTournaments(); markDone("ch4-selection"); });
  sec2.querySelector("#c4SelK").addEventListener("change", () => { runTournaments(); markDone("ch4-selection"); });
  requestAnimationFrame(runTournaments);
  window.addEventListener("themechange", runTournaments);

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-selection",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "With N = 100 distinct costs and tournament size k = 3 (sampling WITH replacement), what is the exact probability that the single BEST individual (rank 0) is chosen as a parent?",
        options: [
          "3 / 100 = 3.00% exactly",
          "1 − (99/100)³ ≈ 2.97%",
          "(1/100)³ = 0.0001%",
          "1 − (1/100)³ ≈ 99.9999%",
        ],
        answer: 1,
        explanation: "Rank 0 wins whenever it appears at least once among the 3 independent draws: 1 − P(never drawn) = 1 − (99/100)³ ≈ 2.9701%.",
      },
      {
        prompt: "If you switch the objective matrix from km to seconds (multiplying all costs by ~50), how does tournament_selection behave vs fitness-proportionate roulette selection?",
        options: [
          "Tournament selection is invariant to positive scaling, whereas roulette changes with shift/scale.",
          "Both tournament and roulette become 50× greedier when costs are measured in seconds.",
          "Tournament selection overflows 32-bit integers inside Numba on large duration matrices.",
        ],
        answer: 0,
        explanation: "Tournament selection only checks c < best_cost (ordinal rank), so unit changes or constant offsets never alter selection pressure.",
      },
    ],
  });

  // =========================================================================
  // 4.3 OX1 Crossover Step-by-Step
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch4-crossover";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>4.3 Order Crossover (OX1) Step-by-Step</h3>
      <span class="section-done-pill" data-done-pill="ch4-crossover">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why can't we split two tour arrays at one midpoint and glue halves together—and why does OX1 still hurt a plain GA?
    </div>

    <p>
      Naive one-point crossover creates duplicates and missing cities. <strong>OX1</strong> (<code>ox_crossover</code>) keeps a contiguous slice
      <code>P1[i..j]</code> in place, then scans <code>P2</code> circularly from <code>j + 1</code> to fill the empty slots in relative order.
    </p>

    <div class="step-label">Play With It: Watch OX1 Build a Child From Two Parents</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Cut $i$ <input id="c4OxI" type="number" min="0" max="7" value="2" style="width:60px" /></label>
          <label>Cut $j$ <input id="c4OxJ" type="number" min="0" max="7" value="4" style="width:60px" /></label>
          <button type="button" class="btn btn-chip" id="c4OxResetBtn">Reset to Step 0</button>
          <button type="button" class="btn btn-primary" id="c4OxStepBtn">Next Step →</button>
          <button type="button" class="btn btn-chip" id="c4OxAllBtn">Complete Child</button>
        </div>
      </div>
      <div id="c4OxDisplay" class="formula-box" style="font-family:var(--font-mono);font-size:13.5px;line-height:1.85"></div>
      <div id="c4OxExplain" style="font-size:13.5px;color:var(--text-secondary)"></div>
      <div class="badge-row" id="c4OxBadge"></div>
    </div>

    <details class="deeper-box">
      <summary>Go deeper: Why OX1 preserves order yet breaks road edges</summary>
      <div class="deeper-body">
        Because OX1 copies the <em>relative order</em> of cities from <code>P2</code>, adjacent cities inside <code>P2</code> get separated whenever <code>P1</code>'s slice sits between them.
        In a TSP, tour quality depends on <em>adjacencies</em> (edges), which is why Plain GA improves slowly until paired with 2-opt local search in Chapter 5.
      </div>
    </details>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-selection">← Prev: 4.2 Selection</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-mutation">Next: 4.4 Mutation →</button>
    </div>
  `;
  root.appendChild(sec3);

  const oxP1 = [0, 1, 2, 3, 4, 5, 6, 7];
  const oxP2 = [3, 7, 5, 1, 6, 0, 2, 4];
  let oxStep = 0;

  function renderOx() {
    const iVal = Math.max(0, Math.min(7, Number(sec3.querySelector("#c4OxI").value) || 0));
    const jVal = Math.max(0, Math.min(7, Number(sec3.querySelector("#c4OxJ").value) || 0));
    const { child, i, j, fillSteps } = oxCrossoverWithCuts(oxP1, oxP2, iVal, jVal);
    const partial = new Array(8).fill("_");
    if (oxStep >= 1) {
      for (let k = i; k <= j; k++) partial[k] = oxP1[k];
    }
    const filledNow = Math.max(0, oxStep - 1);
    for (let f = 0; f < Math.min(filledNow, fillSteps.length); f++) {
      partial[fillSteps[f].writePos] = fillSteps[f].val;
    }

    const fmtArr = (arr, hiSlice = false, hiPos = -1) =>
      "[" +
      arr
        .map((v, idx) => {
          const isSlice = hiSlice && idx >= i && idx <= j;
          const isCur = idx === hiPos;
          const style = isCur
            ? "background:var(--live-bg);color:var(--live-text);padding:1px 5px;border-radius:4px;font-weight:700"
            : isSlice
              ? "background:var(--accent-soft);color:var(--accent);padding:1px 5px;border-radius:4px;font-weight:700"
              : "padding:1px 4px";
          return `<span style="${style}">${v}</span>`;
        })
        .join(", ") +
      "]";

    const curFill = filledNow > 0 && filledNow <= fillSteps.length ? fillSteps[filledNow - 1] : null;
    sec3.querySelector("#c4OxDisplay").innerHTML = `
      <div><strong>P1:</strong>    ${fmtArr(oxP1, true)}   <span style="color:var(--text-muted)">(slice [${i}..${j}])</span></div>
      <div><strong>P2:</strong>    ${fmtArr(oxP2, false, curFill ? curFill.readPos : -1)}   <span style="color:var(--text-muted)">(read wrap from ${(j + 1) % 8})</span></div>
      <div><strong>Child:</strong> ${fmtArr(partial, oxStep >= 1, curFill ? curFill.writePos : -1)}</div>
    `;
    const expEl = sec3.querySelector("#c4OxExplain");
    if (oxStep === 0) {
      expEl.textContent = `Ready with cut points i=${i}, j=${j}. Click "Next Step" to copy P1[${i}..${j}] into the child.`;
    } else if (oxStep === 1) {
      expEl.textContent = `Step 1: Copied P1[${i}..${j}] = [${oxP1.slice(i, j + 1).join(", ")}] directly into child positions ${i}..${j}.`;
    } else if (curFill) {
      expEl.textContent = `Fill step ${filledNow}/${fillSteps.length}: Read ${curFill.val} from P2[${curFill.readPos}] (not yet in child) → write to child[${curFill.writePos}].`;
    } else {
      expEl.textContent = `Done! Final valid permutation: [${child.join(", ")}].`;
    }
    const b = sec3.querySelector("#c4OxBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS port oxCrossoverWithCuts", detail: `cuts (${i}, ${j})` }));
  }

  sec3.querySelector("#c4OxI").addEventListener("change", () => { oxStep = 0; renderOx(); });
  sec3.querySelector("#c4OxJ").addEventListener("change", () => { oxStep = 0; renderOx(); });
  sec3.querySelector("#c4OxResetBtn").addEventListener("click", () => { oxStep = 0; renderOx(); });
  sec3.querySelector("#c4OxStepBtn").addEventListener("click", () => {
    const iVal = Number(sec3.querySelector("#c4OxI").value) || 0;
    const jVal = Number(sec3.querySelector("#c4OxJ").value) || 0;
    const { fillSteps } = oxCrossoverWithCuts(oxP1, oxP2, iVal, jVal);
    if (oxStep < 1 + fillSteps.length) oxStep += 1;
    renderOx();
    markDone("ch4-crossover");
  });
  sec3.querySelector("#c4OxAllBtn").addEventListener("click", () => {
    const iVal = Number(sec3.querySelector("#c4OxI").value) || 0;
    const jVal = Number(sec3.querySelector("#c4OxJ").value) || 0;
    const { fillSteps } = oxCrossoverWithCuts(oxP1, oxP2, iVal, jVal);
    oxStep = 1 + fillSteps.length;
    renderOx();
    markDone("ch4-crossover");
  });
  renderOx();

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-crossover",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Given P1 = [0, 1, 2, 3, 4, 5, 6, 7], P2 = [3, 7, 5, 1, 6, 0, 2, 4], and cuts i = 2, j = 4, what value lands at child[5] right after copying P1[2..4]?",
        options: [
          "1 (the first non-slice value at P2[0])",
          "3 (copied from P2[0] before skipping)",
          "0 (first unused value from P2[5])",
          "5 (copied directly from P1[5])",
        ],
        answer: 2,
        explanation: "OX1 reads P2 starting at (j+1) % 8 = 5: P2[5] is 0, which is not in {2,3,4}, so 0 is written to child[5] first.",
      },
      {
        prompt: "What happens in OX1 if random cut points satisfy i = 0 and j = n − 1?",
        options: [
          "The entire P1 is copied unchanged into the child.",
          "The child copies P2 in reverse order since no slots remain.",
          "OX1 raises an IndexError when write_pos wraps past n−1.",
        ],
        answer: 0,
        explanation: "When the slice spans 0..n−1, all n values come from P1 and zero slots remain to fill from P2.",
      },
    ],
  });

  // =========================================================================
  // 4.4 Mutation: Inversion vs Swap vs Insertion
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch4-mutation";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>4.4 Mutation: Why Inversion (2 Broken Links) Beats Swap (4) &amp; Insertion (3)</h3>
      <span class="section-done-pill" data-done-pill="ch4-mutation">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why did <code>inversion</code> average 14,550 km at 200k evals while <code>swap</code> (18,454 km) and <code>insertion</code> (18,713 km) scored 4,000 km worse?
    </div>

    <p>
      In a TSP tour, mutating means breaking existing edges and rewiring new ones. Consider <code>A → B → C → D → E → F → G → (A)</code>:
      <br />• <strong>Inversion</strong> (reverse slice <code>C..E</code> → <code>A → B → <u>E → D → C</u> → F → G</code>): changes only <strong>2 boundary links</strong> (<code>B→C, E→F</code>), keeping internal connections chained together.
      <br />• <strong>Insertion</strong> (move <code>C</code> after <code>E</code> → <code>A → B → D → E → <u>C</u> → F → G</code>): breaks <strong>3 links</strong>.
      <br />• <strong>Swap</strong> (trade <code>B</code> and <code>E</code> → <code>A → <u>E</u> → C → D → <u>B</u> → F → G</code>): breaks up to <strong>4 links</strong>—destroying twice as many good road legs!
    </p>

    <div class="step-label">Play With It: Compare Broken Road Links on Blida's 8 Agencies</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Operator
            <select id="c4MutType">
              <option value="inversion" selected>Inversion (2 boundary links)</option>
              <option value="insertion">Insertion (3 links)</option>
              <option value="swap">Swap (4 links)</option>
            </select>
          </label>
          <label>Index $i$ <input id="c4MutI" type="number" min="0" max="7" value="2" style="width:56px" /></label>
          <label>Index $j$ <input id="c4MutJ" type="number" min="0" max="7" value="5" style="width:56px" /></label>
          <button type="button" class="btn btn-primary" id="c4MutApplyBtn">Apply Mutation</button>
        </div>
      </div>
      <div class="split-2">
        <div>
          <div id="c4MutMapBefore" class="map-stage compact"></div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px" id="c4MutBeforeLabel">Before</div>
        </div>
        <div>
          <div id="c4MutMapAfter" class="map-stage compact"></div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px" id="c4MutAfterLabel">After</div>
        </div>
      </div>
      <div class="stat-grid" id="c4MutStats" style="margin-top:10px"></div>
      <div class="badge-row" id="c4MutBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-crossover">← Prev: 4.3 OX1 Crossover</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-loop">Next: 4.5 Elitism &amp; Loop →</button>
    </div>
  `;
  root.appendChild(sec4);

  const mBefore = new AlgeriaMapWidget(sec4.querySelector("#c4MutMapBefore"), { initialMode: "vector" });
  const mAfter = new AlgeriaMapWidget(sec4.querySelector("#c4MutMapAfter"), { initialMode: "vector" });
  let blidaSub = null;

  function directedEdges(perm) {
    const set = new Set();
    for (let k = 0; k < perm.length; k++) set.add(`${perm[k]}->${perm[(k + 1) % perm.length]}`);
    return set;
  }

  function updateMutationDemo() {
    if (!blidaSub) return;
    const baseLocal = [0, 1, 2, 3, 4, 5, 6, 7];
    const kind = sec4.querySelector("#c4MutType").value;
    let i = Math.max(0, Math.min(7, Number(sec4.querySelector("#c4MutI").value) || 0));
    let j = Math.max(0, Math.min(7, Number(sec4.querySelector("#c4MutJ").value) || 0));
    if (i === j) j = (i + 2) % 8;

    const afterLocal =
      kind === "inversion"
        ? mutateInversionAt(baseLocal, i, j)
        : kind === "swap"
          ? mutateSwapAt(baseLocal, i, j)
          : mutateInsertionAt(baseLocal, i, j);

    const beforeGlobal = baseLocal.map((idx) => blidaSub.ids[idx]);
    const afterGlobal = afterLocal.map((idx) => blidaSub.ids[idx]);
    const costBefore = tourCost(baseLocal, blidaSub.dist);
    const costAfter = tourCost(afterLocal, blidaSub.dist);

    const eBefore = directedEdges(beforeGlobal);
    const eAfter = directedEdges(afterGlobal);
    let broken = 0;
    for (const e of eBefore) if (!eAfter.has(e)) broken += 1;

    mBefore.setTour(beforeGlobal, { closed: true });
    mAfter.setTour(afterGlobal, { closed: true });
    sec4.querySelector("#c4MutBeforeLabel").textContent = `Before: [${beforeGlobal.join(" → ")}] (${costBefore.toFixed(2)} km)`;
    sec4.querySelector("#c4MutAfterLabel").textContent = `After ${kind}(${i},${j}): [${afterGlobal.join(" → ")}] (${costAfter.toFixed(2)} km)`;

    sec4.querySelector("#c4MutStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Directed Edges Changed</div><div class="stat-val">${broken} / 8</div><div class="stat-sub">Includes reversed inner edges if asymmetric</div></div>
      <div class="stat-card"><div class="stat-label">Cost Before</div><div class="stat-val">${costBefore.toFixed(2)} km</div><div class="stat-sub">Blida real road km</div></div>
      <div class="stat-card"><div class="stat-label">Cost After</div><div class="stat-val">${costAfter.toFixed(2)} km</div><div class="stat-sub">Δ = ${(costAfter - costBefore >= 0 ? "+" : "")}${(costAfter - costBefore).toFixed(2)} km</div></div>
    `;
    const b = sec4.querySelector("#c4MutBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: `JS port ${kind} + tourCost on Blida`, detail: `${broken} directed edges changed` }));
  }

  fetch("/api/instance?subset=wilaya:9")
    .then((r) => r.json())
    .then((sub) => {
      blidaSub = sub;
      mBefore.setAgencies(sub.agencies, { fit: true });
      mAfter.setAgencies(sub.agencies, { fit: true });
      updateMutationDemo();
    });

  sec4.querySelector("#c4MutApplyBtn").addEventListener("click", () => { updateMutationDemo(); markDone("ch4-mutation"); });
  sec4.querySelector("#c4MutType").addEventListener("change", () => { updateMutationDemo(); markDone("ch4-mutation"); });

  mountQuiz({
    container: sec4.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-mutation",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In a 201-city tour, suppose mutate_inversion reverses a 30-city segment [10..39]. How many directed edges in the tour matrix M[u, v] are replaced by new (u, v) pairs?",
        options: [
          "Only 2 directed edges (at boundaries 9→10 and 39→40)",
          "31 directed edges (2 boundaries + 29 flipped inner edges)",
          "435 directed edges (all 30 × 29 / 2 internal pairs)",
        ],
        answer: 1,
        explanation: "In a symmetric TSP only 2 edges change cost, but in an ATSP all 29 inner edges flip direction (e.g. π[10]→π[11] becomes π[11]→π[10]), so 2 + 29 = 31 directed edges change.",
      },
      {
        prompt: "Why did swap (18,454 km) and insertion (18,713 km) both underperform inversion (14,550 km) by ~4,000 km on Plain GA at 200k?",
        options: [
          "Inversion alters 2 outer links (random 2-opt), while swap/insertion break 4 and 3 links.",
          "Swap and insertion occasionally produce duplicate city IDs penalized by 10× max_finite.",
          "Inversion runs inside Numba @njit while swap and insertion run in pure Python loops.",
        ],
        answer: 0,
        explanation: "All three operators are @njit and always return valid permutations; inversion's 2-break geometry matches geometric untangling far better than 3- or 4-breaks.",
      },
    ],
  });

  // =========================================================================
  // 4.5 Replacement, Elitism & One Live Generation Animation
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch4-loop";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>4.5 Replacement, Elitism &amp; One Generation Synced to Pseudocode</h3>
      <span class="section-done-pill" data-done-pill="ch4-loop">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> What happens inside one full generation of <code>run_ga</code>, and why do we copy the top 2 elites unchanged?
    </div>

    <p>
      Our GA is <strong>generational</strong> with <strong>elitism = 2</strong>: the 2 best tours survive verbatim into the next generation, so best cost can never get worse.
      The remaining <code>pop_size − 2</code> slots (<strong>98 children</strong> when <code>pop=100</code>) are bred via tournament selection + OX1 + inversion.
      <strong>Wait—if crossover and mutation are random, why does the GA still improve?</strong>
      Crossover and mutation only propose random <em>experiments</em> around already-good parents; <strong>tournament selection + elitism</strong> act as a one-way filter that multiplies lucky improvements and discards worse tours generation after generation!
    </p>

    <div class="step-label">Play With It: Step Through One Real Generation on Blida-8 (pop=6, elite=1)</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <button type="button" class="btn btn-chip" id="c4LoopResetBtn">Reset (Gen 0)</button>
          <button type="button" class="btn btn-primary" id="c4LoopStepBtn">Step Pseudocode →</button>
        </div>
      </div>
      <div class="split-2">
        <pre id="c4LoopCode" class="formula-box" style="font-family:var(--font-mono);font-size:12.5px;margin:0;white-space:pre-wrap"></pre>
        <div id="c4LoopState" class="stat-card" style="font-size:13px"></div>
      </div>
      <div class="badge-row" id="c4LoopBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-mutation">← Prev: 4.4 Mutation</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-diversity">Next: 4.6 Diversity &amp; Clones →</button>
    </div>
  `;
  root.appendChild(sec5);

  const loopLines = [
    "1. Init pop of 6 random permutations & evaluate",
    "2. Copy top 1 elite unchanged to next_pop",
    "3. Breed 5 children (tournament k=3 → OX1 → inversion)",
    "4. Evaluate 5 children & update global best",
    "5. Replace population ← elites + children",
  ];
  let loopStep = 0;
  let loopStateData = null;

  function initLoopSim() {
    if (!blidaSub) return;
    const rng = mulberry32(7);
    const randPerm = () => {
      const a = [0, 1, 2, 3, 4, 5, 6, 7];
      for (let k = a.length - 1; k > 0; k--) {
        const r = Math.floor(rng() * (k + 1));
        [a[k], a[r]] = [a[r], a[k]];
      }
      return a;
    };
    const pop = Array.from({ length: 6 }, randPerm);
    const costs = pop.map((p) => tourCost(p, blidaSub.dist));
    const order = [...costs.keys()].sort((a, b) => costs[a] - costs[b]);
    const elite = pop[order[0]];
    const eliteCost = costs[order[0]];

    const children = [];
    const childCosts = [];
    for (let c = 0; c < 5; c++) {
      const p1 = tournamentSelectionWithIndices(costs, [
        Math.floor(rng() * 6), Math.floor(rng() * 6), Math.floor(rng() * 6),
      ]);
      const p2 = tournamentSelectionWithIndices(costs, [
        Math.floor(rng() * 6), Math.floor(rng() * 6), Math.floor(rng() * 6),
      ]);
      let ch = oxCrossoverWithCuts(pop[p1], pop[p2], Math.floor(rng() * 8), Math.floor(rng() * 8)).child;
      if (rng() < 0.3) ch = mutateInversionAt(ch, Math.floor(rng() * 8), Math.floor(rng() * 8));
      children.push(ch);
      childCosts.push(tourCost(ch, blidaSub.dist));
    }
    loopStateData = { pop, costs, elite, eliteCost, children, childCosts };
    loopStep = 0;
    renderLoopSim();
  }

  function renderLoopSim() {
    const codeEl = sec5.querySelector("#c4LoopCode");
    codeEl.innerHTML = loopLines
      .map((ln, idx) =>
        idx === loopStep
          ? `<span style="display:block;background:var(--accent-soft);color:var(--accent);font-weight:700;padding:2px 6px;border-radius:4px">▶ ${ln}</span>`
          : `<span style="display:block;padding:2px 6px;color:var(--text-muted)">  ${ln}</span>`
      )
      .join("");
    const stEl = sec5.querySelector("#c4LoopState");
    if (!loopStateData) {
      stEl.textContent = "Loading Blida-8...";
      return;
    }
    const { costs, eliteCost, childCosts } = loopStateData;
    const initBest = Math.min(...costs);
    const genBest = Math.min(eliteCost, ...childCosts);
    if (loopStep === 0) {
      stEl.innerHTML = `<strong>Gen 0 Population (6 tours):</strong><br>${costs.map((c, i) => `Tour ${i}: ${c.toFixed(2)} km`).join("<br>")}<br><br>Best so far: <strong>${initBest.toFixed(2)} km</strong>`;
    } else if (loopStep === 1) {
      stEl.innerHTML = `<strong>Elitism = 1:</strong><br>Best tour (${eliteCost.toFixed(2)} km) is copied directly to <code>next_pop[0]</code> without mutation.`;
    } else if (loopStep === 2) {
      stEl.innerHTML = `<strong>Breeding 5 children:</strong><br>Each child picks 2 parents via <code>k=3</code> tournament, runs OX1, and mutates with <code>pm=0.3</code>.`;
    } else if (loopStep === 3) {
      stEl.innerHTML = `<strong>Evaluated 5 children:</strong><br>${childCosts.map((c, i) => `Child ${i}: ${c.toFixed(2)} km`).join("<br>")}<br><br>New best: <strong>${genBest.toFixed(2)} km</strong>`;
    } else {
      stEl.innerHTML = `<strong>Generation 1 Ready:</strong><br><code>next_pop</code> has 1 elite + 5 children. Best cost moved ${initBest.toFixed(2)} → <strong>${genBest.toFixed(2)} km</strong> (monotone non-increasing!).`;
    }
    const b = sec5.querySelector("#c4LoopBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS GA loop on Blida-8", detail: `step ${loopStep + 1}/5` }));
  }

  sec5.querySelector("#c4LoopResetBtn").addEventListener("click", () => { initLoopSim(); });
  sec5.querySelector("#c4LoopStepBtn").addEventListener("click", () => {
    if (!loopStateData) initLoopSim();
    loopStep = (loopStep + 1) % loopLines.length;
    renderLoopSim();
    markDone("ch4-loop");
  });
  setTimeout(initLoopSim, 250);

  mountQuiz({
    container: sec5.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-loop",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "If pop_size = 100, elitism = 2, and remaining budget at the start of the final partial generation is only 40 evaluations (with skip_clones = False), what does run_ga do?",
        options: [
          "It raises RuntimeError immediately to prevent running a partial final generation.",
          "It evaluates all 98 children anyway, finishing at 200,058 total evaluations.",
          "It evaluates only 40 children, updates best_perm, and stops at 200,000.",
        ],
        answer: 2,
        explanation: "run_ga clamps n_to_eval = min(n_offspring_full, rem) so the budget is utilized up to the exact cap without ever triggering Evaluator's overflow error.",
      },
    ],
  });

  // =========================================================================
  // 4.6 Diversity, Premature Convergence & Clone Skipping
  // =========================================================================
  const sec6 = document.createElement("section");
  sec6.id = "ch4-diversity";
  sec6.className = "lesson-section";
  sec6.innerHTML = `
    <div class="section-head">
      <h3>4.6 Exploration vs Exploitation, Diversity &amp; Clone Skipping (7% Waste)</h3>
      <span class="section-done-pill" data-done-pill="ch4-diversity">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How can we watch a GA lose diversity in real time—and how did skipping unchanged clones save 438 km for free?
    </div>

    <p>
      Without diversity, OX1 crosses near-identical parents and search stalls (**premature convergence**).
      Meanwhile, with $p_c = 0.9$ and $p_m = 0.3$, $(1 - 0.9)(1 - 0.3) = 7\\%$ of children (plus same-parent picks) are exact clones!
      Setting <code>skip_clones=True</code> copies the parent's cost for free, raising 200k Plain GA 3-seed mean from <strong>14,988.55 km</strong> to <strong>14,550.34 km</strong> (<strong>−438 km</strong>).
    </p>

    <div class="step-label">Play With It: Watch Live Edge Diversity During a Real GA Run</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Selection pressure
            <select id="c4DivK">
              <option value="2">Low pressure (k = 2)</option>
              <option value="3" selected>Balanced (k = 3)</option>
              <option value="8">High pressure (k = 8, collapses fast!)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c4DivRunBtn">Run Live 100k GA &amp; Track Diversity</button>
        </div>
      </div>
      <canvas id="c4DivCanvas" class="chart-canvas"></canvas>
      <div class="badge-row" id="c4DivBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-loop">← Prev: 4.5 Loop</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-lab">Next: 4.7 Real GA Lab →</button>
    </div>
  `;
  root.appendChild(sec6);

  sec6.querySelector("#c4DivRunBtn").addEventListener("click", async () => {
    const btn = sec6.querySelector("#c4DivRunBtn");
    const k = Number(sec6.querySelector("#c4DivK").value);
    btn.disabled = true;
    btn.textContent = "Running GA…";
    try {
      const resp = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          algorithm: "ga",
          subset: "all",
          objective: "dist",
          seed: 0,
          budget: 100000,
          params: { pop_size: 50, tournament_k: k, pc: 0.9, pm: 0.3, mutation: "inversion", elitism: 2, skip_clones: true },
        }),
      });
      const data = await resp.json();
      const divPts = (data.diversity_history || []).map((d) => [d.n_evals, d.edge_diversity * 100]);
      const uniqPts = (data.diversity_history || []).map((d) => [d.n_evals, d.unique_cost_frac * 100]);
      drawLineChart(sec6.querySelector("#c4DivCanvas"), {
        title: `Live Population Diversity (pop=50, k=${k}, final best ${data.best_cost.toFixed(1)} km)`,
        xLabel: "Evaluations",
        yLabel: "Diversity (%)",
        yMin: 0,
        yMax: 100,
        series: [
          { name: "Edge diversity (%)", color: "#38bdf8", points: divPts },
          { name: "Unique costs (%)", color: "#f59e0b", points: uniqPts },
        ],
      });
      const b = sec6.querySelector("#c4DivBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.method, detail: `k=${k}, 100k evals in ${data.runtime_s}s` }));
      markDone("ch4-diversity");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Live 100k GA & Track Diversity";
    }
  });

  mountQuiz({
    container: sec6.querySelector("[data-quiz-slot]"),
    sectionId: "ch4-diversity",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "With pc = 0.9 and pm = 0.3, skipping crossover AND mutation accounts for 0.1 × 0.7 = 7% clones. What is the THIRD source of free-skipped clones during breeding?",
        options: [
          "Tournament selection draws p2 == p1 during crossover and mutation does not fire.",
          "OX1 picks cut points that copy parent 2 in exact reverse order onto the child.",
          "Two elites share identical tour costs and collapse into one chromosome.",
        ],
        answer: 0,
        explanation: "When tournament picks the same parent twice (p2 == p1), crossing a tour with itself returns the exact same permutation—so if mutation doesn't fire, the child is an exact clone.",
      },
      {
        prompt: "In a 2M-evaluation benchmark on seed 0, Plain GA with skip_clones=True took 9.43 s warm vs 7.62 s for skip_clones=False, even though both evaluated 2,000,000 tours. Why?",
        options: [
          "Skipping clones runs ~10% more breeding/sorting generations to spend saved evals.",
          "Enabling skip_clones disables Numba @njit compilation inside the breeding loop.",
          "Clone tracking recomputes the full 201×201 cost matrix at every generation.",
        ],
        answer: 0,
        explanation: "Every skipped clone costs 0 evals and buys another breeding/selection cycle, so total generations (and Python/NumPy generation overhead) increase by ~8–10% to reach the same 2M evaluations.",
      },
    ],
  });

  // =========================================================================
  // 4.7 The Real GA Lab
  // =========================================================================
  const sec7 = document.createElement("section");
  sec7.id = "ch4-lab";
  sec7.className = "lesson-section";
  sec7.innerHTML = `
    <div class="section-head">
      <h3>4.7 Run the Real GA Lab (201 Agencies)</h3>
      <span class="section-done-pill" data-done-pill="ch4-lab">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How do population size, mutation type, and clone-skipping reshape the real convergence curve on all 201 agencies?
    </div>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Pop <input id="c4LabPop" type="number" value="100" min="10" max="300" style="width:66px" /></label>
          <label>k <input id="c4LabK" type="number" value="3" min="1" max="15" style="width:52px" /></label>
          <label>pc <input id="c4LabPc" type="number" value="0.9" step="0.05" min="0" max="1" style="width:62px" /></label>
          <label>pm <input id="c4LabPm" type="number" value="0.3" step="0.05" min="0" max="1" style="width:62px" /></label>
          <label>Mutation
            <select id="c4LabMut">
              <option value="inversion" selected>inversion</option>
              <option value="swap">swap</option>
              <option value="insertion">insertion</option>
            </select>
          </label>
          <label>Elites <input id="c4LabElites" type="number" value="2" min="0" max="10" style="width:52px" /></label>
          <label>Budget
            <select id="c4LabBudget">
              <option value="200000" selected>200,000 (~0.8 s)</option>
              <option value="500000">500,000 (~2.0 s)</option>
            </select>
          </label>
          <label>Seed <input id="c4LabSeed" type="number" value="0" min="0" max="999" style="width:56px" /></label>
          <label><input id="c4LabSkipClones" type="checkbox" checked /> skip_clones</label>
        </div>
        <button type="button" class="btn btn-primary" id="c4LabRunBtn">Run Real GA</button>
      </div>

      <div class="stat-grid" id="c4LabStats">
        <div class="stat-card"><div class="stat-label">Your Live Run</div><div class="stat-val" id="c4LabBest">—</div><div class="stat-sub" id="c4LabMeta">Click Run Real GA</div></div>
        <div class="stat-card"><div class="stat-label">Recorded Baseline (200k)</div><div class="stat-val">15,567.49 km</div><div class="stat-sub">pop=100, skip_clones=False, seed 0</div></div>
        <div class="stat-card"><div class="stat-label">Nearest Neighbour Best</div><div class="stat-val">14,034.86 km</div><div class="stat-sub">Start #40 Tamanrasset</div></div>
      </div>

      <div class="split-2">
        <canvas id="c4LabCanvas" class="chart-canvas"></canvas>
        <div id="c4LabMap" class="map-stage compact"></div>
      </div>
      <div class="badge-row" id="c4LabBadges"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-diversity">← Prev: 4.6 Diversity &amp; Clones</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-landscape">Next: Ch 5.1 Local Search &amp; 2-opt →</button>
    </div>
  `;
  root.appendChild(sec7);

  const labMap = new AlgeriaMapWidget(sec7.querySelector("#c4LabMap"), { initialMode: "vector" });
  labMap.setAgencies(agencies);

  let baselineHist = [];
  fetch("/api/recorded/run:ga_seed0")
    .then((r) => r.json())
    .then((rec) => {
      baselineHist = (rec.history || []).map((h) => [h[0], h[1]]);
      drawLineChart(sec7.querySelector("#c4LabCanvas"), {
        title: "Recorded Baseline GA Convergence (200k, seed 0)",
        xLabel: "Evaluations",
        yLabel: "Tour Distance (km)",
        hLines: [{ y: 14034.86, label: "Best NN (14,035 km)", color: "#4ade80" }],
        series: [{ name: "Recorded Baseline (15,567 km)", color: "#f59e0b", points: baselineHist }],
      });
      sec7.querySelector("#c4LabBadges").innerHTML = "";
      sec7.querySelector("#c4LabBadges").appendChild(
        makeBadge({ kind: "recorded", text: "Saved 200k baseline (seed 0)", detail: "15,567.49 km at 200k" })
      );
    });

  sec7.querySelector("#c4LabRunBtn").addEventListener("click", async () => {
    const btn = sec7.querySelector("#c4LabRunBtn");
    btn.disabled = true;
    btn.textContent = "Running…";
    try {
      const budget = Number(sec7.querySelector("#c4LabBudget").value);
      const seed = Number(sec7.querySelector("#c4LabSeed").value) || 0;
      const params = {
        pop_size: Number(sec7.querySelector("#c4LabPop").value) || 100,
        tournament_k: Number(sec7.querySelector("#c4LabK").value) || 3,
        pc: Number(sec7.querySelector("#c4LabPc").value),
        pm: Number(sec7.querySelector("#c4LabPm").value),
        mutation: sec7.querySelector("#c4LabMut").value,
        elitism: Number(sec7.querySelector("#c4LabElites").value) || 0,
        skip_clones: sec7.querySelector("#c4LabSkipClones").checked,
      };
      const resp = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ algorithm: "ga", subset: "all", objective: "dist", seed, budget, params }),
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);

      sec7.querySelector("#c4LabBest").textContent = `${data.best_cost.toFixed(2)} km`;
      sec7.querySelector("#c4LabMeta").textContent = `${data.n_evals.toLocaleString()} evals in ${data.runtime_s} s (seed ${seed})`;
      labMap.setTour(data.best_perm, { closed: true });

      const series = [
        { name: `Live GA (${data.best_cost.toFixed(0)} km)`, color: "#38bdf8", points: data.history },
      ];
      if (baselineHist.length) {
        series.push({ name: "Recorded Baseline (15,567 km)", color: "#f59e0b", points: baselineHist });
      }
      drawLineChart(sec7.querySelector("#c4LabCanvas"), {
        title: "Live GA vs Recorded Baseline (201 Agencies)",
        xLabel: "Evaluations",
        yLabel: "Tour Distance (km)",
        hLines: [{ y: 14034.86, label: "Best NN (14,035 km)", color: "#4ade80" }],
        series,
      });

      const bRow = sec7.querySelector("#c4LabBadges");
      bRow.innerHTML = "";
      bRow.appendChild(makeBadge({ kind: "live", text: data.method, detail: `seed ${seed}, ${data.runtime_s} s` }));
      bRow.appendChild(makeBadge({ kind: "recorded", text: "Saved 200k baseline (seed 0)", detail: "15,567.49 km baseline" }));
      markDone("ch4-lab");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Real GA";
    }
  });

  for (const s of [sec1, sec2, sec3, sec4, sec5, sec6, sec7]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
