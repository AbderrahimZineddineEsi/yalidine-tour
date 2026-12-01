/**
 * Chapter 3: Machine Learning — Calibrating Travel Times (ETA Model)
 */

import { makeBadge, renderMathIn, termLink } from "../widgets/badges.js";
import { drawHorizontalBarChart, drawScatterPlot } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_3_META = {
  id: "ch3",
  title: "Ch 3 · ML ETA calibration",
  sections: [
    { id: "ch3-target", title: "3.1 Log-ratio target & clipping" },
    { id: "ch3-features", title: "3.2 The 18 features (pair inspector)" },
    { id: "ch3-models", title: "3.3 Ridge & 1-D toy gradient boosting" },
    { id: "ch3-cv-leakage", title: "3.4 Data leakage: Random vs GroupKFold" },
    { id: "ch3-results", title: "3.5 Importance & impact on the tour" },
  ],
};

export function renderChapter3(root, ctx) {
  const { instance, recorded, markDone, navTo } = ctx;
  const agencies = instance.agencies;
  const etaMet = recorded.eta_model_metrics;
  const diag = etaMet?.matrix_diagnostics;

  const chHead = document.createElement("div");
  chHead.id = "ch3";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 3</span>
    <h2>Machine Learning: Calibrating Travel Times (ETA Model)</h2>
    <p>Fixing OSRM's systematic city/Sahara speed bias with 18 features, leak-free GroupKFold validation, and gradient boosting.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 3.1 Log-Ratio Target & Clipping
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch3-target";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>3.1 Why Predict <code>log(google / osrm)</code> Instead of Raw Seconds?</h3>
      <span class="section-done-pill" data-done-pill="ch3-target">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Our trips span from 5-minute city hops to 30-hour Saharan crossings. What goes wrong if a regression model minimizes squared error on raw seconds?
    </div>

    <p>
      Each direct trip from one agency to the next (<code>A → B</code>) is one <strong>leg</strong> of a tour.
      On raw seconds, a tiny 5% error on a 30-hour Saharan leg is <strong>5,400 s</strong>, whereas a huge 50% error on a 5-minute city leg is only <strong>150 s</strong>—so predicting raw seconds directly causes a model to ignore short urban trips!
    </p>
    <p>
      Instead, the ML model predicts a <strong>correction factor</strong> via the log-ratio $y = \\log(\\text{google\\_dur} / \\text{osrm\\_dur})$ (balancing relative percentage error across all distances) and multiplies OSRM's baseline time by that factor.
      <strong>Clipping</strong> (clamping) $\\exp(\\hat{y})$ to <code>[0.5, 2.0]</code> guarantees the calibrated ETA can never be less than <strong>half</strong> or more than <strong>double</strong> OSRM's original estimate, preventing wild extrapolation on unseen pairs.
    </p>

    <div class="formula-box">
      <div data-tex="y = \\log\\!\\left(\\frac{t_{\\text{Google}}}{t_{\\text{OSRM}}}\\right) \\qquad\\Longrightarrow\\qquad \\hat{t}_{\\text{ETA}} = t_{\\text{OSRM}} \\cdot \\operatorname{clip}\\!\\left(e^{\\hat{y}},\\, 0.5,\\, 2.0\\right)" data-display="true"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch2-google-scatter">← Prev: Ch 2.3 Validation</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch3-features">Next: 3.2 Pair Features →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch3-target",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Suppose a model predicts log-ratio ŷ = +0.90 on an unusual leg where OSRM duration is 1,000 s. What calibrated ETA do we return? (Hint: e^0.90 ≈ 2.46)",
        options: [
          "2,460 s",
          "2,000 s",
          "1,900 s",
          "900 s",
        ],
        answer: 1,
        explanation: "exp(0.90) ≈ 2.46 exceeds our upper clip bound 2.0, so clipping clamps the multiplier to 2.0, giving 1,000 × 2.0 = 2,000 s.",
      },
      {
        prompt: "If you trained a linear regression directly on raw seconds (google_dur_s − osrm_dur_s) instead of log-ratio, which errors would dominate the loss?",
        options: [
          "5-minute city hops, because their percentage errors reach 24% across coastal urban streets.",
          "30-hour Saharan legs, because a 5% error equals 5,400 s vs 72 s on a 5-min urban hop.",
          "Both scales are weighted identically because Ridge standardizes the target column y.",
        ],
        answer: 1,
        explanation: "Raw squared error scales with trip length squared: one long Saharan error swamps hundreds of urban legs, whereas log-ratio weights relative errors evenly.",
      },
    ],
  });

  // =========================================================================
  // 3.2 Features (Interactive Pair Vector Inspector)
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch3-features";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>3.2 The 18 Features: Inspect Any Pair's Feature Vector</h3>
      <span class="section-done-pill" data-done-pill="ch3-features">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> What observable clues let a model tell an urban stop-and-go hop apart from an open Saharan highway—without calling Google?
    </div>

    <p>
      We build <strong>18 features</strong> purely from OSRM + agency coordinates—including OSRM's original duration (<code>log_osrm_dur</code>, both as an input feature and as the baseline we multiply), road distance (<code>log_osrm_dist</code>), implied speed (<code>osrm_speed_kmh</code>), <code>haversine_km</code> (straight-line "as the crow flies" km over Earth's curve), <code>detour_ratio</code> (<code>osrm_dist / haversine_km</code>—high on winding city streets), coordinates &amp; ${termLink("stratum", "strata")}, <code>same_wilaya</code>, and OSRM snap distances.
    </p>

    <div class="step-label">Play With It: Compute Real 18-Feature Vector via <code>/api/pair_features</code></div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Origin <select id="c3OrigSel"></select></label>
          <label>Destination <select id="c3DestSel"></select></label>
          <button type="button" class="btn btn-primary" id="c3FeatBtn">Inspect Features (LIVE)</button>
        </div>
      </div>
      <div class="stat-grid" id="c3FeatSummary"></div>
      <div class="data-table-wrap" style="max-height:230px;overflow-y:auto">
        <table class="data-table">
          <thead><tr><th>Feature</th><th class="num">Value</th><th>Why it helps</th></tr></thead>
          <tbody id="c3FeatBody"></tbody>
        </table>
      </div>
      <div class="badge-row" id="c3FeatBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch3-target">← Prev: 3.1 Log Target</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch3-models">Next: 3.3 Toy Gradient Boosting →</button>
    </div>
  `;
  root.appendChild(sec2);

  const fNotes = {
    log_osrm_dur: "Trip time scale (log s)",
    log_osrm_dist: "Trip distance scale (log km)",
    osrm_speed_kmh: "OSRM implied speed",
    haversine_km: "Great-circle distance (km)",
    detour_ratio: "Road winding factor (osrm / haversine)",
    orig_lat: "Origin latitude",
    orig_lon: "Origin longitude",
    dest_lat: "Destination latitude",
    dest_lon: "Destination longitude",
    orig_stratum_north: "Origin in North (≥35°)",
    orig_stratum_highlands: "Origin in Highlands",
    orig_stratum_south: "Origin in South (<32°)",
    dest_stratum_north: "Dest in North",
    dest_stratum_highlands: "Dest in Highlands",
    dest_stratum_south: "Dest in South",
    same_wilaya: "Intra-wilaya trip (1 or 0)",
    orig_snap_m: "Origin OSRM road snap (m)",
    dest_snap_m: "Dest OSRM road snap (m)",
  };

  const c3Orig = sec2.querySelector("#c3OrigSel");
  const c3Dest = sec2.querySelector("#c3DestSel");
  const opts = agencies.map((a) => `<option value="${a.id}">#${a.id} · ${a.wilaya_name} — ${a.name.slice(0, 28)}</option>`).join("");
  c3Orig.innerHTML = opts;
  c3Dest.innerHTML = opts;
  c3Orig.value = "16";
  c3Dest.value = "40";

  async function loadPairFeatures() {
    const i = Number(c3Orig.value);
    const j = Number(c3Dest.value);
    if (i === j) return;
    const resp = await fetch("/api/pair_features", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ i, j }),
    });
    const d = await resp.json();
    sec2.querySelector("#c3FeatSummary").innerHTML = `
      <div class="stat-card"><div class="stat-label">OSRM Duration</div><div class="stat-val">${(d.osrm_dur_s / 60).toFixed(1)} min</div><div class="stat-sub">${d.osrm_dist_km.toFixed(1)} km</div></div>
      <div class="stat-card"><div class="stat-label">Calibrated ETA</div><div class="stat-val">${(d.eta_dur_s / 60).toFixed(1)} min</div><div class="stat-sub">Factor ×${d.correction_factor.toFixed(3)}</div></div>
      <div class="stat-card"><div class="stat-label">Google Sample</div><div class="stat-val">${d.google_dur_s ? (d.google_dur_s / 60).toFixed(1) + " min" : "Not in sample"}</div><div class="stat-sub">${d.google_dur_s ? "Held-in / validation" : "Predicted by GBM"}</div></div>
    `;
    sec2.querySelector("#c3FeatBody").innerHTML = Object.entries(d.features)
      .map(([k, v]) => `<tr><td><code>${k}</code></td><td class="num">${v}</td><td style="color:var(--text-muted)">${fNotes[k] || ""}</td></tr>`)
      .join("");
    const b = sec2.querySelector("#c3FeatBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: d.source, detail: `pair (${i}, ${j})` }));
  }

  sec2.querySelector("#c3FeatBtn").addEventListener("click", () => { loadPairFeatures(); markDone("ch3-features"); });
  loadPairFeatures();

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch3-features",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why are BOTH orig_lat/lon and dest_lat/lon included instead of only symmetric quantities like haversine_km and mean_lat?",
        options: [
          "scikit-learn requires at least 15 features to enable HistGradientBoosting early stopping.",
          "Directional coordinates let the model learn asymmetric urban entry vs exit delays.",
          "haversine_km alone systematically exceeds osrm_dist_km along straight Saharan highways.",
        ],
        answer: 1,
        explanation: "Directional coordinates and origin/destination snap distances allow the model to learn asymmetric urban exit/entry patterns.",
      },
    ],
  });

  // =========================================================================
  // 3.3 Models & Interactive 1-D Toy Gradient Boosting (Real JS!)
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch3-models";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>3.3 Models Compared &amp; Interactive 1-D Gradient Boosting</h3>
      <span class="section-done-pill" data-done-pill="ch3-models">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How does a Gradient Boosting Machine (<code>HistGradientBoostingRegressor</code>) beat linear Ridge regression on non-linear speed curves?
    </div>

    <p>
      We compare four models on a ladder from simplest to smartest:<br />
      • <code>identity</code> ("do nothing"): always predicts $\\hat{y} = 0$ (multiplier $1.0$), leaving raw OSRM unchanged.<br />
      • <code>global_scale</code> ("one multiplier for all"): scales every trip by a single constant (median <code>google / osrm</code>), so it can't fix cities up and Sahara down.<br />
      • <code>linear</code> (<code>StandardScaler</code> + Ridge): scales all 18 features and fits one straight-line weighted sum with an L2 penalty ($\\alpha=1.0$) keeping weights small to prevent overfitting.<br />
      • <code>gbm</code> (<code>HistGradientBoostingRegressor</code>): builds decision trees sequentially—each new tree fits the <strong>leftover errors (residuals)</strong> of earlier trees scaled by <code>learning_rate = 0.05</code>. Because trees use if/else splits, they capture non-linear curves (and scikit-learn's built-in histogram GBM mirrors LightGBM without extra library dependencies).
    </p>

    <div class="step-label">Play With It: 1-D Toy Simulation — Add Stump Trees &amp; Watch Residuals Shrink</div>
    <p style="font-size:13px;color:var(--text-secondary);margin:4px 0 8px">
      Below is a <strong>12-point toy simulation</strong> mimicking OSRM's bias across distance (short city trips on the left, long Saharan crossings on the right).
      At <strong>0 trees</strong>, boosting starts with a constant baseline—the mean of all targets—so the green prediction starts as a <strong>flat horizontal line</strong>. Each stump you add bends it toward the blue dots to shrink the amber error bars (residuals).
    </p>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Learning rate $\\eta$
            <select id="c3ToyLr">
              <option value="0.25">0.25 (gentle steps)</option>
              <option value="0.5" selected>0.50 (default toy)</option>
              <option value="0.9">0.90 (aggressive)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="c3AddTreeBtn">+ Add 1 Stump Tree</button>
          <button type="button" class="btn btn-chip" id="c3ResetToyBtn">Reset (0 trees)</button>
        </div>
      </div>
      <div class="stat-grid" id="c3ToyStats"></div>
      <canvas id="c3ToyCanvas" class="chart-canvas"></canvas>
      <div class="badge-row" id="c3ToyBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch3-features">← Prev: 3.2 Features</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch3-cv-leakage">Next: 3.4 Data Leakage Lab →</button>
    </div>
  `;
  root.appendChild(sec3);

  // 1-D toy data mimicking log(Google/OSRM) vs log(distance): positive at short km, negative at long km
  const toyX = [10, 22, 35, 60, 110, 180, 320, 520, 820, 1200, 1650, 2200];
  const toyY = [0.28, 0.24, 0.16, 0.09, 0.03, -0.01, -0.04, -0.07, -0.09, -0.11, -0.12, -0.10];
  let toyTrees = [];

  function fitBestStump(xArr, residuals) {
    let bestErr = Infinity;
    let bestSplit = xArr[0];
    let bestLeft = 0;
    let bestRight = 0;
    for (let s = 0; s < xArr.length - 1; s++) {
      const thresh = (xArr[s] + xArr[s + 1]) / 2;
      let lSum = 0, lCnt = 0, rSum = 0, rCnt = 0;
      for (let i = 0; i < xArr.length; i++) {
        if (xArr[i] <= thresh) { lSum += residuals[i]; lCnt += 1; }
        else { rSum += residuals[i]; rCnt += 1; }
      }
      const lv = lCnt ? lSum / lCnt : 0;
      const rv = rCnt ? rSum / rCnt : 0;
      let sse = 0;
      for (let i = 0; i < xArr.length; i++) {
        const pred = xArr[i] <= thresh ? lv : rv;
        const d = residuals[i] - pred;
        sse += d * d;
      }
      if (sse < bestErr) {
        bestErr = sse;
        bestSplit = thresh;
        bestLeft = lv;
        bestRight = rv;
      }
    }
    return { thresh: bestSplit, left: bestLeft, right: bestRight };
  }

  function evalToyPreds() {
    const base = toyY.reduce((a, b) => a + b, 0) / toyY.length;
    return toyX.map((x) => {
      let p = base;
      for (const tr of toyTrees) {
        p += tr.lr * (x <= tr.thresh ? tr.left : tr.right);
      }
      return p;
    });
  }

  function renderToyGBM() {
    const preds = evalToyPreds();
    const mse = toyY.reduce((s, y, i) => s + (y - preds[i]) ** 2, 0) / toyY.length;
    const maxAbsRes = Math.max(...toyY.map((y, i) => Math.abs(y - preds[i])));

    sec3.querySelector("#c3ToyStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Trees Added</div><div class="stat-val">${toyTrees.length}</div><div class="stat-sub">Base mean + stumps</div></div>
      <div class="stat-card"><div class="stat-label">Training MSE</div><div class="stat-val">${mse.toFixed(5)}</div><div class="stat-sub">Shrinks each step</div></div>
      <div class="stat-card"><div class="stat-label">Max |Residual|</div><div class="stat-val">${maxAbsRes.toFixed(3)}</div><div class="stat-sub">Log-ratio units</div></div>
    `;

    const canvas = sec3.querySelector("#c3ToyCanvas");
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 480;
    const h = canvas.clientHeight || 240;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx2 = canvas.getContext("2d");
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    ctx2.fillStyle = isLight ? "#ffffff" : "#111827";
    ctx2.fillRect(0, 0, w, h);

    const padL = 48, padR = 16, padT = 28, padB = 34;
    const pw = w - padL - padR, ph = h - padT - padB;
    const mapX = (i) => padL + (i / (toyX.length - 1)) * pw;
    const mapY = (v) => padT + ph - ((v - (-0.2)) / 0.55) * ph;

    // Zero line
    ctx2.strokeStyle = isLight ? "#cbd5e1" : "#334155";
    ctx2.setLineDash([4, 4]);
    ctx2.beginPath();
    ctx2.moveTo(padL, mapY(0));
    ctx2.lineTo(padL + pw, mapY(0));
    ctx2.stroke();
    ctx2.setLineDash([]);

    // Step prediction curve
    ctx2.strokeStyle = "#4ade80";
    ctx2.lineWidth = 2.2;
    ctx2.beginPath();
    preds.forEach((p, i) => {
      if (i === 0) ctx2.moveTo(mapX(i), mapY(p));
      else ctx2.lineTo(mapX(i), mapY(p));
    });
    ctx2.stroke();

    // Residual lines & points
    toyY.forEach((y, i) => {
      const px = mapX(i), py = mapY(y), ppy = mapY(preds[i]);
      ctx2.strokeStyle = "#f59e0b";
      ctx2.lineWidth = 1.4;
      ctx2.beginPath();
      ctx2.moveTo(px, py);
      ctx2.lineTo(px, ppy);
      ctx2.stroke();
      ctx2.fillStyle = "#38bdf8";
      ctx2.beginPath();
      ctx2.arc(px, py, 4, 0, Math.PI * 2);
      ctx2.fill();
    });

    ctx2.fillStyle = isLight ? "#0f172a" : "#e2e8f0";
    ctx2.font = "600 12px Inter, system-ui, sans-serif";
    ctx2.fillText("Toy GBM: True log(G/O) (blue), Model (green), Residuals (amber)", padL, 15);
    const b = sec3.querySelector("#c3ToyBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "Real JS decision-stump boosting", detail: `${toyTrees.length} trees fitted` }));
  }

  sec3.querySelector("#c3AddTreeBtn").addEventListener("click", () => {
    const lr = Number(sec3.querySelector("#c3ToyLr").value) || 0.5;
    const preds = evalToyPreds();
    const residuals = toyY.map((y, i) => y - preds[i]);
    const stump = fitBestStump(toyX, residuals);
    toyTrees.push({ ...stump, lr });
    renderToyGBM();
    markDone("ch3-models");
  });
  sec3.querySelector("#c3ResetToyBtn").addEventListener("click", () => {
    toyTrees = [];
    renderToyGBM();
  });
  requestAnimationFrame(renderToyGBM);
  window.addEventListener("themechange", renderToyGBM);

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch3-models",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why did Ridge regression (linear) only cut origin-CV MAPE to 6.05% while GBM reached 3.91%?",
        options: [
          "Ridge's StandardScaler zeros out the one-hot geographic stratum columns before fitting.",
          "OSRM's bias bends non-linearly across distance bands, speeds, and geographic strata.",
          "Ridge cannot emit negative log-ratios, whereas gradient boosting allows negative outputs.",
        ],
        answer: 1,
        explanation: "Tree splits in HistGradientBoostingRegressor naturally capture threshold interactions (e.g. short trip + north + low OSRM speed vs long southern highway).",
      },
    ],
  });

  // =========================================================================
  // 3.4 Cross-Validation & Data Leakage (LIVE /api/eta/train!)
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch3-cv-leakage";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>3.4 Cross-Validation &amp; Data Leakage: Random K-Fold vs GroupKFold</h3>
      <span class="section-done-pill" data-done-pill="ch3-cv-leakage">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why would a standard random K-fold split of the 8,205 pairs give an <em>artificially optimistic</em> CV score—and how does <code>GroupKFold</code> fix it?
    </div>

    <p>
      The 8,205 pairs form a <strong>90 × 100 grid</strong>: every origin city appears ~91 times!
      In a <strong>random split</strong>, pairs starting from the exact same agency (with the exact same coordinates and snap distance) appear in <em>both</em> train and test—so the GBM memorizes city quirks (**data leakage**).
      <strong>GroupKFold</strong> holds out entire origin (or destination) cities together, testing true generalization to unseen agencies!
    </p>

    <div class="step-label">Play With It: Train the Real Python Models Live Under Both Splits</div>
    <div class="widget-box">
      <div class="predict-box">
        <strong>Predict first, then run:</strong> Try <strong>Random K-Fold (leaks!)</strong> vs <strong>Origin-Grouped K-Fold</strong> on the real <code>gbm</code> model. Which MAPE looks lower—and which one tells the truth?
      </div>
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>CV Scheme
            <select id="c3CvScheme">
              <option value="origin_group" selected>Origin GroupKFold (leak-free)</option>
              <option value="dest_group">Destination GroupKFold (leak-free)</option>
              <option value="random_kfold">Random K-Fold (LEAKS city IDs!)</option>
            </select>
          </label>
          <label>Folds $k$ <input id="c3CvK" type="number" min="3" max="10" value="5" style="width:56px" /></label>
          <button type="button" class="btn btn-primary" id="c3TrainBtn">Train Real Models Now (LIVE)</button>
        </div>
      </div>

      <div class="split-2">
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>Model</th><th class="num">MAE (min)</th><th class="num">MAPE (%)</th><th class="num">Median APE</th></tr></thead>
            <tbody id="c3CvTable"><tr><td colspan="4" style="color:var(--text-muted)">Click Train Real Models Now to run 5-fold CV on 8,205 pairs.</td></tr></tbody>
          </table>
        </div>
        <canvas id="c3CvScatter" class="chart-canvas"></canvas>
      </div>
      <div class="badge-row" id="c3CvBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch3-models">← Prev: 3.3 Models &amp; Toy GBM</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch3-results">Next: 3.5 Importance &amp; Tour Impact →</button>
    </div>
  `;
  root.appendChild(sec4);

  sec4.querySelector("#c3TrainBtn").addEventListener("click", async () => {
    const btn = sec4.querySelector("#c3TrainBtn");
    btn.disabled = true;
    btn.textContent = "Training 4 models…";
    try {
      const cv = sec4.querySelector("#c3CvScheme").value;
      const k = Number(sec4.querySelector("#c3CvK").value) || 5;
      const resp = await fetch("/api/eta/train", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ models: ["identity", "global_scale", "linear", "gbm"], cv, k }),
      });
      const data = await resp.json();

      sec4.querySelector("#c3CvTable").innerHTML = data.models
        .map((m) => {
          const r = data.metrics[m];
          return `<tr><td><code>${m}</code></td><td class="num">${r.mae_min_mean.toFixed(1)} ± ${r.mae_min_std.toFixed(1)}</td><td class="num"><strong>${r.mape_pct_mean.toFixed(2)}%</strong> ± ${r.mape_pct_std.toFixed(2)}</td><td class="num">${r.median_ape_pct_mean.toFixed(2)}%</td></tr>`;
        })
        .join("");

      drawScatterPlot(sec4.querySelector("#c3CvScatter"), {
        title: `Out-of-Fold GBM vs Google (${cv}, MAPE ${data.metrics.gbm.mape_pct_mean.toFixed(2)}%)`,
        xLabel: "Google Duration (min)",
        yLabel: "Predicted ETA (min)",
        points: data.scatter.map((p) => ({ x: p.google_min, y: p.pred_min, color: "#4ade80", alpha: 0.6 })),
      });

      const b = sec4.querySelector("#c3CvBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.source, detail: `${cv}, k=${k}, ${data.runtime_s} s` }));
      markDone("ch3-cv-leakage");
    } finally {
      btn.disabled = false;
      btn.textContent = "Train Real Models Now (LIVE)";
    }
  });

  mountQuiz({
    container: sec4.querySelector("[data-quiz-slot]"),
    sectionId: "ch3-cv-leakage",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Under Origin GroupKFold, can pairs from the SAME destination city j still appear in both train and test folds?",
        options: [
          "No, GroupKFold(groups=i) simultaneously excludes matching origins and destinations.",
          "Yes—which is why we run Destination GroupKFold separately alongside Origin GroupKFold.",
          "Only when same_wilaya == 1, as intra-wilaya pairs use a separate holdout split.",
        ],
        answer: 1,
        explanation: "Grouping by i holds out all outgoing trips from unseen origins (leaving destination features visible), so running a second CV grouped by j verifies generalization to unseen destinations too.",
      },
      {
        prompt: "What happens when you switch the live trainer above from Origin GroupKFold to Random K-Fold?",
        options: [
          "Random K-Fold shows lower MAPE (~2.7%) as trees memorize seen agency coordinates.",
          "Random K-Fold shows much higher MAPE (~9.6%) due to unbalanced fold sizes.",
          "Both splits give identical MAPE because trees cannot split on continuous lat/lon.",
        ],
        answer: 0,
        explanation: "With Random K-Fold, trees split on exact orig_lat/orig_lon/snap_m of agencies already present in the training set, giving artificially low error.",
      },
    ],
  });

  // =========================================================================
  // 3.5 Feature Importance & Effect on the Tour
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch3-results";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>3.5 Permutation Importance &amp; Impact on the 201-Agency Tour</h3>
      <span class="section-done-pill" data-done-pill="ch3-results">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Which features mattered most to the GBM, and how much did calibrating travel times change our baseline tour?
    </div>

    <p>
      <strong>Permutation importance</strong> shuffles one feature column at a time on a held-out fold and measures how much validation MAPE worsens (in percentage points).
      Once fitted on all 8,205 Google pairs, the GBM predicts a correction factor across <strong>all 40,200</strong> off-diagonal pairs (and multiplies OSRM's time by it) so the entire <code>201 × 201</code> ETA matrix comes from one consistent estimator with no artificial mismatches between Google-sampled and unsampled legs:
    </p>
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Origin-CV MAPE</div><div class="stat-val">${etaMet?.cv_summary?.origin?.identity?.mape_pct_mean?.toFixed(2) ?? "9.64"}% → ${etaMet?.cv_summary?.origin?.gbm?.mape_pct_mean?.toFixed(2) ?? "3.91"}%</div><div class="stat-sub">MAE 48.0 → 13.5 min</div></div>
      <div class="stat-card"><div class="stat-label">Baseline GA Tour (seed 0)</div><div class="stat-val">242.42 h → 262.99 h</div><div class="stat-sub">+20.57 h (+8.5% urban hops)</div></div>
      <div class="stat-card"><div class="stat-label">ETA Asymmetry</div><div class="stat-val">${diag?.osrm_asymmetry?.mean ? (diag.osrm_asymmetry.mean * 100).toFixed(2) : "1.09"}% → ${diag?.eta_asymmetry?.mean ? (diag.eta_asymmetry.mean * 100).toFixed(2) : "3.16"}%</div><div class="stat-sub">Directional urban effects</div></div>
      <div class="stat-card"><div class="stat-label">Dist–Dur Correlation</div><div class="stat-val">${diag?.pearson_r_dist_vs_eta_dur?.toFixed(4) ?? "0.9890"}</div><div class="stat-sub">Down slightly from ${diag?.pearson_r_dist_vs_osrm_dur?.toFixed(4) ?? "0.9914"}</div></div>
    </div>

    <div class="widget-box">
      <div class="widget-toolbar">
        <span style="font-size:13px;color:var(--text-secondary)">Top GBM Features by Permutation Importance (live on held-out origin fold 0)</span>
        <button type="button" class="btn btn-chip" id="c3ImpBtn">Compute Live Permutation Importance</button>
      </div>
      <canvas id="c3ImpCanvas" class="chart-canvas" style="height:260px"></canvas>
      <div class="badge-row" id="c3ImpBadge"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch3-cv-leakage">← Prev: 3.4 Data Leakage</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch4-foundations">Next: Ch 4 Genetic Algorithms →</button>
    </div>
  `;
  root.appendChild(sec5);

  async function loadImportance() {
    const btn = sec5.querySelector("#c3ImpBtn");
    btn.disabled = true;
    btn.textContent = "Computing…";
    try {
      const resp = await fetch("/api/eta/importance");
      const data = await resp.json();
      const top = (data.items || []).slice(0, 8);
      drawHorizontalBarChart(sec5.querySelector("#c3ImpCanvas"), {
        title: "Top 8 Features: MAPE Increase (pp) When Permuted on Held-Out Fold",
        xLabel: "MAPE Increase (percentage points)",
        items: top.map((it) => ({
          label: it.feature,
          value: Math.max(0, it.importance_mean_mape_pp),
          valueText: `+${it.importance_mean_mape_pp.toFixed(2)} pp`,
          color: "#38bdf8",
        })),
      });
      const b = sec5.querySelector("#c3ImpBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.source, detail: "origin fold 0" }));
      markDone("ch3-results");
    } finally {
      btn.disabled = false;
      btn.textContent = "Compute Live Permutation Importance";
    }
  }
  sec5.querySelector("#c3ImpBtn").addEventListener("click", loadImportance);

  for (const s of [sec1, sec2, sec3, sec4, sec5]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
