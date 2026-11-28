/**
 * GA Convergence & Diagnostics Chart Renderer (Canvas HiDPI)
 */
export class ConvergenceChart {
  constructor(canvas, tooltipEl) {
    this.canvas = canvas;
    this.tooltipEl = tooltipEl;
    this.history = [];
    this.unit = "km";
    this.objective = "dist";
    this.hoverIdx = null;
    this.points = [];
    this.xKind = "evals"; // "evals" or "seconds"
    this.refs = null; // { lb, ref } in display units (km or h)

    this._bindEvents();
  }

  setData(history, objective = "dist", unit = "km", opts = {}) {
    this.history = Array.isArray(history) ? history : [];
    this.objective = objective;
    this.unit = objective === "dur" ? "h" : unit || "km";
    this.xKind = opts.xKind || "evals";
    this.refs = opts.refs || null;
    this.hoverIdx = null;
    this.render();
  }

  _bindEvents() {
    this.canvas.addEventListener("mousemove", (e) => {
      if (!this.points.length) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < this.points.length; i++) {
        const d = Math.abs(this.points[i].cx - x);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      this.hoverIdx = bestIdx;
      this.render();
      this._showTooltip(e.clientX - rect.left, e.clientY - rect.top, this.points[bestIdx]);
    });

    this.canvas.addEventListener("mouseleave", () => {
      this.hoverIdx = null;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
      this.render();
    });
  }

  _showTooltip(mx, my, pt) {
    if (!this.tooltipEl || !pt) return;
    const initCost = this.points[0]?.val ?? pt.val;
    const impr = initCost > 0 ? ((initCost - pt.val) / initCost) * 100 : 0;
    this.tooltipEl.hidden = false;
    this.tooltipEl.innerHTML = `
      <div class="tt-title">${this.xKind === "seconds" ? `t = ${pt.ev.toFixed(1)} s` : `Eval ${Math.round(pt.ev).toLocaleString()}`}</div>
      <div class="tt-val">${pt.val.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${this.unit}</div>
      <div class="tt-sub">-${impr.toFixed(1)}% vs initial</div>
    `;
    const w = this.canvas.clientWidth;
    const left = Math.min(Math.max(8, mx + 12), Math.max(8, w - 150));
    const top = Math.max(8, my - 46);
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  render() {
    const canvas = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 480;
    const h = canvas.clientHeight || 200;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!this.history.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No convergence history in this run payload", w / 2, h / 2);
      this.points = [];
      return;
    }

    const scale = this.objective === "dur" ? 3600 : 1;
    const pad = { top: 18, right: 16, bottom: 28, left: 54 };
    const plotW = Math.max(40, w - pad.left - pad.right);
    const plotH = Math.max(40, h - pad.top - pad.bottom);

    // Downsample if huge while preserving endpoints
    const raw = this.history;
    const maxPts = 260;
    const stride = raw.length > maxPts ? Math.ceil(raw.length / maxPts) : 1;
    const sampled = [];
    for (let i = 0; i < raw.length; i += stride) {
      sampled.push({ ev: raw[i][0], val: raw[i][1] / scale });
    }
    const last = raw[raw.length - 1];
    if (sampled[sampled.length - 1].ev !== last[0]) {
      sampled.push({ ev: last[0], val: last[1] / scale });
    }

    const minEv = sampled[0].ev;
    const maxEv = Math.max(minEv + 1, sampled[sampled.length - 1].ev);
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const p of sampled) {
      if (p.val < minVal) minVal = p.val;
      if (p.val > maxVal) maxVal = p.val;
    }
    if (this.refs) {
      for (const v of [this.refs.lb, this.refs.ref]) {
        if (typeof v === "number" && v > 0) {
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
    }
    // Random initial tours cost 5-8x more than the final tour: zoom on the part that matters.
    let clipped = false;
    if (minVal > 0 && maxVal > minVal * 1.6) {
      maxVal = minVal * 1.6;
      clipped = true;
    }
    const valSpan = Math.max(1e-6, maxVal - minVal);
    const yMin = Math.max(0, minVal - valSpan * 0.06);
    const yMax = maxVal + valSpan * 0.06;

    const toX = (ev) => pad.left + ((ev - minEv) / (maxEv - minEv)) * plotW;
    const toY = (v) => pad.top + (1 - (Math.min(v, yMax) - yMin) / (yMax - yMin)) * plotH;

    // Gridlines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#94a3b8";

    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const frac = i / yTicks;
      const val = yMin + frac * (yMax - yMin);
      const y = toY(val);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const lbl = val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val.toFixed(0);
      ctx.fillText(lbl, pad.left - 6, y);
    }

    const xTicks = 4;
    for (let i = 0; i <= xTicks; i++) {
      const ev = minEv + (i / xTicks) * (maxEv - minEv);
      const x = toX(ev);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
      ctx.textAlign = i === 0 ? "left" : i === xTicks ? "right" : "center";
      ctx.textBaseline = "top";
      const lbl = this.xKind === "seconds" ? `${ev.toFixed(0)}s` : ev >= 1000 ? `${Math.round(ev / 1000)}k` : `${Math.round(ev)}`;
      ctx.fillText(lbl, x, pad.top + plotH + 6);
    }

    if (clipped) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.75)";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("y zoomed on the final 60%: the random start is above the top edge", pad.left + 6, pad.top + 2);
    }

    if (this.refs) {
      const drawRef = (v, color, text) => {
        if (typeof v !== "number" || !(v > 0)) return;
        const y = toY(v);
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + plotW, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(text, pad.left + plotW - 2, y - 2);
        ctx.restore();
      };
      drawRef(this.refs.lb, "#22c55e", `LB ${this.refs.lb.toFixed(0)}`);
      drawRef(this.refs.ref, "#f59e0b", `REF ${this.refs.ref.toFixed(0)}`);
    }

    this.points = sampled.map((p) => ({
      ...p,
      cx: toX(p.ev),
      cy: toY(p.val),
    }));

    // Gradient area fill
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.34)");
    grad.addColorStop(1, "rgba(56, 189, 248, 0.02)");

    ctx.beginPath();
    ctx.moveTo(this.points[0].cx, pad.top + plotH);
    for (const pt of this.points) ctx.lineTo(pt.cx, pt.cy);
    ctx.lineTo(this.points[this.points.length - 1].cx, pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Curve stroke
    ctx.beginPath();
    for (let i = 0; i < this.points.length; i++) {
      const pt = this.points[i];
      if (i === 0) ctx.moveTo(pt.cx, pt.cy);
      else ctx.lineTo(pt.cx, pt.cy);
    }
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Final point marker
    const endPt = this.points[this.points.length - 1];
    ctx.beginPath();
    ctx.arc(endPt.cx, endPt.cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();

    // Hover crosshair
    if (this.hoverIdx !== null && this.points[this.hoverIdx]) {
      const hp = this.points[this.hoverIdx];
      ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(hp.cx, pad.top);
      ctx.lineTo(hp.cx, pad.top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(hp.cx, hp.cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#fbbf24";
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}
