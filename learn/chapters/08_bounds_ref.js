/**
 * Chapter 8: How Good Is Good? DFJ LP Lower Bound & Reference Solvers (ILS, LKH-3, OR-Tools)
 */

import { AlgeriaMapWidget } from "../widgets/algeria_map.js";
import { makeBadge, renderMathIn } from "../widgets/badges.js";
import { drawHorizontalBarChart, drawLineChart } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_8_META = {
  id: "ch8",
  title: "Ch 8 · Lower bound & reference",
  sections: [
    { id: "ch8-yardstick", title: "8.1 Why we need both LB & REF" },
    { id: "ch8-assignment", title: "8.2 Assignment IP & subtours" },
    { id: "ch8-dfj", title: "8.3 DFJ cutting planes & live LP solver" },
    { id: "ch8-ils", title: "8.4 Multi-start ILS (live)" },
    { id: "ch8-ladder", title: "8.5 LKH-3, OR-Tools & results ladder" },
  ],
};

export function renderChapter8(root, ctx) {
  const { instance, recorded, markDone, navTo } = ctx;
  const agencies = instance.agencies;
  const refCmp = recorded.reference_comparison;
  const ana30 = recorded.analysis_30runs;

  const chHead = document.createElement("div");
  chHead.id = "ch8";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 8</span>
    <h2>How Good Is Good? Lower Bound (LB) &amp; Reference Solvers (REF)</h2>
    <p>Proving our memetic GA is within 1.03% of the unknown true optimum using Dantzig–Fulkerson–Johnson cutting planes, Multi-Start ILS, LKH-3, and OR-Tools.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 8.1 Why We Need Both LB & REF
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch8-yardstick";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>8.1 Why a Heuristic Score Means Nothing Without Both a Lower Bound &amp; a Reference</h3>
      <span class="section-done-pill" data-done-pill="ch8-yardstick">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> If LKH-3 and our <code>GA + 2-opt</code> both reach <code>12,237.53 km</code>, does that prove <code>12,237.53 km</code> is the true mathematical optimum?
    </div>

    <p>
      <strong>No!</strong> A reference solver (like LKH-3 or ILS) only produces a valid tour—an <strong>upper bound</strong>. Two heuristics agreeing could just mean both fell into the same deep basin.
      Only a <strong>lower bound (LB)</strong> proves a floor below which <em>no valid tour can ever exist</em>:
    </p>
    <div class="formula-box">
      <div data-tex="\\text{DFJ LP Lower Bound } (12{,}112.55\\text{ km}) \\;\\le\\; \\text{True Optimum } z^* \\;\\le\\; \\text{Best-Known Tour } (12{,}237.53\\text{ km})" data-display="true"></div>
      <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-secondary)">
        That sandwiches the unknown optimum inside a <strong>1.03%</strong> window—proving <code>GA + 2-opt (pop30)</code> is at most 1.04% above true optimality!
      </p>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch7-tradeoff">← Prev: Ch 7.5 Trade-off</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch8-assignment">Next: 8.2 Assignment &amp; Subtours →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch8-yardstick",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "If DFJ LP Lower Bound = 12,112.55 km and GA+2-opt (2M mean) = 12,251.77 km, can an undiscovered tour exist at 12,050 km?",
        options: [
          "Yes, because continuous LP values x_ij ∈ [0, 1] can miss shorter integer tours.",
          "No; every valid tour is LP-feasible, so none can beat the LP lower bound.",
          "Only if a valid tour is allowed to skip one isolated Saharan agency.",
        ],
        answer: 1,
        explanation: "Relaxing integrality (0 ≤ x_ij ≤ 1) and dropping higher-order cuts enlarges the feasible region, so the LP minimum is a strict mathematical floor for all valid tours.",
      },
    ],
  });

  // =========================================================================
  // 8.2 Integer Programming & Assignment Relaxation Subtours
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch8-assignment";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>8.2 ATSP Integer Formulation &amp; Why Degree Constraints Create Subtours</h3>
      <span class="section-done-pill" data-done-pill="ch8-assignment">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> If every agency has exactly 1 incoming road and 1 outgoing road, why don't we automatically get a single 201-city tour?
    </div>

    <p>
      For every pair $i \\to j$, create a variable $x_{ij}$ (<code>1</code> = drive road $i \\to j$, <code>0</code> = skip it), relaxed to $0 \\le x_{ij} \\le 1$ so a Linear Program (LP) solves in milliseconds.
      Requiring every node to have <strong>1 road out</strong> and <strong>1 road in</strong> is the classic <strong>Assignment Problem</strong>—but it cheats!
      It skips long cross-country highways (like Oran ↔ Alger) by teleporting between disconnected local mini-loops (<strong>subtours</strong>: one loop in Oran, another in Alger, another in Tamanrasset).
      Still, a solver allowed to cheat can never score worse than an honest single-truck tour, giving us our first (loose) lower bound.
    </p>

    <div class="formula-box">
      <div data-tex="\\min \\sum_{i \\neq j} c_{ij} x_{ij} \\quad\\text{s.t.}\\quad \\sum_{j \\neq i} x_{ij} = 1,\\;\\; \\sum_{i \\neq j} x_{ij} = 1,\\;\\; 0 \\le x_{ij} \\le 1" data-display="true"></div>
      <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-secondary)">
        <strong>Why iteration 1 has no fractions:</strong> An LP solver always lands on a sharp corner of its constraint shape. Because these two degree rules have a special symmetry called <strong>total unimodularity</strong>, every corner sits strictly on exact <code>0</code>s and <code>1</code>s—fractional <code>0.5</code> edges only appear once 8.3 starts adding subtour cuts!
      </p>
    </div>

    <div class="step-label">Play With It: Solve the Assignment Relaxation Live &amp; See the Subtours</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Subset
            <select id="c8AssSub">
              <option value="nearest:16:18" selected>18 agencies near Alger</option>
              <option value="nearest:40:15">15 agencies near Tamanrasset</option>
              <option value="wilaya:9">Blida (8 agencies)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c8AssRunBtn">Solve Assignment LP (LIVE)</button>
        </div>
      </div>
      <div class="split-2">
        <div id="c8AssMap" class="map-stage compact"></div>
        <div>
          <div class="stat-grid" id="c8AssStats"></div>
          <div id="c8AssList" style="font-size:13px;color:var(--text-secondary)"></div>
        </div>
      </div>
      <div class="badge-row" id="c8AssBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch8-yardstick">← Prev: 8.1 Yardsticks</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch8-dfj">Next: 8.3 DFJ Cutting Planes →</button>
    </div>
  `;
  root.appendChild(sec2);

  const assMap = new AlgeriaMapWidget(sec2.querySelector("#c8AssMap"), { initialMode: "vector" });
  const subColors = ["#38bdf8", "#4ade80", "#f59e0b", "#ef4444", "#a855f7", "#ec4899"];

  async function runAssignmentDemo() {
    const subset = sec2.querySelector("#c8AssSub").value;
    const [subResp, runResp] = await Promise.all([
      fetch(`/api/instance?subset=${encodeURIComponent(subset)}`).then((r) => r.json()),
      fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ algorithm: "assignment_relaxation", subset, objective: "dist" }),
      }).then((r) => r.json()),
    ]);
    assMap.setAgencies(subResp.agencies, { fit: true });
    const colored = (runResp.subtours || []).map((perm, idx) => ({
      perm,
      color: subColors[idx % subColors.length],
    }));
    assMap.setSubtours(colored);
    sec2.querySelector("#c8AssStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Assignment LP Obj</div><div class="stat-val">${runResp.lower_bound.toFixed(2)} km</div><div class="stat-sub">Lower than true tour!</div></div>
      <div class="stat-card"><div class="stat-label">Disconnected Subtours</div><div class="stat-val">${colored.length}</div><div class="stat-sub">Invalid as a single tour</div></div>
    `;
    sec2.querySelector("#c8AssList").innerHTML = colored
      .map((s, i) => `<div style="margin:4px 0"><strong style="color:${s.color}">Loop ${i + 1} (${s.perm.length} stops):</strong> [${s.perm.join(" → ")}]</div>`)
      .join("");
    const b = sec2.querySelector("#c8AssBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "HiGHS LP iteration 1 via /api/run", detail: `${colored.length} subtours found` }));
  }

  sec2.querySelector("#c8AssRunBtn").addEventListener("click", () => { runAssignmentDemo(); markDone("ch8-assignment"); });
  runAssignmentDemo();

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch8-assignment",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Notice that the assignment LP (iteration 1) almost always returns INTEGER x_ij ∈ {0, 1} even though we only constrained 0 ≤ x_ij ≤ 1! Why?",
        options: [
          "The assignment constraint matrix is totally unimodular, giving integral LP corners.",
          "SciPy HiGHS activates branch-and-bound integer mode whenever A_ub is None.",
          "Asymmetric cost matrices force fractional LP variables to round to 0 or 1.",
        ],
        answer: 0,
        explanation: "Bipartite degree constraints are totally unimodular (integral vertices), but adding DFJ subtour cuts breaks total unimodularity—creating fractional 0.5 edges in later iterations!",
      },
    ],
  });

  // =========================================================================
  // 8.3 DFJ Cutting Planes & Live LP Solver
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch8-dfj";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>8.3 DFJ Subtour Cuts, Max-Flow Separation &amp; Live Cutting-Plane Solver</h3>
      <span class="section-done-pill" data-done-pill="ch8-dfj">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> There are $2^{201}$ possible subsets $S$—how can our cutting-plane LP enforce subtour elimination in ~20 seconds, and why is its final answer a proven floor without being a real tour?
    </div>

    <p>
      To stop a group of cities $S$ (e.g., 3 agencies in Oran) from looping among themselves, a <strong>Dantzig–Fulkerson–Johnson (DFJ) cut</strong> forces <strong>at least 1 road to leave $S$</strong> (equivalently, at most $|S|-1$ roads inside $S$: $\\sum_{i,j \\in S} x_{ij} \\le |S| - 1$).
      Because $2^{201}$ is more than the atoms in the universe, we play <strong>Whac-A-Mole ("cutting planes")</strong>:<br />
      1) Solve the fast LP as-is;<br />
      2) Catch any cheating group $S$ where total flow escaping $S$ is <code>&lt; 1.0</code>—using connected loops when edges are <code>0/1</code>, or <strong>$s\\text{–}t$ max-flow / min-cut</strong> when edges are fractional (<code>0.5</code>);<br />
      3) Add cuts <em>only</em> for those cheating groups and re-solve (~279 cuts total).<br />
      Once no group cheats, the LP reaches <strong>12,112.55 km</strong>—it isn't a real single drivable tour (it still uses cheap fractional <code>0.5</code> edges), yet <strong>no real tour can ever beat it</strong>!
    </p>

    <div class="formula-box">
      <div data-tex="\\sum_{i \\in S} \\sum_{j \\in S,\\, j \\neq i} x_{ij} \\le |S| - 1 \\quad\\Longleftrightarrow\\quad \\sum_{i \\in S} \\sum_{j \\notin S} x_{ij} \\ge 1" data-display="true"></div>
    </div>

    <div class="step-label">Play With It: Run the DFJ Cutting-Plane Solver Live &amp; Step Through Each Iteration</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Instance
            <select id="c8DfjSub">
              <option value="nearest:16:20" selected>20 agencies near Alger (~0.3 s)</option>
              <option value="nearest:40:25">25 agencies from Tamanrasset (~0.4 s)</option>
              <option value="all">Full 201 agencies (≈20 s, background job!)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c8DfjRunBtn">Run DFJ Cutting Planes (LIVE)</button>
        </div>
        <div class="widget-controls" id="c8DfjIterCtrl" style="display:none">
          <button type="button" class="btn btn-chip" id="c8DfjPrevIter">◀ Prev Iter</button>
          <span class="mono" id="c8DfjIterLabel">Iter 1 / 1</span>
          <button type="button" class="btn btn-chip" id="c8DfjNextIter">Next Iter ▶</button>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">Final DFJ Lower Bound</div><div class="stat-val" id="c8DfjVal">—</div><div class="stat-sub" id="c8DfjMeta">Click Run</div></div>
        <div class="stat-card"><div class="stat-label">Iteration LP Value</div><div class="stat-val" id="c8DfjIterObj">—</div><div class="stat-sub" id="c8DfjIterCuts">Cuts added</div></div>
        <div class="stat-card"><div class="stat-label">Full 201 Recorded LB</div><div class="stat-val">${refCmp?.ils_dist?.dfj_lp_lb_km?.toFixed(2) ?? "12,112.55"} km</div><div class="stat-sub">279 cuts in ${refCmp?.ils_dist?.dfj_lp_runtime_s?.toFixed(1) ?? "20.4"} s</div></div>
      </div>

      <div class="split-2">
        <div id="c8DfjMap" class="map-stage compact"></div>
        <canvas id="c8DfjChart" class="chart-canvas" style="height:340px"></canvas>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:6px">
        Map legend: solid blue edges have $x_{ij} = 1$; dashed amber edges are fractional ($0 &lt; x_{ij} &lt; 1$), drawn with thickness $\\propto x_{ij}$.
      </div>
      <div class="badge-row" id="c8DfjBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch8-assignment">← Prev: 8.2 Assignment</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch8-ils">Next: 8.4 Multi-Start ILS →</button>
    </div>
  `;
  root.appendChild(sec3);

  const dfjMap = new AlgeriaMapWidget(sec3.querySelector("#c8DfjMap"), { initialMode: "vector" });
  let dfjIters = [];
  let dfjIterCursor = 0;

  function renderDfjIteration() {
    if (!dfjIters.length) return;
    const it = dfjIters[dfjIterCursor];
    sec3.querySelector("#c8DfjIterLabel").textContent = `Iter ${it.iter} / ${dfjIters.length}`;
    sec3.querySelector("#c8DfjIterObj").textContent = `${it.obj.toFixed(2)} km`;
    sec3.querySelector("#c8DfjIterCuts").textContent = `+${it.n_cuts_added} cuts (total ${it.total_cuts})`;
    dfjMap.setWeightedEdges(it.edges);
  }

  async function pollJob(jobId, onProgress) {
    while (true) {
      await new Promise((r) => setTimeout(r, 400));
      const st = await fetch(`/api/job/${jobId}`).then((r) => r.json());
      if (st.progress?.length && onProgress) onProgress(st.progress[0]);
      if (st.status === "done") return st.result;
      if (st.status === "error" || st.status === "cancelled") throw new Error(st.error || st.status);
    }
  }

  sec3.querySelector("#c8DfjRunBtn").addEventListener("click", async () => {
    const subset = sec3.querySelector("#c8DfjSub").value;
    const btn = sec3.querySelector("#c8DfjRunBtn");
    btn.disabled = true;
    btn.textContent = subset === "all" ? "Solving 201 LP (~20 s)…" : "Solving DFJ LP…";
    try {
      const subResp = await fetch(`/api/instance?subset=${encodeURIComponent(subset)}`).then((r) => r.json());
      dfjMap.setAgencies(subResp.agencies, { fit: true });

      let data;
      if (subset === "all") {
        const jobInit = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ algorithm: "dfj_lb", subset, objective: "dist", async: true }),
        }).then((r) => r.json());
        data = await pollJob(jobInit.job_id, (p) => {
          sec3.querySelector("#c8DfjMeta").textContent = `Iter ${p.iter}: ${p.obj.toFixed(1)} km (${p.total_cuts} cuts)…`;
        });
      } else {
        data = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ algorithm: "dfj_lb", subset, objective: "dist" }),
        }).then((r) => r.json());
      }

      dfjIters = data.iters || [];
      dfjIterCursor = Math.max(0, dfjIters.length - 1);
      sec3.querySelector("#c8DfjIterCtrl").style.display = dfjIters.length ? "flex" : "none";
      sec3.querySelector("#c8DfjVal").textContent = `${data.lower_bound.toFixed(2)} km`;
      sec3.querySelector("#c8DfjMeta").textContent = `${data.iterations} iters · ${data.n_cuts} cuts · ${data.runtime_s} s`;

      drawLineChart(sec3.querySelector("#c8DfjChart"), {
        title: `DFJ Lower Bound Climbing Per Iteration (${subset})`,
        xLabel: "Cutting-Plane Iteration",
        yLabel: "LP Objective (km)",
        series: [{ name: "LP LB (km)", color: "#4ade80", points: dfjIters.map((it) => [it.iter, it.obj]) }],
      });
      renderDfjIteration();

      const b = sec3.querySelector("#c8DfjBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.method, detail: `${data.n_cuts} cuts, ${data.runtime_s} s` }));
      markDone("ch8-dfj");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run DFJ Cutting Planes (LIVE)";
    }
  });

  sec3.querySelector("#c8DfjPrevIter").addEventListener("click", () => {
    if (dfjIterCursor > 0) { dfjIterCursor -= 1; renderDfjIteration(); }
  });
  sec3.querySelector("#c8DfjNextIter").addEventListener("click", () => {
    if (dfjIterCursor < dfjIters.length - 1) { dfjIterCursor += 1; renderDfjIteration(); }
  });

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch8-dfj",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "When the DFJ cutting-plane solver stops with zero violated cuts, why is the resulting LP bound (12,112.55 km) STILL slightly below the best real tour (12,237.53 km)?",
        options: [
          "Fractional vertices (e.g. x_ij = 0.5) satisfy all DFJ cuts yet remain below integer tours.",
          "max_iters = 35 halted early before checking connected components on the last step.",
          "HiGHS scales capacities by 100,000, introducing a 1% rounding loss on OSRM kilometers.",
        ],
        answer: 0,
        explanation: "The DFJ LP relaxation (Held–Karp bound) is tightest among polynomial-time-separable LPs, leaving only the small fractional integrality gap between LP vertices and integer tours.",
      },
      {
        prompt: "Suppose a subset S of 5 cities has two outgoing edges of weight 0.35 each (total out-flow = 0.70 < 1). What is the sum of edges INSIDE S?",
        options: [
          "4.30 (exceeding |S| − 1 = 4 by 0.30, so S violates DFJ)",
          "5.00 (since all 5 nodes inside S have out-degree 1)",
          "3.65 (satisfying the DFJ inequality |S| − 1 = 4)",
        ],
        answer: 0,
        explanation: "Since ∑_{i∈S} out-degree(i) = 5, internal edges + outgoing edges = 5. If outgoing = 0.70 < 1, internal = 5 − 0.70 = 4.30 > 5 − 1 = 4!",
      },
    ],
  });

  // =========================================================================
  // 8.4 Multi-Start ILS (Live)
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch8-ils";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>8.4 Multi-Start Iterated Local Search (ILS + VND)</h3>
      <span class="section-done-pill" data-done-pill="ch8-ils">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> What is this non-GA benchmark solver, and how did pure Python + Numba match LKH-3 down to <code>12,237.528 km</code>?
    </div>

    <p>
      <strong>ILS is NOT a Genetic Algorithm</strong> (no population or crossover)—it is our own pure-Python <strong>benchmark ("reference") solver</strong> used as a yardstick alongside LKH-3.
      It scouts <strong>46 starting tours</strong> (26 Nearest-Neighbour + 20 random), polishes all 46 with full VND (<code>2-opt + Or-opt L=1..3</code>—which thrives here since ILS spends 30 s focusing on just the top 5 valleys rather than a tight per-child GA eval budget), keeps the top 5, and repeatedly shakes them to escape local optima using two kicks:
      1) <strong>Double-bridge kick</strong> (slice the tour into 4 chunks and rewire them out of order without reversing any segment—something 2-opt can never do in one move);
      2) <strong>Ruin-and-recreate</strong> (rip 6–15 cities out and reinsert each at its cheapest slot), followed by VND polishing.
    </p>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Time limit: <strong class="mono" id="c8IlsTimeVal">5</strong> s
            <input id="c8IlsSlider" type="range" min="3" max="20" value="5" />
          </label>
          <label>Seed <input id="c8IlsSeed" type="number" value="42" min="0" max="999" style="width:60px" /></label>
          <button type="button" class="btn btn-primary" id="c8IlsRunBtn">Run Live ILS</button>
        </div>
      </div>
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">ILS Best Tour</div><div class="stat-val" id="c8IlsBest">—</div><div class="stat-sub" id="c8IlsMeta">Click Run Live ILS</div></div>
        <div class="stat-card"><div class="stat-label">30s Recorded ILS</div><div class="stat-val">${refCmp?.ils_dist?.cost?.toFixed(3) ?? "12,237.528"} km</div><div class="stat-sub">${refCmp?.ils_dist?.iterations ?? 4714} kicks · matches LKH-3!</div></div>
      </div>
      <canvas id="c8IlsCanvas" class="chart-canvas"></canvas>
      <div class="badge-row" id="c8IlsBadge"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch8-dfj">← Prev: 8.3 DFJ Lower Bound</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch8-ladder">Next: 8.5 LKH-3, OR-Tools &amp; Ladder →</button>
    </div>
  `;
  root.appendChild(sec4);

  const ilsSlider = sec4.querySelector("#c8IlsSlider");
  ilsSlider.addEventListener("input", () => {
    sec4.querySelector("#c8IlsTimeVal").textContent = ilsSlider.value;
  });

  sec4.querySelector("#c8IlsRunBtn").addEventListener("click", async () => {
    const btn = sec4.querySelector("#c8IlsRunBtn");
    const tLim = Number(ilsSlider.value);
    const seed = Number(sec4.querySelector("#c8IlsSeed").value) || 42;
    btn.disabled = true;
    btn.textContent = `Running ILS (${tLim}s)…`;
    try {
      const jobInit = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ algorithm: "ils", subset: "all", objective: "dist", time_limit_s: tLim, seed, async: true }),
      }).then((r) => r.json());
      const data = await pollJob(jobInit.job_id, (p) => {
        sec4.querySelector("#c8IlsMeta").textContent = `${p.elapsed_s.toFixed(1)}s · best ${p.best_cost.toFixed(2)} km`;
      });
      sec4.querySelector("#c8IlsBest").textContent = `${data.best_cost.toFixed(3)} km`;
      sec4.querySelector("#c8IlsMeta").textContent = `${data.iterations} kicks in ${data.runtime_s} s`;
      drawLineChart(sec4.querySelector("#c8IlsCanvas"), {
        title: `Live ILS Convergence Over ${tLim}s (seed ${seed})`,
        xLabel: "Elapsed Time (s)",
        yLabel: "Best Tour (km)",
        hLines: [{ y: 12237.528, label: "LKH-3 (12,237.53 km)", color: "#fbbf24" }],
        series: [{ name: "ILS Best (km)", color: "#4ade80", points: data.trace.map((pt) => [pt.elapsed_s, pt.best_cost]) }],
      });
      const b = sec4.querySelector("#c8IlsBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.method, detail: `${data.iterations} kicks, ${data.runtime_s} s` }));
      markDone("ch8-ils");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Live ILS";
    }
  });

  // =========================================================================
  // 8.5 LKH-3, OR-Tools GLS & Final Results Ladder
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch8-ladder";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>8.5 LKH-3, OR-Tools Guided Local Search &amp; The Results Ladder</h3>
      <span class="section-done-pill" data-done-pill="ch8-ladder">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How does LKH-3 transform ATSP into a symmetric graph, why did OR-Tools lag under default settings, and how do all methods rank between LB and REF?
    </div>

    <p>
      • <strong>LKH-3:</strong> uses variable-depth $k$-opt (Lin–Kernighan) guided by $\\alpha$-nearness candidate sets from minimum 1-trees, and converts our $n=201$ ATSP into a symmetric $2n=402$-node TSP by splitting each city $i$ into $(i_{\\text{in}}, i_{\\text{out}})$ with a large negative cost $-M$ between them. It hit <strong>12,237.528 km</strong> (9.47 s) and <strong>205.569 h</strong> (9.27 s)—meaning <strong>three completely unrelated methods</strong> (LKH-3, our ILS, and <code>GA + 2-opt</code> seed 3) all landed on the exact same tour!<br />
      • <strong>OR-Tools Guided Local Search (GLS):</strong> penalizes "bad" long edges when stuck in a local optimum. With default <code>PATH_CHEAPEST_ARC</code> + <code>1,000</code> scaling, it scored <code>12,513.45 km</code> (30s) and <code>12,374.82 km</code> (10 min); tuning first-solution to <code>CHRISTOFIDES</code> + <code>10,000</code> scaling improved it to <strong>12,280.76 km</strong> (stalling at 14.7 s). Be fair: OR-Tools is a general vehicle-routing toolkit (time windows, capacities), not a specialized ATSP solver.
    </p>

    <div class="widget-box">
      <canvas id="c8LadderCanvas" class="chart-canvas" style="height:290px"></canvas>
      <div class="badge-row" id="c8LadderBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch8-ils">← Prev: 8.4 Multi-Start ILS</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch9-protocol">Next: Ch 9.1 30-Run Statistics →</button>
    </div>
  `;
  root.appendChild(sec5);

  function renderLadder() {
    const t = ana30?.table || [];
    const findRow = (b, m) => t.find((r) => r.budget_tag === b && r.method === m);
    const items = [
      { label: "DFJ LP Lower Bound", value: refCmp?.ils_dist?.dfj_lp_lb_km || 12112.55, valueText: "12,112.55 km (floor)", color: "#94a3b8" },
      { label: "LKH-3 / ILS / GA+2opt s3", value: 12237.53, valueText: "12,237.53 km (+1.03% LB)", color: "#4ade80" },
      { label: "GA+2opt (2M, 30-run mean)", value: findRow("2m", "ga_2opt")?.mean_km || 12251.77, valueText: `${(findRow("2m", "ga_2opt")?.mean_km || 12251.77).toFixed(2)} km (+1.15% LB)`, color: "#22c55e" },
      { label: "OR-Tools (Christofides)", value: 12280.76, valueText: "12,280.76 km (30s/10m)", color: "#38bdf8" },
      { label: "GA+2opt (200k mean)", value: findRow("200k", "ga_2opt")?.mean_km || 12295.39, valueText: `${(findRow("200k", "ga_2opt")?.mean_km || 12295.39).toFixed(2)} km`, color: "#0ea5e9" },
      { label: "Plain GA (2M mean)", value: findRow("2m", "ga")?.mean_km || 13010.0, valueText: `${(findRow("2m", "ga")?.mean_km || 13010.0).toFixed(1)} km`, color: "#f59e0b" },
      { label: "Nearest Neighbour (best)", value: 14034.86, valueText: "14,034.86 km", color: "#fb923c" },
      { label: "Plain GA (200k mean)", value: findRow("200k", "ga")?.mean_km || 15237.68, valueText: `${(findRow("200k", "ga")?.mean_km || 15237.68).toFixed(1)} km`, color: "#ef4444" },
    ];
    drawHorizontalBarChart(sec5.querySelector("#c8LadderCanvas"), {
      title: "Full Project Ladder: Lower Bound ≤ Optimum ≤ Best-Known ≤ Methods",
      xLabel: "Tour Distance (km)",
      items,
    });
  }
  requestAnimationFrame(renderLadder);
  window.addEventListener("themechange", renderLadder);
  sec5.querySelector("#c8LadderBadge").appendChild(
    makeBadge({ kind: "recorded", text: "Saved reference & 30-run benchmark ladder", detail: "LKH-3, ILS, OR-Tools, 30-run means" })
  );

  mountQuiz({
    container: sec5.querySelector("[data-quiz-slot]"),
    sectionId: "ch8-ladder",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In LKH-3's 2n ATSP-to-symmetric-TSP transformation, each agency i becomes (i_in, i_out) joined by a zero/large-negative edge. Why must that internal edge be forced into every valid tour?",
        options: [
          "Otherwise a tour could enter i_in and exit another city, breaking directed sequence.",
          "Otherwise LKH-3 doubles every distance by 2× without negative edge offsets.",
          "Otherwise OSRM generates 402 coordinates when splitting north and south Algeria.",
        ],
        answer: 0,
        explanation: "Forcing every tour to use all n (i_in, i_out) edges makes every remaining edge connect some j_out to k_in, representing directed cost c(j, k) cleanly.",
      },
      {
        prompt: "Why did changing OR-Tools' integer scaling from 1,000 to 10,000 and first-solution heuristic to CHRISTOFIDES improve its score from 12,513 km to 12,280.76 km?",
        options: [
          "10,000 scaling preserves 4-decimal OSRM precision and Christofides starts GLS better.",
          "10,000 scaling switches OR-Tools from Guided Local Search to DFJ cutting planes.",
          "CHRISTOFIDES runs 2M memetic GA evaluations before handing off to Guided Local Search.",
        ],
        answer: 0,
        explanation: "OR-Tools requires integer arc costs; 10,000 scaling preserves all 4 decimal places of our OSRM km matrix with zero rounding loss.",
      },
    ],
  });

  for (const s of [sec1, sec2, sec3, sec4, sec5]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
