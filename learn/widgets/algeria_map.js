/**
 * Dual-mode Algeria Map Widget for the learning site:
 *   - Supports Leaflet tile layers (OSM, Esri Dark/Light) AND 100% offline Vector Algeria Canvas
 *   - Automatically falls back to Vector if Leaflet fails or tiles error
 *   - Supports colouring by stratum/brand, tour polylines, highlighted active leg, and click callbacks
 */

const ALGERIA_BORDER = [
  [35.09, -2.21], [35.32, -1.45], [35.72, -0.65], [35.95, 0.05], [36.52, 1.30],
  [36.64, 2.19], [36.81, 2.95], [36.78, 3.30], [36.86, 4.10], [36.76, 5.08],
  [36.85, 5.76], [37.10, 6.57], [36.92, 6.95], [36.94, 7.75], [36.90, 8.64],
  [36.48, 8.38], [35.40, 8.35], [34.25, 7.90], [33.20, 8.85], [32.10, 9.52],
  [30.20, 9.95], [28.10, 9.92], [26.20, 9.55], [24.55, 10.25], [23.52, 11.98],
  [21.50, 10.30], [19.45, 5.75], [18.97, 3.30], [20.00, 1.40], [21.15, 0.00],
  [22.80, -1.60], [24.98, -4.82], [27.28, -8.67], [28.70, -8.67], [29.60, -6.90],
  [30.40, -5.00], [31.65, -3.50], [32.10, -1.20], [33.50, -1.65], [34.80, -1.78],
  [35.09, -2.21],
];

const KEY_CITIES = [
  { name: "Alger", lat: 36.753, lon: 3.058 },
  { name: "Oran", lat: 35.697, lon: -0.633 },
  { name: "Constantine", lat: 36.365, lon: 6.614 },
  { name: "Béchar", lat: 31.617, lon: -2.216 },
  { name: "Ouargla", lat: 31.95, lon: 5.33 },
  { name: "Adrar", lat: 27.874, lon: -0.294 },
  { name: "Tamanrasset", lat: 22.79, lon: 5.52 },
];

export const STRATUM_COLORS = {
  north: "#38bdf8",
  highlands: "#f59e0b",
  south: "#ef4444",
};

export const BRAND_COLORS = {
  Yalidine: "#38bdf8",
  Guepex: "#22c55e",
  EasyAndSpeed: "#f59e0b",
  "Zimou Express": "#a855f7",
  Yalitec: "#ec4899",
  "GHANZOH Express": "#14b8a6",
};

export class AlgeriaMapWidget {
  constructor(stageEl, { initialMode = "vector", onAgencyClick = null } = {}) {
    this.stageEl = stageEl;
    this.onAgencyClick = onAgencyClick;
    this.agencies = [];
    this.agencyById = new Map();
    this.colorBy = "stratum"; // "stratum" | "brand"
    this.filterStratum = "all";
    this.tour = []; // array of agency IDs
    this.closedTour = true;
    this.highlightEdge = null; // [fromId, toId]
    this.subtours = []; // array of { perm: [...], color: string }
    this.weightedEdges = []; // array of { from_id, to_id, x }
    this.selectedIds = new Set();
    this.highlightId = null;

    this.leafletEl = document.createElement("div");
    this.leafletEl.className = "map-leaflet";
    this.canvasEl = document.createElement("canvas");
    this.canvasEl.className = "map-vector";
    this.tooltipEl = document.createElement("div");
    this.tooltipEl.className = "map-tooltip";
    this.tooltipEl.hidden = true;
    this.stageEl.append(this.leafletEl, this.canvasEl, this.tooltipEl);

    this.hasLeaflet = typeof window.L !== "undefined";
    this.mode = initialMode !== "vector" && this.hasLeaflet ? initialMode : "vector";
    this.lMap = null;
    this.lTileLayer = null;
    this.lMarkers = new Map();
    this.lTourLine = null;
    this.lActiveEdge = null;

    this.view = { zoom: 1, panX: 0, panY: 0, dragging: false, lastX: 0, lastY: 0, moved: false };
    this.screenPos = new Map();
    this.hoverId = null;
    this.bounds = { minLat: 18.2, maxLat: 37.8, minLon: -9.4, maxLon: 12.6 };

    this._bindCanvas();
    this.setMode(this.mode);
    this._ro = new ResizeObserver(() => this.render());
    this._ro.observe(this.stageEl);
    window.addEventListener("themechange", () => this.render());
  }

  setMode(mode) {
    if (mode !== "vector" && !this.hasLeaflet) mode = "vector";
    this.mode = mode;

    if (mode === "vector") {
      this.leafletEl.style.display = "none";
      this.canvasEl.style.display = "block";
      this.render();
      return;
    }

    this.leafletEl.style.display = "block";
    this.canvasEl.style.display = "none";
    if (!this.lMap) {
      this.lMap = window.L.map(this.leafletEl, { zoomControl: true, attributionControl: true });
      this.fitAll();
    }
    if (this.lTileLayer) {
      this.lMap.removeLayer(this.lTileLayer);
    }
    const tileUrl =
      mode === "osm"
        ? "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        : mode === "esri-light"
          ? "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
          : "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
    this.lTileLayer = window.L.tileLayer(tileUrl, {
      maxZoom: 18,
      attribution: mode === "osm" ? "© OpenStreetMap" : "© Esri",
    });
    let tileErrors = 0;
    this.lTileLayer.on("tileerror", () => {
      tileErrors += 1;
      if (tileErrors >= 4 && this.mode !== "vector") {
        this.setMode("vector");
      }
    });
    this.lTileLayer.addTo(this.lMap);
    setTimeout(() => {
      this.lMap?.invalidateSize();
      this.fitAll();
      this._renderLeaflet();
    }, 30);
  }

  setAgencies(agencies, { fit = true } = {}) {
    this.agencies = agencies || [];
    this.agencyById = new Map(this.agencies.map((a) => [a.id, a]));
    if (fit) this.fitAll();
    else this.render();
  }

  setColorBy(mode) {
    this.colorBy = mode;
    this.render();
  }

  setFilterStratum(stratum) {
    this.filterStratum = stratum;
    this.render();
  }

  setTour(perm, { closed = true, highlightEdge = null } = {}) {
    this.tour = perm || [];
    this.closedTour = closed;
    this.highlightEdge = highlightEdge;
    this.subtours = [];
    this.weightedEdges = [];
    this.render();
  }

  setSubtours(tours) {
    this.tour = [];
    this.weightedEdges = [];
    this.subtours = tours || [];
    this.render();
  }

  setWeightedEdges(edges) {
    this.tour = [];
    this.subtours = [];
    this.weightedEdges = edges || [];
    this.render();
  }

  setHighlight(id) {
    this.highlightId = id;
    this.render();
  }

  fitAll() {
    if (this.agencies.length) {
      let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
      for (const a of this.agencies) {
        if (a.lat < minLat) minLat = a.lat;
        if (a.lat > maxLat) maxLat = a.lat;
        if (a.lon < minLon) minLon = a.lon;
        if (a.lon > maxLon) maxLon = a.lon;
      }
      const isFull = this.agencies.length > 50;
      if (isFull) {
        this.bounds = { minLat: 18.2, maxLat: 37.8, minLon: -9.4, maxLon: 12.6 };
      } else {
        const dLat = Math.max(0.08, (maxLat - minLat) * 0.28);
        const dLon = Math.max(0.08, (maxLon - minLon) * 0.28);
        this.bounds = {
          minLat: minLat - dLat,
          maxLat: maxLat + dLat,
          minLon: minLon - dLon,
          maxLon: maxLon + dLon,
        };
      }
      if (this.lMap) {
        const b = window.L.latLngBounds(this.agencies.map((a) => [a.lat, a.lon]));
        this.lMap.fitBounds(b.pad(0.12), { animate: false });
      }
    }
    this.view.zoom = 1;
    this.view.panX = 0;
    this.view.panY = 0;
    this.render();
  }

  _agencyColor(ag) {
    if (this.colorBy === "brand") return BRAND_COLORS[ag.brand] || "#38bdf8";
    return STRATUM_COLORS[ag.stratum] || "#38bdf8";
  }

  _isVisible(ag) {
    return this.filterStratum === "all" || ag.stratum === this.filterStratum;
  }

  render() {
    if (this.mode === "vector" || !this.lMap) {
      this._renderVector();
    } else {
      this._renderLeaflet();
    }
  }

  _renderLeaflet() {
    if (!this.lMap) return;
    if (this.lTourLine) {
      this.lMap.removeLayer(this.lTourLine);
      this.lTourLine = null;
    }
    if (this.lActiveEdge) {
      this.lMap.removeLayer(this.lActiveEdge);
      this.lActiveEdge = null;
    }
    for (const m of this.lMarkers.values()) this.lMap.removeLayer(m);
    this.lMarkers.clear();

    if (this.tour.length >= 2) {
      const pts = this.tour
        .map((id) => this.agencyById.get(id))
        .filter(Boolean)
        .map((a) => [a.lat, a.lon]);
      if (this.closedTour && pts.length >= 2) pts.push(pts[0]);
      this.lTourLine = window.L.polyline(pts, { color: "#38bdf8", weight: 2.3, opacity: 0.88 }).addTo(this.lMap);
    }

    if (this.highlightEdge) {
      const a = this.agencyById.get(this.highlightEdge[0]);
      const b = this.agencyById.get(this.highlightEdge[1]);
      if (a && b) {
        this.lActiveEdge = window.L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {
          color: "#fbbf24",
          weight: 3.8,
          dashArray: "6 5",
        }).addTo(this.lMap);
      }
    }

    const orderMap = new Map(this.tour.map((id, idx) => [id, idx + 1]));
    for (const ag of this.agencies) {
      const vis = this._isVisible(ag);
      const col = this._agencyColor(ag);
      const isHi = this.highlightId === ag.id;
      const pos = orderMap.get(ag.id);
      const marker = window.L.circleMarker([ag.lat, ag.lon], {
        radius: isHi ? 8 : pos === 1 ? 7 : 5,
        color: isHi ? "#ffffff" : pos ? "#fbbf24" : col,
        weight: isHi || pos === 1 ? 2.2 : 1.2,
        fillColor: col,
        fillOpacity: vis ? 0.92 : 0.12,
        opacity: vis ? 0.95 : 0.18,
      }).addTo(this.lMap);
      marker.bindTooltip(
        `<b>#${ag.id}</b> ${ag.name}<br>${ag.wilaya_code} ${ag.wilaya_name} (${ag.stratum})${pos ? `<br>Stop #${pos}` : ""}`,
        { direction: "top" }
      );
      if (this.onAgencyClick) {
        marker.on("click", () => this.onAgencyClick(ag));
      }
      this.lMarkers.set(ag.id, marker);
    }
  }

  _project(lat, lon, w, h) {
    const { minLat, maxLat, minLon, maxLon } = this.bounds;
    const midLat = (minLat + maxLat) / 2;
    const cosMid = Math.cos((midLat * Math.PI) / 180);
    const worldW = (maxLon - minLon) * cosMid;
    const worldH = maxLat - minLat;
    const pad = 24;
    const scale = Math.min((w - pad * 2) / Math.max(1e-6, worldW), (h - pad * 2) / Math.max(1e-6, worldH));
    const offsetX = (w - worldW * scale) / 2;
    const offsetY = (h - worldH * scale) / 2;
    const bx = offsetX + (lon - minLon) * cosMid * scale;
    const by = offsetY + (maxLat - lat) * scale;
    return {
      x: bx * this.view.zoom + this.view.panX,
      y: by * this.view.zoom + this.view.panY,
    };
  }

  _renderVector() {
    const canvas = this.canvasEl;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 380;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    ctx.fillStyle = isLight ? "#e2e8f0" : "#070d19";
    ctx.fillRect(0, 0, w, h);

    // Algeria border polygon
    ctx.beginPath();
    ALGERIA_BORDER.forEach(([lat, lon], idx) => {
      const p = this._project(lat, lon, w, h);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = isLight ? "#f8fafc" : "#111c33";
    ctx.fill();
    ctx.strokeStyle = isLight ? "#64748b" : "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Key cities when showing broad Algeria
    if (this.agencies.length > 20) {
      ctx.font = "10.5px Inter, system-ui, sans-serif";
      ctx.fillStyle = isLight ? "#64748b" : "rgba(148, 163, 184, 0.7)";
      for (const city of KEY_CITIES) {
        const p = this._project(city.lat, city.lon, w, h);
        ctx.fillText(city.name, p.x + 6, p.y - 4);
      }
    }

    this.screenPos.clear();
    for (const ag of this.agencies) {
      this.screenPos.set(ag.id, this._project(ag.lat, ag.lon, w, h));
    }

    // Tour polyline
    if (this.tour.length >= 2) {
      ctx.save();
      ctx.beginPath();
      for (let k = 0; k < this.tour.length; k++) {
        const p = this.screenPos.get(this.tour[k]);
        if (!p) continue;
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      if (this.closedTour && this.tour.length >= 2) {
        const p0 = this.screenPos.get(this.tour[0]);
        if (p0) ctx.lineTo(p0.x, p0.y);
      }
      ctx.strokeStyle = isLight ? "#0284c7" : "#38bdf8";
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.restore();
    }

    // Subtours (distinct colors)
    for (const st of this.subtours) {
      if (!st.perm || st.perm.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      st.perm.forEach((id, k) => {
        const p = this.screenPos.get(id);
        if (!p) return;
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      const p0 = this.screenPos.get(st.perm[0]);
      if (p0) ctx.lineTo(p0.x, p0.y);
      ctx.strokeStyle = st.color || "#38bdf8";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // Fractional / weighted LP edges (thickness proportional to x_ij)
    for (const e of this.weightedEdges) {
      const p1 = this.screenPos.get(e.from_id);
      const p2 = this.screenPos.get(e.to_id);
      if (!p1 || !p2) continue;
      const isFrac = e.x < 0.99;
      ctx.save();
      ctx.strokeStyle = isFrac ? "#f59e0b" : (isLight ? "#0284c7" : "#38bdf8");
      ctx.globalAlpha = Math.max(0.28, Math.min(0.98, e.x));
      ctx.lineWidth = 1.0 + 3.2 * e.x;
      if (isFrac) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }

    // Highlight edge
    if (this.highlightEdge) {
      const p1 = this.screenPos.get(this.highlightEdge[0]);
      const p2 = this.screenPos.get(this.highlightEdge[1]);
      if (p1 && p2) {
        ctx.save();
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 3.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Agency pins
    const orderMap = new Map(this.tour.map((id, idx) => [id, idx + 1]));
    const compact = this.agencies.length <= 20;
    for (const ag of this.agencies) {
      const p = this.screenPos.get(ag.id);
      if (!p) continue;
      const vis = this._isVisible(ag);
      const col = this._agencyColor(ag);
      const isHover = this.hoverId === ag.id;
      const isHi = this.highlightId === ag.id;
      const pos = orderMap.get(ag.id);

      let r = compact ? 6.5 : 3.6;
      if (pos === 1) r += 2;
      if (isHi || isHover) r += 2.5;

      ctx.save();
      ctx.globalAlpha = vis ? 1.0 : 0.14;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = isHi ? "#ffffff" : pos ? "#fbbf24" : isLight ? "#1e293b" : "#0f172a";
      ctx.lineWidth = isHi || pos ? 2 : 1;
      ctx.stroke();

      if (compact || pos === 1 || isHi) {
        ctx.fillStyle = isLight ? "#0f172a" : "#f1f5f9";
        ctx.font = "600 10.5px JetBrains Mono, monospace";
        const label = pos ? `#${ag.id} (${pos})` : `#${ag.id}`;
        ctx.fillText(label, p.x + r + 4, p.y + 3);
      }
      ctx.restore();
    }
  }

  _bindCanvas() {
    this.canvasEl.addEventListener("mousemove", (e) => {
      const rect = this.canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (this.view.dragging) {
        const dx = e.clientX - this.view.lastX;
        const dy = e.clientY - this.view.lastY;
        if (Math.hypot(dx, dy) > 3) this.view.moved = true;
        this.view.panX += dx;
        this.view.panY += dy;
        this.view.lastX = e.clientX;
        this.view.lastY = e.clientY;
        this._renderVector();
        return;
      }

      let best = null;
      let bestDist = 14;
      for (const ag of this.agencies) {
        const p = this.screenPos.get(ag.id);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = ag;
        }
      }
      const prev = this.hoverId;
      this.hoverId = best ? best.id : null;
      this.canvasEl.style.cursor = best ? "pointer" : "grab";
      if (best) {
        this.tooltipEl.innerHTML = `<strong>#${best.id} · ${best.name}</strong><div>${best.wilaya_code} ${best.wilaya_name} · ${best.stratum}</div><div style="font-size:11px;color:#94a3b8">${best.lat.toFixed(4)}, ${best.lon.toFixed(4)}</div>`;
        this.tooltipEl.style.left = `${Math.min(x + 12, rect.width - 240)}px`;
        this.tooltipEl.style.top = `${Math.max(8, y - 48)}px`;
        this.tooltipEl.hidden = false;
      } else {
        this.tooltipEl.hidden = true;
      }
      if (prev !== this.hoverId) this._renderVector();
    });

    this.canvasEl.addEventListener("mouseleave", () => {
      this.view.dragging = false;
      this.hoverId = null;
      this.tooltipEl.hidden = true;
      this._renderVector();
    });

    this.canvasEl.addEventListener("mousedown", (e) => {
      this.view.dragging = true;
      this.view.moved = false;
      this.view.lastX = e.clientX;
      this.view.lastY = e.clientY;
    });

    window.addEventListener("mouseup", () => {
      this.view.dragging = false;
    });

    this.canvasEl.addEventListener("click", () => {
      if (this.view.moved) return;
      if (this.hoverId !== null && this.onAgencyClick) {
        const ag = this.agencyById.get(this.hoverId);
        if (ag) this.onAgencyClick(ag);
      }
    });

    this.canvasEl.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = this.canvasEl.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const newZoom = Math.max(0.8, Math.min(18, this.view.zoom * factor));
      const scale = newZoom / this.view.zoom;
      this.view.panX = mx - (mx - this.view.panX) * scale;
      this.view.panY = my - (my - this.view.panY) * scale;
      this.view.zoom = newZoom;
      this._renderVector();
    }, { passive: false });
  }
}
