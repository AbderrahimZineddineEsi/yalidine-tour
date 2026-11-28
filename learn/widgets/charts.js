/**
 * Clean HiDPI Canvas charts and interactive Project Pipeline SVG diagram.
 */

function themeColors() {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  return {
    bg: isLight ? "#ffffff" : "#111827",
    grid: isLight ? "rgba(148,163,184,0.28)" : "rgba(148,163,184,0.16)",
    text: isLight ? "#0f172a" : "#e2e8f0",
    muted: isLight ? "#64748b" : "#94a3b8",
    accent: isLight ? "#0284c7" : "#38bdf8",
    accent2: isLight ? "#d97706" : "#fbbf24",
    green: isLight ? "#16a34a" : "#4ade80",
  };
}

export function drawGroupedBarChart(canvas, { labels, series, yLabel = "", title = "" }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || 240;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const padL = 48;
  const padR = 16;
  const padT = title ? 32 : 18;
  const padB = 42;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);

  let maxVal = 0;
  for (const s of series) {
    for (const v of s.values) maxVal = Math.max(maxVal, v);
  }
  maxVal = maxVal > 0 ? maxVal * 1.12 : 1;

  // Gridlines
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.fillStyle = c.muted;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    const val = (maxVal * i) / 4;
    const y = padT + plotH - (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillText(val >= 10 ? val.toFixed(0) : val.toFixed(1), padL - 6, y);
  }

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }

  // Legend
  let lx = w - padR;
  ctx.font = "11px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  for (let si = series.length - 1; si >= 0; si--) {
    const s = series[si];
    ctx.fillStyle = c.text;
    ctx.fillText(s.name, lx, 14);
    const textW = ctx.measureText(s.name).width;
    ctx.fillStyle = s.color;
    ctx.fillRect(lx - textW - 14, 9, 10, 10);
    lx -= textW + 26;
  }

  const nGroups = labels.length;
  const nSeries = series.length;
  const groupW = plotW / Math.max(1, nGroups);
  const barW = Math.max(4, Math.min(26, (groupW * 0.72) / Math.max(1, nSeries)));

  for (let gi = 0; gi < nGroups; gi++) {
    const gx = padL + gi * groupW + (groupW - barW * nSeries) / 2;
    for (let si = 0; si < nSeries; si++) {
      const v = series[si].values[gi] || 0;
      const bh = (v / maxVal) * plotH;
      const bx = gx + si * barW;
      const by = padT + plotH - bh;
      ctx.fillStyle = series[si].color;
      ctx.fillRect(bx, by, barW - 2, bh);
    }
    ctx.fillStyle = c.muted;
    ctx.font = "10.5px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(labels[gi], padL + (gi + 0.5) * groupW, padT + plotH + 8);
  }

  if (yLabel) {
    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

export function drawScatterPlot(
  canvas,
  { points, xLabel = "", yLabel = "", title = "", diagLine = true, maxPoints = 2500 }
) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || 260;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  if (!points || !points.length) return;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of points) {
    minV = Math.min(minV, p.x, p.y);
    maxV = Math.max(maxV, p.x, p.y);
  }
  minV = Math.min(0, minV);
  maxV = maxV > minV ? maxV * 1.05 : minV + 1;

  const padL = 52;
  const padR = 16;
  const padT = 30;
  const padB = 38;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const mapX = (x) => padL + ((x - minV) / (maxV - minV)) * plotW;
  const mapY = (y) => padT + plotH - ((y - minV) / (maxV - minV)) * plotH;

  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.font = "10.5px JetBrains Mono, monospace";
  for (let i = 0; i <= 4; i++) {
    const val = minV + ((maxV - minV) * i) / 4;
    const py = padT + plotH - (plotH * i) / 4;
    const px = padL + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.round(val).toLocaleString(), padL - 6, py);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(Math.round(val).toLocaleString(), px, padT + plotH + 6);
  }

  if (diagLine) {
    ctx.save();
    ctx.strokeStyle = c.accent2;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mapX(minV), mapY(minV));
    ctx.lineTo(mapX(maxV), mapY(maxV));
    ctx.stroke();
    ctx.restore();
  }

  const stride = Math.max(1, Math.floor(points.length / maxPoints));
  for (let i = 0; i < points.length; i += stride) {
    const p = points[i];
    ctx.fillStyle = p.color || c.accent;
    ctx.globalAlpha = p.alpha || 0.45;
    ctx.beginPath();
    ctx.arc(mapX(p.x), mapY(p.y), p.r || 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }
  if (xLabel) {
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padL + plotW / 2, padT + plotH + 22);
  }
  if (yLabel) {
    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

export function drawHorizontalBarChart(canvas, { items, xLabel = "", title = "", refVal = null }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || Math.max(220, items.length * 26 + 56);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  if (!items || !items.length) return;
  const maxVal = Math.max(1e-6, ...items.map((it) => it.value), refVal || 0) * 1.1;
  const padL = 138;
  const padR = 54;
  const padT = 30;
  const padB = 28;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const rowH = plotH / items.length;

  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const px = padL + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + plotH);
    ctx.stroke();
  }

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, 12, 14);
  }

  items.forEach((it, idx) => {
    const cy = padT + idx * rowH;
    const bh = Math.max(8, rowH * 0.62);
    const by = cy + (rowH - bh) / 2;
    const bw = Math.max(2, (it.value / maxVal) * plotW);

    ctx.fillStyle = c.text;
    ctx.font = "11.5px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(it.label, padL - 8, cy + rowH / 2);

    ctx.fillStyle = it.color || c.accent;
    ctx.fillRect(padL, by, bw, bh);

    ctx.fillStyle = c.muted;
    ctx.font = "11px JetBrains Mono, monospace";
    ctx.textAlign = "left";
    ctx.fillText(it.valueText || it.value.toFixed(2), padL + bw + 6, cy + rowH / 2);
  });

  if (xLabel) {
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padL + plotW / 2, h - 10);
  }
}

export function drawBoxPlot(canvas, { groups, hLines = [], title = "", yLabel = "" }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || 260;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);
  if (!groups || !groups.length) return;

  let minY = Infinity, maxY = -Infinity;
  const stats = groups.map((g) => {
    const s = [...g.values].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
    const min = s[0], q1 = q(0.25), med = q(0.5), q3 = q(0.75), max = s[s.length - 1];
    minY = Math.min(minY, min);
    maxY = Math.max(maxY, max);
    return { ...g, min, q1, med, q3, max };
  });
  for (const hl of hLines) {
    minY = Math.min(minY, hl.y);
    maxY = Math.max(maxY, hl.y);
  }
  const padSpan = Math.max(10, (maxY - minY) * 0.08);
  minY -= padSpan;
  maxY += padSpan;

  const padL = 58, padR = 16, padT = 30, padB = 40;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const mapY = (y) => padT + plotH - ((y - minY) / (maxY - minY)) * plotH;

  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.font = "10.5px JetBrains Mono, monospace";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const py = padT + plotH - (plotH * i) / 4;
    ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + plotW, py); ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.round(val).toLocaleString(), padL - 6, py);
  }

  for (const hl of hLines) {
    const py = mapY(hl.y);
    ctx.save();
    ctx.strokeStyle = hl.color || c.accent2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + plotW, py); ctx.stroke();
    ctx.fillStyle = hl.color || c.accent2;
    ctx.font = "600 10.5px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(hl.label, padL + plotW - 4, py - 8);
    ctx.restore();
  }

  const slotW = plotW / stats.length;
  const boxW = Math.min(44, slotW * 0.48);
  stats.forEach((st, idx) => {
    const cx = padL + (idx + 0.5) * slotW;
    ctx.strokeStyle = st.color || c.accent;
    ctx.lineWidth = 1.6;
    // Whisker
    ctx.beginPath(); ctx.moveTo(cx, mapY(st.min)); ctx.lineTo(cx, mapY(st.max)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - boxW * 0.28, mapY(st.min)); ctx.lineTo(cx + boxW * 0.28, mapY(st.min)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - boxW * 0.28, mapY(st.max)); ctx.lineTo(cx + boxW * 0.28, mapY(st.max)); ctx.stroke();

    // Box
    const top = mapY(st.q3), bot = mapY(st.q1);
    ctx.fillStyle = st.color || c.accent;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(cx - boxW / 2, top, boxW, Math.max(2, bot - top));
    ctx.globalAlpha = 1.0;
    ctx.strokeRect(cx - boxW / 2, top, boxW, Math.max(2, bot - top));

    // Median line
    ctx.strokeStyle = c.text;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx - boxW / 2, mapY(st.med)); ctx.lineTo(cx + boxW / 2, mapY(st.med)); ctx.stroke();

    ctx.fillStyle = c.text;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(st.label, cx, padT + plotH + 10);
  });

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }
  if (yLabel) {
    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

export function drawBandCurveChart(canvas, { series, hLines = [], title = "", yMin = null, yMax = null }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || 260;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of series) {
    for (const [x, y] of s.meanPts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    for (const [, y] of s.upperPts) maxY = Math.max(maxY, y);
    for (const [, y] of s.lowerPts) minY = Math.min(minY, y);
  }
  if (yMin !== null) minY = yMin;
  if (yMax !== null) maxY = yMax;

  const padL = 56, padR = 16, padT = 32, padB = 36;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const mapX = (x) => padL + ((x - minX) / Math.max(1, maxX - minX)) * plotW;
  const mapY = (y) => padT + plotH - ((Math.max(minY, Math.min(maxY, y)) - minY) / Math.max(1, maxY - minY)) * plotH;

  ctx.strokeStyle = c.grid;
  ctx.font = "10.5px JetBrains Mono, monospace";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const py = padT + plotH - (plotH * i) / 4;
    ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + plotW, py); ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.round(val).toLocaleString(), padL - 6, py);
  }

  for (const hl of hLines) {
    const py = mapY(hl.y);
    ctx.save();
    ctx.strokeStyle = hl.color || c.accent2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + plotW, py); ctx.stroke();
    ctx.fillStyle = hl.color || c.accent2;
    ctx.font = "600 10.5px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(hl.label, padL + plotW - 4, py - 8);
    ctx.restore();
  }

  for (const s of series) {
    // Shaded ±1 std band
    ctx.save();
    ctx.fillStyle = s.color;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    s.upperPts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(mapX(x), mapY(y));
      else ctx.lineTo(mapX(x), mapY(y));
    });
    for (let idx = s.lowerPts.length - 1; idx >= 0; idx--) {
      const [x, y] = s.lowerPts[idx];
      ctx.lineTo(mapX(x), mapY(y));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    s.meanPts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(mapX(x), mapY(y));
      else ctx.lineTo(mapX(x), mapY(y));
    });
    ctx.stroke();
    ctx.restore();
  }

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }
  let lx = w - padR;
  ctx.font = "11px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  for (let si = series.length - 1; si >= 0; si--) {
    const s = series[si];
    ctx.fillStyle = c.text;
    ctx.fillText(s.name, lx, 14);
    const tw = ctx.measureText(s.name).width;
    ctx.fillStyle = s.color;
    ctx.fillRect(lx - tw - 14, 9, 10, 10);
    lx -= tw + 22;
  }
}

export function drawNumericHistogram(canvas, values, { bins = 18, highlightVal = null, highlightLabel = "", xLabel = "", title = "" }) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 460;
  const h = canvas.clientHeight || 220;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  if (!values || !values.length) return;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const v of values) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (Math.abs(maxV - minV) < 1e-9) {
    minV -= 1;
    maxV += 1;
  }

  const counts = new Array(bins).fill(0);
  const span = maxV - minV;
  for (const v of values) {
    let idx = Math.floor(((v - minV) / span) * bins);
    if (idx >= bins) idx = bins - 1;
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  }
  const maxCount = Math.max(1, ...counts);

  const padL = 44;
  const padR = 16;
  const padT = 30;
  const padB = 38;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);

  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.font = "10.5px JetBrains Mono, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.round((maxCount * i) / 4), padL - 6, y);
  }

  const barW = plotW / bins;
  for (let i = 0; i < bins; i++) {
    const bh = (counts[i] / maxCount) * plotH;
    const bx = padL + i * barW;
    const by = padT + plotH - bh;
    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.78;
    ctx.fillRect(bx + 1, by, Math.max(2, barW - 2), bh);
    ctx.globalAlpha = 1.0;
  }

  if (highlightVal !== null) {
    const hx = padL + ((highlightVal - minV) / span) * plotW;
    ctx.save();
    ctx.strokeStyle = c.green;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, padT);
    ctx.lineTo(hx, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = c.green;
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.textAlign = hx > padL + plotW * 0.65 ? "right" : "left";
    ctx.fillText(highlightLabel || highlightVal.toFixed(1), hx + (hx > padL + plotW * 0.65 ? -5 : 5), padT + 10);
    ctx.restore();
  }

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }

  ctx.fillStyle = c.muted;
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.textAlign = "left";
  ctx.fillText(minV.toFixed(0), padL, padT + plotH + 14);
  ctx.textAlign = "right";
  ctx.fillText(maxV.toFixed(0), padL + plotW, padT + plotH + 14);
  if (xLabel) {
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padL + plotW / 2, padT + plotH + 26);
  }
}

export function drawLineChart(
  canvas,
  { series, hLines = [], xLabel = "", yLabel = "", title = "", yMin = null, yMax = null }
) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 480;
  const h = canvas.clientHeight || 240;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = themeColors();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of series) {
    for (const [x, y] of s.points || []) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  for (const hl of hLines) {
    if (hl.y < minY) minY = hl.y;
    if (hl.y > maxY) maxY = hl.y;
  }
  if (!Number.isFinite(minX)) return;
  if (yMin !== null) minY = yMin;
  if (yMax !== null) maxY = yMax;
  if (Math.abs(maxX - minX) < 1e-9) maxX = minX + 1;
  if (Math.abs(maxY - minY) < 1e-9) maxY = minY + 1;

  const padL = 56;
  const padR = 16;
  const padT = 32;
  const padB = 38;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const mapX = (x) => padL + ((x - minX) / (maxX - minX)) * plotW;
  const mapY = (y) => padT + plotH - ((y - minY) / (maxY - minY)) * plotH;

  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.font = "10.5px JetBrains Mono, monospace";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const py = padT + plotH - (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(val >= 100 ? Math.round(val).toLocaleString() : val.toFixed(2), padL - 6, py);
  }

  for (const hl of hLines) {
    const py = mapY(hl.y);
    if (py >= padT && py <= padT + plotH) {
      ctx.save();
      ctx.strokeStyle = hl.color || c.accent2;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + plotW, py);
      ctx.stroke();
      ctx.fillStyle = hl.color || c.accent2;
      ctx.font = "600 10.5px Inter, system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(hl.label, padL + plotW - 4, py - 8);
      ctx.restore();
    }
  }

  for (const s of series) {
    const pts = s.points || [];
    if (pts.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = s.color || c.accent;
    ctx.lineWidth = s.width || 2.1;
    ctx.beginPath();
    pts.forEach(([x, y], idx) => {
      const px = mapX(x);
      const py = mapY(y);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  if (title) {
    ctx.fillStyle = c.text;
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(title, padL, 14);
  }

  // Legend
  let lx = w - padR;
  ctx.font = "11px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  for (let si = series.length - 1; si >= 0; si--) {
    const s = series[si];
    ctx.fillStyle = c.text;
    ctx.fillText(s.name, lx, 14);
    const tw = ctx.measureText(s.name).width;
    ctx.fillStyle = s.color || c.accent;
    ctx.fillRect(lx - tw - 14, 9, 10, 10);
    lx -= tw + 24;
  }

  ctx.fillStyle = c.muted;
  ctx.font = "10.5px JetBrains Mono, monospace";
  ctx.textAlign = "left";
  ctx.fillText(minX >= 1000 ? `${(minX / 1000).toFixed(0)}k` : String(Math.round(minX)), padL, padT + plotH + 14);
  ctx.textAlign = "right";
  ctx.fillText(maxX >= 1000 ? `${(maxX / 1000).toFixed(0)}k` : String(Math.round(maxX)), padL + plotW, padT + plotH + 14);

  if (xLabel) {
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padL + plotW / 2, padT + plotH + 26);
  }
  if (yLabel) {
    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = c.muted;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

export function renderPipelineSVG(container, nodes, onSelectTarget) {
  const cols = 5;
  const nodeW = 160;
  const nodeH = 66;
  const gapX = 28;
  const gapY = 34;
  const padX = 12;
  const padY = 12;
  const totalW = padX * 2 + cols * nodeW + (cols - 1) * gapX;
  const rows = Math.ceil(nodes.length / cols);
  const totalH = padY * 2 + rows * nodeH + (rows - 1) * gapY;

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${totalW} ${totalH}`);
  svg.classList.add("pipeline-svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Pipeline diagram of the 201-agency Yalidine ATSP project");

  // Connector arrows
  nodes.forEach((n, idx) => {
    if (idx === nodes.length - 1) return;
    const r1 = Math.floor(idx / cols);
    const c1 = idx % cols;
    const r2 = Math.floor((idx + 1) / cols);
    const c2 = (idx + 1) % cols;

    const x1 = padX + c1 * (nodeW + gapX);
    const y1 = padY + r1 * (nodeH + gapY);
    const x2 = padX + c2 * (nodeW + gapX);
    const y2 = padY + r2 * (nodeH + gapY);

    const path = document.createElementNS(svgNS, "path");
    if (r1 === r2) {
      path.setAttribute("d", `M ${x1 + nodeW} ${y1 + nodeH / 2} L ${x2 - 4} ${y2 + nodeH / 2}`);
    } else {
      const midY = y1 + nodeH + gapY / 2;
      path.setAttribute(
        "d",
        `M ${x1 + nodeW / 2} ${y1 + nodeH} L ${x1 + nodeW / 2} ${midY} L ${x2 + nodeW / 2} ${midY} L ${x2 + nodeW / 2} ${y2 - 4}`
      );
    }
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "var(--border-strong)");
    path.setAttribute("stroke-width", "1.6");
    svg.appendChild(path);
  });

  nodes.forEach((n, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (nodeW + gapX);
    const y = padY + r * (nodeH + gapY);

    const g = document.createElementNS(svgNS, "g");
    g.classList.add("pipe-node");
    if (!n.ready) g.classList.add("upcoming");
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "button");
    g.setAttribute("aria-label", `${n.title}: ${n.metric}`);

    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", x);
    rect.setAttribute("y", y);
    rect.setAttribute("width", nodeW);
    rect.setAttribute("height", nodeH);
    rect.setAttribute("rx", "10");
    rect.setAttribute("fill", n.ready ? "var(--bg-surface)" : "var(--bg-elevated)");
    rect.setAttribute("stroke", n.ready ? "var(--accent)" : "var(--border)");
    rect.setAttribute("stroke-width", n.ready ? "1.5" : "1");

    const tag = document.createElementNS(svgNS, "text");
    tag.setAttribute("x", x + 10);
    tag.setAttribute("y", y + 18);
    tag.setAttribute("fill", n.ready ? "var(--accent)" : "var(--text-muted)");
    tag.setAttribute("font-size", "10");
    tag.setAttribute("font-weight", "700");
    tag.textContent = n.chapterLabel;

    const title = document.createElementNS(svgNS, "text");
    title.setAttribute("x", x + 10);
    title.setAttribute("y", y + 36);
    title.setAttribute("fill", "var(--text-primary)");
    title.setAttribute("font-size", "12.5");
    title.setAttribute("font-weight", "700");
    title.textContent = n.title;

    const metric = document.createElementNS(svgNS, "text");
    metric.setAttribute("x", x + 10);
    metric.setAttribute("y", y + 53);
    metric.setAttribute("fill", "var(--text-muted)");
    metric.setAttribute("font-size", "10.5");
    metric.textContent = n.metric;

    g.append(rect, tag, title, metric);
    g.addEventListener("click", () => onSelectTarget(n.targetId));
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelectTarget(n.targetId);
      }
    });
    svg.appendChild(g);
  });

  container.innerHTML = "";
  container.appendChild(svg);
}
