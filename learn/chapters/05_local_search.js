/**
 * Chapter 5: Local Search and the Memetic Algorithm (GA + Asymmetric 2-opt & Or-opt)
 */

import { AlgeriaMapWidget } from "../widgets/algeria_map.js";
import { makeBadge, renderMathIn, termLink } from "../widgets/badges.js";
import { drawLineChart } from "../widgets/charts.js";
import {
  buildPrefixCosts,
  mutateInversionAt,
  orOptDelta,
  tourCost,
  twoOptDelta,
  twoOptDeltaBreakdown,
} from "../widgets/core/tsp_core.js";
import { mountQuiz } from "../widgets/quiz.js";

export const CHAPTER_5_META = {
  id: "ch5",
  title: "Ch 5 · Local search & memetic GA",
  sections: [
    { id: "ch5-landscape", title: "5.1 Neighbourhoods & local optima" },
    { id: "ch5-2opt", title: "5.2 Asymmetric 2-opt & delta parity" },
    { id: "ch5-prefix", title: "5.3 O(1) prefix sums (Δ = −5 example)" },
    { id: "ch5-oropt", title: "5.4 First vs Best, Or-opt & VND" },
    { id: "ch5-memetic", title: "5.5 Memetic loop & 1/n budget rule" },
    { id: "ch5-lab", title: "5.6 Live: Plain GA vs GA + 2-opt" },
  ],
};

export function renderChapter5(root, ctx) {
  const { instance, recorded, markDone, navTo } = ctx;
  const agencies = instance.agencies;
  const refCmp = recorded.reference_comparison;

  const chHead = document.createElement("div");
  chHead.id = "ch5";
  chHead.className = "chapter-header";
  chHead.innerHTML = `
    <span class="chapter-tag">Chapter 5</span>
    <h2>Local Search &amp; the Memetic Algorithm (GA + 2-opt)</h2>
    <p>How systematic O(1) asymmetric 2-opt slashes tour cost from 15,567 km to ~12,285 km at 200k evaluations—and why the 1/n budget rule keeps it fair.</p>
  `;
  root.appendChild(chHead);

  // =========================================================================
  // 5.1 Neighbourhoods & Local Optima
  // =========================================================================
  const sec1 = document.createElement("section");
  sec1.id = "ch5-landscape";
  sec1.className = "lesson-section";
  sec1.innerHTML = `
    <div class="section-head">
      <h3>5.1 Neighbourhoods, Local Optima vs Global Optima</h3>
      <span class="section-done-pill" data-done-pill="ch5-landscape">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Why did Plain GA hit 15,567 km at 200k evaluations while <code>GA + 2-opt</code> reached 12,327 km in nearly the same wall-clock time?
    </div>

    <p>
      A <strong>neighbourhood</strong> $N(\\pi)$ is simply all the tours reachable from your current tour $\\pi$ in <strong>one small edit</strong> (here, reversing one slice <code>[i..j]</code>; for 201 cities, $\\frac{201 \\times 200}{2} - 1 = \\mathbf{20,099}$ slices).
      A tour is a ${termLink("local_optimum", "local optimum")} when no single move in $N(\\pi)$ makes it shorter—sitting at the bottom of one valley, even if a deeper <strong>global optimum</strong> lies in another valley.
    </p>
    <p>
      <strong>How does 2-opt "untangle" crossings without looking at a map?</strong>
      Picture 4 cities forming a square: driving the crossed diagonals of an <code>X</code> (<code>A→D</code> + <code>C→B</code>) is always longer than driving the parallel sides (<code>A→B</code> + <code>C→D</code>).
      So 2-opt doesn't check geometry—it just asks <em>"is the reversed slice shorter ($\Delta &lt; 0$)?"</em> Whenever two roads cross, uncrossing them lowers cost automatically.
      Plain GA waits for random inversions to get lucky; <strong>2-opt</strong> sweeps systematically until every crossing is untangled, then OX1 crossover jumps into new valleys!
    </p>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch4-lab">← Prev: Ch 4.7 GA Lab</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-2opt">Next: 5.2 Asymmetric 2-opt →</button>
    </div>
  `;
  root.appendChild(sec1);

  mountQuiz({
    container: sec1.querySelector("[data-quiz-slot]"),
    sectionId: "ch5-landscape",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "For n = 201 agencies, how many distinct 2-opt moves (i, j) with 0 ≤ i < j ≤ n−1 and (i, j) ≠ (0, n−1) exist around a single tour?",
        options: [
          "20,099 candidate moves",
          "40,200 candidate moves",
          "20,200 candidate moves",
          "7.89 × 10^374 moves",
        ],
        answer: 0,
        explanation: "There are n(n−1)/2 pairs i < j, minus 1 for (0, n−1) which reverses the whole array (identical closed cycle in reverse, or handled separately).",
      },
    ],
  });

  // =========================================================================
  // 5.2 Asymmetric 2-opt Interactive Inspector
  // =========================================================================
  const sec2 = document.createElement("section");
  sec2.id = "ch5-2opt";
  sec2.className = "lesson-section";
  sec2.innerHTML = `
    <div class="section-head">
      <h3>5.2 Asymmetric 2-opt: Boundary Edges + Reversed Inner Edges</h3>
      <span class="section-done-pill" data-done-pill="ch5-2opt">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> When we reverse $\\pi[i..j]$ in an asymmetric TSP, why isn't the symmetric 2-edge formula enough?
    </div>

    <p>
      In a symmetric TSP, reversing $\\pi[i..j]$ changes only the two boundary edges.
      In an <strong>asymmetric TSP</strong>, every edge inside $\\pi[i..j]$ also flips direction ($u \\to v$ becomes $v \\to u$)!
      <br /><strong>Why skip $(i=0, j=n-1)$?</strong> On a closed loop <code>[A, B, C, D]</code>, reversing <code>[1..3]</code> gives <code>A→D→C→B→A</code>—the exact same reversed roads as <code>[0..3]</code>! Meanwhile, <code>(0, n−1)</code> makes <code>prev = j</code> and <code>next = i</code> collide in the boundary formula, so skipping it loses nothing and prevents self-loop bugs.
    </p>

    <div class="step-label">Play With It: Test Any $(i, j)$ Reversal on Blida-8 (Formula Delta vs Full Recomputation)</div>
    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Start $i$ <input id="c5TwoI" type="number" min="0" max="6" value="1" style="width:60px" /></label>
          <label>End $j$ <input id="c5TwoJ" type="number" min="1" max="7" value="4" style="width:60px" /></label>
          <button type="button" class="btn btn-primary" id="c5TwoEvalBtn">Check Δ(i, j)</button>
        </div>
      </div>

      <div class="split-2">
        <div id="c5TwoMap" class="map-stage compact"></div>
        <div>
          <div class="stat-grid">
            <div class="stat-card"><div class="stat-label">Boundary Δ</div><div class="stat-val" id="c5TwoBound">—</div><div class="stat-sub">2 removed, 2 added</div></div>
            <div class="stat-card"><div class="stat-label">Inner Asymmetry Δ</div><div class="stat-val" id="c5TwoInner">—</div><div class="stat-sub">Reversed segment edges</div></div>
            <div class="stat-card"><div class="stat-label">O(1) Formula Δ</div><div class="stat-val" id="c5TwoFormula">—</div><div class="stat-sub">twoOptDelta()</div></div>
            <div class="stat-card"><div class="stat-label">Full Recomputation Δ</div><div class="stat-val" id="c5TwoExact">—</div><div class="stat-sub">tourCost(after) − tourCost(before)</div></div>
          </div>
          <div id="c5TwoExplain" style="font-size:13px;color:var(--text-secondary);margin-top:8px"></div>
        </div>
      </div>
      <div class="badge-row" id="c5TwoBadge"></div>
    </div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-landscape">← Prev: 5.1 Neighbourhoods</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-prefix">Next: 5.3 O(1) Prefix Sums →</button>
    </div>
  `;
  root.appendChild(sec2);

  const twoMap = new AlgeriaMapWidget(sec2.querySelector("#c5TwoMap"), { initialMode: "vector" });
  let blidaSub5 = null;
  const blidaBase = [0, 2, 5, 1, 6, 3, 7, 4];

  function updateTwoOptDemo() {
    if (!blidaSub5) return;
    let i = Math.max(0, Math.min(6, Number(sec2.querySelector("#c5TwoI").value) || 0));
    let j = Math.max(i + 1, Math.min(7, Number(sec2.querySelector("#c5TwoJ").value) || 1));
    if (i === 0 && j === 7) j = 6;
    sec2.querySelector("#c5TwoI").value = String(i);
    sec2.querySelector("#c5TwoJ").value = String(j);

    const { fwd, bwd } = buildPrefixCosts(blidaBase, blidaSub5.dist);
    const bd = twoOptDeltaBreakdown(blidaBase, blidaSub5.dist, fwd, bwd, i, j);
    const reversed = mutateInversionAt(blidaBase, i, j);
    const exactDelta = tourCost(reversed, blidaSub5.dist) - tourCost(blidaBase, blidaSub5.dist);

    sec2.querySelector("#c5TwoBound").textContent = `${bd.boundaryDelta >= 0 ? "+" : ""}${bd.boundaryDelta.toFixed(4)} km`;
    sec2.querySelector("#c5TwoInner").textContent = `${bd.innerDelta >= 0 ? "+" : ""}${bd.innerDelta.toFixed(4)} km`;
    sec2.querySelector("#c5TwoFormula").textContent = `${bd.totalDelta >= 0 ? "+" : ""}${bd.totalDelta.toFixed(4)} km`;
    sec2.querySelector("#c5TwoExact").textContent = `${exactDelta >= 0 ? "+" : ""}${exactDelta.toFixed(4)} km`;
    sec2.querySelector("#c5TwoExplain").innerHTML = `
      Reversing segment positions <code>[${i}..${j}]</code> swaps boundary links
      <code>(${blidaSub5.ids[bd.uPrev]}→${blidaSub5.ids[bd.uI]}, ${blidaSub5.ids[bd.uJ]}→${blidaSub5.ids[bd.uNext]})</code>
      for <code>(${blidaSub5.ids[bd.uPrev]}→${blidaSub5.ids[bd.uJ]}, ${blidaSub5.ids[bd.uI]}→${blidaSub5.ids[bd.uNext]})</code>
      and flips inner edges backward. Formula error: <code>${Math.abs(bd.totalDelta - exactDelta).toExponential(2)}</code>.
    `;
    twoMap.setTour(reversed.map((idx) => blidaSub5.ids[idx]), {
      closed: true,
      highlightEdge: [blidaSub5.ids[bd.uPrev], blidaSub5.ids[bd.uJ]],
    });
    const b = sec2.querySelector("#c5TwoBadge");
    b.innerHTML = "";
    b.appendChild(makeBadge({ kind: "live", text: "JS port twoOptDelta == exact tourCost", detail: `Blida-8, i=${i}, j=${j}` }));
  }

  fetch("/api/instance?subset=wilaya:9")
    .then((r) => r.json())
    .then((sub) => {
      blidaSub5 = sub;
      twoMap.setAgencies(sub.agencies, { fit: true });
      updateTwoOptDemo();
    });

  sec2.querySelector("#c5TwoEvalBtn").addEventListener("click", () => { updateTwoOptDemo(); markDone("ch5-2opt"); });

  mountQuiz({
    container: sec2.querySelector("[data-quiz-slot]"),
    sectionId: "ch5-2opt",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why does two_opt_first_improvement exclude the pair (i = 0, j = n − 1) in a 201-city tour?",
        options: [
          "Reversing [0..n−1] produces an invalid permutation missing city 0.",
          "Boundary indices prev=n−1 and next=0 overlap inside [0..n−1], miscounting edges.",
          "Reversing [0..n−1] flips the whole cycle without changing adjacencies.",
        ],
        answer: 2,
        explanation: "Reversing [0..n−1] keeps every city's neighbors intact while inverting the whole tour's direction; checking prev=n−1 and next=0 would also miscount boundary edges.",
      },
    ],
  });

  // =========================================================================
  // 5.3 O(1) Prefix Sums Worked 8-City Example (Δ = -5, not -9)
  // =========================================================================
  const sec3 = document.createElement("section");
  sec3.id = "ch5-prefix";
  sec3.className = "lesson-section";
  sec3.innerHTML = `
    <div class="section-head">
      <h3>5.3 O(1) Delta With Prefix Sums: Worked 8-City Example ($\\Delta = -5$, not $-9$)</h3>
      <span class="section-done-pill" data-done-pill="ch5-prefix">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How can we compute the exact reversed-segment cost of <em>any</em> $[i..j]$ in $O(1)$ without summing $j - i$ inner edges every time?
    </div>

    <p>
      Instead of recounting every mile marker between mile 40 and mile 120, you subtract odometer readings (<code>120 − 40 = 80</code>).
      We precompute two arrays once per tour:
      <code>fwd[k]</code> (<strong>forward</strong> cumulative cost from $\\pi_0$ up to $\\pi_k$) and <code>bwd[k]</code> (<strong>backward</strong> cumulative cost from $\\pi_k$ back to $\\pi_0$).
      Then the inner asymmetry change for any $(i, j)$ is just two subtractions: <code>(bwd[j] - bwd[i]) - (fwd[j] - fwd[i])</code>!
    </p>

    <div class="formula-box">
      <div data-tex="\\Delta(i,j) = \\bigl(M[\\pi_{\\text{prev}}, \\pi_j] + M[\\pi_i, \\pi_{\\text{nxt}}] - M[\\pi_{\\text{prev}}, \\pi_i] - M[\\pi_j, \\pi_{\\text{nxt}}]\\bigr) + \\bigl(\\text{bwd}[j] - \\text{bwd}[i]\\bigr) - \\bigl(\\text{fwd}[j] - \\text{fwd}[i]\\bigr)" data-display="true"></div>
    </div>

    <div class="step-label">Worked 8-City Asymmetric Example (Verified Live in JS)</div>
    <div class="widget-box" id="c5WorkedBox"></div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-2opt">← Prev: 5.2 Asymmetric 2-opt</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-oropt">Next: 5.4 Or-opt &amp; VND →</button>
    </div>
  `;
  root.appendChild(sec3);

  // Build exact Report 3 matrix so M[1,2]=10, M[4,5]=12, M[1,4]=6, M[2,5]=7, M[2,3]=8, M[3,4]=9, M[3,2]=11, M[4,3]=10
  const r3Mat = Array.from({ length: 8 }, () => new Array(8).fill(5));
  for (let x = 0; x < 8; x++) r3Mat[x][x] = 0;
  r3Mat[1][2] = 10; r3Mat[4][5] = 12;
  r3Mat[1][4] = 6;  r3Mat[2][5] = 7;
  r3Mat[2][3] = 8;  r3Mat[3][4] = 9;
  r3Mat[3][2] = 11; r3Mat[4][3] = 10;
  const r3Perm = [0, 1, 2, 3, 4, 5, 6, 7];
  const r3Pfx = buildPrefixCosts(r3Perm, r3Mat);
  const r3Bd = twoOptDeltaBreakdown(r3Perm, r3Mat, r3Pfx.fwd, r3Pfx.bwd, 2, 4);

  sec3.querySelector("#c5WorkedBox").innerHTML = `
    <p style="margin:0 0 8px;font-size:13.5px">
      Reversing <code>[2..4]</code> (<code>2→3→4</code> becomes <code>4→3→2</code>):
      Boundary = <code>(6 + 7) − (10 + 12) = −9</code>.
      Inner = <code>(bwd[4]−bwd[2]) − (fwd[4]−fwd[2]) = 21 − 17 = +4</code>.
      Total = <strong>${r3Bd.totalDelta}</strong> (symmetric formula would wrongly claim −9!).
    </p>
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>k</th>${r3Perm.map((k) => `<th class="num">${k}</th>`).join("")}</tr></thead>
        <tbody>
          <tr><td><code>fwd[k]</code></td>${r3Pfx.fwd.map((v) => `<td class="num">${v}</td>`).join("")}</tr>
          <tr><td><code>bwd[k]</code></td>${r3Pfx.bwd.map((v) => `<td class="num">${v}</td>`).join("")}</tr>
        </tbody>
      </table>
    </div>
    <div class="badge-row">${makeBadge({ kind: "live", text: "JS port buildPrefixCosts + twoOptDelta", detail: `Worked example Δ = ${r3Bd.totalDelta}` }).outerHTML}</div>
  `;

  mountQuiz({
    container: sec3.querySelector("[data-quiz-slot]"),
    sectionId: "ch5-prefix",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "In the worked example above, inner edges [2→3→4] have forward costs 8 + 9 = 17 and reverse costs 11 + 10 = 21, while boundary edges give −9. What happens if we ALSO have fwd[2] = 15 and bwd[2] = 20?",
        options: [
          "Inner delta remains +4 because prefixes before index 2 cancel out, giving Δ = −5.",
          "Inner delta shifts by bwd[2] − fwd[2] = +5, changing the total delta from −5 to 0.",
          "Both fwd and bwd must be rebuilt in O(n) before testing each candidate move (i, j).",
        ],
        answer: 0,
        explanation: "Prefix differences fwd[j]−fwd[i] and bwd[j]−bwd[i] isolate only the segment [i..j], independent of the prefix before i! They only refresh when an improving move is accepted.",
      },
      {
        prompt: "When two_opt_first_improvement ACCEPTS a move (i, j), why must build_prefix_costs(out, matrix) be re-run before testing more moves?",
        options: [
          "Reversing [i..j] alters cumulative prefix sums from index i onward.",
          "Numba releases the fwd and bwd buffers after each two_opt_delta call.",
          "tour_cost requires strictly monotonic fwd arrays to avoid float drift.",
        ],
        answer: 0,
        explanation: "Rebuilding fwd and bwd takes O(n) only on accepted moves, keeping every rejected move check strictly O(1).",
      },
    ],
  });

  // =========================================================================
  // 5.4 First vs Best Improvement, Or-opt & VND
  // =========================================================================
  const sec4 = document.createElement("section");
  sec4.id = "ch5-oropt";
  sec4.className = "lesson-section";
  sec4.innerHTML = `
    <div class="section-head">
      <h3>5.4 First vs Best Improvement, Or-opt ($L=1..3$) &amp; VND</h3>
      <span class="section-done-pill" data-done-pill="ch5-oropt">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Or-opt preserves segment direction (ideal for ATSP!)—so why did <code>GA + 2-opt + Or-opt</code> score <em>worse</em> than <code>GA + 2-opt</code> at 200k and 2M evaluations?
    </div>

    <p>
      <strong>First-improvement (circular) vs. Best-improvement:</strong> Instead of scanning all 20,099 moves to pick the single best, our 2-opt accepts the <strong>very first</strong> move with $\\Delta &lt; 0$, resets its "clean checks" counter to <code>0</code>, and keeps walking forward around the clock—stopping only when <strong>20,099 consecutive checks</strong> find zero improvements.
    </p>
    <p>
      <strong>Or-opt ($L \\in \\{1, 2, 3\\}$) &amp; VND:</strong> Here $L$ is the <strong>block length</strong>—how many consecutive cities Or-opt grabs (1, 2, or 3 cities) and slides after another city <em>without</em> reversing them (3 edges removed, 3 added, naturally $O(1)$ without prefix sums).
      ${termLink("vnd", "VND (Variable Neighbourhood Descent)")} isn't a separate algorithm—it just alternates <code>2-opt → Or-opt → 2-opt</code> until neither improves (we also use it in Chapter 8's benchmark solver).
    </p>
    <p>
      <strong>Why Or-opt burns ~600 evals/child:</strong> Like 2-opt, Or-opt applies the first improving move it sees, but to verify a child has <em>no</em> improvements left it must sweep every <code>(block_start, L, drop_spot)</code>:
      <code>L=1</code> has <code>201 × 199</code> checks, <code>L=2</code> has <code>200 × 198</code>, and <code>L=3</code> has <code>199 × 197</code> = <strong>~118,800 checks</strong> ($\\div 201 \\approx \\mathbf{591\\text{ evals}}$ minimum per child, vs ~100 for 2-opt). That leaves only <strong>~18 GA generations</strong> in 2M evals vs <strong>~75</strong> for 2-opt alone!
      Meanwhile, <strong>polishing</strong> just means running 2-opt on a newborn OX1 child—and polishing only the top 20 of 98 children (<code>ls_topk20</code>) leaves 78 messy unpolished tours in the pool, dragging down future crossovers.
    </p>

    <div class="formula-box">
      <div data-tex="\\Delta_{\\text{Or}} = \\bigl(M[u_{\\text{prev}}, u_{\\text{next}}] + M[u_p, \\text{first}] + M[\\text{last}, u_{p+1}]\\bigr) - \\bigl(M[u_{\\text{prev}}, \\text{first}] + M[\\text{last}, u_{\\text{next}}] + M[u_p, u_{p+1}]\\bigr)" data-display="true"></div>
    </div>

    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Method (seed 0, distance)</th><th class="num">200k km</th><th class="num">2M km</th><th class="num">Why?</th></tr></thead>
        <tbody>
          <tr><td><code>GA + 2-opt (pop100)</code></td><td class="num">12,326.82</td><td class="num">12,239.37</td><td>~100 evals/child for 2-opt</td></tr>
          <tr><td><code>GA + 2-opt + Or-opt (L=1..3)</code></td><td class="num">12,358.26</td><td class="num">12,277.23</td><td>~600 evals/child starves GA generations</td></tr>
          <tr><td><code>GA + 2-opt (ls_topk20)</code></td><td class="num">12,323.09 (3-seed)</td><td class="num">12,309.35 (3-seed)</td><td>78 unpolished tours pollute gene pool</td></tr>
        </tbody>
      </table>
    </div>
    <div class="badge-row" id="c5OrBadge"></div>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-prefix">← Prev: 5.3 Prefix Sums</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-memetic">Next: 5.5 Memetic Loop →</button>
    </div>
  `;
  root.appendChild(sec4);
  sec4.querySelector("#c5OrBadge").appendChild(
    makeBadge({ kind: "recorded", text: "Saved reference & tuning benchmark", detail: `orOptDelta JS port parity: ${orOptDelta(r3Perm, r3Mat, 1, 2, 5)}` })
  );

  mountQuiz({
    container: sec4.querySelector("[data-quiz-slot]"),
    sectionId: "ch5-oropt",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "Why does or_opt_delta NOT need fwd/bwd prefix sums to run in O(1), unlike asymmetric two_opt_delta?",
        options: [
          "Or-opt relocates blocks without reversing them, preserving all internal edge directions.",
          "Or-opt only relocates single cities (L = 1), so moved blocks contain no inner edges.",
          "Or-opt runs after 2-opt has already eliminated directional asymmetry from the tour.",
        ],
        answer: 0,
        explanation: "Since the moved block π[i..i+L−1] is never reversed, all L−1 internal edges remain identical and only 3 boundary edges change.",
      },
      {
        prompt: "Why did polishing only the top 20 of 98 children (ls_topk20) stall at 12,309 km at 2M evals while polishing 100% of children reached 12,241 km?",
        options: [
          "78 unpolished tours stay in the pool and pollute k=3 tournaments and OX1.",
          "ls_topk20 exceeded the 2M evaluation budget in generation 1 and halted early.",
          "Sorting offspring_costs before 2-opt breaks permutation determinism across seeds.",
        ],
        answer: 0,
        explanation: "Unpolished offspring retain raw OX1 edge breaks inside the gene pool, dragging down future crossover quality.",
      },
    ],
  });

  // =========================================================================
  // 5.5 Memetic Loop & 1/n Budget Rule
  // =========================================================================
  const sec5 = document.createElement("section");
  sec5.id = "ch5-memetic";
  sec5.className = "lesson-section";
  sec5.innerHTML = `
    <div class="section-head">
      <h3>5.5 Memetic Algorithm &amp; The $1/n$ Budget Rule</h3>
      <span class="section-done-pill" data-done-pill="ch5-memetic">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> How can we charge 2-opt move checks against the same evaluation budget as Plain GA without cheating?
    </div>

    <p>
      A full tour evaluation loops over all $n = 201$ edges and costs <code>1.0</code> evaluation.
      An $O(1)$ 2-opt or Or-opt move check does constant work regardless of tour length—reading only 4–6 edges (and 4 prefix sums for 2-opt), roughly <code>1/201</code>th of a full tour scan—so our memetic GA charges <strong><code>1 / n</code></strong> (<code>1 / 201</code>) evals per move check (equivalently, 201 checks = 1 full eval).
      When the remaining budget hits 0, local search halts mid-pass so the budget cap is never exceeded.
    </p>

    <div data-quiz-slot></div>
    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-oropt">← Prev: 5.4 Or-opt &amp; VND</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch5-lab">Next: 5.6 Side-by-Side Live Lab →</button>
    </div>
  `;
  root.appendChild(sec5);

  mountQuiz({
    container: sec5.querySelector("[data-quiz-slot]"),
    sectionId: "ch5-memetic",
    onComplete: (sid) => markDone(sid),
    questions: [
      {
        prompt: "A single 2-opt sweep on n = 201 checks 20,099 candidate pairs to confirm a local optimum. Under the 1/n budget rule, how many evaluations does ONE clean verification pass cost?",
        options: [
          "1.0 full evaluation",
          "~100.0 evaluations",
          "20,099.0 evaluations",
          "0.0 evaluations when no move improves",
        ],
        answer: 1,
        explanation: "Every move check—whether accepted or rejected—costs 1/201 evaluations, so a full 20,099-check confirmation pass costs 20,099 / 201 ≈ 100 evaluations.",
      },
      {
        prompt: "In GA + 2-opt, why does skip_clones=True save ~100× more budget per skipped clone than in Plain GA?",
        options: [
          "Skipped clones inherit their parent's local-optimum flag, skipping both tour eval and ~100-eval 2-opt.",
          "GA+2-opt uses pc = 0.0 and pm = 0.0, turning 100% of offspring into exact clones.",
          "Skipped clones in GA+2-opt refund 1.0 evaluation credit back to the budget.",
        ],
        answer: 0,
        explanation: "Re-running 2-opt on an already locally-optimal clone would burn ~100 evaluations (20,099 checks / 201) just to verify no move improves it.",
      },
    ],
  });

  // =========================================================================
  // 5.6 Live Side-by-Side: Plain GA vs GA + 2-opt
  // =========================================================================
  const sec6 = document.createElement("section");
  sec6.id = "ch5-lab";
  sec6.className = "lesson-section";
  sec6.innerHTML = `
    <div class="section-head">
      <h3>5.6 Run It For Real: Plain GA vs GA + 2-opt Side-by-Side</h3>
      <span class="section-done-pill" data-done-pill="ch5-lab">In progress</span>
    </div>

    <div class="question-box">
      <strong>Question:</strong> Given the exact same 200,000-evaluation budget and seed, how far ahead is tuned <code>GA + 2-opt (pop=30)</code> vs tuned <code>Plain GA (pop=100)</code>?
    </div>

    <div class="widget-box">
      <div class="widget-toolbar">
        <div class="widget-controls">
          <label>Budget
            <select id="c5LabBudget">
              <option value="200000" selected>200,000 evals (~1.5 s total)</option>
              <option value="500000">500,000 evals (~3.5 s total)</option>
            </select>
          </label>
          <label>Seed <input id="c5LabSeed" type="number" value="0" min="0" max="99" style="width:60px" /></label>
          <label>GA + 2-opt Pop
            <select id="c5LabMemPop">
              <option value="30" selected>pop = 30 (tuned winner)</option>
              <option value="100">pop = 100 (baseline)</option>
            </select>
          </label>
        </div>
        <button type="button" class="btn btn-primary" id="c5LabRunBtn">Run Both Side-by-Side (LIVE)</button>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Plain GA (pop=100)</div>
          <div class="stat-val" id="c5GaBest">—</div>
          <div class="stat-sub" id="c5GaMeta">Waiting to run</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">GA + 2-opt (Memetic)</div>
          <div class="stat-val" id="c5MemBest">—</div>
          <div class="stat-sub" id="c5MemMeta">Waiting to run</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Memetic Improvement</div>
          <div class="stat-val" id="c5DiffVal">—</div>
          <div class="stat-sub">Same eval budget &amp; seed</div>
        </div>
      </div>

      <div class="split-2">
        <canvas id="c5LabCanvas" class="chart-canvas"></canvas>
        <div id="c5LabMap" class="map-stage compact"></div>
      </div>
      <div class="badge-row" id="c5LabBadges"></div>
    </div>

    <div class="section-nav">
      <button type="button" class="btn" data-nav-target="ch5-memetic">← Prev: 5.5 Memetic Loop</button>
      <button type="button" class="btn btn-primary" data-nav-target="ch6-protocol">Next: Ch 6.1 Parameter Tuning →</button>
    </div>
  `;
  root.appendChild(sec6);

  const c5Map = new AlgeriaMapWidget(sec6.querySelector("#c5LabMap"), { initialMode: "vector" });
  c5Map.setAgencies(agencies);

  const refBestKm = refCmp?.ils_dist?.cost || 12237.53;
  sec6.querySelector("#c5LabRunBtn").addEventListener("click", async () => {
    const btn = sec6.querySelector("#c5LabRunBtn");
    btn.disabled = true;
    btn.textContent = "Running Plain GA & GA+2-opt…";
    try {
      const budget = Number(sec6.querySelector("#c5LabBudget").value);
      const seed = Number(sec6.querySelector("#c5LabSeed").value) || 0;
      const memPop = Number(sec6.querySelector("#c5LabMemPop").value) || 30;

      const [gaRes, memRes] = await Promise.all([
        fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            algorithm: "ga", subset: "all", objective: "dist", seed, budget,
            params: { pop_size: 100, tournament_k: 3, pc: 0.9, pm: 0.3, mutation: "inversion", elitism: 2, skip_clones: true },
          }),
        }).then((r) => r.json()),
        fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            algorithm: "ga_2opt", subset: "all", objective: "dist", seed, budget,
            params: { pop_size: memPop, tournament_k: 3, pc: 0.9, pm: 0.3, mutation: "inversion", elitism: 2, ls_prob: 1.0, skip_clones: true },
          }),
        }).then((r) => r.json()),
      ]);

      sec6.querySelector("#c5GaBest").textContent = `${gaRes.best_cost.toFixed(2)} km`;
      sec6.querySelector("#c5GaMeta").textContent = `${gaRes.n_evals.toLocaleString()} evals · ${gaRes.runtime_s} s`;
      sec6.querySelector("#c5MemBest").textContent = `${memRes.best_cost.toFixed(2)} km`;
      sec6.querySelector("#c5MemMeta").textContent = `${memRes.n_evals.toLocaleString()} evals · ${memRes.runtime_s} s`;
      const saved = gaRes.best_cost - memRes.best_cost;
      sec6.querySelector("#c5DiffVal").textContent = `−${saved.toFixed(1)} km`;

      c5Map.setTour(memRes.best_perm, { closed: true });
      drawLineChart(sec6.querySelector("#c5LabCanvas"), {
        title: `Live Convergence: Plain GA vs GA + 2-opt (${(budget / 1000).toFixed(0)}k evals, seed ${seed})`,
        xLabel: "Evaluations",
        yLabel: "Best Tour (km)",
        yMin: 11800,
        yMax: 30000,
        hLines: [{ y: refBestKm, label: `Best-known (${refBestKm.toFixed(1)} km)`, color: "#fbbf24" }],
        series: [
          { name: `Plain GA (${gaRes.best_cost.toFixed(0)} km)`, color: "#38bdf8", points: gaRes.history },
          { name: `GA + 2-opt (${memRes.best_cost.toFixed(0)} km)`, color: "#4ade80", points: memRes.history },
        ],
      });

      const bRow = sec6.querySelector("#c5LabBadges");
      bRow.innerHTML = "";
      bRow.appendChild(makeBadge({ kind: "live", text: `${gaRes.method} & ${memRes.method}`, detail: `seed ${seed}, ${budget.toLocaleString()} evals` }));
      markDone("ch5-lab");
    } finally {
      btn.disabled = false;
      btn.textContent = "Run Both Side-by-Side (LIVE)";
    }
  });

  for (const s of [sec1, sec2, sec3, sec4, sec5, sec6]) {
    s.querySelectorAll("[data-nav-target]").forEach((btn) => {
      btn.addEventListener("click", () => navTo(btn.getAttribute("data-nav-target")));
    });
    renderMathIn(s);
  }
}
