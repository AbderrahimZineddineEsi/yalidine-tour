import { ComparePanel } from "./compare.js";
import { ConvergenceChart } from "./charts.js";
import { LabPanel } from "./lab.js";
import { AlgeriaMapController } from "./map.js";
import { STORY_HTML } from "./story.js";
import { displayCost, esc, fmtNum, gapChip, rankFor } from "./util.js";
import {
  evaluatePuzzleProgress,
  generateAgencyDrops,
  PUZZLE_PIECES_COUNT,
  PuzzleBoardRenderer,
  SPECIAL_ITEMS,
} from "./puzzle.js";

function formatHours(seconds) {
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

class PuzzleTourApp {
  constructor() {
    this.simData = null;
    this.itemByAgency = new Map();
    this.puzzleSeed = 42;

    // Playback state: continuous progress from 0.0 to N (where N = 201 legs)
    // Wait: at progress = 0 -> stop 1 collected (start depot), traveling leg 0
    // Let's use stopProgress in [0 .. N+1]:
    // 0 = before departure (0 stops collected)
    // 1..N = arrived at stop 1..N (1..N drops collected)
    // N+1 = returned to depot (full tour closed!)
    this.playing = false;
    this.speed = 1;
    this.progress = 0; // float in [0, N+1]
    this.lastCompletedStops = 0;
    this.lastFrameTs = null;
    this.toastTimer = null;

    this.els = {
      runSelect: document.getElementById("runSelect"),
      btnCustomModal: document.getElementById("btnCustomModal"),
      btnExportVideo: document.getElementById("btnExportVideo"),
      btnReset: document.getElementById("btnReset"),
      btnStepBack: document.getElementById("btnStepBack"),
      btnPlayPause: document.getElementById("btnPlayPause"),
      btnStepFwd: document.getElementById("btnStepFwd"),
      speedSelect: document.getElementById("speedSelect"),
      stepScrubber: document.getElementById("stepScrubber"),
      scrubberLabel: document.getElementById("scrubberLabel"),
      activeLegBadge: document.getElementById("activeLegBadge"),
      mapStyleSelect: document.getElementById("mapStyleSelect"),
      cameraModeToggle: document.getElementById("cameraModeToggle"),
      btnFitMap: document.getElementById("btnFitMap"),
      hudLegStats: document.getElementById("hudLegStats"),
      hudRouteText: document.getElementById("hudRouteText"),
      hudSubText: document.getElementById("hudSubText"),
      pickupToast: document.getElementById("pickupToast"),
      themeSelect: document.getElementById("themeSelect"),
      puzzleSeedInput: document.getElementById("puzzleSeedInput"),
      btnReshuffle: document.getElementById("btnReshuffle"),
      puzzleStatePill: document.getElementById("puzzleStatePill"),
      completeBanner: document.getElementById("completeBanner"),
      looseCountBadge: document.getElementById("looseCountBadge"),
      specialCountBadge: document.getElementById("specialCountBadge"),
      specialSlots: document.getElementById("specialSlots"),
      kpiDist: document.getElementById("kpiDist"),
      kpiDistTotal: document.getElementById("kpiDistTotal"),
      kpiDur: document.getElementById("kpiDur"),
      kpiEta: document.getElementById("kpiEta"),
      kpiChains: document.getElementById("kpiChains"),
      kpiLargestChain: document.getElementById("kpiLargestChain"),
      kpiAgencies: document.getElementById("kpiAgencies"),
      kpiWilayas: document.getElementById("kpiWilayas"),
      eventFeed: document.getElementById("eventFeed"),
      gaMetaGrid: document.getElementById("gaMetaGrid"),
      analyticsSummary: document.getElementById("analyticsSummary"),
      stopsTableBody: document.getElementById("stopsTableBody"),
      customModal: document.getElementById("customModal"),
      btnCloseModal: document.getElementById("btnCloseModal"),
      btnCancelModal: document.getElementById("btnCancelModal"),
      btnApplyCustom: document.getElementById("btnApplyCustom"),
      customFileInput: document.getElementById("customFileInput"),
      customJsonInput: document.getElementById("customJsonInput"),
      customError: document.getElementById("customError"),
      btnLab: document.getElementById("btnLab"),
      btnCompare: document.getElementById("btnCompare"),
      btnStory: document.getElementById("btnStory"),
      labDrawer: document.getElementById("labDrawer"),
      btnCloseLab: document.getElementById("btnCloseLab"),
      storyModal: document.getElementById("storyModal"),
      storyBody: document.getElementById("storyBody"),
      btnCloseStory: document.getElementById("btnCloseStory"),
      qualityStrip: document.getElementById("qualityStrip"),
      linkLearn: document.getElementById("linkLearn"),
    };
    this.catalog = null;
    this.currentRunFile = null;

    this.mapCtrl = new AlgeriaMapController({
      leafletEl: document.getElementById("leafletMap"),
      canvasEl: document.getElementById("vectorMap"),
      tooltipEl: document.getElementById("mapTooltip"),
      onAgencyClick: (agencyId) => this._jumpToAgency(agencyId),
    });

    this.puzzleRenderer = new PuzzleBoardRenderer(
      document.getElementById("puzzleBoardCanvas"),
      document.getElementById("looseTray")
    );

    this.chart = new ConvergenceChart(
      document.getElementById("convergenceCanvas"),
      document.getElementById("chartTooltip")
    );

    this.lab = new LabPanel({
      drawer: this.els.labDrawer,
      onLoadRun: (file) => this.loadRun(file),
      onCompare: (fileB, fileA) => this.compare.open(fileA || this.currentRunFile, fileB || undefined),
      getCurrentRun: () => this.currentRunFile,
      getSim: () => this.simData,
      onCatalog: (cat) => this._onCatalog(cat),
    });
    this.compare = new ComparePanel({
      overlay: document.getElementById("compareOverlay"),
      body: document.getElementById("cmpBody"),
      selA: document.getElementById("cmpSelectA"),
      selB: document.getElementById("cmpSelectB"),
      btnSwap: document.getElementById("cmpSwap"),
      btnVideo: document.getElementById("cmpVideo"),
      btnClose: document.getElementById("cmpClose"),
      getCatalog: () => this.catalog,
    });

    this._syncMapControls();
    this._bindUI();
    this._bootstrap();
  }

  _onCatalog(cat) {
    this.catalog = cat;
    this._populateRunSelector(cat.runs, this.currentRunFile);
    if (this.simData) this._renderQualityStrip();
  }

  _syncMapControls() {
    if (this.els.mapStyleSelect) {
      if (!this.mapCtrl.hasLeaflet()) {
        this.els.mapStyleSelect.value = "vector";
        Array.from(this.els.mapStyleSelect.options).forEach((opt) => {
          if (opt.value !== "vector") opt.disabled = true;
        });
      } else {
        this.els.mapStyleSelect.value = this.mapCtrl.style;
      }
    }
    if (this.els.cameraModeToggle) {
      this.els.cameraModeToggle.querySelectorAll(".seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.cam === this.mapCtrl.cameraMode);
      });
    }
  }

  _bindUI() {
    this.els.btnPlayPause.addEventListener("click", () => this.togglePlay());
    this.els.btnReset.addEventListener("click", () => this.resetSimulation());
    this.els.btnStepFwd.addEventListener("click", () => this.stepBy(1));
    this.els.btnStepBack.addEventListener("click", () => this.stepBy(-1));

    this.els.speedSelect.addEventListener("change", (e) => {
      this.speed = parseFloat(e.target.value) || 1;
    });

    this.els.stepScrubber.addEventListener("input", (e) => {
      this.pause();
      const target = parseInt(e.target.value, 10) || 0;
      this.progress = target;
      this._renderAtProgress(true);
    });

    this.els.runSelect.addEventListener("change", (e) => {
      this.loadRun(e.target.value);
    });

    this.els.mapStyleSelect.addEventListener("change", (e) => {
      this.mapCtrl.setStyle(e.target.value);
      this._syncMapControls();
    });

    this.els.cameraModeToggle.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      this.mapCtrl.setCameraMode(btn.dataset.cam);
      this._syncMapControls();
    });

    this.els.btnFitMap.addEventListener("click", () => {
      this.mapCtrl.setCameraMode("fixed");
      this._syncMapControls();
    });

    this.els.themeSelect.addEventListener("change", (e) => {
      this.puzzleRenderer.setTheme(e.target.value);
      this._renderAtProgress(false);
    });

    this.els.btnReshuffle.addEventListener("click", () => {
      const nextSeed = Math.floor(Math.random() * 90000) + 1000;
      this.els.puzzleSeedInput.value = String(nextSeed);
      this._applyPuzzleSeed(nextSeed);
    });

    this.els.puzzleSeedInput.addEventListener("change", (e) => {
      const val = parseInt(e.target.value, 10);
      if (Number.isFinite(val) && val > 0) {
        this._applyPuzzleSeed(val);
      }
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".tab-content").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
        if (target === "ga") this.chart.render();
      });
    });

    // Custom Modal
    const closeModal = () => {
      this.els.customModal.hidden = true;
      this.els.customError.hidden = true;
    };
    this.els.btnCustomModal.addEventListener("click", () => {
      this.els.customModal.hidden = false;
    });
    this.els.btnCloseModal.addEventListener("click", closeModal);
    this.els.btnCancelModal.addEventListener("click", closeModal);

    this.els.customFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.els.customJsonInput.value = await file.text();
    });

    this.els.btnLab.addEventListener("click", () => {
      this.els.labDrawer.hidden = !this.els.labDrawer.hidden;
      document.body.classList.toggle("lab-open", !this.els.labDrawer.hidden);
      window.dispatchEvent(new Event("resize"));
      setTimeout(() => this.mapCtrl.refreshLayout(), 60);
    });
    this.els.btnCloseLab.addEventListener("click", () => {
      this.els.labDrawer.hidden = true;
      document.body.classList.remove("lab-open");
      window.dispatchEvent(new Event("resize"));
      setTimeout(() => this.mapCtrl.refreshLayout(), 60);
    });
    this.els.btnCompare.addEventListener("click", () => this.compare.open(this.currentRunFile));
    this.els.storyBody.innerHTML = STORY_HTML;
    const closeStory = () => (this.els.storyModal.hidden = true);
    this.els.btnStory.addEventListener("click", () => (this.els.storyModal.hidden = false));
    this.els.btnCloseStory.addEventListener("click", closeStory);
    this.els.storyModal.addEventListener("click", (e) => {
      if (e.target === this.els.storyModal) closeStory();
    });
    this.els.linkLearn.href = `${window.location.protocol}//${window.location.hostname}:8770/`;
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg?.learn_port) this.els.linkLearn.href = `${window.location.protocol}//${window.location.hostname}:${cfg.learn_port}/`;
      })
      .catch(() => {});
    this.els.btnApplyCustom.addEventListener("click", () => this._submitCustomPath());
    this.els.btnExportVideo.addEventListener("click", () => this._exportVideo());

    window.addEventListener("resize", () => {
      this.chart.render();
      this._renderAtProgress(false);
    });
  }

  async _bootstrap() {
    const params = new URLSearchParams(window.location.search);
    const requestedRun = params.get("run") || "ga_seed0.json";

    let runs = [];
    try {
      const res = await fetch("/api/lab/catalog");
      if (res.ok) {
        this.catalog = await res.json();
        runs = this.catalog.runs;
      }
    } catch {
      // Static fallback
    }
    if (!runs.length) {
      try {
        const res = await fetch("/api/runs");
        if (res.ok) {
          const data = await res.json();
          runs = data.runs || [];
        }
      } catch {
        // Static fallback
      }
    }

    if (!runs.length) {
      try {
        const res = await fetch("./data/runs_index.json");
        if (res.ok) {
          const data = await res.json();
          runs = data.runs || [];
        }
      } catch {
        // Ignored
      }
    }

    this._populateRunSelector(runs, requestedRun);
    await this.loadRun(requestedRun);
    this.lab.init(); // fills the library / training form (may wait for the Numba JIT warm-up)

    // Start gentle animation frame loop
    requestAnimationFrame((ts) => this._tick(ts));
  }

  _populateRunSelector(runs, selectedName) {
    const sel = this.els.runSelect;
    sel.innerHTML = "";
    if (!runs.length) {
      const opt = document.createElement("option");
      opt.value = selectedName;
      opt.textContent = selectedName;
      sel.appendChild(opt);
      return;
    }
    const groups = new Map();
    for (const r of runs) {
      const g = r.group || "Runs";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(r);
    }
    for (const [g, rows] of groups) {
      const og = document.createElement("optgroup");
      og.label = g;
      for (const r of rows) {
        const opt = document.createElement("option");
        opt.value = r.filename;
        const cost = r.label ? displayCost(r) : typeof r.cost === "number" ? `${fmtNum(r.cost, 1)} ${r.unit || "km"}` : "";
        opt.textContent = `${r.label || r.filename}${cost ? ` (${cost})` : ""}`;
        if (r.filename === selectedName) opt.selected = true;
        og.appendChild(opt);
      }
      sel.appendChild(og);
    }
  }

  async loadRun(filename) {
    this.pause();
    this.currentRunFile = filename;
    if (this.els.runSelect.value !== filename && Array.from(this.els.runSelect.options).some((o) => o.value === filename)) {
      this.els.runSelect.value = filename;
    }
    this.lab?.catalog && this.lab.renderLibrary();
    let payload = null;
    try {
      const res = await fetch(`/api/simulation?run=${encodeURIComponent(filename)}`);
      if (res.ok) payload = await res.json();
    } catch {
      // Static fallback below
    }

    if (!payload) {
      const res = await fetch("./data/default_run.json");
      if (!res.ok) throw new Error("Failed to load simulation bundle.");
      payload = await res.json();
    }

    this.applySimulationPayload(payload);
  }

  async _submitCustomPath() {
    this.els.customError.hidden = true;
    const raw = this.els.customJsonInput.value.trim();
    if (!raw) {
      this.els.customError.textContent = "Please paste a JSON array or run object.";
      this.els.customError.hidden = false;
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      const res = await fetch("/api/simulate_custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load custom path.");
      }
      this.els.customModal.hidden = true;
      this.applySimulationPayload(data);
    } catch (err) {
      this.els.customError.textContent = err.message || String(err);
      this.els.customError.hidden = false;
    }
  }

  applySimulationPayload(payload) {
    this.simData = payload;
    const n = payload.perm.length;
    this.els.stepScrubber.max = String(n + 1);
    this.progress = 0;
    this.lastCompletedStops = 0;

    this._applyPuzzleSeed(this.puzzleSeed, false);
    this.mapCtrl.setSimulation(payload, this.itemByAgency);
    this._setChart(payload);
    this._renderGAMetadata();
    this._renderQualityStrip();
    this._renderAnalyticsTab();
    this._renderSpecialSlots([]);
    this.els.eventFeed.innerHTML = "";
    this._renderAtProgress(true);

    if ((payload.totals?.roads_cached_legs ?? 0) < n) {
      this._fetchMissingRoads(payload.perm);
    }
  }

  _refBlock(objective) {
    const ref = this.catalog?.reference;
    return ref ? (objective === "dur" ? ref.dur : ref.dist) : null;
  }

  _setChart(payload) {
    const block = this._refBlock(payload.meta.objective);
    this.chart.setData(payload.history, payload.meta.objective, payload.meta.unit, {
      xKind: payload.meta.history_x || "evals",
      refs: block ? { lb: block.lb, ref: block.ref } : null,
    });
  }

  _renderQualityStrip() {
    const el = this.els.qualityStrip;
    const sim = this.simData;
    const ref = this.catalog?.reference;
    if (!sim || !ref) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const km = sim.totals.total_dist_km;
    const etaH = sim.totals.total_eta_dur_s / 3600;
    const gRef = (km / ref.dist.ref - 1) * 100;
    const gLb = (km / ref.dist.lb - 1) * 100;
    const gEta = ref.dur.ref ? (etaH / ref.dur.ref - 1) * 100 : null;
    const entry = this.catalog.runs.find((r) => r.filename === this.currentRunFile);
    const name = entry ? entry.label : sim.meta.run_name;
    const scaleMax = ref.dist.ref * 1.3;
    const pos = (v) => `${Math.max(0, Math.min(100, ((v - ref.dist.lb) / (scaleMax - ref.dist.lb)) * 100)).toFixed(1)}%`;
    const rank = rankFor(gRef);
    el.innerHTML = `
      <div class="qs-name">${entry?.live ? '<span class="live-dot"></span>' : ""}<b>${esc(name)}</b></div>
      <div class="qs-cost mono">${fmtNum(km, 1)} km</div>
      <div class="qs-gaps">${gapChip("REF", gRef)} ${gapChip("LB", gLb)} ${gEta != null ? gapChip("ETA vs REF-ETA", gEta) : ""}</div>
      <div class="qs-bar" title="Bar from LB (left) to REF + 30% (right)">
        <div class="qs-bar-fill"></div>
        <i class="qs-mark lb" style="left:0%" title="LB ${fmtNum(ref.dist.lb, 1)} km"></i>
        <i class="qs-mark ref" style="left:${pos(ref.dist.ref)}" title="REF ${fmtNum(ref.dist.ref, 1)} km"></i>
        <i class="qs-mark you" style="left:${pos(km)}" title="This run ${fmtNum(km, 1)} km"></i>
      </div>
      <div class="qs-rank">${rank ? `${rank.icon} ${esc(rank.title)}` : ""}</div>`;
  }

  async _fetchMissingRoads(perm) {
    try {
      const res = await fetch("/api/fetch_roads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perm }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.paths)) {
        this.mapCtrl.updateRoadPaths(data.paths);
      }
    } catch {
      // Offline or static mode: straight-line fallback remains active
    }
  }

  async _exportVideo() {
    if (!this.simData || !this.els.btnExportVideo) return;
    const btn = this.els.btnExportVideo;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "⏳ Rendering MP4...";
    try {
      const res = await fetch("/api/render_video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run: this.simData.meta?.run_name || "ga_seed0.json",
          simData: this.simData,
          duration_s: 24,
          puzzle_seed: this.puzzleSeed,
          theme: this.els.themeSelect.value || "algeria",
          camera_mode: this.mapCtrl.cameraMode || "fixed",
          map_style: this.mapCtrl.style || "vector",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Video export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const base = (this.simData.meta?.run_name || "tour").replace(/\.json$/, "");
      a.download = `${base}_${this.mapCtrl.cameraMode}_puzzle.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(`Could not export MP4: ${err.message || err}`);
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  _applyPuzzleSeed(seed, rerender = true) {
    if (!this.simData) return;
    this.puzzleSeed = seed;
    this.itemByAgency = generateAgencyDrops(this.simData.perm.length, seed);
    this.puzzleRenderer.setSeed(seed);
    this.mapCtrl.setItemAssignment(this.itemByAgency);
    if (rerender) {
      this._renderStopsTable();
      this._renderAtProgress(true);
    }
  }

  togglePlay() {
    if (!this.simData) return;
    if (this.playing) {
      this.pause();
    } else {
      if (this.progress >= this.simData.perm.length + 1) {
        this.progress = 0;
        this.lastCompletedStops = 0;
        this.els.eventFeed.innerHTML = "";
      }
      this.playing = true;
      this.lastFrameTs = null;
      this.els.btnPlayPause.textContent = "❚❚ Pause";
      this.els.btnPlayPause.classList.add("playing");
    }
  }

  pause() {
    this.playing = false;
    this.lastFrameTs = null;
    this.els.btnPlayPause.textContent = "▶ Play";
    this.els.btnPlayPause.classList.remove("playing");
  }

  resetSimulation() {
    this.pause();
    this.progress = 0;
    this.lastCompletedStops = 0;
    this.els.eventFeed.innerHTML = "";
    this.els.pickupToast.hidden = true;
    this._renderAtProgress(true);
  }

  stepBy(delta) {
    if (!this.simData) return;
    this.pause();
    const maxStep = this.simData.perm.length + 1;
    const current = Math.floor(this.progress + 1e-6);
    this.progress = Math.max(0, Math.min(maxStep, current + delta));
    this._renderAtProgress(true);
  }

  _jumpToAgency(agencyId) {
    if (!this.simData) return;
    const stopIdx = this.simData.perm.indexOf(agencyId);
    if (stopIdx < 0) return;
    this.pause();
    this.progress = stopIdx + 1;
    this._renderAtProgress(true);
  }

  _tick(ts) {
    if (this.playing && this.simData) {
      if (this.lastFrameTs !== null) {
        const dt = Math.min(0.08, (ts - this.lastFrameTs) / 1000);
        // Base pace: 1.5 stops per second at 1x speed
        const rate = 1.5 * this.speed;
        const maxProg = this.simData.perm.length + 1;
        this.progress = Math.min(maxProg, this.progress + dt * rate);
        this._renderAtProgress(false, dt, false);
        if (this.progress >= maxProg) {
          this.pause();
        }
      }
      this.lastFrameTs = ts;
    } else if (this.puzzleRenderer.flashPieces.size > 0) {
      // Keep redrawing puzzle smoothly while flash highlight decays
      const now = performance.now();
      let anyActive = false;
      for (const until of this.puzzleRenderer.flashPieces.values()) {
        if (until > now) {
          anyActive = true;
          break;
        }
      }
      if (anyActive && this.simData) {
        const completedStops = Math.min(this.simData.perm.length + 1, Math.floor(this.progress + 1e-6));
        const puzzleState = evaluatePuzzleProgress(this.simData.perm, this.itemByAgency, completedStops);
        this.puzzleRenderer.renderBoard(puzzleState);
      } else {
        this.puzzleRenderer.flashPieces.clear();
      }
    }
    requestAnimationFrame((nextTs) => this._tick(nextTs));
  }

  _renderAtProgress(forceFeedRebuild, dt = 0.016, snapCamera = true) {
    if (!this.simData) return;
    const { perm, agencies, legs, totals } = this.simData;
    const n = perm.length;

    // progress = 0: at start depot (before 1st pickup)
    // progress in (0, 1): arrived at stop 0 (1st pickup) and walking leg 0 -> stop 1
    // Wait: let's define:
    // At progress = 0: 0 stops collected, standing at perm[0]
    // At progress = 1: stop #1 (perm[0]) collected! Walking leg 0 toward perm[1] as progress goes 1 -> 2
    // Actually even cleaner:
    //   completedStops = floor(progress)
    //   If progress === 0: completedStops = 0, courier standing at perm[0] (legIndex = 0, legFraction = 0)
    //   If 0 < progress < 1: pickup at perm[0] happens at progress >= 1? Wait: if pickup at stop 1 happens at progress = 1, then leg 0 (perm[0] -> perm[1]) happens during [0..1] or [1..2]?
    // Let's make it super intuitive:
    //   progress = 0 -> Before start, 0 pieces collected, courier at perm[0].
    //   Step 0->1 -> Courier collects depot piece at perm[0] immediately when starting (or arrives at stop 1 at progress=1)!
    //   Wait: if leg 0 goes perm[0] -> perm[1], then:
    //     - At progress = 0: standing at perm[0], 0 pickups.
    //     - As soon as you step to 1 (or pass 0.01): wait, if perm[0] is Stop #1, let's collect perm[0] at progress >= 1? No, then leg 0 (perm[0]->perm[1]) ends at perm[1] (Stop #2)!
    //   Let's check:
    //     - If `completedStops = 1` means perm[0] collected (Stop #1), and `progress` in `[1..2]` walks leg 0 (`perm[0] -> perm[1]`), then at `progress = 2`, `completedStops = 2` (perm[1] collected).
    //     - And at `progress = n` (`201`), `completedStops = 201` (all 201 pickups done!), and `progress` in `[201..202]` walks the return leg `perm[200] -> perm[0]`!
    //     - What about `progress` in `[0..1]`? Let's make `0 -> 1` a brief departure/depot check-in at `perm[0]` (instantaneous on step, or 0.35s on play) OR start with `completedStops = min(n, floor(progress))` and:
    //       - For `progress < 1`: courier at `perm[0]` preparing departure (`legIndex = 0, legFraction = 0`).
    //       - For `1 <= progress < n + 1`: `legIndex = floor(progress) - 1`, `legFraction = progress - floor(progress)`.
    //       - For `progress >= n + 1`: tour finished back at `perm[0]`!
    //   Let's verify that!
    //   - `progress = 0`: Stop 0 / 201, 0 km, 0/196 pieces.
    //   - Click Step Forward (`progress = 1`): Collects Stop #1 (`perm[0]`)! 0.0 km traveled yet, 1st agency piece collected!
    //   - Click Step Forward (`progress = 2`): Walks leg 0 (`perm[0] -> perm[1]`) and collects Stop #2 (`perm[1]`)!
    //   - ...
    //   - `progress = 201`: Collects Stop #201 (`perm[200]`)! All 201 pickups done (196/196 puzzle pieces + 5 specials)!
    //   - `progress = 202`: Walks closing return leg (`perm[200] -> perm[0]`) back to depot! Total distance = exact `15,567.49 km`!
    //   That is 100% consistent, intuitive, and exact!

    const maxProg = n + 1;
    const clamped = Math.max(0, Math.min(maxProg, this.progress));
    const completedStops = Math.floor(clamped + 1e-6);

    let legIndex = 0;
    let legFraction = 0;
    if (clamped >= 1 && clamped < maxProg) {
      legIndex = Math.min(n - 1, completedStops - 1);
      legFraction = clamped - completedStops;
    } else if (clamped >= maxProg) {
      legIndex = n;
      legFraction = 0;
    }

    // Continuous traveled distance & time
    let distSoFar = 0;
    let osrmSoFar = 0;
    let etaSoFar = 0;
    if (completedStops >= 2) {
      const doneLegs = Math.min(n, completedStops - 1);
      distSoFar = legs[doneLegs - 1].cum_dist_km;
      osrmSoFar = legs[doneLegs - 1].cum_osrm_dur_s;
      etaSoFar = legs[doneLegs - 1].cum_eta_dur_s;
    }
    if (clamped >= 1 && clamped < maxProg && legIndex < n) {
      const activeLeg = legs[legIndex];
      distSoFar += activeLeg.dist_km * legFraction;
      osrmSoFar += activeLeg.osrm_dur_s * legFraction;
      etaSoFar += activeLeg.eta_dur_s * legFraction;
    }

    const pickupStops = Math.min(n, completedStops);
    const puzzleState = evaluatePuzzleProgress(perm, this.itemByAgency, pickupStops);

    // Detect newly reached stops to trigger flashes, toast, and feed
    if (forceFeedRebuild) {
      this._rebuildFeedUpTo(pickupStops);
      this.lastCompletedStops = completedStops;
    } else if (completedStops > this.lastCompletedStops) {
      for (let s = this.lastCompletedStops + 1; s <= completedStops; s++) {
        if (s <= n) {
          this._onArriveAtStop(s, puzzleState);
        }
      }
      this.lastCompletedStops = completedStops;
    }

    // Update Map
    this.mapCtrl.updateProgress({ completedStops, legIndex, legFraction, dt, snapCamera });

    // Update Puzzle Board & Tray & Special Slots
    this.puzzleRenderer.renderBoard(puzzleState);
    this.puzzleRenderer.renderLooseTray(puzzleState, this.itemByAgency, perm, pickupStops);
    this._renderSpecialSlots(puzzleState.specialFound);

    // Update Scrubber & HUD
    this.els.stepScrubber.value = String(completedStops);
    this.els.scrubberLabel.textContent =
      completedStops > n ? `Returned (${n}/${n})` : `Stop ${pickupStops} / ${n}`;

    if (completedStops === 0) {
      this.els.activeLegBadge.textContent = "At Starting Depot";
      this.els.hudLegStats.textContent = "0.0 km";
      this.els.hudRouteText.textContent = `Start: ${agencies[perm[0]].name}`;
      this.els.hudSubText.textContent = `${agencies[perm[0]].wilaya_code} - ${agencies[perm[0]].wilaya_name}`;
    } else if (completedStops >= maxProg) {
      this.els.activeLegBadge.textContent = "Tour Complete!";
      this.els.hudLegStats.textContent = `${totals.total_dist_km.toLocaleString(undefined, { maximumFractionDigits: 1 })} km total`;
      this.els.hudRouteText.textContent = `Returned to ${agencies[perm[0]].name}`;
      this.els.hudSubText.textContent = `All ${n} agencies visited & 196 puzzle pieces chained!`;
    } else {
      const leg = legs[legIndex];
      const fromAg = agencies[leg.from_id];
      const toAg = agencies[leg.to_id];
      this.els.activeLegBadge.textContent = leg.is_return ? "Return Leg" : `Leg ${legIndex + 1} / ${n}`;
      this.els.hudLegStats.textContent = `${leg.dist_km.toFixed(1)} km • ${formatHours(leg.osrm_dur_s)} (${leg.speed_kmh} km/h)`;
      this.els.hudRouteText.textContent = `${fromAg.wilaya_name} → ${toAg.wilaya_name}`;
      this.els.hudSubText.textContent = `${fromAg.name} → ${toAg.name}`;
    }

    // Update KPI cards & pills
    const distPct = totals.total_dist_km > 0 ? (distSoFar / totals.total_dist_km) * 100 : 0;
    this.els.kpiDist.textContent = `${distSoFar.toLocaleString(undefined, { maximumFractionDigits: 1 })} km`;
    this.els.kpiDistTotal.textContent = `of ${totals.total_dist_km.toLocaleString(undefined, { maximumFractionDigits: 1 })} km (${distPct.toFixed(1)}%)`;

    this.els.kpiDur.textContent = formatHours(osrmSoFar);
    this.els.kpiEta.textContent = totals.has_eta
      ? `ETA: ${formatHours(etaSoFar)} / ${formatHours(totals.total_eta_dur_s)}`
      : `Total OSRM: ${formatHours(totals.total_osrm_dur_s)}`;

    this.els.kpiChains.textContent = `${puzzleState.chains.length} active`;
    this.els.kpiLargestChain.textContent = `Largest chain: ${puzzleState.largestChain} pcs`;

    const visitedWilayas = new Set();
    for (let i = 0; i < pickupStops; i++) {
      visitedWilayas.add(agencies[perm[i]].wilaya_code);
    }
    this.els.kpiAgencies.textContent = `${pickupStops} / ${n}`;
    this.els.kpiWilayas.textContent = `${visitedWilayas.size} / ${totals.n_wilayas} wilayas covered`;

    const pctPuzzle = ((puzzleState.collectedCount / PUZZLE_PIECES_COUNT) * 100).toFixed(1);
    this.els.puzzleStatePill.textContent = `${puzzleState.collectedCount} / ${PUZZLE_PIECES_COUNT} pcs (${pctPuzzle}%)`;
    this.els.looseCountBadge.textContent = `${puzzleState.loosePieces.length} waiting`;
    this.els.specialCountBadge.textContent = `${puzzleState.specialFound.length} / ${SPECIAL_ITEMS.length}`;
    this.els.completeBanner.hidden = !(puzzleState.isComplete && completedStops >= n);

    // Highlight active row in stops table
    const activeRow = this.els.stopsTableBody.querySelector("tr.active-stop");
    if (activeRow) activeRow.classList.remove("active-stop");
    if (pickupStops > 0) {
      const targetRow = this.els.stopsTableBody.querySelector(`tr[data-stop="${pickupStops - 1}"]`);
      if (targetRow) targetRow.classList.add("active-stop");
    }
  }

  _onArriveAtStop(stopNumber, currentPuzzleState) {
    const stepIdx = stopNumber - 1;
    const { perm, agencies } = this.simData;
    const ag = agencies[perm[stepIdx]];
    const stepState = evaluatePuzzleProgress(perm, this.itemByAgency, stopNumber);
    const ev = stepState.lastEvent;
    if (!ev) return;

    if (ev.type === "merge" || ev.type === "new_chain" || ev.type === "attach") {
      const root = stepState.rootOfPiece.get(ev.drop.pieceIndex);
      const chain = stepState.chains.find((c) => c.root === root);
      if (chain && ev.type === "merge") {
        this.puzzleRenderer.triggerFlash(chain.members, 850);
      } else {
        this.puzzleRenderer.triggerFlash([ev.drop.pieceIndex], 700);
      }
    }

    this._prependFeedRow(stopNumber, ag, ev);

    // Show toast for significant events (or all events at slower speeds)
    if (ev.type === "special" || ev.type === "merge" || ev.type === "new_chain" || this.speed <= 2) {
      this._showToast(stopNumber, ag, ev);
    }
  }

  _formatEventDescription(ev) {
    if (ev.type === "special") {
      return `${ev.drop.icon} <strong>${ev.drop.title}</strong> — ${ev.drop.desc}`;
    }
    const coord = `(${ev.drop.row + 1}, ${ev.drop.col + 1})`;
    if (ev.type === "loose") {
      return `Piece ${coord} placed in <strong>Loose Tray</strong> (no neighbors yet)`;
    }
    if (ev.type === "new_chain") {
      return `Piece ${coord} linked with loose piece → <strong>New Chain (${ev.chainSize} pcs)</strong>!`;
    }
    if (ev.type === "merge") {
      return `Piece ${coord} bridged ${ev.mergedChains} groups → <strong>CHAIN MERGE (${ev.chainSize} pcs)</strong>!`;
    }
    return `Piece ${coord} snapped onto chain (<strong>${ev.chainSize} pcs</strong>)`;
  }

  _prependFeedRow(stopNumber, ag, ev) {
    const row = document.createElement("div");
    row.className = `feed-item ${ev.type}`;
    row.innerHTML = `
      <div>
        <strong>#${stopNumber}</strong> ${ag.name} <span style="color:#94a3b8">(${ag.wilaya_name})</span>
        <div>${this._formatEventDescription(ev)}</div>
      </div>
      <span class="mono" style="color:#94a3b8; white-space:nowrap;">${ag.brand}</span>
    `;
    this.els.eventFeed.prepend(row);
    while (this.els.eventFeed.children.length > 60) {
      this.els.eventFeed.removeChild(this.els.eventFeed.lastChild);
    }
  }

  _rebuildFeedUpTo(pickupStops) {
    this.els.eventFeed.innerHTML = "";
    const { perm, agencies } = this.simData;
    const start = Math.max(1, pickupStops - 40);
    for (let s = start; s <= pickupStops; s++) {
      const ag = agencies[perm[s - 1]];
      const st = evaluatePuzzleProgress(perm, this.itemByAgency, s);
      if (st.lastEvent) this._prependFeedRow(s, ag, st.lastEvent);
    }
  }

  _showToast(stopNumber, ag, ev) {
    const toast = this.els.pickupToast;
    toast.className = `pickup-toast ${ev.type === "merge" ? "merge" : ev.type === "special" ? "special" : ""}`;
    toast.innerHTML = `
      <div style="font-size:10.5px; color:#94a3b8;">Stop #${stopNumber} • ${ag.wilaya_name}</div>
      <div style="font-size:12px; margin-top:2px;">${this._formatEventDescription(ev)}</div>
    `;
    toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2400);
  }

  _renderSpecialSlots(foundList) {
    const foundMap = new Map(foundList.map((item) => [item.key, item]));
    this.els.specialSlots.innerHTML = "";
    for (const sp of SPECIAL_ITEMS) {
      const hit = foundMap.get(sp.key);
      const div = document.createElement("div");
      div.className = `special-slot ${hit ? "found" : ""}`;
      div.title = hit ? `${sp.title}: ${sp.desc} (Stop #${hit.step + 1})` : `${sp.title} (Not found yet)`;
      div.innerHTML = `
        <div class="sp-icon">${sp.icon}</div>
        <div class="sp-lbl">${sp.title}</div>
      `;
      this.els.specialSlots.appendChild(div);
    }
  }

  _renderGAMetadata() {
    const { meta, totals } = this.simData;
    const chips = [
      ["Model", this.catalog?.runs.find((r) => r.filename === meta.run_name)?.label ?? meta.label ?? meta.run_name],
      ["Objective", `${meta.objective.toUpperCase()} (${meta.unit})`],
      ["Seed", meta.seed ?? "—"],
      ["Evaluations", meta.n_evals ? `${Number(meta.n_evals).toLocaleString()}` : "—"],
      ["Runtime", typeof meta.runtime_s === "number" ? `${meta.runtime_s.toFixed(3)} s` : "—"],
      ["Pop / Tourney", meta.pop_size ? `${meta.pop_size} / k=${meta.tournament_k}` : "—"],
      ["Crossover / Mut", meta.mutation ? `OX1 (${meta.pc}) + ${meta.mutation} (${meta.pm})` : "—"],
      [
        "Final Cost",
        meta.objective === "dur"
          ? formatHours(totals.total_osrm_dur_s)
          : `${totals.total_dist_km.toLocaleString(undefined, { maximumFractionDigits: 2 })} km`,
      ],
    ];
    this.els.gaMetaGrid.innerHTML = chips
      .map(([k, v]) => `<div class="ga-chip"><span>${k}</span><strong class="mono">${v}</strong></div>`)
      .join("");
  }

  _renderAnalyticsTab() {
    const { totals, agencies } = this.simData;
    const longest = totals.longest_leg;
    const shortest = totals.shortest_leg;
    const brands = Object.entries(totals.brand_counts)
      .sort((a, b) => b[1] - a[1])
      .map(([b, c]) => `<span class="pill pill-muted">${b}: ${c}</span>`)
      .join(" ");

    this.els.analyticsSummary.innerHTML = `
      <span class="pill pill-sky">Longest leg: ${longest.dist_km.toFixed(1)} km (${agencies[longest.from_id].wilaya_name} → ${agencies[longest.to_id].wilaya_name})</span>
      <span class="pill pill-muted">Shortest leg: ${shortest.dist_km.toFixed(2)} km</span>
      <span class="pill pill-muted">Avg Speed OSRM: ${totals.avg_speed_osrm_kmh} km/h | ETA: ${totals.avg_speed_eta_kmh} km/h</span>
      <div style="width:100%; display:flex; flex-wrap:wrap; gap:5px; margin-top:2px;">${brands}</div>
    `;
    this._renderStopsTable();
  }

  _renderStopsTable() {
    const { perm, agencies, legs } = this.simData;
    const rows = perm.map((agId, idx) => {
      const ag = agencies[agId];
      const drop = this.itemByAgency.get(agId);
      const dropLabel = drop
        ? drop.kind === "piece"
          ? `Piece (${drop.row + 1},${drop.col + 1})`
          : `${drop.icon} ${drop.title}`
        : "";
      const legKm = idx === 0 ? 0 : legs[idx - 1].dist_km;
      const cumKm = idx === 0 ? 0 : legs[idx - 1].cum_dist_km;
      return `
        <tr data-stop="${idx}">
          <td class="mono">${idx + 1}</td>
          <td>${ag.name}</td>
          <td>${ag.wilaya_code} - ${ag.wilaya_name}</td>
          <td class="mono">${dropLabel}</td>
          <td class="mono">${legKm.toFixed(1)}</td>
          <td class="mono">${cumKm.toFixed(1)}</td>
        </tr>
      `;
    });
    this.els.stopsTableBody.innerHTML = rows.join("");

    this.els.stopsTableBody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const stopIdx = parseInt(tr.dataset.stop, 10);
        this.pause();
        this.progress = stopIdx + 1;
        this._renderAtProgress(true);
      });
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__puzzleApp = new PuzzleTourApp();
});
