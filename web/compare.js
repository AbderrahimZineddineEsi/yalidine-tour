/**
 * Compare overlay: two runs side by side (route A, route B, difference map),
 * a metric table with gaps to LB / REF, a convergence overlay and an MP4 export.
 */
import { ALGERIA_BORDER } from "./map.js";
import { displayCost, esc, fmtHours, fmtNum, getJson } from "./util.js";

const COL_A = "#ef4444";
const COL_B = "#22c55e";
const COL_SHARED = "#64748b";

function edgeKey(u, v) {
  return u < v ? `${u}-${v}` : `${v}-${u}`;
}

function undirectedEdges(perm) {
  const set = new Set();
  const n = perm.length;
  for (let i = 0; i < n; i++) set.add(edgeKey(perm[i], perm[(i + 1) % n]));
  return set;
}

function directedEdges(perm) {
  const set = new Set();
  const n = perm.length;
  for (let i = 0; i < n; i++) set.add(`${perm[i]}>${perm[(i + 1) % n]}`);
  return set;
}

export class ComparePanel {
  constructor({ overlay, body, selA, selB, btnSwap, btnVideo, btnClose, getCatalog, getTheme }) {
    this.overlay = overlay;
    this.body = body;
    this.selA = selA;
    this.selB = selB;
    this.btnVideo = btnVideo;
    this.getCatalog = getCatalog;
    this.sims = { a: null, b: null };
    this.files = { a: null, b: null };
    this.cache = new Map();
    this.token = 0;

    btnClose.addEventListener("click", () => this.close());
    btnSwap.addEventListener("click", () => this.swap());
    selA.addEventListener("change", () => this.pick("a", selA.value));
    selB.addEventListener("change", () => this.pick("b", selB.value));
    btnVideo.addEventListener("click", () => this.exportVideo());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !this.overlay.hidden) this.close();
    });
    window.addEventListener("resize", () => {
      if (!this.overlay.hidden) this._draw();
    });
  }

  _fillSelect(sel, current) {
    const cat = this.getCatalog();
    const groups = new Map();
    for (const r of cat?.runs || []) {
      if (!groups.has(r.group)) groups.set(r.group, []);
      groups.get(r.group).push(r);
    }
    let html = "";
    for (const [g, rows] of groups) {
      html += `<optgroup label="${esc(g)}">${rows
        .map((r) => `<option value="${esc(r.filename)}" ${r.filename === current ? "selected" : ""}>${esc(r.label)} (${esc(displayCost(r))})</option>`)
        .join("")}</optgroup>`;
    }
    sel.innerHTML = html;
  }

  async open(a, b) {
    this.overlay.hidden = false;
    document.body.classList.add("no-scroll");
    const cat = this.getCatalog();
    const first = cat?.runs?.[0]?.filename;
    this.files.a = a || this.files.a || first;
    this.files.b = b || this.files.b || (cat?.runs.find((r) => r.filename === "reference_dist.json") ? "reference_dist.json" : first);
    this._fillSelect(this.selA, this.files.a);
    this._fillSelect(this.selB, this.files.b);
    await this._loadBoth();
  }

  close() {
    this.overlay.hidden = true;
    document.body.classList.remove("no-scroll");
  }

  swap() {
    [this.files.a, this.files.b] = [this.files.b, this.files.a];
    this._fillSelect(this.selA, this.files.a);
    this._fillSelect(this.selB, this.files.b);
    this._loadBoth();
  }

  pick(which, file) {
    this.files[which] = file;
    this._loadBoth();
  }

  async _sim(file) {
    if (!this.cache.has(file)) this.cache.set(file, await getJson(`/api/simulation?run=${encodeURIComponent(file)}`));
    return this.cache.get(file);
  }

  async _loadBoth() {
    const token = ++this.token;
    this.body.innerHTML = `<div class="notice">Loading both tours...</div>`;
    try {
      const [a, b] = await Promise.all([this._sim(this.files.a), this._sim(this.files.b)]);
      if (token !== this.token) return;
      this.sims = { a, b };
      this._render();
    } catch (err) {
      this.body.innerHTML = `<div class="notice warn">${esc(err.message || err)}</div>`;
    }
  }

  _entry(file) {
    return this.getCatalog()?.runs.find((r) => r.filename === file) || null;
  }

  _label(which) {
    const e = this._entry(this.files[which]);
    return e ? e.label : this.files[which];
  }

  // ---------------------------------------------------------------- render
  _render() {
    const { a, b } = this.sims;
    const ea = this._entry(this.files.a);
    const eb = this._entry(this.files.b);
    const undA = undirectedEdges(a.perm);
    const undB = undirectedEdges(b.perm);
    const dirA = directedEdges(a.perm);
    const dirB = directedEdges(b.perm);
    let sharedUnd = 0;
    for (const k of undA) if (undB.has(k)) sharedUnd++;
    let sharedDir = 0;
    for (const k of dirA) if (dirB.has(k)) sharedDir++;
    this.diff = { undA, undB, sharedUnd, sharedDir };
    const n = a.perm.length;

    const rows = [
      ["Total distance", a.totals.total_dist_km, b.totals.total_dist_km, (v) => `${fmtNum(v, 1)} km`, true],
      ["ETA duration (calibrated)", a.totals.total_eta_dur_s, b.totals.total_eta_dur_s, (v) => fmtHours(v), true],
      ["OSRM duration", a.totals.total_osrm_dur_s, b.totals.total_osrm_dur_s, (v) => fmtHours(v), true],
      ["Average speed (ETA)", a.totals.avg_speed_eta_kmh, b.totals.avg_speed_eta_kmh, (v) => `${fmtNum(v, 1)} km/h`, false],
      ["Longest leg", a.totals.longest_leg.dist_km, b.totals.longest_leg.dist_km, (v) => `${fmtNum(v, 1)} km`, true],
      ["Gap to REF (distance)", this._gapDist(a, "ref"), this._gapDist(b, "ref"), (v) => (v == null ? "-" : `${v >= 0.005 ? "+" : ""}${Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2)}%`), true],
      ["Gap to LB (distance)", this._gapDist(a, "lb"), this._gapDist(b, "lb"), (v) => (v == null ? "-" : `${v >= 0.005 ? "+" : ""}${Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2)}%`), true],
      ["Evaluations / time limit", this._effort(ea, a), this._effort(eb, b), (v) => v || "-", null],
      ["Solver runtime", a.meta.runtime_s, b.meta.runtime_s, (v) => (typeof v === "number" ? `${v.toFixed(2)} s` : "-"), true],
      ["Seed", a.meta.seed, b.meta.seed, (v) => (v ?? "-"), null],
    ];
    const tr = rows
      .map(([name, va, vb, f, lowerBetter]) => {
        let ca = "";
        let cb = "";
        let delta = "";
        if (lowerBetter !== null && typeof va === "number" && typeof vb === "number" && Math.abs(va - vb) > 1e-9) {
          const betterA = lowerBetter ? va < vb : va > vb;
          ca = betterA ? "win" : "";
          cb = betterA ? "" : "win";
          const d = vb - va;
          delta = name.startsWith("Gap") ? `${d >= 0 ? "+" : ""}${d.toFixed(2)} pts` : name.includes("duration")
            ? `${d >= 0 ? "+" : "-"}${fmtHours(Math.abs(d))}` : `${d >= 0 ? "+" : ""}${fmtNum(d, 1)}`;
        }
        return `<tr><th>${esc(name)}</th><td class="mono ${ca}">${esc(f(va))}</td><td class="mono ${cb}">${esc(f(vb))}</td><td class="mono muted">${esc(delta)}</td></tr>`;
      })
      .join("");

    const pctShared = ((sharedUnd / n) * 100).toFixed(1);
    this.body.innerHTML = `
      <div class="cmp-grid">
        <figure class="cmp-map"><figcaption class="a">A &middot; ${esc(this._label("a"))}</figcaption><canvas id="cmpMapA"></canvas></figure>
        <figure class="cmp-map"><figcaption class="d">Difference <span class="muted">(<i style="color:${COL_A}">only A</i> / <i style="color:${COL_B}">only B</i> / <i style="color:${COL_SHARED}">shared</i>)</span></figcaption><canvas id="cmpMapD"></canvas></figure>
        <figure class="cmp-map"><figcaption class="b">B &middot; ${esc(this._label("b"))}</figcaption><canvas id="cmpMapB"></canvas></figure>
      </div>
      <div class="cmp-lower">
        <table class="cmp-table">
          <thead><tr><th></th><th class="a">A</th><th class="b">B</th><th>B - A</th></tr></thead>
          <tbody>${tr}
            <tr><th>Shared road links</th><td colspan="3" class="mono">${sharedUnd} / ${n} (${pctShared}%) ignoring direction · ${sharedDir} / ${n} with the same driving direction</td></tr>
          </tbody>
        </table>
        <div class="cmp-chart-col">
          <div class="cmp-chart-title">Convergence</div>
          <canvas id="cmpChart"></canvas>
          <div id="cmpChartNote" class="muted small"></div>
        </div>
      </div>`;
    this._draw();
  }

  _gapDist(sim, kind) {
    const ref = this.getCatalog()?.reference?.dist;
    if (!ref || !ref[kind]) return null;
    return (sim.totals.total_dist_km / ref[kind] - 1) * 100;
  }

  _effort(entry, sim) {
    const m = sim.meta;
    if (m.time_limit_s) return `${m.time_limit_s} s`;
    const b = m.budget || m.n_evals;
    if (!b) return "";
    return `${b >= 1e6 ? +(b / 1e6).toFixed(2) + "M" : Math.round(b / 1e3) + "k"} evals`;
  }

  _draw() {
    if (!this.sims.a || !this.sims.b) return;
    const q = (id) => this.body.querySelector(id);
    const { undA, undB } = this.diff;
    this._drawMap(q("#cmpMapA"), this.sims.a, [{ edges: undA, color: COL_A }]);
    this._drawMap(q("#cmpMapB"), this.sims.b, [{ edges: undB, color: COL_B }]);
    // difference: shared (grey) first, then exclusive edges on top
    const only = (x, y) => new Set([...x].filter((k) => !y.has(k)));
    const shared = new Set([...undA].filter((k) => undB.has(k)));
    this._drawMap(q("#cmpMapD"), this.sims.a, [
      { edges: shared, color: COL_SHARED, width: 1.3 },
      { edges: only(undA, undB), color: COL_A, width: 2.2 },
      { edges: only(undB, undA), color: COL_B, width: 2.2 },
    ]);
    this._drawChart(q("#cmpChart"), q("#cmpChartNote"));
  }

  _setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 260;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  _drawMap(canvas, sim, layers) {
    const { ctx, w, h } = this._setupCanvas(canvas);
    const latMin = 18.6;
    const latMax = 37.6;
    const lonMin = -9.2;
    const lonMax = 12.2;
    const cos0 = Math.cos((28 * Math.PI) / 180);
    const spanX = (lonMax - lonMin) * cos0;
    const spanY = latMax - latMin;
    const pad = 8;
    const k = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
    const ox = (w - spanX * k) / 2;
    const oy = (h - spanY * k) / 2;
    const px = (lat, lon) => [ox + (lon - lonMin) * cos0 * k, oy + (latMax - lat) * k];

    ctx.beginPath();
    ALGERIA_BORDER.forEach(([lat, lon], i) => {
      const [x, y] = px(lat, lon);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(30, 41, 59, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const ag = sim.agencies;
    for (const layer of layers) {
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width || 1.6;
      ctx.globalAlpha = layer.edges.size ? 0.95 : 0;
      ctx.beginPath();
      for (const key of layer.edges) {
        const [u, v] = key.split("-").map(Number);
        const [x1, y1] = px(ag[u].lat, ag[u].lon);
        const [x2, y2] = px(ag[v].lat, ag[v].lon);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#e2e8f0";
    for (const a of ag) {
      const [x, y] = px(a.lat, a.lon);
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawChart(canvas, noteEl) {
    const { ctx, w, h } = this._setupCanvas(canvas);
    const { a, b } = this.sims;
    const obj = (s) => s.meta.objective;
    const scale = (s) => (obj(s) === "dur" ? 3600 : 1);
    if (obj(a) !== obj(b)) {
      noteEl.textContent = "A and B optimise different objectives (distance vs duration): their curves are not comparable.";
      return;
    }
    if (!a.history.length && !b.history.length) {
      noteEl.textContent = "These runs have no recorded convergence history.";
      return;
    }
    const xa = a.meta.history_x || "evals";
    const xb = b.meta.history_x || "evals";
    const normalise = xa !== xb;
    noteEl.textContent = normalise
      ? "A and B use different x axes (evaluations vs seconds): each curve is drawn as % of its own effort."
      : xa === "seconds"
        ? "x axis: seconds"
        : "x axis: evaluations. Dashed lines: LB (green) and REF (amber).";
    const series = [
      { hist: a.history, color: COL_A, sc: scale(a) },
      { hist: b.history, color: COL_B, sc: scale(b) },
    ].filter((s) => s.hist.length);
    const pad = { l: 46, r: 10, t: 10, b: 22 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;
    let xmax = 0;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const s of series) {
      xmax = Math.max(xmax, s.hist[s.hist.length - 1][0]);
      for (const p of s.hist) {
        ymin = Math.min(ymin, p[1] / s.sc);
        ymax = Math.max(ymax, p[1] / s.sc);
      }
    }
    const ref = this.getCatalog()?.reference;
    const refBlock = obj(a) === "dur" ? ref?.dur : ref?.dist;
    const refs = [refBlock?.lb, refBlock?.ref].filter((v) => typeof v === "number");
    // keep the interesting end of the curve readable: clip the y axis to a window above the best value
    const best = Math.min(ymin, ...refs);
    const top = Math.min(ymax, best * 1.35);
    const yMin = best * 0.995;
    const yMax = top;
    const X = (x, s) => pad.l + (normalise ? x / s.hist[s.hist.length - 1][0] : x / Math.max(1, xmax)) * pw;
    const Y = (y) => pad.t + (1 - (Math.min(y, yMax) - yMin) / Math.max(1e-9, yMax - yMin)) * ph;

    ctx.font = "10px ui-monospace, monospace";
    ctx.fillStyle = "#94a3b8";
    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    for (let i = 0; i <= 4; i++) {
      const v = yMin + (i / 4) * (yMax - yMin);
      const y = Y(v);
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0), pad.l - 5, y);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const label = normalise ? `${Math.round(frac * 100)}%` : xa === "seconds" ? `${(frac * xmax).toFixed(0)}s` : xmax >= 1000 ? `${Math.round((frac * xmax) / 1000)}k` : String(Math.round(frac * xmax));
      ctx.fillText(label, pad.l + frac * pw, pad.t + ph + 5);
    }
    const dash = (v, color, text) => {
      if (typeof v !== "number" || v < yMin || v > yMax) return;
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(pad.l, Y(v));
      ctx.lineTo(pad.l + pw, Y(v));
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(text, pad.l + pw - 2, Y(v) - 2);
      ctx.restore();
    };
    dash(refBlock?.lb, "#22c55e", "LB");
    dash(refBlock?.ref, "#f59e0b", "REF");
    for (const s of series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      s.hist.forEach((p, i) => {
        const x = X(p[0], s);
        const y = Y(p[1] / s.sc);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  // ----------------------------------------------------------------- video
  async exportVideo() {
    const btn = this.btnVideo;
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = "⏳ Rendering (~1 min)...";
    try {
      const res = await fetch("/api/render_compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run_a: this.files.a,
          run_b: this.files.b,
          label_a: this._label("a"),
          label_b: this._label("b"),
          duration_s: 20,
          with_puzzle: false,
          map_style: "vector",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "render failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `compare_${this.files.a.replace(/[^\w-]+/g, "_")}__${this.files.b.replace(/[^\w-]+/g, "_")}.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(`Could not render the comparison video: ${err.message || err}`);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }
}
