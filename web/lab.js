/**
 * Lab drawer: model library (every run trained in the project), live training
 * with editable parameters, and the LB / REF reference bounds.
 *
 * Training is real: the server runs src/tsp/* and streams progress; nothing is faked.
 */
import { ConvergenceChart } from "./charts.js";
import { displayCost, esc, fmtNum, gapChip, getJson, postJson, rankFor, sleep } from "./util.js";

const FILTERS = ["All", "Live (trained here)", "Evolutionary", "Multi-objective", "Reference solvers", "30-run experiments"];
// rough wall-clock seconds per 200k evaluations on a laptop (after JIT warm-up), for the time hint only
const EST_PER_200K = { ga: 1.0, ga_2opt: 0.9, nsga2: 5.0, memetic_nsga2: 0.8 };

export class LabPanel {
  constructor({ drawer, onLoadRun, onCompare, getCurrentRun, getSim, onCatalog }) {
    this.drawer = drawer;
    this.onLoadRun = onLoadRun;
    this.onCompare = onCompare;
    this.getCurrentRun = getCurrentRun;
    this.getSim = getSim;
    this.onCatalog = onCatalog;
    this.catalog = null;
    this.spec = null;
    this.filter = "All";
    this.query = "";
    this.form = null; // current training form state
    this.activePreset = null;
    this.busy = false;
    this.jobId = null;
    this.liveChart = null;
    this.liveBound = null;

    this.panes = {
      library: drawer.querySelector("#labLibrary"),
      train: drawer.querySelector("#labTrain"),
      bounds: drawer.querySelector("#labBounds"),
    };
    drawer.querySelectorAll(".lab-tab").forEach((b) =>
      b.addEventListener("click", () => this.showTab(b.dataset.labtab))
    );
  }

  showTab(name) {
    this.drawer.querySelectorAll(".lab-tab").forEach((b) => b.classList.toggle("active", b.dataset.labtab === name));
    Object.entries(this.panes).forEach(([k, el]) => el.classList.toggle("active", k === name));
    if (name === "train") this.liveChart?.render();
  }

  // ------------------------------------------------------------------ data
  async refreshCatalog() {
    this.catalog = await getJson("/api/lab/catalog");
    this.onCatalog?.(this.catalog);
    this.renderLibrary();
    this.renderBounds();
    return this.catalog;
  }

  async init() {
    try {
      await this.refreshCatalog();
    } catch (err) {
      this.panes.library.innerHTML = this._offlineNotice(err);
      return;
    }
    this.panes.train.innerHTML = `<p class="muted">Warming up the training engine (Numba JIT)...</p>`;
    try {
      this.spec = await getJson("/api/lab/spec");
      this._initForm();
      this.renderTrain();
    } catch (err) {
      this.panes.train.innerHTML = this._offlineNotice(err);
    }
  }

  _offlineNotice(err) {
    return `<div class="notice warn"><strong>The Lab needs the local Python server.</strong><br/>
      Start it with <code>uv run python scripts/serve_ui.py</code> (training uses the real code in <code>src/tsp/</code>).<br/>
      <span class="muted">${esc(err.message || err)}</span></div>`;
  }

  entryByFile(filename) {
    return this.catalog?.runs.find((r) => r.filename === filename) || null;
  }

  // --------------------------------------------------------------- library
  renderLibrary() {
    const cat = this.catalog;
    if (!cat) return;
    const cur = this.getCurrentRun();
    const q = this.query.trim().toLowerCase();
    const rows = cat.runs.filter(
      (r) => (this.filter === "All" || r.group === this.filter) && (!q || `${r.label} ${r.filename}`.toLowerCase().includes(q))
    );
    const chips = FILTERS.map((f) => {
      const n = f === "All" ? cat.runs.length : cat.runs.filter((r) => r.group === f).length;
      return `<button class="chip ${f === this.filter ? "active" : ""}" data-filter="${esc(f)}">${esc(f.replace(" (trained here)", ""))} <span class="mono">${n}</span></button>`;
    }).join("");
    const list = rows
      .map((r) => {
        const budget = r.time_limit_s
          ? `${r.time_limit_s} s`
          : r.budget
            ? `${r.budget >= 1e6 ? r.budget / 1e6 + "M" : r.budget / 1e3 + "k"} evals`
            : "";
        const meta = [budget, r.seed != null ? `seed ${r.seed}` : "", typeof r.runtime_s === "number" ? `${r.runtime_s.toFixed(1)} s` : ""]
          .filter(Boolean)
          .join(" · ");
        return `<div class="lib-row ${r.filename === cur ? "current" : ""}" data-file="${esc(r.filename)}">
          <div class="lib-main">
            <div class="lib-title">${r.live ? '<span class="live-dot" title="trained live here"></span>' : ""}${esc(r.label)}</div>
            <div class="lib-meta mono">${esc(displayCost(r))} · ${esc(meta)}</div>
            <div class="lib-gaps">${gapChip("REF", r.gap_ref_pct)} ${gapChip("LB", r.gap_lb_pct)}</div>
          </div>
          <div class="lib-actions">
            <button class="btn btn-chip" data-act="load">Load</button>
            <button class="btn btn-chip" data-act="cmp" title="Compare the loaded run with this one">Compare</button>
          </div>
        </div>`;
      })
      .join("");
    const ref = cat.reference.dist;
    this.panes.library.innerHTML = `
      <div class="lib-top">
        <input id="libSearch" type="search" placeholder="Search models (GA, 2-opt, 2M, LKH...)" value="${esc(this.query)}" />
        <div class="chip-row">${chips}</div>
        <div class="muted small">REF = best tour we know (${fmtNum(ref.ref, 2)} km). LB = proven lower bound (${fmtNum(ref.lb, 2)} km): no tour can be shorter. Gaps are measured against both.</div>
      </div>
      <div class="lib-list">${list || '<p class="muted">No run matches.</p>'}</div>`;
    const search = this.panes.library.querySelector("#libSearch");
    search.addEventListener("input", () => {
      this.query = search.value;
      const pos = search.selectionStart;
      this.renderLibrary();
      const again = this.panes.library.querySelector("#libSearch");
      again.focus();
      again.setSelectionRange(pos, pos);
    });
    this.panes.library.querySelectorAll(".chip").forEach((b) =>
      b.addEventListener("click", () => {
        this.filter = b.dataset.filter;
        this.renderLibrary();
      })
    );
    this.panes.library.querySelectorAll(".lib-row").forEach((row) => {
      const file = row.dataset.file;
      row.querySelector('[data-act="load"]').addEventListener("click", () => this.onLoadRun(file));
      row.querySelector('[data-act="cmp"]').addEventListener("click", () => this.onCompare(file));
    });
  }

  // ----------------------------------------------------------------- train
  _defaults(algo) {
    const out = {};
    for (const p of this.spec.algorithms[algo].params) out[p.key] = p.default;
    return out;
  }

  _initForm() {
    this.form = { algorithm: "ga_2opt", objective: "dist", budget: 200000, seed: 0, params: this._defaults("ga_2opt") };
    this.activePreset = null;
  }

  _applyPreset(id) {
    const p = this.spec.presets.find((x) => x.id === id);
    if (!p) {
      this.activePreset = null;
      return;
    }
    this.form = {
      algorithm: p.algorithm,
      objective: "dist",
      budget: p.budget || 200000,
      seed: p.seed,
      params: { ...this._defaults(p.algorithm), ...p.params },
    };
    this.activePreset = p;
  }

  _estimate() {
    const f = this.form;
    const spec = this.spec.algorithms[f.algorithm];
    if (spec.kind === "time") return `≈ ${f.params.time_limit_s} s (runs until its time limit)`;
    if (spec.kind === "instant") return "≈ 1-2 s";
    const s = (EST_PER_200K[f.algorithm] || 1) * (f.budget / 200000);
    return `≈ ${s < 1 ? "<1" : s.toFixed(s < 10 ? 1 : 0)} s on a laptop`;
  }

  renderTrain() {
    if (!this.spec || !this.form) return;
    const f = this.form;
    const spec = this.spec.algorithms[f.algorithm];
    const algoBtns = Object.entries(this.spec.algorithms)
      .map(([k, a]) => `<button class="chip ${k === f.algorithm ? "active" : ""}" data-algo="${k}" title="${esc(a.about)}">${esc(a.label)}</button>`)
      .join("");
    const presetOpts = ['<option value="">Custom (choose below)</option>']
      .concat(this.spec.presets.map((p) => `<option value="${p.id}" ${this.activePreset?.id === p.id ? "selected" : ""}>${esc(p.label)}</option>`))
      .join("");
    const objectives = spec.objectives
      ? `<label class="field"><span>Minimise</span><select id="fObjective">${this.spec.objectives
          .map((o) => `<option value="${o.value}" ${o.value === f.objective ? "selected" : ""}>${esc(o.label)}</option>`)
          .join("")}</select></label>`
      : `<div class="field"><span>Objectives</span><div class="muted small">distance <b>and</b> ETA duration together</div></div>`;
    const budget =
      spec.kind === "budget"
        ? `<label class="field"><span>Budget (evaluations)</span>
             <div class="inline">
               <select id="fBudgetSel">${this.spec.budgets
                 .filter((b) => !(b > 2000000 && !["ga", "ga_2opt"].includes(f.algorithm)))
                 .map((b) => `<option value="${b}" ${b === f.budget ? "selected" : ""}>${b >= 1e6 ? b / 1e6 + "M" : b / 1e3 + "k"}</option>`)
                 .join("")}</select>
               <input id="fBudget" type="number" min="1000" step="1000" value="${f.budget}" />
             </div></label>`
        : "";
    const params = spec.params
      .map((p) => {
        const v = f.params[p.key];
        let input;
        if (p.type === "select") {
          input = `<select data-param="${p.key}">${p.options.map((o) => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("")}</select>`;
        } else if (p.type === "bool") {
          input = `<input type="checkbox" data-param="${p.key}" ${v ? "checked" : ""} />`;
        } else {
          input = `<input type="number" data-param="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" />`;
        }
        return `<label class="field ${p.type === "bool" ? "check" : ""}" title="${esc(p.help)}"><span>${esc(p.label)} <i class="hint">?</i></span>${input}</label>`;
      })
      .join("");

    this.panes.train.innerHTML = `
      <div class="train-intro muted small">${esc(spec.about)}</div>
      <div class="chip-row">${algoBtns}</div>
      <label class="field"><span>Recreate a recorded run</span><select id="fPreset">${presetOpts}</select></label>
      <div id="presetNote" class="preset-note small muted"></div>
      <div class="form-grid">
        ${objectives}
        ${budget}
        <label class="field"><span>Seed</span><div class="inline"><input id="fSeed" type="number" min="0" step="1" value="${f.seed}" /><button id="fDice" class="btn btn-chip" type="button" title="random seed">🎲</button></div></label>
        ${params}
      </div>
      <div class="train-actions">
        <button id="btnTrain" class="btn btn-primary" ${this.busy ? "disabled" : ""}>▶ Train now</button>
        <button id="btnCancelTrain" class="btn btn-secondary" ${this.busy ? "" : "disabled"}>■ Stop</button>
        <span id="trainEstimate" class="muted small">${esc(this._estimate())}</span>
      </div>
      <div id="trainStatus" class="train-status"></div>
      <div class="live-chart-wrap"><canvas id="liveChartCanvas"></canvas><div id="liveChartTip" class="floating-tooltip" hidden></div></div>
      <div id="trainResult"></div>`;
    this._presetNote();
    this._bindTrainForm();
    this.liveChart = new ConvergenceChart(
      this.panes.train.querySelector("#liveChartCanvas"),
      this.panes.train.querySelector("#liveChartTip")
    );
    this.liveChart.setData([], f.objective === "dist" ? "dist" : "dur", "km");
  }

  _presetNote() {
    const el = this.panes.train.querySelector("#presetNote");
    if (!el) return;
    const p = this.activePreset;
    if (!p) {
      el.textContent = "";
      return;
    }
    const rec = this.entryByFile(p.reproduces);
    el.innerHTML = rec
      ? `Re-trains <b>${esc(p.reproduces)}</b> (recorded ${esc(displayCost(rec))}). Same seed and parameters give the same tour.`
      : "";
  }

  _bindTrainForm() {
    const root = this.panes.train;
    const f = this.form;
    const markCustom = () => {
      if (this.activePreset) {
        this.activePreset = null;
        root.querySelector("#fPreset").value = "";
        this._presetNote();
      }
    };
    const upd = () => (root.querySelector("#trainEstimate").textContent = this._estimate());
    root.querySelectorAll("[data-algo]").forEach((b) =>
      b.addEventListener("click", () => {
        f.algorithm = b.dataset.algo;
        f.params = this._defaults(f.algorithm);
        if (this.spec.algorithms[f.algorithm].kind === "budget" && !f.budget) f.budget = 200000;
        this.activePreset = null;
        this.renderTrain();
      })
    );
    root.querySelector("#fPreset").addEventListener("change", (e) => {
      this._applyPreset(e.target.value);
      if (!e.target.value) this.activePreset = null;
      this.renderTrain();
    });
    root.querySelector("#fObjective")?.addEventListener("change", (e) => {
      f.objective = e.target.value;
      markCustom();
    });
    const sel = root.querySelector("#fBudgetSel");
    const num = root.querySelector("#fBudget");
    sel?.addEventListener("change", () => {
      f.budget = Number(sel.value);
      num.value = String(f.budget);
      markCustom();
      upd();
    });
    num?.addEventListener("input", () => {
      f.budget = Math.max(1000, Number(num.value) || 1000);
      markCustom();
      upd();
    });
    root.querySelector("#fSeed").addEventListener("input", (e) => {
      f.seed = Math.max(0, Math.floor(Number(e.target.value) || 0));
      markCustom();
    });
    root.querySelector("#fDice").addEventListener("click", () => {
      f.seed = Math.floor(Math.random() * 9000) + 1;
      root.querySelector("#fSeed").value = String(f.seed);
      markCustom();
    });
    root.querySelectorAll("[data-param]").forEach((el) =>
      el.addEventListener("input", () => {
        const key = el.dataset.param;
        f.params[key] = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
        markCustom();
        upd();
      })
    );
    root.querySelector("#btnTrain").addEventListener("click", () => this.train());
    root.querySelector("#btnCancelTrain").addEventListener("click", () => this.cancel());
  }

  _setBusy(busy) {
    this.busy = busy;
    const t = this.panes.train;
    const train = t.querySelector("#btnTrain");
    const stop = t.querySelector("#btnCancelTrain");
    if (train) train.disabled = busy;
    if (stop) stop.disabled = !busy;
    this.drawer.classList.toggle("busy", busy);
  }

  async train() {
    const f = this.form;
    const spec = this.spec.algorithms[f.algorithm];
    const status = this.panes.train.querySelector("#trainStatus");
    const result = this.panes.train.querySelector("#trainResult");
    result.innerHTML = "";
    this.liveBound = null;
    const objective = spec.objectives ? f.objective : "dist";
    this.liveChart.setData([], objective === "dist" || !spec.objectives ? "dist" : "dur", "km");
    this._setBusy(true);
    const t0 = performance.now();
    const points = [];
    const tick = () => `${((performance.now() - t0) / 1000).toFixed(1)} s`;
    try {
      status.innerHTML = `<span class="spinner-dot"></span> Starting...`;
      const { job_id } = await postJson("/api/lab/train", {
        algorithm: f.algorithm,
        objective,
        budget: f.budget,
        seed: f.seed,
        params: f.params,
      });
      this.jobId = job_id;
      for (;;) {
        const job = await getJson(`/api/job/${job_id}`);
        const snap = (job.progress || [])[0];
        if (snap) {
          const pt = this._progressPoint(snap, f.algorithm);
          if (pt) {
            if (!points.length || pt[0] > points[points.length - 1][0]) points.push(pt);
            this.liveChart.setData(points, objective === "dist" || !spec.objectives ? "dist" : "dur", "km");
          }
          status.innerHTML = `<span class="spinner-dot"></span> Training... ${tick()} ${this._progressText(snap, f)}`;
        } else {
          status.innerHTML = `<span class="spinner-dot"></span> Training... ${tick()}`;
        }
        if (job.status === "done") {
          await this._finish(job.result, tick(), status, result);
          break;
        }
        if (job.status === "error") throw new Error(job.error || "training failed");
        if (job.status === "cancelled") {
          status.textContent = "Stopped.";
          break;
        }
        await sleep(110);
      }
    } catch (err) {
      status.innerHTML = `<div class="notice warn">${esc(err.message || err)}</div>`;
    } finally {
      this._setBusy(false);
      this.jobId = null;
    }
  }

  _progressPoint(snap, algo) {
    if (snap.n_evals != null && snap.best_cost != null) return [snap.n_evals, snap.best_cost];
    if (snap.evals != null && Array.isArray(snap.pts) && snap.pts.length) return [snap.evals, Math.min(...snap.pts.map((p) => p[0]))];
    if (snap.elapsed_s != null && snap.best_cost != null) return [snap.elapsed_s, snap.best_cost];
    return null;
  }

  _progressText(snap, f) {
    if (snap.n_evals != null) return `· ${fmtNum(snap.n_evals, 0)} / ${fmtNum(f.budget, 0)} evals · best ${fmtNum(snap.best_cost, 1)}`;
    if (snap.evals != null) return `· ${fmtNum(snap.evals, 0)} / ${fmtNum(f.budget, 0)} evals · front ${snap.pts.length}`;
    if (snap.elapsed_s != null) return `· best ${fmtNum(snap.best_cost, 1)}`;
    return "";
  }

  async _finish(res, wall, status, resultEl) {
    await this.refreshCatalog();
    const entry = this.entryByFile(res.run_file);
    const unit = res.objective === "dur" ? "h" : "km";
    const cost = res.objective === "dur" ? res.cost / 3600 : res.cost;
    const rank = res.objective === "dist" ? rankFor(entry?.gap_ref_pct) : null;
    let verdict = "";
    if (this.activePreset) {
      const rec = this.entryByFile(this.activePreset.reproduces);
      if (rec && typeof rec.cost === "number") {
        const same = Math.abs(rec.cost - res.cost) < 1e-6 * Math.max(1, Math.abs(rec.cost));
        verdict = same
          ? `<div class="notice ok">✅ Identical to the recorded run <b>${esc(rec.filename)}</b>: the experiment is reproducible.</div>`
          : `<div class="notice warn">Differs from the recorded ${esc(rec.filename)} (${esc(displayCost(rec))}).</div>`;
      }
    }
    status.innerHTML = `<span class="done-dot"></span> Done in <b>${wall}</b> (solver time ${res.runtime_s?.toFixed?.(2) ?? "?"} s)`;
    resultEl.innerHTML = `
      <div class="result-card">
        <div class="result-main"><span class="mono big">${fmtNum(cost, 2)} ${unit}</span>
          ${gapChip("REF", entry?.gap_ref_pct)} ${gapChip("LB", entry?.gap_lb_pct)}</div>
        ${rank ? `<div class="rank">${rank.icon} <b>${esc(rank.title)}</b> <span class="muted">${esc(rank.note)}</span></div>` : ""}
        ${verdict}
        <div class="result-actions">
          <button class="btn btn-chip" id="resShow">Show on map</button>
          <button class="btn btn-chip" id="resRef">Compare with REF</button>
          <button class="btn btn-chip" id="resPick">Compare with...</button>
        </div>
      </div>`;
    resultEl.querySelector("#resShow").addEventListener("click", () => this.onLoadRun(res.run_file));
    resultEl.querySelector("#resRef").addEventListener("click", () =>
      this.onCompare("reference_dist.json", res.run_file)
    );
    resultEl.querySelector("#resPick").addEventListener("click", () => this.onCompare(null, res.run_file));
    await this.onLoadRun(res.run_file);
    // swap the sparse live samples for the run's full recorded convergence curve
    const sim = this.getSim?.();
    if (sim && sim.history?.length) {
      const block = this.catalog.reference[sim.meta.objective === "dur" ? "dur" : "dist"];
      this.liveChart.setData(sim.history, sim.meta.objective, sim.meta.unit, {
        xKind: sim.meta.history_x || "evals",
        refs: block ? { lb: block.lb, ref: block.ref } : null,
      });
    }
  }

  async cancel() {
    if (!this.jobId) return;
    try {
      await postJson(`/api/job/${this.jobId}/cancel`, {});
    } catch {
      /* already finished */
    }
  }

  // ---------------------------------------------------------------- bounds
  renderBounds() {
    const cat = this.catalog;
    if (!cat) return;
    const d = cat.reference.dist;
    const t = cat.reference.dur;
    const solvers = cat.runs.filter((r) => r.group === "Reference solvers");
    const rows = solvers
      .map(
        (r) => `<tr><td>${esc(r.label)}</td><td class="mono">${esc(displayCost(r))}</td><td>${gapChip("LB", r.gap_lb_pct)}</td>
          <td><button class="btn btn-chip" data-load="${esc(r.filename)}">Load</button></td></tr>`
      )
      .join("");
    this.panes.bounds.innerHTML = `
      <div class="bound-cards">
        <div class="bound-card lb"><div class="muted small">LB (proven lower bound)</div>
          <div class="mono big" id="lbDist">${fmtNum(d.lb, 2)} km</div><div class="muted small" id="lbDur">${fmtNum(t.lb, 2)} h by ETA</div></div>
        <div class="bound-card ref"><div class="muted small">REF (best tour found)</div>
          <div class="mono big">${fmtNum(d.ref, 2)} km</div><div class="muted small">${fmtNum(t.ref, 2)} h by ETA</div></div>
        <div class="bound-card gap"><div class="muted small">REF is above LB by</div>
          <div class="mono big">${fmtNum(d.gap_ref_to_lb_pct, 2)}%</div><div class="muted small">so the true optimum lies in between</div></div>
      </div>
      <p class="small">The <b>LB</b> comes from the DFJ linear-programming relaxation (subtour cuts, HiGHS): <i>no tour can be shorter</i>. The <b>REF</b> is the best real tour found by our ILS-VND solver and confirmed by LKH-3. Any run is judged by its gap to both.</p>
      <div class="train-actions">
        <button id="btnLb" class="btn btn-primary">▶ Recompute the LB live (~20 s)</button>
        <button id="btnLbStop" class="btn btn-secondary" disabled>■ Stop</button>
      </div>
      <div id="lbStatus" class="train-status"></div>
      <h4>Reference solvers</h4>
      <table class="mini-table"><thead><tr><th>Solver</th><th>Cost</th><th>Gap to LB</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
    this.panes.bounds.querySelectorAll("[data-load]").forEach((b) => b.addEventListener("click", () => this.onLoadRun(b.dataset.load)));
    this.panes.bounds.querySelector("#btnLb").addEventListener("click", () => this.recomputeLb());
    this.panes.bounds.querySelector("#btnLbStop").addEventListener("click", () => this.cancel());
  }

  async recomputeLb() {
    const root = this.panes.bounds;
    const status = root.querySelector("#lbStatus");
    const go = root.querySelector("#btnLb");
    const stop = root.querySelector("#btnLbStop");
    go.disabled = true;
    stop.disabled = false;
    const t0 = performance.now();
    try {
      const { job_id } = await postJson("/api/lab/lower_bound", { objective: "dist" });
      this.jobId = job_id;
      for (;;) {
        const job = await getJson(`/api/job/${job_id}`);
        const s = (job.progress || [])[0];
        const el = ((performance.now() - t0) / 1000).toFixed(1);
        status.innerHTML = `<span class="spinner-dot"></span> ${el} s ${s ? `· cutting-plane round ${s.iter} · LP value ${fmtNum(s.obj, 2)} km · ${s.total_cuts} subtour cuts` : ""}`;
        if (job.status === "done") {
          const r = job.result;
          const rec = this.catalog.reference.dist.lb;
          status.innerHTML = `<div class="notice ok">✅ Live LB = <b>${fmtNum(r.lower_bound, 2)} km</b> after ${r.iterations} rounds / ${r.n_cuts} cuts in ${r.runtime_s.toFixed(1)} s (recorded: ${fmtNum(rec, 2)} km).</div>`;
          break;
        }
        if (job.status === "error") throw new Error(job.error);
        if (job.status === "cancelled") {
          status.textContent = "Stopped.";
          break;
        }
        await sleep(300);
      }
    } catch (err) {
      status.innerHTML = `<div class="notice warn">${esc(err.message || err)}</div>`;
    } finally {
      go.disabled = false;
      stop.disabled = true;
      this.jobId = null;
    }
  }
}
