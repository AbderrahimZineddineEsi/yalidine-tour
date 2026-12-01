/**
 * Chapter 7: Multi-Objective Optimization & NSGA-II (Distance vs Calibrated ETA)
 */

import { AlgeriaMapWidget } from "../widgets/algeria_map.js";
import { makeBadge, renderMathIn } from "../widgets/badges.js";
import { drawScatterPlot } from "../widgets/charts.js";
import { crowdingDistance, fastNonDominatedSort, hypervolume2d } from "../widgets/core/tsp_core.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_7_META = {
  id: "ch7",
  title: "Ch 7 · Multi-objective NSGA-II",
  sections: [
    { id: "ch7-dominance", title: "7.1 Pareto dominance playground" },
    { id: "ch7-crowding", title: "7.2 Crowding distance & (μ+λ) survival" },
    { id: "ch7-hypervolume", title: "7.3 Hypervolume & fixed normalization" },
    { id: "ch7-live", title: "7.4 Run NSGA-II / Memetic NSGA-II live" },
    { id: "ch7-tradeoff", title: "7.5 Why the front is thin & 3 compromise tours" },
  ],
};

export function renderChapter7(root, ctx) {
  const { instance, recorded, markDone, navTo } = ctx;
  const agencies = instance.agencies;
  const ana30 = recorded.analysis_30runs;

  const chHead = document.createElement("div");
  chHead.id = "ch7";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 7</span>
    <h2>Multi-Objective Optimization &amp; NSGA-II (Distance vs ETA)</h2>
    <p>Balancing road distance (km) against calibrated ETA driving time (hours)—and how Memetic NSGA-II uncovered a 294 km / 2.40 h trade-off that Plain NSGA-II missed.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 7.1 Pareto Dominance Playground
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch7-dominance";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>7.1 Two Objectives &amp; Pareto Dominance Playground</h3>
      <span class="section-done-pill" data-done-pill="ch7-dominance">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> When optimizing both distance (km) and time (hours), there is no single "best" tour—how do we rank tours without combining them into arbitrary weights?
    </div>

    <p>
      Tour $A$ <strong>dominates</strong> tour $B$ ($A \\prec B$) if $A$ is no worse on every objective and strictly better on at least one.
      <code>fast_non_dominated_sort</code> partitions the pool into fronts $F_0, F_1, F_2, \\dots$, where $F_0$ is the <strong>Pareto front</strong> (undominated trade-offs).
    </p>

    <div class="step-label">Play With It: Click to Add or Drag Points — Fronts Recolour Live (JS Port)</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <button type="button" class="btn btn-chip" id="c7DomResetBtn">Reset (A/B/C/D + E example)</button>
          <button type="button" class="btn btn-chip" id="c7DomClearBtn">Clear extra points</button>
        </div>
        <span style="font-size:12.5px;color:var(--text-muted)">Drag any dot or click empty space to add a point</span>
      </div>
      <canvas id="c7DomCanvas" class="chart-canvas" style="height:260px;cursor:crosshair"></canvas>
      <div id="c7DomInfo" style="font-size:13px;color:var(--text-secondary);margin-top:8px"></div>
      <div class="badge-row" id="c7DomBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch6-pop30">← Prev: Ch 6.3 Parameter Tuning</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch7-crowding">Next: 7.2 Crowding Distance →</button>
    </div>
  `;
  root.appendChild(sec1);

  const defaultDomPts = [
    { label: "A", x: 1.0, y: 5.0 },
    { label: "B", x: 2.0, y: 3.0 },
    { label: "C", x: 4.0, y: 1.0 },
    { label: "D", x: 2.0, y: 5.0 },
    { label: "E", x: 3.5, y: 3.5 },
  ];
  let domPts = defaultDomPts.map((p) => ({ ...p }));
  let dragIdx = -1;

  const frontColors = ["#4ade80", "#38bdf8", "#f59e0b", "#a855f7", "#ef4444"];

  function drawDominanceCanvas() {
    const canvas = sec1.querySelector("#c7DomCanvas");
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 480;
    const h = canvas.clientHeight || 260;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx2 = canvas.getContext("2d");
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    ctx2.fillStyle = isLight ? "#ffffff" : "#111827";
    ctx2.fillRect(0, 0, w, h);

    const padL = 44, padR = 18, padT = 26, padB = 34;
    const pw = w - padL - padR, ph = h - padT - padB;
    const mapX = (x) => padL + (x / 6.0) * pw;
    const mapY = (y) => padT + ph - (y / 6.0) * ph;

    // Grid
    ctx2.strokeStyle = isLight ? "rgba(148,163,184,0.3)" : "rgba(148,163,184,0.16)";
    for (let v = 0; v <= 6; v++) {
      ctx2.beginPath(); ctx2.moveTo(mapX(v), padT); ctx2.lineTo(mapX(v), padT + ph); ctx2.stroke();
      ctx2.beginPath(); ctx2.moveTo(padL, mapY(v)); ctx2.lineTo(padL + pw, mapY(v)); ctx2.stroke();
    }

    const objs = domPts.map((p) => [p.x, p.y]);
    const { fronts, ranks } = fastNonDominatedSort(objs);

    // Connect each front sorted by x
    fronts.forEach((f, r) => {
      const sorted = [...f].sort((a, b) => domPts[a].x - domPts[b].x);
      if (sorted.length >= 2) {
        ctx2.save();
        ctx2.strokeStyle = frontColors[r % frontColors.length];
        ctx2.lineWidth = r === 0 ? 2.2 : 1.3;
        ctx2.setLineDash(r === 0 ? [] : [4, 4]);
        ctx2.beginPath();
        sorted.forEach((idx, k) => {
          const px = mapX(domPts[idx].x), py = mapY(domPts[idx].y);
          if (k === 0) ctx2.moveTo(px, py);
          else ctx2.lineTo(px, py);
        });
        ctx2.stroke();
        ctx2.restore();
      }
    });

    domPts.forEach((p, idx) => {
      const r = ranks[idx];
      const col = frontColors[r % frontColors.length];
      const px = mapX(p.x), py = mapY(p.y);
      ctx2.fillStyle = col;
      ctx2.beginPath();
      ctx2.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.strokeStyle = isLight ? "#0f172a" : "#ffffff";
      ctx2.lineWidth = 1.4;
      ctx2.stroke();
      ctx2.fillStyle = isLight ? "#0f172a" : "#f1f5f9";
      ctx2.font = "600 11px Inter, system-ui, sans-serif";
      ctx2.fillText(`${p.label} (F${r})`, px + 9, py - 4);
    });

    ctx2.fillStyle = isLight ? "#0f172a" : "#e2e8f0";
    ctx2.font = "600 12px Inter, system-ui, sans-serif";
    ctx2.fillText("Minimize f₁ (x) and f₂ (y) — Drag dots or click to add", padL, 15);

    sec1.querySelector("#c7DomInfo").innerHTML = fronts
      .map((f, r) => `<strong style="color:${frontColors[r % frontColors.length]}">F${r}</strong>: {${f.map((i) => domPts[i].label).join(", ")}}`)
      .join(" &nbsp;|&nbsp; ");
    const b = sec1.querySelector("#c7DomBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS port fastNonDominatedSort", detail: `${domPts.length} points, ${fronts.length} fronts` }));
  }

  const domCanvas = sec1.querySelector("#c7DomCanvas");
  const canvasToObj = (e) => {
    const rect = domCanvas.getBoundingClientRect();
    const padL = 44, padR = 18, padT = 26, padB = 34;
    const pw = rect.width - padL - padR, ph = rect.height - padT - padB;
    const x = Math.max(0.2, Math.min(5.8, ((e.clientX - rect.left - padL) / pw) * 6.0));
    const y = Math.max(0.2, Math.min(5.8, ((padT + ph - (e.clientY - rect.top)) / ph) * 6.0));
    return { x, y, cx: e.clientX - rect.left, cy: e.clientY - rect.top, pw, ph, padL, padT };
  };
  domCanvas.addEventListener("mousedown", (e) => {
    const pos = canvasToObj(e);
    dragIdx = -1;
    let bestD = 16;
    domPts.forEach((p, idx) => {
      const px = pos.padL + (p.x / 6.0) * pos.pw;
      const py = pos.padT + pos.ph - (p.y / 6.0) * pos.ph;
      const d = Math.hypot(px - pos.cx, py - pos.cy);
      if (d < bestD) { bestD = d; dragIdx = idx; }
    });
    if (dragIdx === -1 && domPts.length < 15) {
      domPts.push({ label: `P${domPts.length + 1}`, x: Number(pos.x.toFixed(2)), y: Number(pos.y.toFixed(2)) });
      dragIdx = domPts.length - 1;
      drawDominanceCanvas();
      markDone("ch7-dominance");
    }
  });
  window.addEventListener("mousemove", (e) => {
    if (dragIdx === -1) return;
    const pos = canvasToObj(e);
    domPts[dragIdx].x = Number(pos.x.toFixed(2));
    domPts[dragIdx].y = Number(pos.y.toFixed(2));
    drawDominanceCanvas();
    markDone("ch7-dominance");
  });
  window.addEventListener("mouseup", () => { dragIdx = -1; });
  sec1.querySelector("#c7DomResetBtn").addEventListener("click", () => { domPts = defaultDomPts.map((p) => ({ ...p })); drawDominanceCanvas(); });
  sec1.querySelector("#c7DomClearBtn").addEventListener("click", () => { domPts = defaultDomPts.slice(0, 4).map((p) => ({ ...p })); drawDominanceCanvas(); });
  requestAnimationFrame(drawDominanceCanvas);
  window.addEventListener("themechange", drawDominanceCanvas);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch7-dominance",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Suppose Tour X has (12,300 km, 207.0 h) and Tour Y has (12,300 km, 207.0 h)—identical objective values! Does X dominate Y in minimization?",
        options: [
          "Yes, because X[0] ≤ Y[0] and X[1] ≤ Y[1] hold simultaneously.",
          "No; dominance requires strict improvement in at least one objective.",
          "Only if X precedes Y inside the population array during sorting.",
        ],
        answer: 1,
        explanation: "Pareto dominance requires (p₀ ≤ q₀ and p₁ ≤ q₁) AND (p₀ < q₀ or p₁ < q₁). Equal points do not dominate each other; duplicate points are removed at the end.",
      },
      {
        prompt: "In the A=(1,5), B=(2,3), C=(4,1), D=(2,5) example, what happens to the fronts if we shift D to (2, 2.5)?",
        options: [
          "D now dominates B=(2,3), pushing B to F₁ while D joins F₀ = {A, D, C}.",
          "D stays in F₁ because A=(1,5) still has strictly smaller first objective.",
          "B and D tie in F₀ while both A and C drop down to F₁ together.",
        ],
        answer: 0,
        explanation: "At (2, 2.5), D beats B on f₂ (2.5 < 3) while matching f₁=2, so D dominates B (pushing B to F₁) and joins F₀ = {A, D, C}.",
      },
    ],
  });

  // =========================================================================
  // 7.2 Crowding Distance & (μ + λ) Survival
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch7-crowding";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>7.2 Crowding Distance, Crowded Tournament &amp; $(\\mu + \\lambda)$ Survival</h3>
      <span class="section-done-pill" data-done-pill="ch7-crowding">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> When a front has more tours than remaining population slots, how does NSGA-II keep the front well spread instead of clumping at one corner?
    </div>

    <p>
      <strong>1. Crowding Distance ("breathing room"):</strong> Line up tours in one front from shortest distance to fastest time. The two extreme endpoints get <code>CD = ∞</code> (so we never drop the shortest or fastest tour), and each middle tour gets the normalized gap between its left and right neighbours. Big CD = isolated spot on the curve (keep it for spread!); small CD = crowded cluster.
    </p>
    <p>
      <strong>2. One NSGA-II generation (how all three pieces fit together):</strong><br />
      ① <strong>Breed 100 children</strong> using <strong>Crowded Binary Tournament</strong> (pick 2 random parents: lower Pareto rank <em>always</em> wins first; larger CD only breaks ties within the same rank).<br />
      ② <strong>Merge parents + children</strong> (<code>100 + 100 = 200</code> tours — that's $(\\mu + \\lambda)$ survival so good parents are never lost).<br />
      ③ <strong>Fill 100 slots front by front:</strong> Keep whole top fronts (<code>F₀</code>, <code>F₁</code>…) untouched until the next front overflows 100—and use <strong>Crowding Distance only on that one cutoff front</strong> to pick which survivors fit!
    </p>

    <div class="widget-box" id="c7CrowdBox"></div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch7-dominance">← Prev: 7.1 Dominance</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch7-hypervolume">Next: 7.3 Hypervolume →</button>
    </div>
  `;
  root.appendChild(sec2);

  const abcdObjs = [[1, 5], [2, 3], [4, 1]];
  const cdVals = crowdingDistance(abcdObjs, [0, 1, 2]);
  sec2.querySelector("#c7CrowdBox").innerHTML = `
    <p style="margin:0 0 8px;font-size:13.5px">
      <strong>Worked Example ($F_0 = \\{A(1,5), B(2,3), C(4,1)\\}$):</strong>
      $A$ and $C$ are endpoints → $\\infty$. For $B$: span in $f_1$ is $4-1=3$, span in $f_2$ is $5-1=4$, so
      $\\text{CD}(B) = \\frac{4-1}{3} + \\frac{5-1}{4} = 1 + 1 = \\mathbf{${cdVals[1].toFixed(1)}}$.
    </p>
    <div class="badge-row">${makeBadge({ kind: "live", text: "JS port crowdingDistance", detail: `CD = [${cdVals.map((v) => (Number.isFinite(v) ? v.toFixed(1) : "∞")).join(", ")}]` }).outerHTML}</div>
  `;

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch7-crowding",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Consider 4 points on F₀: P1=(1, 10), P2=(2, 6), P3=(3, 5), P4=(5, 2). What is P3's exact crowding distance?",
        options: [
          "1.25",
          "2.00",
          "0.375",
          "1.75",
        ],
        answer: 0,
        explanation: "Neighbors of P3 are P2=(2,6) and P4=(5,2). Normalized gaps: (5−2)/(5−1) = 3/4 = 0.75 and (6−2)/(10−2) = 4/8 = 0.50, sum = 1.25.",
      },
      {
        prompt: "In NSGA-II's crowded binary tournament between Tour 1 (rank=0, CD=0.4) and Tour 2 (rank=1, CD=∞), which tour wins?",
        options: [
          "Tour 2 wins because CD = ∞ beats any finite crowding distance value.",
          "Tour 1 wins because Pareto rank is compared strictly before crowding.",
          "They tie and pick uniformly at random with 50% probability each.",
        ],
        answer: 1,
        explanation: "Lower Pareto rank always wins first in crowded tournament; crowding distance only breaks ties within the same rank.",
      },
    ],
  });

  // =========================================================================
  // 7.3 Hypervolume & Fixed Normalization
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch7-hypervolume";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>7.3 Hypervolume: Measuring Front Quality With a Fixed Reference Point</h3>
      <span class="section-done-pill" data-done-pill="ch7-hypervolume">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why must every algorithm's hypervolume be normalized with the <em>exact same</em> ideal and nadir reference point?
    </div>

    <p>
      To score an entire curve of trade-off tours with <strong>one single number</strong>, place a "worst-case" corner $R = (1, 1)$ at the top-right of normalized $[0, 1]^2$ space.
      Each tour on the front draws a rectangle up to $R$, and <strong>Hypervolume (HV)</strong> is the total shaded area covered (larger is better, max $= 1.0$)—rewarding fronts that are both closer to $(0, 0)$ and wider across the curve.
    </p>
    <p>
      <strong>Where do $(0, 0)$ Ideal and $(1, 1)$ Nadir come from—and why must $R$ stay fixed?</strong><br />
      • <strong>Ideal $(0, 0)$:</strong> Best-known distance and best-known ETA found by running a specialized reference solver (LKH-3, covered in Ch 8) separately on each goal: <code>12,237.53 km</code> and <code>205.57 h</code>.<br />
      • <strong>Nadir $(1, 1)$:</strong> The worst distance and worst ETA across <em>all</em> algorithms' pooled fronts plus a +2% margin (<code>14,588.51 km</code>, <code>243.39 h</code>).<br />
      • <strong>Why one shared ruler matters:</strong> If a weaker method set $R$ from its own awful worst tour, pushing the top-right wall farther out would give it a giant shaded box—faking a higher HV! Fixing one shared $R$ lets us compare Plain vs. Memetic NSGA-II fairly.
    </p>

    <div class="step-label">Play With It: Toggle Points &amp; Watch Dominated Hypervolume Area Update (JS Port)</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label><input type="checkbox" class="c7HvToggle" data-idx="0" checked /> P1 (0.15, 0.70)</label>
          <label><input type="checkbox" class="c7HvToggle" data-idx="1" checked /> P2 (0.35, 0.32)</label>
          <label><input type="checkbox" class="c7HvToggle" data-idx="2" checked /> P3 (0.72, 0.14)</label>
          <label>Knee shift <input id="c7HvKnee" type="range" min="10" max="60" value="32" /></label>
        </div>
      </div>
      <canvas id="c7HvCanvas" class="chart-canvas" style="height:240px"></canvas>
      <div class="badge-row" id="c7HvBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch7-crowding">← Prev: 7.2 Crowding</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch7-live">Next: 7.4 Live NSGA-II Lab →</button>
    </div>
  `;
  root.appendChild(sec3);

  const hvBasePts = [[0.15, 0.70], [0.35, 0.32], [0.72, 0.14]];
  function renderHvDemo() {
    const kneeY = Number(sec3.querySelector("#c7HvKnee").value) / 100;
    const active = [];
    sec3.querySelectorAll(".c7HvToggle").forEach((cb) => {
      if (cb.checked) {
        const idx = Number(cb.getAttribute("data-idx"));
        active.push(idx === 1 ? [0.35, kneeY] : [...hvBasePts[idx]]);
      }
    });
    const hv = hypervolume2d(active, [1.0, 1.0]);
    const canvas = sec3.querySelector("#c7HvCanvas");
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

    const padL = 44, padR = 20, padT = 26, padB = 30;
    const pw = w - padL - padR, ph = h - padT - padB;
    const mapX = (x) => padL + x * pw;
    const mapY = (y) => padT + ph - y * ph;

    // Shaded HV rectangles
    const sorted = [...active].sort((a, b) => a[0] - b[0]);
    let prevY = 1.0;
    for (const [x, y] of sorted) {
      if (y < prevY) {
        ctx2.fillStyle = "rgba(56, 189, 248, 0.24)";
        ctx2.fillRect(mapX(x), mapY(prevY), mapX(1.0) - mapX(x), mapY(y) - mapY(prevY));
        ctx2.strokeStyle = "#38bdf8";
        ctx2.strokeRect(mapX(x), mapY(prevY), mapX(1.0) - mapX(x), mapY(y) - mapY(prevY));
        prevY = y;
      }
    }
    // Reference point (1, 1)
    ctx2.fillStyle = "#ef4444";
    ctx2.beginPath(); ctx2.arc(mapX(1.0), mapY(1.0), 6, 0, Math.PI * 2); ctx2.fill();
    ctx2.fillStyle = isLight ? "#0f172a" : "#f1f5f9";
    ctx2.font = "600 11px Inter, system-ui, sans-serif";
    ctx2.fillText("Ref (1,1)", mapX(1.0) - 50, mapY(1.0) + 16);

    for (const [x, y] of active) {
      ctx2.fillStyle = "#4ade80";
      ctx2.beginPath(); ctx2.arc(mapX(x), mapY(y), 5.5, 0, Math.PI * 2); ctx2.fill();
    }
    ctx2.fillStyle = isLight ? "#0f172a" : "#e2e8f0";
    ctx2.font = "600 12px Inter, system-ui, sans-serif";
    ctx2.fillText(`Normalized Hypervolume HV = ${hv.toFixed(4)} (max 1.0)`, padL, 15);

    const b = sec3.querySelector("#c7HvBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS port hypervolume2d", detail: `HV = ${hv.toFixed(4)}` }));
  }

  sec3.querySelectorAll(".c7HvToggle").forEach((el) => el.addEventListener("change", () => { renderHvDemo(); markDone("ch7-hypervolume"); }));
  sec3.querySelector("#c7HvKnee").addEventListener("input", () => { renderHvDemo(); markDone("ch7-hypervolume"); });
  requestAnimationFrame(renderHvDemo);
  window.addEventListener("themechange", renderHvDemo);

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch7-hypervolume",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "A single point in normalized space sits at (0.20, 0.30) with fixed reference (1.0, 1.0). What is its exact hypervolume?",
        options: [
          "0.06",
          "0.56",
          "1.50",
          "0.44",
        ],
        answer: 1,
        explanation: "Hypervolume measures the box between the point and the reference corner (1, 1): width (1 − 0.20) = 0.80 times height (1 − 0.30) = 0.70 = 0.56.",
      },
      {
        prompt: "What happens to the 2D hypervolume score relative to R = (1, 1) if a tour has normalized distance 1.05 (worse than the nadir)?",
        options: [
          "It is excluded because x ≥ 1 lies outside the reference corner, contributing 0 area.",
          "It adds a negative box −0.05 × (1 − y), shrinking the front's hypervolume.",
          "It crashes with a ValueError unless every normalized point lies inside [0, 1]^2.",
        ],
        answer: 0,
        explanation: "Only points strictly dominating R (x < 1 and y < 1) contribute area; points beyond the reference corner contribute 0.",
      },
    ],
  });

  // =========================================================================
  // 7.4 Live NSGA-II & Memetic NSGA-II
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch7-live";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>7.4 Run It For Real: Plain NSGA-II vs Memetic NSGA-II</h3>
      <span class="section-done-pill" data-done-pill="ch7-live">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> At 200,000 evaluations, how much of the distance-vs-ETA Pareto front does Memetic NSGA-II recover compared to Plain NSGA-II—and how does 2-opt work with <em>two</em> objectives?
    </div>

    <p>
      Regular 2-opt only checks one number (<code>Δ &lt; 0</code>), whereas NSGA-II has two matrices (km and ~60× larger seconds).
      <strong>How Memetic NSGA-II bridges them:</strong>
      First, divide Distance by <code>D_ideal</code> and Time by <code>T_ideal</code> so both sit on ~<code>1.0</code> scale, then pre-build <strong>11 blended matrices</strong> $W_w = w \\cdot D_{\\text{norm}} + (1 - w) \\cdot T_{\\text{norm}}$ for $w \\in \\{0.0, 0.1, \\dots, 1.0\\}$.
      Each newborn child picks one random $w$—some children optimize pure distance ($w=1$), some pure time ($w=0$), and some balanced compromises ($w=0.5$)—runs 2-opt on $W_w$, and then evaluates its real <code>(km, ETA)</code> for Pareto sorting and Crowding Distance!
    </p>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Method
            <select id="c7LiveAlgo">
              <option value="memetic_nsga2" selected>Memetic NSGA-II (pop=30, ~0.7 s)</option>
              <option value="nsga2">Plain NSGA-II (pop=100, ~4.5 s)</option>
            </select>
          </label>
          <label>Budget
            <select id="c7LiveBudget">
              <option value="200000" selected>200,000 evals (snappy)</option>
              <option value="2000000">2,000,000 evals (Plain ~50–100s; Memetic ~7s)</option>
            </select>
          </label>
          <label>Seed <input id="c7LiveSeed" type="number" value="0" min="0" max="29" style="width:56px" /></label>
          <button type="button" class="btn btn-primary" id="c7LiveRunBtn">Run Live NSGA-II</button>
          <button type="button" class="btn btn-chip" id="c7LiveReplayBtn" disabled>Replay Snapshots</button>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">Front Size |F₀|</div><div class="stat-val" id="c7LiveSize">—</div><div class="stat-sub" id="c7LiveTime">Click Run</div></div>
        <div class="stat-card"><div class="stat-label">Normalized HV</div><div class="stat-val" id="c7LiveHv">—</div><div class="stat-sub">Ref: LKH-3 ideal + pooled nadir</div></div>
        <div class="stat-card"><div class="stat-label">Distance Span</div><div class="stat-val" id="c7LiveDistSpan">—</div><div class="stat-sub" id="c7LiveDurSpan">ETA span</div></div>
      </div>

      <canvas id="c7LiveCanvas" class="chart-canvas" style="height:270px"></canvas>
      <div class="badge-row" id="c7LiveBadge"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch7-hypervolume">← Prev: 7.3 Hypervolume</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch7-tradeoff">Next: 7.5 Trade-off &amp; Compromise Tours →</button>
    </div>
  `;
  root.appendChild(sec4);

  let lastSnapshots = [];
  let replayTimer = null;

  function plotFrontPoints(pts, label, color) {
    const lkhIdeal = ana30?.ideal ? [{ x: ana30.ideal.dist_km, y: ana30.ideal.dur_h, color: "#ef4444", r: 5, alpha: 1 }] : [];
    drawScatterPlot(sec4.querySelector("#c7LiveCanvas"), {
      title: label,
      xLabel: "Total Road Distance (km)",
      yLabel: "Calibrated ETA Duration (hours)",
      diagLine: false,
      points: [
        ...lkhIdeal,
        ...pts.map((p) => ({ x: p[0], y: p[1], color, r: 3.8, alpha: 0.9 })),
      ],
    });
  }

  sec4.querySelector("#c7LiveRunBtn").addEventListener("click", async () => {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    const btn = sec4.querySelector("#c7LiveRunBtn");
    const algo = sec4.querySelector("#c7LiveAlgo").value;
    const budget = Number(sec4.querySelector("#c7LiveBudget").value);
    const seed = Number(sec4.querySelector("#c7LiveSeed").value) || 0;
    btn.disabled = true;
    btn.textContent = "Running…";
    try {
      const resp = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          algorithm: algo, subset: "all", seed, budget,
          params: { pop_size: algo === "memetic_nsga2" ? 30 : 100 },
        }),
      });
      const data = await resp.json();
      sec4.querySelector("#c7LiveSize").textContent = String(data.front_size);
      sec4.querySelector("#c7LiveTime").textContent = `${data.runtime_s} s · ${data.n_evals.toLocaleString()} evals`;
      sec4.querySelector("#c7LiveHv").textContent = data.hv_norm !== null ? data.hv_norm.toFixed(4) : "—";
      const minD = Math.min(...data.pareto_front.map((p) => p.dist_km));
      const maxD = Math.max(...data.pareto_front.map((p) => p.dist_km));
      const minT = Math.min(...data.pareto_front.map((p) => p.dur_h));
      const maxT = Math.max(...data.pareto_front.map((p) => p.dur_h));
      sec4.querySelector("#c7LiveDistSpan").textContent = `${minD.toFixed(1)} – ${maxD.toFixed(1)} km`;
      sec4.querySelector("#c7LiveDurSpan").textContent = `ETA: ${minT.toFixed(2)} – ${maxT.toFixed(2)} h`;

      lastSnapshots = data.snapshots || [];
      sec4.querySelector("#c7LiveReplayBtn").disabled = lastSnapshots.length < 2;
      plotFrontPoints(
        data.pareto_front.map((p) => [p.dist_km, p.dur_h]),
        `${algo} (${(budget / 1000).toFixed(0)}k, HV=${data.hv_norm}) — red dot = LKH-3 ideal`,
        "#4ade80"
      );

      const b = sec4.querySelector("#c7LiveBadge");
      b.innerHTML = "";
      b.appendChild(makeBadge({ kind: "live", text: data.method, detail: `seed ${seed}, ${data.runtime_s} s` }));
      markDone("ch7-live");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Live NSGA-II";
    }
  });

  sec4.querySelector("#c7LiveReplayBtn").addEventListener("click", () => {
    if (!lastSnapshots.length) return;
    if (replayTimer) clearInterval(replayTimer);
    let idx = 0;
    replayTimer = setInterval(() => {
      if (idx >= lastSnapshots.length) { clearInterval(replayTimer); replayTimer = null; return; }
      const sn = lastSnapshots[idx++];
      plotFrontPoints(sn.pts, `Animating real front at ${sn.evals.toLocaleString()} evals`, "#38bdf8");
    }, 220);
  });

  // =========================================================================
  // 7.5 Why the Front Is Thin & 3 Compromise Tours on the Map
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch7-tradeoff";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>7.5 Why the Front Is Thin ($r = 0.989$) &amp; 30-Run Aggregated Compromise Tours</h3>
      <span class="section-done-pill" data-done-pill="ch7-tradeoff">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why do shortest-distance and fastest-ETA tours only differ by 294 km / 2.40 h here—and what would a future multi-day schedule ("Level 2") change?
    </div>

    <p>
      Because road distance and calibrated ETA duration have Pearson correlation $r = 0.9890$ (when a road is shorter, it is almost always faster too), avoiding city congestion or taking highways rarely reshapes the whole tour in our pure-routing model (<strong>Level 1</strong>).
      Still, the two extremes span <strong>294.4 km vs 2.40 h</strong> (<code>12,237.53 km / 207.97 h</code> to <code>12,531.88 km / 205.57 h</code>).
      Plain NSGA-II without 2-opt got stuck ~560 km behind (30-run combined HV <code>0.9041</code>; 100% of its 62 front tours are beaten on both metrics by Memetic NSGA-II), while <strong>Memetic NSGA-II</strong> (11-weight scalarized 2-opt) achieved combined <strong>HV = 0.9977</strong> across 77 non-dominated tours!
    </p>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <button type="button" class="btn btn-chip" data-comp="shortest_dist">Shortest Distance</button>
          <button type="button" class="btn btn-primary" data-comp="knee_compromise">Knee Compromise</button>
          <button type="button" class="btn btn-chip" data-comp="fastest_eta">Fastest ETA</button>
        </div>
        <span id="c7CompLabel" class="mono" style="font-size:12.5px">Loading 30-run aggregated front…</span>
      </div>
      <div class="split-2">
        <canvas id="c7AggCanvas" class="chart-canvas" style="height:260px"></canvas>
        <div id="c7CompMap" class="map-stage compact"></div>
      </div>
      <div class="badge-row" id="c7AggBadge"></div>
    </div>

    <details class="deeper-box">
      <summary>Why Level 2 (working hours &amp; overnight hotels) would create a much wider Pareto front</summary>
      <div class="deeper-body">
        Once agencies open/close at 17:00 and drivers need overnight hotel stays, a 15-minute delay can push arrival past closing time—adding an entire extra day!
        Then faster coastal highways vs shorter mountain roads trade off whole days against fuel kilometers.
      </div>
    </details>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch7-live">← Prev: 7.4 Live NSGA-II</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch8-yardstick">Next: Ch 8.1 Lower Bound &amp; Reference →</button>
    </div>
  `;
  root.appendChild(sec5);

  const compMap = new AlgeriaMapWidget(sec5.querySelector("#c7CompMap"), { initialMode: "vector" });
  compMap.setAgencies(agencies);
  let aggData = null;

  function showCompromise(key) {
    if (!aggData) return;
    const t = aggData.compromise_tours[key];
    if (!t) return;
    compMap.setTour(t.perm, { closed: true });
    sec5.querySelector("#c7CompLabel").textContent = `${key}: ${t.dist_km.toFixed(2)} km · ${t.dur_h.toFixed(2)} h (seed ${t.seed})`;
    markDone("ch7-tradeoff");
  }

  fetch("/api/recorded/agg_pareto")
    .then((r) => r.json())
    .then((data) => {
      aggData = data;
      const pts = [
        ...data.plain_agg.map((p) => ({ x: p.dist_km, y: p.dur_h, color: "#9467bd", r: 3.0, alpha: 0.75 })),
        ...data.memetic_agg.map((p) => ({ x: p.dist_km, y: p.dur_h, color: "#4ade80", r: 3.4, alpha: 0.9 })),
      ];
      drawScatterPlot(sec5.querySelector("#c7AggCanvas"), {
        title: "Recorded 30-Run Aggregated Fronts (2M): Plain (purple) vs Memetic (green)",
        xLabel: "Distance (km)",
        yLabel: "ETA Duration (h)",
        diagLine: false,
        points: pts,
      });
      showCompromise("knee_compromise");
      sec5.querySelector("#c7AggBadge").appendChild(
        makeBadge({ kind: "recorded", text: "Saved 30-run 2M combined fronts", detail: `Memetic |F|=${data.memetic_agg.length}, Plain |F|=${data.plain_agg.length}` })
      );
    });

  sec5.querySelectorAll("[data-comp]").forEach((btn) => {
    btn.addEventListener("click", () => showCompromise(btn.getAttribute("data-comp")));
  });

  mountQuiz({
    container: sec5.querySelector("[data-quiz-slot]"),
    sectionId: "ch7-tradeoff",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why did we normalize D_norm = D / D_ideal and T_norm = T / T_ideal BEFORE forming w·D_norm + (1−w)·T_norm in Memetic NSGA-II?",
        options: [
          "Raw D (~12k) and T (~740k) differ by 60×; scaling keeps weights w balanced.",
          "two_opt_first_improvement requires every matrix entry to lie inside [0, 1].",
          "OSRM distance and ETA duration would have correlation r = 0 without scaling.",
        ],
        answer: 0,
        explanation: "Without scale normalization, seconds (~740,000) would swamp kilometers (~12,200) unless w > 0.98. Dividing by ideal tour costs puts both objectives on ~1.0 scale.",
      },
      {
        prompt: "Across the 30 runs at 2M evals, how many of Plain NSGA-II's 62 combined front points were dominated by Memetic NSGA-II's 77-point front?",
        options: [
          "27 out of 62 (43.5%)",
          "62 out of 62 (100%)",
          "0 out of 62 (they are mutually non-dominated)",
        ],
        answer: 1,
        explanation: "Every single one of Plain NSGA-II's 62 front tours is beaten on both distance and ETA by Memetic NSGA-II (62/62 dominated), while 0 of Memetic NSGA-II's 77 tours are dominated by Plain NSGA-II!",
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
