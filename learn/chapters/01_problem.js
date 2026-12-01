/**
 * Chapter 1: The Problem (201 Agencies, TSP Formal Model, Asymmetry, Combinatorial Explosion, Heuristics & NN)
 */

import { AlgeriaMapWidget, BRAND_COLORS, STRATUM_COLORS } from "../widgets/algeria_map.js";
import { badgeHTML, makeBadge, renderMathIn, termLink } from "../widgets/badges.js";
import { drawGroupedBarChart, drawNumericHistogram } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_1_META = {
  id: "ch1",
  title: "Ch 1 · The problem",
  sections: [
    { id: "ch1-scenario", title: "1.1 The 201-agency scenario" },
    { id: "ch1-formal-model", title: "1.2 TSP formal model" },
    { id: "ch1-asymmetric", title: "1.3 Asymmetric TSP" },
    { id: "ch1-explosion", title: "1.4 Combinatorial explosion" },
    { id: "ch1-heuristics", title: "1.5 Exact vs Heuristic & NN" },
  ],
};

function formatFactorialApprox(n) {
  if (n <= 1) return "1";
  if (n <= 18) {
    let f = 1;
    for (let k = 2; k <= n; k++) f *= k;
    return f.toLocaleString();
  }
  // log10(n!) via sum of log10
  let log10 = 0;
  for (let k = 2; k <= n; k++) log10 += Math.log10(k);
  const exp = Math.floor(log10);
  const mant = Math.pow(10, log10 - exp);
  return `${mant.toFixed(2)} × 10^${exp}`;
}

function formatDuration(seconds) {
  if (seconds < 1e-3) return `${(seconds * 1e6).toFixed(1)} µs`;
  if (seconds < 1) return `${(seconds * 1e3).toFixed(1)} ms`;
  if (seconds < 60) return `${seconds.toFixed(2)} s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} hours`;
  const years = seconds / (365.25 * 86400);
  if (years < 1e6) return `${years.toLocaleString(undefined, { maximumFractionDigits: 0 })} years`;
  const logY = Math.log10(years);
  const exp = Math.floor(logY);
  const mant = Math.pow(10, logY - exp);
  return `${mant.toFixed(2)} × 10^${exp} years`;
}

export function renderChapter1(root, ctx) {
  const { instance, recorded, markDone, navTo } = ctx;
  const agencies = instance.agencies;
  const agencyById = new Map(agencies.map((a) => [a.id, a]));
  const stats = instance.stats;
  const srcCmp = recorded.source_comparison;
  const etaMet = recorded.eta_model_metrics;

  const chHead = document.createElement("div");
  chHead.id = "ch1";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 1</span>
    <h2>The Problem: Visiting All 201 Yalidine Agencies</h2>
    <p>From real Algerian geography and road asymmetry to why brute force is impossible and Nearest Neighbour is only a starting point.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 1.1 Scenario & Map
  // =========================================================================
  const strataCounts = {
    north: agencies.filter((a) => a.stratum === "north").length,
    highlands: agencies.filter((a) => a.stratum === "highlands").length,
    south: agencies.filter((a) => a.stratum === "south").length,
  };
  const wilayaSet = new Set(agencies.map((a) => a.wilaya_code));
  const algerCount = agencies.filter((a) => a.wilaya_code === 16).length;

  const sec1 = document.createElement("section");
  sec1.id = "ch1-scenario";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>1.1 The Scenario: 201 Agencies Across Algeria</h3>
      <span class="section-done-pill" data-done-pill="ch1-scenario">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> What real-world problem are we solving, and why is Algeria's geography tricky for routing?
    </div>

    <p>
      The Yalidine CEO needs to visit <strong>every one of the ${agencies.length} stop-desk agencies</strong> across
      <strong>${wilayaSet.size} of Algeria's 58 ${termLink("wilaya", "wilayas")}</strong> and return to the start.
      Most agencies cluster densely along the Mediterranean coast (${strataCounts.north} in the ${termLink("stratum", "North")}; ${algerCount} in Alger alone),
      while ${strataCounts.highlands} sit in the Highlands and ${strataCounts.south} span vast desert distances in the South.
    </p>

    <div class="step-label">Explore the Real Network</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Map layer
            <select id="s1MapMode">
              <option value="vector" selected>Vector Algeria (Offline)</option>
              <option value="esri-dark">Esri Dark (Online tiles)</option>
              <option value="osm">OpenStreetMap (Online tiles)</option>
            </select>
          </label>
          <label>Colour by
            <select id="s1ColorBy">
              <option value="stratum" selected>Geographic Stratum</option>
              <option value="brand">Group Brand</option>
            </select>
          </label>
          <label>Filter
            <select id="s1Filter">
              <option value="all">All 201 agencies</option>
              <option value="north">North ≥ 35° (${strataCounts.north})</option>
              <option value="highlands">Highlands 32°–35° (${strataCounts.highlands})</option>
              <option value="south">South &lt; 32° (${strataCounts.south})</option>
            </select>
          </label>
        </div>
        <button type="button" class="btn btn-chip" id="s1FitBtn">Fit Algeria</button>
      </div>
      <div id="s1MapStage" class="map-stage"></div>
      <div id="s1Legend" class="map-legend"></div>
      <div id="s1Inspector" class="stat-card" style="margin-top:10px">
        <div class="stat-label">Agency Inspector (click any dot on the map)</div>
        <div id="s1InspectorBody" style="font-size:13.5px;margin-top:4px;color:var(--text-secondary)">
          Click any agency pin to inspect its matrix ID (<code>0..200</code>), brand, wilaya, commune, and GPS coordinates.
        </div>
      </div>
      <div class="badge-row" id="s1BadgeRow"></div>
    </div>

    <div class="step-label">What happened in our project</div>
    <p>
      Three Saharan wilayas (Bordj Badji Mokhtar, Béni Abbès, In Guezzam) have no Yalidine agency, leaving <strong>55 active wilayas</strong>.
      Each agency is assigned an integer ID (<code>0..200</code>) that acts as its row and column index in every <code>201 × 201</code> road matrix.
      In this <strong>Level 1</strong> formulation, we optimize total route distance or pure driving time around the loop—without multi-day schedules, closing hours, or overnight stops yet.
    </p>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch0-guide">← Prev: Ch 0</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch1-formal-model">Next: 1.2 TSP Formal Model →</button>
    </div>
  `;
  root.appendChild(sec1);

  const s1BadgeRow = sec1.querySelector("#s1BadgeRow");
  s1BadgeRow.appendChild(makeBadge({ kind: "live", text: "Live 201-agency dataset", detail: `${agencies.length} agencies loaded` }));

  const s1Map = new AlgeriaMapWidget(sec1.querySelector("#s1MapStage"), {
    initialMode: "vector",
    onAgencyClick: (ag) => {
      s1Map.setHighlight(ag.id);
      sec1.querySelector("#s1InspectorBody").innerHTML = `
        <strong>ID #${ag.id} · ${ag.name}</strong><br />
        <span>Wilaya ${ag.wilaya_code} (${ag.wilaya_name}) · Commune: ${ag.commune} · Stratum: <strong>${ag.stratum}</strong></span><br />
        <span class="mono" style="font-size:12px;color:var(--text-muted)">Brand: ${ag.brand} · Coords: (${ag.lat.toFixed(5)}, ${ag.lon.toFixed(5)}) · Source: ${ag.source}</span>
      `;
      markDone("ch1-scenario");
    },
  });
  s1Map.setAgencies(agencies);

  function renderS1Legend(mode) {
    const map = mode === "brand" ? BRAND_COLORS : {
      "North (lat ≥ 35°)": STRATUM_COLORS.north,
      "Highlands (32°–35°)": STRATUM_COLORS.highlands,
      "South (lat < 32°)": STRATUM_COLORS.south,
    };
    sec1.querySelector("#s1Legend").innerHTML = Object.entries(map)
      .map(([k, col]) => `<span class="legend-item"><span class="legend-swatch" style="background:${col}"></span>${k}</span>`)
      .join("");
  }
  renderS1Legend("stratum");

  sec1.querySelector("#s1MapMode").addEventListener("change", (e) => s1Map.setMode(e.target.value));
  sec1.querySelector("#s1ColorBy").addEventListener("change", (e) => {
    s1Map.setColorBy(e.target.value);
    renderS1Legend(e.target.value);
  });
  sec1.querySelector("#s1Filter").addEventListener("change", (e) => s1Map.setFilterStratum(e.target.value));
  sec1.querySelector("#s1FitBtn").addEventListener("click", () => s1Map.fitAll());

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch1-scenario",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Suppose someone re-sorted the 201-agency list alphabetically by commune without updating the 201 × 201 distance matrix. What would break silently?",
        options: [
          "The cost function would crash with a shape mismatch because the count changed from 201.",
          "Matrix lookups M[i, j] would read wrong road legs because agency ID 0..200 is the sole index.",
          "Nothing would break because the distance matrix matches agencies by text name at runtime.",
        ],
        answer: 1,
        explanation: "The 201×201 road matrices are plain numerical grids with no name headers; agency ID 0..200 is the only link between an agency and its matrix row/column.",
      },
      {
        prompt: "Which statement accurately describes the spatial skew of our 201-agency dataset?",
        options: [
          "Agencies are distributed roughly proportionally to land area, placing over 60% of stops in the southern wilayas.",
          "Most wilayas have 20+ agencies each, leaving only 3 coastal wilayas uncovered in the north.",
          "80% of agencies (161/201) sit in the north (lat ≥ 35°), while 18 southern agencies span vast desert gaps.",
        ],
        answer: 2,
        explanation: "161 agencies are northern (26 in Alger alone), 22 are in the Highlands, and 18 are in the South across 55 covered wilayas.",
      },
    ],
  });

  // =========================================================================
  // 1.2 TSP Formal Model (Interactive Tour Builder via /api/evaluate)
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch1-formal-model";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>1.2 TSP Formal Model: Permutation, Cost Matrix &amp; Tour Cost</h3>
      <span class="section-done-pill" data-done-pill="ch1-formal-model">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How do we represent a tour in Python so that invalid tours (skipped or repeated cities) are impossible?
    </div>

    <p>
      We encode a tour as a ${termLink("permutation", "permutation")} $\\pi = (\\pi_0, \\pi_1, \\dots, \\pi_{n-1})$ of the agency IDs.
      Every agency appears once, and after visiting $\\pi_{n-1}$ we always pay the closing leg back to $\\pi_0$.
    </p>

    <div class="step-label">Play With It: Build Your Own Tour on Real Agencies</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Real subset
            <select id="s2SubsetSelect">
              <option value="wilaya:9" selected>Blida wilaya (8 agencies)</option>
              <option value="wilaya:31">Oran wilaya (7 agencies)</option>
              <option value="wilaya:21">Skikda wilaya (8 agencies)</option>
              <option value="demo8">8 Algerian hubs (coast to Sahara)</option>
            </select>
          </label>
          <label>Objective
            <select id="s2ObjSelect">
              <option value="dist" selected>Road Distance (km)</option>
              <option value="osrm_dur">OSRM Duration (min)</option>
              <option value="eta_dur">Calibrated ETA (min)</option>
            </select>
          </label>
        </div>
        <div class="widget-controls">
          <button type="button" class="btn btn-chip" id="s2UndoBtn">Undo last</button>
          <button type="button" class="btn btn-chip" id="s2ResetBtn">Clear tour</button>
          <button type="button" class="btn btn-chip" id="s2NnBtn">Fill with Nearest Neighbour</button>
        </div>
      </div>

      <p style="font-size:13px;color:var(--text-muted);margin:0 0 8px">
        Click agencies on the map or below in the order you want to visit them. Once all agencies in the subset are picked, the live solver computes the exact closed tour cost!
      </p>

      <div id="s2ChipList" class="chip-list"></div>
      <div class="split-2">
        <div>
          <div id="s2MapStage" class="map-stage compact"></div>
        </div>
        <div>
          <div class="stat-grid">
            <div class="stat-card">
              <div class="stat-label">Stops Picked</div>
              <div class="stat-val" id="s2PickedCount">0 / 8</div>
              <div class="stat-sub" id="s2TourState">Click agencies to build π</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Exact Tour Cost</div>
              <div class="stat-val" id="s2LiveCost">—</div>
              <div class="stat-sub" id="s2AltCosts">Finish tour to evaluate</div>
            </div>
          </div>
          <div class="data-table-wrap" style="max-height:220px;overflow-y:auto">
            <table class="data-table">
              <thead><tr><th>Leg</th><th>From → To</th><th class="num">Cost</th></tr></thead>
              <tbody id="s2LegsBody"><tr><td colspan="3" style="color:var(--text-muted)">No legs yet.</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="badge-row" id="s2BadgeRow"></div>
    </div>

    <div class="step-label">The Precise Formula</div>
    <div class="formula-box">
      <div data-tex="\\text{cost}(\\pi) = \\sum_{k=0}^{n-2} M[\\pi_k, \\pi_{k+1}] \\;+\\; M[\\pi_{n-1}, \\pi_0]" data-display="true"></div>
      <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-secondary)">
        Notice the closing term $M[\\pi_{n-1}, \\pi_0]$: forgetting the return leg turns a TSP cycle into an open path.
        Each entry $M[a, b]$ holds the road distance (km) or travel time (seconds) from agency $a$ to $b$; if a road pair were ever unroutable (<code>NaN</code> or infinite), our matrix sanitizer replaces it with a massive penalty ($10\\times$ the largest finite cost) so invalid legs are avoided without crashing.
        Compiled with Numba JIT, evaluating a full 201-node tour runs in ~1 microsecond.
      </p>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-scenario">← Prev: 1.1 The 201 Agencies</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch1-asymmetric">Next: 1.3 Asymmetric TSP →</button>
    </div>
  `;
  root.appendChild(sec2);

  const s2Map = new AlgeriaMapWidget(sec2.querySelector("#s2MapStage"), {
    initialMode: "vector",
    onAgencyClick: (ag) => toggleS2Agency(ag.id),
  });

  let s2Sub = null;
  let s2Perm = [];
  let s2LastEval = null;

  function formatObjVal(evalObj, obj) {
    if (!evalObj) return "—";
    if (obj === "dist") return `${evalObj.dist_km.toFixed(2)} km`;
    const secs = obj === "osrm_dur" ? evalObj.osrm_dur_s : evalObj.eta_dur_s;
    return `${(secs / 60).toFixed(1)} min`;
  }

  async function loadS2Subset(subsetKey) {
    const res = await fetch(`/api/instance?subset=${encodeURIComponent(subsetKey)}`);
    s2Sub = await res.json();
    s2Perm = [];
    s2LastEval = null;
    s2Map.setAgencies(s2Sub.agencies, { fit: true });
    s2Map.setTour([], { closed: false });
    renderS2State();
  }

  async function evaluateS2IfComplete() {
    if (!s2Sub || s2Perm.length !== s2Sub.n) {
      s2LastEval = null;
      renderS2State();
      return;
    }
    const obj = sec2.querySelector("#s2ObjSelect").value;
    const t0 = performance.now();
    const resp = await fetch("/api/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ perm: s2Perm, objective: obj, ids: s2Sub.ids }),
    });
    const data = await resp.json();
    const dtMs = performance.now() - t0;
    s2LastEval = { ...data, dtMs };
    markDone("ch1-formal-model");
    renderS2State();
  }

  function toggleS2Agency(id) {
    if (!s2Sub) return;
    const idx = s2Perm.indexOf(id);
    if (idx !== -1) {
      s2Perm.splice(idx, 1);
      s2LastEval = null;
      renderS2State();
    } else if (s2Perm.length < s2Sub.n) {
      s2Perm.push(id);
      if (s2Perm.length === s2Sub.n) {
        evaluateS2IfComplete();
      } else {
        renderS2State();
      }
    }
  }

  function renderS2State() {
    if (!s2Sub) return;
    const obj = sec2.querySelector("#s2ObjSelect").value;
    const chipsEl = sec2.querySelector("#s2ChipList");
    chipsEl.innerHTML = "";
    for (const ag of s2Sub.agencies) {
      const pos = s2Perm.indexOf(ag.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `agency-chip ${pos !== -1 ? "picked" : ""}`;
      btn.textContent = pos !== -1 ? `#${pos + 1} · ${ag.name.replace(/\s*\[.*\]/, "")}` : `#${ag.id} ${ag.name.replace(/\s*\[.*\]/, "")}`;
      btn.addEventListener("click", () => toggleS2Agency(ag.id));
      chipsEl.appendChild(btn);
    }

    const complete = s2Perm.length === s2Sub.n;
    s2Map.setTour(s2Perm, { closed: complete });

    sec2.querySelector("#s2PickedCount").textContent = `${s2Perm.length} / ${s2Sub.n}`;
    sec2.querySelector("#s2TourState").textContent = complete
      ? `Closed tour π = [${s2Perm.join(", ")}]`
      : `Pick ${s2Sub.n - s2Perm.length} more agency(ies)`;

    const costEl = sec2.querySelector("#s2LiveCost");
    const altEl = sec2.querySelector("#s2AltCosts");
    const legsBody = sec2.querySelector("#s2LegsBody");
    const badgeRow = sec2.querySelector("#s2BadgeRow");
    badgeRow.innerHTML = "";

    if (s2LastEval && complete) {
      costEl.textContent = formatObjVal(s2LastEval, obj);
      altEl.textContent = `Dist ${s2LastEval.dist_km.toFixed(1)} km · OSRM ${(s2LastEval.osrm_dur_s / 60).toFixed(1)}m · ETA ${(s2LastEval.eta_dur_s / 60).toFixed(1)}m`;
      legsBody.innerHTML = s2LastEval.legs
        .map((leg) => {
          const val = obj === "dist" ? `${leg.dist_km.toFixed(2)} km` : `${((obj === "osrm_dur" ? leg.osrm_dur_s : leg.eta_dur_s) / 60).toFixed(1)} min`;
          const a = agencyById.get(leg.from_id);
          const b = agencyById.get(leg.to_id);
          const tag = leg.step === s2LastEval.n - 1 ? " (return)" : "";
          return `<tr><td class="mono">${leg.step + 1}${tag}</td><td>#${leg.from_id} ${a?.commune || ""} → #${leg.to_id} ${b?.commune || ""}</td><td class="num">${val}</td></tr>`;
        })
        .join("");
      badgeRow.appendChild(
        makeBadge({
          kind: "live",
          text: `${s2LastEval.source} via /api/evaluate`,
          detail: `${s2Sub.subset} · ${s2LastEval.dtMs.toFixed(1)} ms roundtrip`,
        })
      );
    } else {
      costEl.textContent = "—";
      altEl.textContent = complete ? "Evaluating..." : "Complete the cycle to evaluate";
      legsBody.innerHTML = s2Perm.length < 2
        ? `<tr><td colspan="3" style="color:var(--text-muted)">Pick at least 2 agencies to see legs.</td></tr>`
        : s2Perm.slice(0, -1).map((u, idx) => {
            const v = s2Perm[idx + 1];
            const ui = s2Sub.ids.indexOf(u);
            const vi = s2Sub.ids.indexOf(v);
            const mat = obj === "dist" ? s2Sub.dist : obj === "osrm_dur" ? s2Sub.osrm_dur : s2Sub.eta_dur;
            const raw = mat[ui][vi];
            const txt = obj === "dist" ? `${raw.toFixed(2)} km` : `${(raw / 60).toFixed(1)} min`;
            return `<tr><td class="mono">${idx + 1}</td><td>#${u} → #${v}</td><td class="num">${txt}</td></tr>`;
          }).join("");
    }
  }

  sec2.querySelector("#s2SubsetSelect").addEventListener("change", (e) => loadS2Subset(e.target.value));
  sec2.querySelector("#s2ObjSelect").addEventListener("change", () => evaluateS2IfComplete());
  sec2.querySelector("#s2UndoBtn").addEventListener("click", () => {
    if (s2Perm.length) {
      s2Perm.pop();
      s2LastEval = null;
      renderS2State();
    }
  });
  sec2.querySelector("#s2ResetBtn").addEventListener("click", () => {
    s2Perm = [];
    s2LastEval = null;
    renderS2State();
  });
  sec2.querySelector("#s2NnBtn").addEventListener("click", async () => {
    if (!s2Sub) return;
    const obj = sec2.querySelector("#s2ObjSelect").value;
    const resp = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ algorithm: "nn", subset: s2Sub.subset, objective: obj, all_starts: true }),
    });
    const data = await resp.json();
    s2Perm = data.best_perm;
    await evaluateS2IfComplete();
  });
  loadS2Subset("wilaya:9");

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch1-formal-model",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Suppose a bug in the tour-cost formula omitted the final M[perm[n−1], perm[0]] term. Why would an optimizer exploit that bug heavily on our Algeria map?",
        options: [
          "It turns the closed cycle into an open path, letting tours end in Tamanrasset without paying the return leg.",
          "It double-counts the distance between the first two agencies at indices 0 and 1 in the permutation.",
          "It makes every valid permutation evaluate to the exact same total cost regardless of agency order.",
        ],
        answer: 0,
        explanation: "Without the closing edge, the optimizer can start in the North and finish in an isolated southern city like Tamanrasset or Djanet for free.",
      },
      {
        prompt: "Suppose a matrix accidentally contained a missing/unroutable entry (NaN or ∞). How does our loader keep the solver safe without dropping the agency?",
        options: [
          "It deletes both the origin and destination agency IDs from every permutation.",
          "It replaces non-finite entries with 0.0 so unroutable legs contribute zero cost.",
          "It replaces non-finite entries with 10× the max finite value and emits a warning.",
        ],
        answer: 2,
        explanation: "Replacing non-finite entries with 10× max_finite turns any unroutable leg into a prohibitive penalty while keeping tour costs finite.",
      },
    ],
  });

  // =========================================================================
  // 1.3 Asymmetric TSP
  // =========================================================================
  const topPairs = stats.top_asym_pairs || [];
  const defaultPair = topPairs[0] || { from_id: 0, to_id: 1 };

  const sec3 = document.createElement("section");
  sec3.id = "ch1-asymmetric";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>1.3 Asymmetric TSP: Why A → B ≠ B → A</h3>
      <span class="section-done-pill" data-done-pill="ch1-asymmetric">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why can't we assume the cost matrix is symmetric, and how big is the asymmetry in our Algeria data?
    </div>

    <p>
      Real roads have one-way streets, divided highways, and different entry/exit ramps—and our ML ${termLink("eta", "ETA model")} also learns directional urban effects.
      Therefore $c(i, j) \\neq c(j, i)$ in general, making our problem an ${termLink("atsp", "Asymmetric TSP (ATSP)")}.
    </p>

    <div class="step-label">Play With It: Compare Both Directions Between Any Two Agencies</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Agency A
            <select id="s3OrigSelect"></select>
          </label>
          <label>Agency B
            <select id="s3DestSelect"></select>
          </label>
        </div>
        <div class="widget-controls">
          <button type="button" class="btn btn-chip" id="s3SwapBtn">Swap A ↔ B</button>
          <button type="button" class="btn btn-chip" id="s3TopAsymBtn">Load most asymmetric pair</button>
        </div>
      </div>

      <div class="split-2">
        <div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>Metric</th><th class="num">A → B</th><th class="num">B → A</th><th class="num">|Δ| / min</th></tr></thead>
              <tbody id="s3PairTable"></tbody>
            </table>
          </div>
          <div class="stat-grid" style="margin-top:10px">
            <div class="stat-card">
              <div class="stat-label">Mean Dist Asymmetry</div>
              <div class="stat-val">${stats.asymmetry_dist_pct.toFixed(2)}%</div>
              <div class="stat-sub">OSRM road km</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Mean OSRM Time Asym.</div>
              <div class="stat-val">${stats.asymmetry_osrm_pct.toFixed(2)}%</div>
              <div class="stat-sub">Raw OSRM profile</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Mean ETA Time Asym.</div>
              <div class="stat-val">${stats.asymmetry_eta_pct.toFixed(2)}%</div>
              <div class="stat-sub">Calibrated ML ETA</div>
            </div>
          </div>
        </div>
        <div>
          <canvas id="s3HistCanvas" class="chart-canvas"></canvas>
          <div style="font-size:12px;color:var(--text-muted);margin-top:6px">
            Distribution of pairwise asymmetry across all <strong>${stats.n_pairs.toLocaleString()}</strong> off-diagonal pairs: ETA calibration raises mean asymmetry from ${stats.asymmetry_osrm_pct.toFixed(2)}% to ${stats.asymmetry_eta_pct.toFixed(2)}%.
          </div>
        </div>
      </div>
      <div class="badge-row" id="s3BadgeRow"></div>
    </div>

    <details class="deeper-box">
      <summary>Go deeper: Why 1%–3% asymmetry still breaks symmetric 2-opt</summary>
      <div class="deeper-body">
        Even though average asymmetry is small (${srcCmp?.osrm_full_matrix?.duration_asymmetry?.mean ? (srcCmp.osrm_full_matrix.duration_asymmetry.mean * 100).toFixed(2) : "1.09"}% OSRM, ${etaMet?.matrix_diagnostics?.eta_asymmetry?.mean ? (etaMet.matrix_diagnostics.eta_asymmetry.mean * 100).toFixed(2) : "3.16"}% ETA),
        the 95th percentile reaches <strong>4.5%</strong> (distance) and <strong>10.4%</strong> (ETA), and reversing a 50-city segment flips 49 inner edges at once!
        In Chapter 5 we will see why ignoring reversed inner edges produces wrong 2-opt deltas.
      </div>
    </details>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-formal-model">← Prev: 1.2 TSP Formal Model</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch1-explosion">Next: 1.4 Combinatorial Explosion →</button>
    </div>
  `;
  root.appendChild(sec3);

  sec3.querySelector("#s3BadgeRow").appendChild(
    makeBadge({ kind: "live", text: "Computed from full 201×201 matrices via /api/instance", detail: `${stats.n_pairs.toLocaleString()} pairs` })
  );

  const origSel = sec3.querySelector("#s3OrigSelect");
  const destSel = sec3.querySelector("#s3DestSelect");
  const optsHtml = agencies
    .map((a) => `<option value="${a.id}">#${a.id} · ${a.wilaya_name} — ${a.name.slice(0, 34)}</option>`)
    .join("");
  origSel.innerHTML = optsHtml;
  destSel.innerHTML = optsHtml;
  origSel.value = String(defaultPair.from_id);
  destSel.value = String(defaultPair.to_id);

  function updateS3Pair() {
    const a = Number(origSel.value);
    const b = Number(destSel.value);
    const tbody = sec3.querySelector("#s3PairTable");
    if (a === b) {
      tbody.innerHTML = `<tr><td colspan="4" style="color:var(--text-muted)">Pick two different agencies A and B.</td></tr>`;
      return;
    }
    const dAB = instance.dist[a][b];
    const dBA = instance.dist[b][a];
    const oAB = instance.osrm_dur[a][b] / 60;
    const oBA = instance.osrm_dur[b][a] / 60;
    const eAB = instance.eta_dur[a][b] / 60;
    const eBA = instance.eta_dur[b][a] / 60;
    const pct = (x, y) => ((Math.abs(x - y) / Math.max(1e-9, Math.min(x, y))) * 100).toFixed(2) + "%";

    tbody.innerHTML = `
      <tr><td>OSRM Distance</td><td class="num">${dAB.toFixed(2)} km</td><td class="num">${dBA.toFixed(2)} km</td><td class="num">${pct(dAB, dBA)}</td></tr>
      <tr><td>OSRM Duration</td><td class="num">${oAB.toFixed(1)} min</td><td class="num">${oBA.toFixed(1)} min</td><td class="num">${pct(oAB, oBA)}</td></tr>
      <tr><td>Calibrated ETA</td><td class="num">${eAB.toFixed(1)} min</td><td class="num">${eBA.toFixed(1)} min</td><td class="num">${pct(eAB, eBA)}</td></tr>
    `;
  }

  function renderS3Hist() {
    const hist = stats.asym_hist || [];
    drawGroupedBarChart(sec3.querySelector("#s3HistCanvas"), {
      title: "Pairwise Asymmetry |c(i,j)−c(j,i)| / c(i,j) (% of 40,200 pairs)",
      labels: hist.map((h) => h.label),
      yLabel: "% of pairs",
      series: [
        { name: "OSRM Dur (1.09% mean)", color: "#38bdf8", values: hist.map((h) => h.osrm_pct) },
        { name: "ETA Dur (3.16% mean)", color: "#f59e0b", values: hist.map((h) => h.eta_pct) },
      ],
    });
  }

  origSel.addEventListener("change", () => { updateS3Pair(); markDone("ch1-asymmetric"); });
  destSel.addEventListener("change", () => { updateS3Pair(); markDone("ch1-asymmetric"); });
  sec3.querySelector("#s3SwapBtn").addEventListener("click", () => {
    const tmp = origSel.value;
    origSel.value = destSel.value;
    destSel.value = tmp;
    updateS3Pair();
    markDone("ch1-asymmetric");
  });
  let topPairCursor = 0;
  sec3.querySelector("#s3TopAsymBtn").addEventListener("click", () => {
    if (!topPairs.length) return;
    const p = topPairs[topPairCursor % topPairs.length];
    topPairCursor += 1;
    origSel.value = String(p.from_id);
    destSel.value = String(p.to_id);
    updateS3Pair();
    markDone("ch1-asymmetric");
  });

  updateS3Pair();
  requestAnimationFrame(renderS3Hist);
  window.addEventListener("themechange", renderS3Hist);

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch1-asymmetric",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "If you reverse an entire closed tour π = (π₀, π₁, …, πₙ₋₁) into (π₀, πₙ₋₁, …, π₁) on our 201-agency ETA matrix, why can its total duration change noticeably even though the exact same city pairs are visited?",
        options: [
          "Reversing the cycle flips all 201 edges i→j to j→i, accumulating directional asymmetry.",
          "Reversing the cycle shifts the depot π₀, which adds an extra closing leg to tour_cost.",
          "tour_cost skips odd-indexed transitions when permutations are ordered descending.",
        ],
        answer: 0,
        explanation: "In a symmetric TSP, reversing the full tour leaves cost unchanged; in an ATSP, every edge reverses direction, so the sum changes by ∑(c(j,i) − c(i,j)).",
      },
      {
        prompt: "Why does the ETA duration matrix show higher mean pairwise asymmetry (3.16%) than OSRM road distance (0.91%)?",
        options: [
          "Google Routes omits return legs on half the southern highways, leaving asymmetric gaps.",
          "The GBM predicts directional multipliers from origin/destination coordinates and strata.",
          "OSRM distances were explicitly symmetrized via (D + D^T)/2 during matrix caching.",
        ],
        answer: 1,
        explanation: "Neither matrix was artificially symmetrized; the GBM learns directional urban/regional speed effects from Google Routes, raising mean asymmetry from 1.09% (OSRM dur) to 3.16% (ETA dur).",
      },
    ],
  });

  // =========================================================================
  // 1.4 Combinatorial Explosion: (n - 1)! & Live Brute Force in JS
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch1-explosion";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>1.4 Combinatorial Explosion: Why Brute Force Dies at $(n-1)!$</h3>
      <span class="section-done-pill" data-done-pill="ch1-explosion">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why can't a fast computer just check every possible tour and pick the shortest one?
    </div>

    <p>
      Because a closed tour can start at any of the $n$ agencies without changing the cycle, fixing $\\pi_0$ removes $n$ cyclic rotations—leaving
      <strong>$(n - 1)!$ distinct directed tours</strong>. That factorial grows far faster than any exponential.
    </p>

    <div class="step-label">Play With It: Factorial Scale + Real Brute-Force Enumeration</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Slide $n$ cities: <strong class="mono" id="s4NVal">10</strong>
            <input id="s4NSlider" type="range" min="3" max="201" value="10" style="width:190px" />
          </label>
          <button type="button" class="btn btn-chip" id="s4Set201Btn">Jump to n = 201</button>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Distinct Directed Tours (n−1)!</div>
          <div class="stat-val" id="s4ToursCount">362,880</div>
          <div class="stat-sub">Fixing start removes n rotations</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">At 10⁹ tours / sec</div>
          <div class="stat-val" id="s4TimeEst">0.36 ms</div>
          <div class="stat-sub" id="s4UniverseCompare">Age of universe ≈ 1.38 × 10¹⁰ years</div>
        </div>
      </div>

      <hr style="border:none;border-top:1px solid var(--border);margin:14px 0" />

      <div class="predict-box">
        <strong>Predict first, then run:</strong> On 8 real Blida agencies (<code>7! = 5,040</code> tours), how many milliseconds will your browser take to check <em>all</em> 5,040 tours, and what % of tours sit near the optimum?
      </div>

      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Brute-force size $n$
            <select id="s4BfN">
              <option value="6">n = 6 (5! = 120 tours)</option>
              <option value="7">n = 7 (6! = 720 tours)</option>
              <option value="8" selected>n = 8 Blida (7! = 5,040 tours)</option>
              <option value="9">n = 9 (8! = 40,320 tours)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="s4RunBfBtn">Run Live Brute Force (JS)</button>
        </div>
      </div>

      <div id="s4BfResult" style="display:none">
        <div class="stat-grid" id="s4BfStats"></div>
        <canvas id="s4BfHistCanvas" class="chart-canvas"></canvas>
        <div class="badge-row" id="s4BfBadgeRow"></div>
      </div>
    </div>

    <div class="step-label">The Precise Formula</div>
    <div class="formula-box">
      <div data-tex="|\\mathcal{T}_n| = (n - 1)! \\qquad\\Longrightarrow\\qquad |\\mathcal{T}_{201}| = 200! \\approx 7.89 \\times 10^{374}" data-display="true"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-asymmetric">← Prev: 1.3 Asymmetric TSP</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch1-heuristics">Next: 1.5 Nearest Neighbour →</button>
    </div>
  `;
  root.appendChild(sec4);

  const s4Slider = sec4.querySelector("#s4NSlider");
  function updateS4Scale() {
    const n = Number(s4Slider.value);
    sec4.querySelector("#s4NVal").textContent = String(n);
    sec4.querySelector("#s4ToursCount").textContent = formatFactorialApprox(n - 1);
    let log10Sec = 0;
    for (let k = 2; k <= n - 1; k++) log10Sec += Math.log10(k);
    log10Sec -= 9; // 10^9 evals/sec
    const timeText = log10Sec < 12 ? formatDuration(Math.pow(10, log10Sec)) : `${Math.pow(10, log10Sec - Math.floor(log10Sec)).toFixed(2)} × 10^${Math.floor(log10Sec - 7.5)} years`;
    sec4.querySelector("#s4TimeEst").textContent = timeText;
    sec4.querySelector("#s4UniverseCompare").textContent = n > 20
      ? "Far longer than the 1.38 × 10¹⁰-year age of the universe"
      : "Age of universe ≈ 1.38 × 10¹⁰ years";
  }
  s4Slider.addEventListener("input", updateS4Scale);
  sec4.querySelector("#s4Set201Btn").addEventListener("click", () => {
    s4Slider.value = "201";
    updateS4Scale();
  });
  updateS4Scale();

  // Live JS Brute-Force enumerator on real subset matrices
  function bruteForceATSP(mat) {
    const n = mat.length;
    const rest = [];
    for (let i = 1; i < n; i++) rest.push(i);
    const costs = [];
    let bestCost = Infinity;
    let bestPerm = null;

    // Heap's algorithm for all (n-1)! permutations of rest
    const c = new Array(rest.length).fill(0);
    const evalCurrent = () => {
      let total = mat[0][rest[0]];
      for (let k = 0; k < rest.length - 1; k++) total += mat[rest[k]][rest[k + 1]];
      total += mat[rest[rest.length - 1]][0];
      costs.push(total);
      if (total < bestCost) {
        bestCost = total;
        bestPerm = [0, ...rest];
      }
    };

    evalCurrent();
    let i = 0;
    while (i < rest.length) {
      if (c[i] < i) {
        const swapIdx = i % 2 === 0 ? 0 : c[i];
        const tmp = rest[swapIdx];
        rest[swapIdx] = rest[i];
        rest[i] = tmp;
        evalCurrent();
        c[i] += 1;
        i = 0;
      } else {
        c[i] = 0;
        i += 1;
      }
    }
    return { bestCost, bestPerm, costs };
  }

  sec4.querySelector("#s4RunBfBtn").addEventListener("click", async () => {
    const k = Number(sec4.querySelector("#s4BfN").value);
    const subsetParam = k === 8 ? "wilaya:9" : `nearest:60:${k}`;
    const resp = await fetch(`/api/instance?subset=${encodeURIComponent(subsetParam)}`);
    const sub = await resp.json();

    const t0 = performance.now();
    const res = bruteForceATSP(sub.dist);
    const elapsedMs = Math.max(0.05, performance.now() - t0);
    const rate = res.costs.length / (elapsedMs / 1000);

    // Log10 extrapolation for 200! at measured rate
    let log10Tours201 = 0;
    for (let m = 2; m <= 200; m++) log10Tours201 += Math.log10(m);
    const log10Years201 = log10Tours201 - Math.log10(rate) - Math.log10(365.25 * 86400);
    const expY = Math.floor(log10Years201);
    const mantY = Math.pow(10, log10Years201 - expY);

    const sortedCosts = [...res.costs].sort((a, b) => a - b);
    const medianCost = sortedCosts[Math.floor(sortedCosts.length / 2)];
    const worstCost = sortedCosts[sortedCosts.length - 1];

    const resWrap = sec4.querySelector("#s4BfResult");
    resWrap.style.display = "block";
    sec4.querySelector("#s4BfStats").innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Tours Enumerated</div>
        <div class="stat-val">${res.costs.length.toLocaleString()}</div>
        <div class="stat-sub">Real ${sub.subset} subset</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">True Global Optimum</div>
        <div class="stat-val">${res.bestCost.toFixed(2)} km</div>
        <div class="stat-sub">Median: ${medianCost.toFixed(1)} · Worst: ${worstCost.toFixed(1)} km</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Your Browser Speed</div>
        <div class="stat-val">${elapsedMs.toFixed(1)} ms</div>
        <div class="stat-sub">${Math.round(rate).toLocaleString()} tours/sec</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Extrapolated to n = 201</div>
        <div class="stat-val">${mantY.toFixed(2)} × 10^${expY} yr</div>
        <div class="stat-sub">At your exact JS rate</div>
      </div>
    `;

    drawNumericHistogram(sec4.querySelector("#s4BfHistCanvas"), res.costs, {
      bins: 22,
      highlightVal: res.bestCost,
      highlightLabel: `Optimum ${res.bestCost.toFixed(1)} km`,
      xLabel: "Tour Distance (km)",
      title: `Distribution of ALL ${res.costs.length.toLocaleString()} possible tours (${sub.subset})`,
    });

    const bRow = sec4.querySelector("#s4BfBadgeRow");
    bRow.innerHTML = "";
    bRow.appendChild(
      makeBadge({
        kind: "live",
        text: "JS bruteForceATSP on real OSRM sub-matrix",
        detail: `${res.costs.length.toLocaleString()} tours in ${elapsedMs.toFixed(1)} ms`,
      })
    );
    markDone("ch1-explosion");
  });

  mountQuiz({
    container: sec4.querySelector("[data-quiz-slot]"),
    sectionId: "ch1-explosion",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "For a SYMMETRIC TSP on n cities (n ≥ 3), there are (n−1)!/2 distinct tours. Why does our ASYMMETRIC TSP have (n−1)! instead of (n−1)!/2?",
        options: [
          "An asymmetric tour cannot start at city 0, forcing n separate starting anchors.",
          "Reversing a tour's direction changes edge costs, so forward and reverse cycles differ.",
          "Half of Algeria's agencies are reachable only along one-way southern highways.",
        ],
        answer: 1,
        explanation: "Fixing city 0 removes the n cyclic shifts, leaving (n−1)! directed tours. Only in symmetric TSP can you divide by 2 for tour reversal.",
      },
      {
        prompt: "Your browser enumerates 7! = 5,040 tours on Blida-8 in ~2 ms. If someone runs the exact same brute-force loop on n = 15 (14! ≈ 8.7 × 10¹⁰ tours) at 2.5 × 10⁶ tours/sec, roughly how long will it wait?",
        options: [
          "About 0.035 seconds (35 ms)",
          "About 35 seconds",
          "About 9.7 hours",
          "Longer than the age of the universe",
        ],
        answer: 2,
        explanation: "8.718 × 10^10 / 2.5 × 10^6 ≈ 34,871 seconds ≈ 9.69 hours—already intractable at n=15, long before n=201.",
      },
    ],
  });

  // =========================================================================
  // 1.5 Exact vs Heuristic vs Metaheuristic & Nearest Neighbour
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch1-heuristics";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>1.5 Exact vs Heuristic vs Metaheuristic &amp; Nearest Neighbour</h3>
      <span class="section-done-pill" data-done-pill="ch1-heuristics">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> If exact enumeration is impossible at n = 201, how good is a simple greedy rule like Nearest Neighbour—and why do we still need metaheuristics?
    </div>

    <p>
      Optimization methods fall into three families:
      <strong>Exact solvers</strong> (guarantee global optimality, e.g. branch-and-cut, slow on huge instances),
      ${termLink("heuristic", "Constructive heuristics")} like <strong>Nearest Neighbour (NN)</strong> (build one tour greedily in $O(n^2)$ milliseconds, no optimality guarantee), and
      ${termLink("metaheuristic", "Metaheuristics")} (GA, Memetic GA + 2-opt, ILS—iteratively improve solutions within a budget).
    </p>

    <div class="step-label">Play With It: Step Through Nearest Neighbour on All 201 Agencies</div>
    <div class="widget-box">
      <div class="predict-box">
        <strong>Predict first, then run:</strong> Nearest Neighbour greedily picks the closest unvisited agency at every step. What usually happens on the <em>very last</em> few legs—and can a simple greedy heuristic beat our untuned 200k-eval Plain GA (<code>15,567.5 km</code>)?
      </div>

      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Start agency
            <select id="s5StartSelect"></select>
          </label>
          <button type="button" class="btn btn-chip" id="s5StepBtn">+1 Step</button>
          <button type="button" class="btn btn-chip" id="s5PlayBtn">▶ Animate</button>
          <button type="button" class="btn btn-chip" id="s5EndBtn">Show Full Tour</button>
        </div>
        <button type="button" class="btn btn-primary" id="s5All201Btn">Run Best of All 201 Starts (LIVE)</button>
      </div>

      <div class="split-2">
        <div>
          <div id="s5MapStage" class="map-stage compact"></div>
        </div>
        <div>
          <div class="stat-grid">
            <div class="stat-card">
              <div class="stat-label">Current Start Tour</div>
              <div class="stat-val" id="s5TourCost">—</div>
              <div class="stat-sub" id="s5StepLabel">Click Step or Animate</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Last Leg (trap?)</div>
              <div class="stat-val" id="s5LastLeg">—</div>
              <div class="stat-sub" id="s5StartName">Return to start</div>
            </div>
          </div>
          <canvas id="s5AllStartsCanvas" class="chart-canvas"></canvas>
          <div id="s5AllStartsNote" style="font-size:12.5px;color:var(--text-secondary);margin-top:6px">
            Click <strong>Run Best of All 201 Starts (LIVE)</strong> to evaluate all 201 starting agencies via <code>/api/run</code>.
          </div>
        </div>
      </div>
      <div class="badge-row" id="s5BadgeRow"></div>
    </div>

    <div class="step-label">What happened in our project</div>
    <p>
      Starting Nearest Neighbour from <strong>ID #40 (Tamanrasset)</strong> gives <strong>14,034.86 km</strong>—beating the untuned 200k-eval Plain GA (<strong>15,567.49 km</strong>) by more than 1,500 km!
      Why? Plain GA starts from 98,000 km random tours and wastes its 200k budget removing criss-crosses, whereas NN builds a tidy local chain immediately (only struggling on leftover isolated regions).
      Wait until Chapter 5: adding <strong>2-opt local search</strong> to the GA drops it to <strong>12,238 km</strong>, smashing NN by nearly 1,800 km!
    </p>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-explosion">← Prev: 1.4 Combinatorial Explosion</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch2-agencies">Next: Ch 2.1 Collecting Agencies →</button>
    </div>
  `;
  root.appendChild(sec5);

  const s5StartSel = sec5.querySelector("#s5StartSelect");
  s5StartSel.innerHTML = agencies
    .map((a) => `<option value="${a.id}" ${a.id === 40 ? "selected" : ""}>#${a.id} · ${a.wilaya_name} — ${a.name.slice(0, 32)}</option>`)
    .join("");

  const s5Map = new AlgeriaMapWidget(sec5.querySelector("#s5MapStage"), { initialMode: "vector" });
  s5Map.setAgencies(agencies);

  let s5RunData = null;
  let s5Cursor = 0;
  let s5Timer = null;

  async function fetchSingleNN(startId) {
    const resp = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ algorithm: "nn", subset: "all", objective: "dist", start_id: startId, all_starts: false }),
    });
    s5RunData = await resp.json();
    s5Cursor = 0;
    renderS5Step();
    const bRow = sec5.querySelector("#s5BadgeRow");
    bRow.innerHTML = "";
    bRow.appendChild(
      makeBadge({
        kind: "live",
        text: s5RunData.method,
        detail: `start #${startId}, ${s5RunData.best_cost.toFixed(2)} km in ${(s5RunData.runtime_s * 1000).toFixed(1)} ms`,
      })
    );
  }

  function renderS5Step() {
    if (!s5RunData) return;
    const steps = s5RunData.steps;
    const total = steps.length;
    if (s5Cursor <= 0) {
      s5Map.setTour([s5RunData.start_id], { closed: false });
      sec5.querySelector("#s5TourCost").textContent = "0.0 km";
      sec5.querySelector("#s5StepLabel").textContent = `At start #${s5RunData.start_id} (0 / ${total} legs)`;
    } else {
      const shownCount = Math.min(s5Cursor, total);
      const isClosed = shownCount >= total;
      const permSlice = s5RunData.best_perm.slice(0, Math.min(shownCount + 1, total));
      const lastStep = steps[shownCount - 1];
      s5Map.setTour(permSlice, {
        closed: isClosed,
        highlightEdge: [lastStep.from_id, lastStep.to_id],
      });
      sec5.querySelector("#s5TourCost").textContent = `${lastStep.cum_cost.toFixed(1)} km`;
      sec5.querySelector("#s5StepLabel").textContent = `Leg ${shownCount} / ${total}: #${lastStep.from_id} → #${lastStep.to_id} (+${lastStep.leg_cost.toFixed(1)} km)`;
    }
    const finalLeg = steps[steps.length - 1];
    sec5.querySelector("#s5LastLeg").textContent = `${finalLeg.leg_cost.toFixed(1)} km`;
    const stAg = agencyById.get(s5RunData.start_id);
    sec5.querySelector("#s5StartName").textContent = `Start: #${s5RunData.start_id} ${stAg?.wilaya_name || ""}`;
  }

  function stopS5Anim() {
    if (s5Timer) {
      clearInterval(s5Timer);
      s5Timer = null;
      sec5.querySelector("#s5PlayBtn").textContent = "▶ Animate";
    }
  }

  s5StartSel.addEventListener("change", () => {
    stopS5Anim();
    fetchSingleNN(Number(s5StartSel.value));
  });
  sec5.querySelector("#s5StepBtn").addEventListener("click", () => {
    stopS5Anim();
    if (!s5RunData) return;
    if (s5Cursor < s5RunData.steps.length) s5Cursor += 1;
    renderS5Step();
    markDone("ch1-heuristics");
  });
  sec5.querySelector("#s5EndBtn").addEventListener("click", () => {
    stopS5Anim();
    if (!s5RunData) return;
    s5Cursor = s5RunData.steps.length;
    renderS5Step();
    markDone("ch1-heuristics");
  });
  sec5.querySelector("#s5PlayBtn").addEventListener("click", () => {
    if (s5Timer) {
      stopS5Anim();
      return;
    }
    if (!s5RunData) return;
    if (s5Cursor >= s5RunData.steps.length) s5Cursor = 0;
    sec5.querySelector("#s5PlayBtn").textContent = "⏸ Pause";
    s5Timer = setInterval(() => {
      if (s5Cursor >= s5RunData.steps.length) {
        stopS5Anim();
        markDone("ch1-heuristics");
        return;
      }
      s5Cursor += 1;
      renderS5Step();
    }, 55);
  });

  sec5.querySelector("#s5All201Btn").addEventListener("click", async () => {
    stopS5Anim();
    const btn = sec5.querySelector("#s5All201Btn");
    btn.disabled = true;
    btn.textContent = "Running 201 starts…";
    try {
      const resp = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ algorithm: "nn", subset: "all", objective: "dist", all_starts: true }),
      });
      const data = await resp.json();
      s5RunData = data;
      s5StartSel.value = String(data.best_start_id);
      s5Cursor = data.steps.length;
      renderS5Step();

      const allCosts = data.all_starts.map((s) => s.cost);
      const worst = Math.max(...allCosts);
      const best = data.best_all_starts;
      const bestAg = agencyById.get(best.start_id);

      drawNumericHistogram(sec5.querySelector("#s5AllStartsCanvas"), allCosts, {
        bins: 16,
        highlightVal: best.cost,
        highlightLabel: `Best #${best.start_id}: ${best.cost.toFixed(0)} km`,
        xLabel: "Nearest-Neighbour Tour Cost (km)",
        title: "All 201 Possible Starting Agencies (LIVE)",
      });

      sec5.querySelector("#s5AllStartsNote").innerHTML = `
        Best start: <strong>#${best.start_id} (${bestAg?.name || ""})</strong> → <strong>${best.cost.toFixed(2)} km</strong> ·
        Worst start: <strong>${worst.toFixed(2)} km</strong> ·
        Compare: Untuned 200k Plain GA = <strong>15,567.49 km</strong>.
      `;

      const bRow = sec5.querySelector("#s5BadgeRow");
      bRow.innerHTML = "";
      bRow.appendChild(
        makeBadge({
          kind: "live",
          text: `${data.method} (all 201 starts)`,
          detail: `best ${best.cost.toFixed(2)} km in ${(data.runtime_s * 1000).toFixed(1)} ms`,
        })
      );
      markDone("ch1-heuristics");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Best of All 201 Starts (LIVE)";
    }
  });

  fetchSingleNN(40);

  mountQuiz({
    container: sec5.querySelector("[data-quiz-slot]"),
    sectionId: "ch1-heuristics",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In our 201-agency results, best-of-201 Nearest Neighbour hit 14,034.86 km while worst-of-201 NN hit 16,684.04 km (a 2,649 km spread!). Why does starting point matter so much to NN?",
        options: [
          "Picking local minima strands an isolated hub like Tamanrasset for the final cross-country jump.",
          "tour_cost weights the first agency's outgoing leg 10× higher than later legs in the cycle.",
          "NN halts after visiting 161 northern stops and appends the 40 remaining IDs numerically.",
        ],
        answer: 0,
        explanation: "Since every closed cycle visits all 201 cities, the optimal tour has the exact same cost from any start—but greedy NN can paint itself into a corner depending on where it begins.",
      },
      {
        prompt: "What is the time complexity of running Nearest Neighbour from ALL n starting cities on a precomputed n × n matrix?",
        options: [
          "O(n²) total across all starts",
          "O(n³) total across all starts",
          "O((n − 1)!) total across all starts",
        ],
        answer: 1,
        explanation: "Each NN run takes n steps scanning up to n unvisited nodes = O(n²); repeating across all n possible starts takes O(n³) ≈ 8×10^6 ops for n=201 (<50 ms).",
      },
    ],
  });

  // Render all KaTeX formulas in Chapter 1
  for (const s of [sec1, sec2, sec3, sec4, sec5]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
