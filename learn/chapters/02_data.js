/**
 * Chapter 2: The Data (Collecting Agencies, OSRM Matrices, Google Sample & Scatter)
 */

import { makeBadge, renderMathIn, termLink } from "../widgets/badges.js";
import { drawScatterPlot } from "../widgets/charts.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_2_META = {
  id: "ch2",
  title: "Ch 2 · The data",
  sections: [
    { id: "ch2-agencies", title: "2.1 Collecting & validating 201 agencies" },
    { id: "ch2-matrices", title: "2.2 OSRM full matrix & snapping" },
    { id: "ch2-google-scatter", title: "2.3 Google validation sample & scatter" },
  ],
};

export function renderChapter2(root, ctx) {
  const { recorded, markDone, navTo } = ctx;
  const srcCmp = recorded.source_comparison;
  const distCmp = srcCmp?.distance_osrm_vs_google;
  const durCmp = srcCmp?.duration_osrm_vs_google;

  const chHead = document.createElement("div");
  chHead.id = "ch2";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 2</span>
    <h2>The Data: Agencies, OSRM Matrices &amp; Google Validation</h2>
    <p>How we extracted 201 real coordinates, computed 40,200 road pairs for free, and caught a systematic travel-time bias.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 2.1 Collecting the Agencies
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch2-agencies";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>2.1 Collecting &amp; Sanity-Checking the 201 Agencies</h3>
      <span class="section-done-pill" data-done-pill="ch2-agencies">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Where did the 201 coordinates come from, and how did we catch a corrupted GPS pin in Yalidine's own table?
    </div>

    <p>
      We fetched Yalidine's public stop-desk directory table and parsed each row's Google Maps link (<code>q=lat,lon</code>), normalized wilaya names against Algeria's 58 wilayas,
      and sorted by <code>(wilaya_code, name)</code> so each agency's ID (<code>0..200</code>) is its matrix index.
    </p>

    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">From Yalidine Site</div><div class="stat-val">200 / 201</div><div class="stat-sub">Direct GPS links</div></div>
      <div class="stat-card"><div class="stat-label">500 km Sanity Rule</div><div class="stat-val">1 Fixed (#23)</div><div class="stat-sub">Biskra pin was in Illizi (964 km off!)</div></div>
      <div class="stat-card"><div class="stat-label">Nominatim Etiquette</div><div class="stat-val">≤ 1 req/s</div><div class="stat-sub">Re-geocoded #23 to (34.837, 5.718)</div></div>
      <div class="stat-card"><div class="stat-label">Duplicates (&lt;50 m)</div><div class="stat-val">0</div><div class="stat-sub">3 genuine Saharan &gt;100 km</div></div>
    </div>

    <details class="deeper-box">
      <summary>Go deeper: What else did our coordinate sanity check flag?</summary>
      <div class="deeper-body">
        Three agencies are more than 100 km from their wilaya capital and are all genuine: Aoulef and Reggane (Adrar), and In Amenas (Illizi)—Saharan wilayas are huge.
        Agency <code>#97</code> (El Eulma) has 3-decimal longitude (~±50 m precision), and <code>#14</code> (Barika) says "Annaba" in text while its GPS and wilaya (Batna) are accurate.
      </div>
    </details>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch1-heuristics">← Prev: Ch 1.5 Nearest Neighbour</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch2-matrices">Next: 2.2 OSRM Full Matrix →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch2-agencies",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why did our coordinate validator use a 500 km threshold from a wilaya's capital instead of 50 km?",
        options: [
          "OSRM refuses to snap any agency coordinate located over 50 km outside a wilaya capital.",
          "Genuine Saharan branches lie >100 km from capitals, while corrupted #23 was 964 km off.",
          "Nominatim returns coordinates quantized to 500 km grid cells across southern Algeria.",
        ],
        answer: 1,
        explanation: "A tight 50 km rule would falsely reject genuine remote Saharan branches in Adrar and Illizi; 500 km cleanly isolates cross-country errors like Biskra→Illizi (964 km).",
      },
    ],
  });

  // =========================================================================
  // 2.2 OSRM Full Matrix & Snapping
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch2-matrices";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>2.2 Road Matrices: Why 201 × 201 Needed 24 OSRM Requests &amp; Snapping</h3>
      <span class="section-done-pill" data-done-pill="ch2-matrices">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why couldn't we ask OSRM for all 40,200 pairs in one call, and what is "snap distance"?
    </div>

    <p>
      To route across all 201 agencies, we need a full <strong>201 × 201 grid</strong> (every origin agency to every destination agency = 40,200 off-diagonal legs).
      However, the free public ${termLink("osrm", "OSRM")} server limits each table request to <strong>≤ 100 coordinates</strong> (origins + destinations combined), so the largest batch we can ask for is <strong>50 origins × 50 destinations</strong> (<code>50 + 50 = 100</code>).
    </p>
    <p>
      <strong>How the 25 blocks → 24 calls work:</strong> Splitting 201 agencies into groups of 50 gives <strong>5 chunks</strong> per axis: chunks <code>0..3</code> hold 50 agencies each (<code>0–49</code>, <code>50–99</code>, <code>100–149</code>, <code>150–199</code>), and chunk <code>4</code> holds the 1 leftover agency (<code>200</code>).
      Pairing every origin chunk with every destination chunk tiles the grid into <code>5 × 5 = 25</code> blocks—and the bottom-right block <code>(4, 4)</code> is just <code>[200] → [200]</code> (cost 0), which we fill locally instead of calling the API, leaving <strong>24 requests</strong>.
    </p>
    <p>
      <strong>What "snapping" means:</strong> Raw GPS pins often sit inside a building or parking lot rather than on the street, so OSRM <em>snaps</em> (moves) each pin onto the nearest OpenStreetMap road segment before routing.
      <strong>Snap distance</strong> is how far the pin had to move—every agency snapped cleanly (at most <strong>116 m</strong> at Aïn Témouchent), leaving <strong>0 missing pairs</strong>.
    </p>

    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Off-Diagonal Pairs</div><div class="stat-val">40,200</div><div class="stat-sub">201 × 200 directed legs</div></div>
      <div class="stat-card"><div class="stat-label">Distance Range</div><div class="stat-val">0.6 – 2,746 km</div><div class="stat-sub">Median 417 km</div></div>
      <div class="stat-card"><div class="stat-label">Max Snap Distance</div><div class="stat-val" id="c2MaxSnap">116 m</div><div class="stat-sub">All 201 on road network</div></div>
      <div class="stat-card"><div class="stat-label">Dist–Dur Correlation</div><div class="stat-val">${srcCmp?.osrm_full_matrix?.pearson_r_distance_duration?.toFixed(4) ?? "0.9914"}</div><div class="stat-sub">Warning for NSGA-II front!</div></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch2-agencies">← Prev: 2.1 Agencies</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch2-google-scatter">Next: 2.3 Google Validation →</button>
    </div>
  `;
  root.appendChild(sec2);

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch2-matrices",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "We tiled the 201 agencies into 5 blocks of ≤50 nodes per axis (5 × 5 = 25 blocks), yet made only 24 OSRM requests. Why was the 25th block skipped?",
        options: [
          "Block (4, 4) contains only agency 200 to itself (1 × 1), whose diagonal cost is 0.",
          "The public OSRM server enforces a hard 24-request daily quota per IP address.",
          "Agency 200 failed road snapping (>100 m) and was filled directly from Nominatim.",
        ],
        answer: 0,
        explanation: "Blocks 0..3 cover 50 agencies each (0..199) and block 4 covers only index [200], so the (4, 4) block is the single self-loop (200, 200) = 0.",
      },
    ],
  });

  // =========================================================================
  // 2.3 Google Validation Sample & Interactive Scatter
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch2-google-scatter";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>2.3 Validation With the 8,205-Pair Google Sample</h3>
      <span class="section-done-pill" data-done-pill="ch2-google-scatter">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> With a 10,000-element free cap on Google Routes, how did we design a sample—and what error metrics exposed OSRM's bias?
    </div>

    <p>
      Google Routes gives <strong>10,000 free elements/month</strong> (<code>1 element = 1 origin–destination pair</code>) and bills <code>origins × destinations</code> per request.
      To stay safely inside that free tier with a 1,000-element buffer, we capped our budget at <strong>9,000 elements</strong> and queried a stratified <strong>90 × 100 rectangular block</strong> (large enough on both axes to cover all 55 wilayas across North, Highlands, and ≥15 South agencies, without wasting quota on thousands of tiny calls).
      One failed retry hit the 9,000 budget guard early, fetching 8,250 pairs—minus 45 self-pairs (<code>i == i</code>), leaving <strong>8,205 usable off-diagonal pairs</strong>.
    </p>

    <details class="deeper-box">
      <summary>Why Google and OSRM disagree (even without live traffic)</summary>
      <div class="deeper-body">
        <strong>OSRM</strong> has no real driving data—it computes travel times from OpenStreetMap road tags plus hardcoded default speeds per road type.<br />
        <strong>Google Routes</strong> (run here with <code>TRAFFIC_UNAWARE</code>, ignoring live rush-hour jams and time of day) uses <strong>time-independent historical average speeds</strong> learned from anonymized phone GPS traces on real roads.<br />
        As a result, OSRM is <strong>~24% too fast</strong> on short city trips (&lt;50 km, missing urban bottlenecks) and <strong>~11% too slow</strong> on long Saharan highways (&gt;1,000 km, where cars drive fast despite sparse OSM tags).
      </div>
    </details>

    <details class="deeper-box">
      <summary>Numeric example: MAE vs MAPE vs Median APE (and why Pearson r = 0.995 can still hide 10% error)</summary>
      <div class="deeper-body">
        Suppose 3 trips take Google <code>[10, 100, 1000] min</code> and OSRM predicts <code>[7, 100, 1100] min</code>:<br />
        • Absolute errors: <code>|−3|=3</code>, <code>0</code>, <code>100</code> → <strong>MAE = 34.3 min</strong> (dominated by the long trip).<br />
        • Percentage errors: <code>30%</code>, <code>0%</code>, <code>10%</code> → <strong>MAPE = 13.3%</strong>, <strong>Median APE = 10%</strong>.<br />
        • Meanwhile, <strong>Pearson r</strong> measures linear alignment, not equality—if OSRM is consistently 10% slow, <code>r ≈ 0.995</code> even with 10% error!
      </div>
    </details>

    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Distance MAPE / MAE</div><div class="stat-val">${distCmp ? distCmp.mape_pct.toFixed(2) : "3.62"}% · ${distCmp ? distCmp.mae_km.toFixed(1) : "20.0"} km</div><div class="stat-sub">OSRM matches Google roads</div></div>
      <div class="stat-card"><div class="stat-label">Duration MAPE / MAE</div><div class="stat-val">${durCmp ? durCmp.mape_pct.toFixed(2) : "9.64"}% · ${durCmp ? durCmp.mae_min.toFixed(1) : "48.0"} min</div><div class="stat-sub">Systematic length/region bias</div></div>
      <div class="stat-card"><div class="stat-label">&lt;50 km Trips Ratio</div><div class="stat-val">${durCmp?.median_ratio_by_distance_band_km?.["<50"]?.median_ratio?.toFixed(2) ?? "0.76"}</div><div class="stat-sub">OSRM 24% too fast in cities</div></div>
      <div class="stat-card"><div class="stat-label">&gt;1,000 km Trips Ratio</div><div class="stat-val">${durCmp?.median_ratio_by_distance_band_km?.[">1000"]?.median_ratio?.toFixed(2) ?? "1.11"}</div><div class="stat-sub">OSRM 11% too slow in Sahara</div></div>
    </div>

    <div class="step-label">Play With It: Filter All 8,205 Real OSRM vs Google Pairs</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Metric
            <select id="c2ScMetric">
              <option value="dur" selected>Travel Duration (minutes)</option>
              <option value="dist">Road Distance (km)</option>
            </select>
          </label>
          <label>Region (Origin → Dest)
            <select id="c2ScRegion">
              <option value="all" selected>All regions (8,205)</option>
              <option value="north->north">north → north</option>
              <option value="north->south">north → south</option>
              <option value="south->north">south → north</option>
              <option value="south->south">south → south</option>
              <option value="highlands">Involves highlands</option>
            </select>
          </label>
          <label>Distance Band
            <select id="c2ScBand">
              <option value="all" selected>All distances</option>
              <option value="lt50">&lt; 50 km</option>
              <option value="50-200">50 – 200 km</option>
              <option value="200-500">200 – 500 km</option>
              <option value="500-1000">500 – 1,000 km</option>
              <option value="gt1000">&gt; 1,000 km</option>
            </select>
          </label>
        </div>
      </div>
      <div class="stat-grid" id="c2ScStats"></div>
      <canvas id="c2ScCanvas" class="chart-canvas" style="height:280px"></canvas>
      <div class="badge-row" id="c2ScBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch2-matrices">← Prev: 2.2 OSRM Matrices</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch3-target">Next: Ch 3.1 ETA Calibration →</button>
    </div>
  `;
  root.appendChild(sec3);

  let samplePairs = null;

  function renderScatter() {
    if (!samplePairs) return;
    const metric = sec3.querySelector("#c2ScMetric").value;
    const reg = sec3.querySelector("#c2ScRegion").value;
    const band = sec3.querySelector("#c2ScBand").value;

    const filtered = samplePairs.filter((p) => {
      const sp = `${p.os}->${p.ds}`;
      if (reg === "highlands") {
        if (p.os !== "highlands" && p.ds !== "highlands") return false;
      } else if (reg !== "all" && sp !== reg) {
        return false;
      }
      if (band === "lt50" && p.od >= 50) return false;
      if (band === "50-200" && (p.od < 50 || p.od >= 200)) return false;
      if (band === "200-500" && (p.od < 200 || p.od >= 500)) return false;
      if (band === "500-1000" && (p.od < 500 || p.od >= 1000)) return false;
      if (band === "gt1000" && p.od < 1000) return false;
      return true;
    });

    const pts = filtered.map((p) => {
      const x = metric === "dur" ? p.gt / 60 : p.gd;
      const y = metric === "dur" ? p.ot / 60 : p.od;
      const col = p.os === "south" || p.ds === "south" ? "#ef4444" : p.os === "highlands" || p.ds === "highlands" ? "#f59e0b" : "#38bdf8";
      return { x, y, color: col };
    });

    let sumApe = 0;
    const ratios = [];
    for (const pt of pts) {
      if (pt.x > 0) {
        sumApe += Math.abs(pt.y - pt.x) / pt.x * 100;
        ratios.push(pt.y / pt.x);
      }
    }
    ratios.sort((a, b) => a - b);
    const medRatio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 1;
    const mape = pts.length ? sumApe / pts.length : 0;

    sec3.querySelector("#c2ScStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Filtered Pairs</div><div class="stat-val">${pts.length.toLocaleString()}</div><div class="stat-sub">Out of 8,205 Google pairs</div></div>
      <div class="stat-card"><div class="stat-label">Subset MAPE</div><div class="stat-val">${mape.toFixed(2)}%</div><div class="stat-sub">Mean |OSRM − Google| / Google</div></div>
      <div class="stat-card"><div class="stat-label">Median OSRM / Google</div><div class="stat-val">${medRatio.toFixed(3)}</div><div class="stat-sub">${medRatio < 1 ? "OSRM faster than Google" : "OSRM slower than Google"}</div></div>
    `;

    drawScatterPlot(sec3.querySelector("#c2ScCanvas"), {
      title: metric === "dur" ? "OSRM vs Google Duration (min) — dashed y = x" : "OSRM vs Google Distance (km) — dashed y = x",
      xLabel: metric === "dur" ? "Google Duration (min)" : "Google Distance (km)",
      yLabel: metric === "dur" ? "OSRM Duration (min)" : "OSRM Distance (km)",
      points: pts,
    });
  }

  fetch("/api/data_sample")
    .then((r) => r.json())
    .then((data) => {
      samplePairs = data.pairs;
      const snapEl = sec2.querySelector("#c2MaxSnap");
      if (snapEl && data.max_snap_m) snapEl.textContent = `${data.max_snap_m} m`;
      sec3.querySelector("#c2ScBadge").appendChild(
        makeBadge({ kind: "recorded", text: "Saved 8,205-pair Google validation sample", detail: `${data.n_pairs.toLocaleString()} local pairs` })
      );
      renderScatter();
    });

  ["#c2ScMetric", "#c2ScRegion", "#c2ScBand"].forEach((sel) => {
    sec3.querySelector(sel).addEventListener("change", () => {
      renderScatter();
      markDone("ch2-google-scatter");
    });
  });
  window.addEventListener("themechange", renderScatter);

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch2-google-scatter",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Suppose OSRM consistently overestimates every travel duration by exactly +15% (OSRM = 1.15 × Google). What will Pearson r and MAPE be?",
        options: [
          "Pearson r ≈ 0.85 and MAPE = 15.0%",
          "Pearson r = 1.000 and MAPE = 15.0%",
          "Pearson r = 1.000 and MAPE = 0.0%",
        ],
        answer: 1,
        explanation: "Pearson r measures linear correlation (1.0 for any exact linear scaling y = 1.15x), which is why r = 0.995 in our data still hid a 9.64% MAPE bias.",
      },
      {
        prompt: "Why did our 90 × 100 Google sample yield 8,205 usable pairs instead of 9,000?",
        options: [
          "A retry consumed 625 quota, blocking the last 375 pairs, plus 45 diagonal pairs (i==i).",
          "Google Routes filters out all southern pairs exceeding 1,500 km from matrix responses.",
          "45 pairs had status ROUTE_EXISTS and 750 desert tracks returned NaN travel durations.",
        ],
        answer: 0,
        explanation: "A retry exhausted a 625-block (counting toward the 9,000 budget guard), blocking the last 375 block: 8,250 fetched − 45 self-pairs = 8,205 off-diagonal pairs.",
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
