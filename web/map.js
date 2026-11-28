/**
 * Dual-Mode Algeria Map Engine (Zero API Key Required):
 *   - Tile layers: Esri World Dark Gray, OpenStreetMap, Esri World Imagery (no API keys)
 *   - Vector Algeria: Built-in HiDPI Canvas map (100% offline capable)
 *   - Real Road Geometries: Draws cached OSRM road polylines & animates courier along road curves
 *   - Camera Modes: "fixed" (full Algeria view) & "auto-zoom" (gentle dynamic zoom tracking)
 */

export const ALGERIA_BORDER = [
  [35.09, -2.21],
  [35.32, -1.45],
  [35.72, -0.65],
  [35.95, 0.05],
  [36.52, 1.30],
  [36.64, 2.19],
  [36.81, 2.95],
  [36.78, 3.30],
  [36.86, 4.10],
  [36.76, 5.08],
  [36.85, 5.76],
  [37.10, 6.57],
  [36.92, 6.95],
  [36.94, 7.75],
  [36.90, 8.64],
  [36.48, 8.38],
  [35.40, 8.35],
  [34.25, 7.90],
  [33.20, 8.85],
  [32.10, 9.52],
  [30.20, 9.95],
  [28.10, 9.92],
  [26.20, 9.55],
  [24.55, 10.25],
  [23.52, 11.98],
  [21.50, 10.30],
  [19.45, 5.75],
  [18.97, 3.30],
  [20.00, 1.40],
  [21.15, 0.00],
  [22.80, -1.60],
  [24.98, -4.82],
  [27.28, -8.67],
  [28.70, -8.67],
  [29.60, -6.90],
  [30.40, -5.00],
  [31.65, -3.50],
  [32.10, -1.20],
  [33.50, -1.65],
  [34.80, -1.78],
  [35.09, -2.21],
];

const KEY_CITIES = [
  { name: "Alger", lat: 36.753, lon: 3.058 },
  { name: "Oran", lat: 35.697, lon: -0.633 },
  { name: "Constantine", lat: 36.365, lon: 6.614 },
  { name: "Annaba", lat: 36.9, lon: 7.766 },
  { name: "Béchar", lat: 31.617, lon: -2.216 },
  { name: "Ouargla", lat: 31.95, lon: 5.33 },
  { name: "Adrar", lat: 27.874, lon: -0.294 },
  { name: "Tindouf", lat: 27.67, lon: -8.14 },
  { name: "Tamanrasset", lat: 22.79, lon: 5.52 },
  { name: "Djanet", lat: 24.55, lon: 9.48 },
];

function courierSvg(angleDeg = 0) {
  return `
    <div class="courier-pin" style="transform: translate(-50%, -50%);">
      <div class="courier-pulse"></div>
      <div class="courier-badge" title="Yalidine Puzzle Courier">
        <svg viewBox="0 0 36 36" width="30" height="30" style="transform: rotate(${angleDeg}deg); transition: transform 0.12s linear;">
          <circle cx="18" cy="18" r="16" fill="#0f172a" stroke="#f59e0b" stroke-width="2.5"/>
          <path d="M18 7 C15.8 7 14 8.7 14 10.8 C14 12.9 15.8 14.5 18 14.5 C20.2 14.5 22 12.9 22 10.8 C22 8.7 20.2 7 18 7 Z" fill="#fbbf24"/>
          <path d="M11 26 L14 17 L18 19 L22 17 L25 26 L21.5 26 L19.5 21 L18 23 L16.5 21 L14.5 26 Z" fill="#ef4444"/>
          <rect x="20.5" y="16" width="6.5" height="6.5" rx="1.2" fill="#38bdf8" stroke="#0f172a" stroke-width="1"/>
        </svg>
      </div>
    </div>
  `;
}

function interpolateAlongPath(path, fraction) {
  if (!path || path.length === 0) {
    return { lat: 29.2, lon: 2.6, traveledSlice: [], remainingSlice: [] };
  }
  if (path.length === 1) {
    return {
      lat: path[0][0],
      lon: path[0][1],
      traveledSlice: [path[0]],
      remainingSlice: [path[0]],
    };
  }
  const f = Math.max(0, Math.min(1, fraction));
  if (f <= 0) {
    return {
      lat: path[0][0],
      lon: path[0][1],
      traveledSlice: [path[0]],
      remainingSlice: path,
    };
  }
  if (f >= 1) {
    const end = path[path.length - 1];
    return {
      lat: end[0],
      lon: end[1],
      traveledSlice: path,
      remainingSlice: [end],
    };
  }

  const segLens = new Array(path.length - 1);
  let totalLen = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const d = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    segLens[i] = d;
    totalLen += d;
  }

  if (totalLen <= 1e-12) {
    return {
      lat: path[0][0],
      lon: path[0][1],
      traveledSlice: [path[0]],
      remainingSlice: [path[path.length - 1]],
    };
  }

  const targetDist = f * totalLen;
  let accum = 0;
  for (let i = 0; i < segLens.length; i++) {
    const sl = segLens[i];
    if (accum + sl >= targetDist || i === segLens.length - 1) {
      const localT = sl > 1e-12 ? (targetDist - accum) / sl : 0;
      const a = path[i];
      const b = path[i + 1];
      const lat = a[0] + (b[0] - a[0]) * localT;
      const lon = a[1] + (b[1] - a[1]) * localT;
      const curPt = [lat, lon];
      return {
        lat,
        lon,
        traveledSlice: path.slice(0, i + 1).concat([curPt]),
        remainingSlice: [curPt].concat(path.slice(i + 1)),
      };
    }
    accum += sl;
  }

  const last = path[path.length - 1];
  return { lat: last[0], lon: last[1], traveledSlice: path, remainingSlice: [last] };
}

export class AlgeriaMapController {
  constructor({ leafletEl, canvasEl, tooltipEl, onAgencyClick }) {
    this.leafletEl = leafletEl;
    this.canvasEl = canvasEl;
    this.tooltipEl = tooltipEl;
    this.onAgencyClick = onAgencyClick || (() => {});

    this.hasLeafletLib = typeof window.L !== "undefined";
    this.style = this.hasLeafletLib ? "esri-dark" : "vector";
    this.cameraMode = "fixed"; // "fixed" | "auto-zoom"
    this.simData = null;
    this.itemByAgency = new Map();
    this.legPaths = [];

    // Playback visual state
    this.completedStops = 0;
    this.legIndex = 0;
    this.legFraction = 0;
    this.courierLat = 29.2;
    this.courierLon = 2.6;
    this.activeFrom = null;
    this.activeTo = null;
    this.pulsePhase = 0;

    // Smooth camera state (shared by Leaflet & Vector auto-zoom)
    this.camLat = 29.2;
    this.camLon = 2.6;
    this.camZoom = 5.2;
    this.targetCamLat = 29.2;
    this.targetCamLon = 2.6;
    this.targetCamZoom = 5.2;

    // Leaflet state
    this.lMap = null;
    this.lTileGroup = null;
    this.lPlannedLine = null;
    this.lTraveledLine = null;
    this.lActiveLine = null;
    this.lAgencyMarkers = new Map();
    this.lCourierMarker = null;

    // Vector canvas view transform
    this.view = { zoom: 1, panX: 0, panY: 0, dragging: false, lastX: 0, lastY: 0 };
    this.hoverAgencyId = null;
    this.screenPositions = new Map();

    this._initModes();
  }

  _initModes() {
    this._bindCanvasInteractions();
    if (this.hasLeafletLib) {
      try {
        this._initLeaflet();
        this.setStyle("esri-dark");
      } catch {
        this.style = "vector";
      }
    } else {
      this.style = "vector";
    }
    this._applyModeVisibility();
  }

  /** Call after the container size changed (e.g. the Lab drawer opened). */
  refreshLayout() {
    if (this.lMap && !this.isVector()) {
      this.lMap.invalidateSize();
      if (this.cameraMode === "fixed") this.fitAll();
    }
  }

  hasLeaflet() {
    return Boolean(this.lMap);
  }

  isVector() {
    return this.style === "vector" || !this.lMap;
  }

  setStyle(styleName) {
    if (styleName !== "vector" && !this.lMap) {
      this.style = "vector";
    } else {
      this.style = styleName;
    }

    if (this.lMap && this.style !== "vector") {
      this._applyLeafletTiles(this.style);
    }

    this._applyModeVisibility();

    if (!this.isVector() && this.lMap) {
      setTimeout(() => {
        this.lMap.invalidateSize();
        if (this.cameraMode === "fixed") {
          this.fitAll();
        } else {
          this._applyCameraImmediate();
        }
      }, 40);
    } else {
      if (this.cameraMode === "fixed") {
        this.fitAll();
      } else {
        this._applyCameraImmediate();
      }
      this.renderVector();
    }
  }

  setCameraMode(mode) {
    this.cameraMode = mode === "auto-zoom" ? "auto-zoom" : "fixed";
    if (this.cameraMode === "fixed") {
      this.fitAll();
    } else {
      this._computeAutoZoomTarget();
      this._applyCameraImmediate();
    }
  }

  _applyModeVisibility() {
    if (!this.isVector() && this.lMap) {
      this.leafletEl.style.display = "block";
      this.canvasEl.style.display = "none";
    } else {
      this.leafletEl.style.display = "none";
      this.canvasEl.style.display = "block";
    }
  }

  _initLeaflet() {
    const L = window.L;
    this.lMap = L.map(this.leafletEl, {
      center: [29.2, 2.6],
      zoom: 5.2,
      zoomSnap: 0,
      zoomDelta: 0.5,
      zoomControl: true,
      preferCanvas: true,
    });
    this.lTileGroup = L.layerGroup().addTo(this.lMap);
  }

  _applyLeafletTiles(styleName) {
    const L = window.L;
    if (!this.lMap || !this.lTileGroup) return;
    this.lTileGroup.clearLayers();

    if (styleName === "osm") {
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      }).addTo(this.lTileGroup);
      return;
    }

    if (styleName === "esri-sat") {
      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Tiles &copy; Esri",
          maxZoom: 17,
        }
      ).addTo(this.lTileGroup);
      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 17,
          opacity: 0.85,
        }
      ).addTo(this.lTileGroup);
      return;
    }

    // Default: Esri World Dark Gray Canvas (zero API key required)
    const base = L.tileLayer(
      "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri, DeLorme, NAVTEQ",
        maxZoom: 16,
      }
    );
    const labels = L.tileLayer(
      "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 16,
      }
    );

    let fallbackTriggered = false;
    base.on("tileerror", () => {
      if (!fallbackTriggered) {
        fallbackTriggered = true;
        this.lTileGroup.clearLayers();
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 18,
        }).addTo(this.lTileGroup);
      }
    });

    base.addTo(this.lTileGroup);
    labels.addTo(this.lTileGroup);
  }

  _bindCanvasInteractions() {
    const c = this.canvasEl;
    c.addEventListener("mousedown", (e) => {
      this.view.dragging = true;
      this.view.lastX = e.clientX;
      this.view.lastY = e.clientY;
    });
    window.addEventListener("mouseup", () => {
      this.view.dragging = false;
    });
    c.addEventListener("mousemove", (e) => {
      const rect = c.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (this.view.dragging) {
        this.view.panX += e.clientX - this.view.lastX;
        this.view.panY += e.clientY - this.view.lastY;
        this.view.lastX = e.clientX;
        this.view.lastY = e.clientY;
        this.renderVector();
        return;
      }

      let nearestId = null;
      let bestDist = 11;
      for (const [id, pt] of this.screenPositions.entries()) {
        const d = Math.hypot(pt.x - mx, pt.y - my);
        if (d < bestDist) {
          bestDist = d;
          nearestId = id;
        }
      }
      if (nearestId !== this.hoverAgencyId) {
        this.hoverAgencyId = nearestId;
        this.renderVector();
      }
      this._updateVectorTooltip(nearestId, mx, my);
    });
    c.addEventListener("mouseleave", () => {
      this.hoverAgencyId = null;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
      this.renderVector();
    });
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const newZoom = Math.min(18, Math.max(0.8, this.view.zoom * factor));
        const ratio = newZoom / this.view.zoom;
        this.view.panX = mx - (mx - this.view.panX) * ratio;
        this.view.panY = my - (my - this.view.panY) * ratio;
        this.view.zoom = newZoom;
        this.renderVector();
      },
      { passive: false }
    );
    c.addEventListener("click", () => {
      if (this.hoverAgencyId !== null) {
        this.onAgencyClick(this.hoverAgencyId);
      }
    });
  }

  _updateVectorTooltip(agencyId, mx, my) {
    if (!this.tooltipEl) return;
    if (agencyId === null || !this.simData) {
      this.tooltipEl.hidden = true;
      return;
    }
    const ag = this.simData.agencies[agencyId];
    const stopIdx = this.simData.perm.indexOf(agencyId);
    const drop = this.itemByAgency.get(agencyId);
    const visited = stopIdx < this.completedStops;
    const dropLabel = drop
      ? drop.kind === "piece"
        ? `Piece (${drop.row + 1}, ${drop.col + 1})`
        : `Special: ${drop.title}`
      : "";

    this.tooltipEl.hidden = false;
    this.tooltipEl.innerHTML = `
      <div class="tt-title">#${stopIdx + 1} • ${ag.name}</div>
      <div class="tt-sub">${ag.wilaya_code} - ${ag.wilaya_name} (${ag.commune})</div>
      <div class="tt-val">${visited ? "Collected" : "Pending"}: ${dropLabel}</div>
    `;
    const w = this.canvasEl.clientWidth;
    this.tooltipEl.style.left = `${Math.min(Math.max(8, mx + 14), Math.max(8, w - 230))}px`;
    this.tooltipEl.style.top = `${Math.max(8, my - 58)}px`;
  }

  _rebuildLegPaths() {
    if (!this.simData) {
      this.legPaths = [];
      return;
    }
    const { agencies, legs } = this.simData;
    this.legPaths = legs.map((leg) => {
      if (Array.isArray(leg.path) && leg.path.length >= 2) {
        return leg.path;
      }
      const fromAg = agencies[leg.from_id];
      const toAg = agencies[leg.to_id];
      return [
        [fromAg.lat, fromAg.lon],
        [toAg.lat, toAg.lon],
      ];
    });
  }

  updateRoadPaths(pathsArray) {
    if (!this.simData || !Array.isArray(pathsArray)) return;
    for (let i = 0; i < this.simData.legs.length; i++) {
      if (Array.isArray(pathsArray[i]) && pathsArray[i].length >= 2) {
        this.simData.legs[i].path = pathsArray[i];
      }
    }
    this._rebuildLegPaths();
    if (this.lPlannedLine) {
      this.lPlannedLine.setLatLngs(this._concatLegPaths(0, this.legPaths.length));
    }
    this.updateProgress({
      completedStops: this.completedStops,
      legIndex: this.legIndex,
      legFraction: this.legFraction,
      snapCamera: true,
    });
  }

  _concatLegPaths(startIdx, endExclusive) {
    const pts = [];
    for (let i = startIdx; i < endExclusive; i++) {
      const p = this.legPaths[i];
      if (!p || !p.length) continue;
      if (pts.length === 0) {
        for (const pt of p) pts.push(pt);
      } else {
        for (let j = 1; j < p.length; j++) pts.push(p[j]);
      }
    }
    return pts;
  }

  setSimulation(simData, itemByAgency) {
    this.simData = simData;
    this.itemByAgency = itemByAgency || new Map();
    this._rebuildLegPaths();
    this.completedStops = 0;
    this.legIndex = 0;
    this.legFraction = 0;
    this.activeFrom = null;
    this.activeTo = null;
    const startAg = simData.agencies[simData.perm[0]];
    this.courierLat = startAg.lat;
    this.courierLon = startAg.lon;
    this.camLat = startAg.lat;
    this.camLon = startAg.lon;

    if (this.lMap) {
      this._buildLeafletLayers();
    }
    if (this.cameraMode === "fixed") {
      this.fitAll();
    } else {
      this._computeAutoZoomTarget();
      this._applyCameraImmediate();
    }
  }

  setItemAssignment(itemByAgency) {
    this.itemByAgency = itemByAgency || new Map();
    if (this.lMap && this.simData) {
      this._refreshLeafletMarkers();
    }
    if (this.isVector()) {
      this.renderVector();
    }
  }

  _buildLeafletLayers() {
    const L = window.L;
    if (!this.lMap || !this.simData) return;

    if (this.lPlannedLine) this.lMap.removeLayer(this.lPlannedLine);
    if (this.lTraveledLine) this.lMap.removeLayer(this.lTraveledLine);
    if (this.lActiveLine) this.lMap.removeLayer(this.lActiveLine);
    if (this.lCourierMarker) this.lMap.removeLayer(this.lCourierMarker);
    for (const m of this.lAgencyMarkers.values()) this.lMap.removeLayer(m);
    this.lAgencyMarkers.clear();

    const { agencies, perm } = this.simData;
    const plannedCoords = this._concatLegPaths(0, this.legPaths.length);

    this.lPlannedLine = L.polyline(plannedCoords, {
      color: "#64748b",
      weight: 1.6,
      dashArray: "5 5",
      opacity: 0.48,
    }).addTo(this.lMap);

    this.lTraveledLine = L.polyline([], {
      color: "#ef4444",
      weight: 3.1,
      opacity: 0.92,
    }).addTo(this.lMap);

    this.lActiveLine = L.polyline([], {
      color: "#fbbf24",
      weight: 3.5,
      dashArray: "6 6",
      opacity: 0.95,
    }).addTo(this.lMap);

    for (let stopIdx = 0; stopIdx < perm.length; stopIdx++) {
      const id = perm[stopIdx];
      const ag = agencies[id];
      const isStart = stopIdx === 0;
      const marker = L.circleMarker([ag.lat, ag.lon], {
        radius: isStart ? 6.5 : 4,
        color: isStart ? "#22c55e" : "#64748b",
        weight: isStart ? 2 : 1.2,
        fillColor: isStart ? "#22c55e" : "#1e293b",
        fillOpacity: 0.9,
      }).addTo(this.lMap);

      marker.on("click", () => this.onAgencyClick(id));
      marker.bindTooltip("", { direction: "top", opacity: 0.95 });
      this.lAgencyMarkers.set(id, marker);
    }

    const startAg = agencies[perm[0]];
    this.lCourierMarker = L.marker([startAg.lat, startAg.lon], {
      icon: L.divIcon({
        className: "leaflet-courier-wrap",
        html: courierSvg(0),
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      }),
      zIndexOffset: 1000,
    }).addTo(this.lMap);

    this._refreshLeafletMarkers();
  }

  _refreshLeafletMarkers() {
    if (!this.simData || !this.lAgencyMarkers.size) return;
    const { agencies, perm } = this.simData;
    for (let stopIdx = 0; stopIdx < perm.length; stopIdx++) {
      const id = perm[stopIdx];
      const ag = agencies[id];
      const marker = this.lAgencyMarkers.get(id);
      if (!marker) continue;

      const isStart = stopIdx === 0;
      const visited = stopIdx < this.completedStops;
      const isTarget = this.activeTo && this.activeTo.id === id;
      const drop = this.itemByAgency.get(id);
      const isSpecial = drop && drop.kind === "special";

      let color = "#64748b";
      let fillColor = "#1e293b";
      let radius = 3.8;
      if (isStart) {
        color = "#4ade80";
        fillColor = visited ? "#22c55e" : "#14532d";
        radius = 6.5;
      } else if (isTarget) {
        color = "#fbbf24";
        fillColor = "#f59e0b";
        radius = 6;
      } else if (visited) {
        color = isSpecial ? "#fbbf24" : "#38bdf8";
        fillColor = isSpecial ? "#f59e0b" : "#0284c7";
        radius = isSpecial ? 5.2 : 4.2;
      }

      marker.setStyle({ color, fillColor, radius, weight: isTarget || isStart ? 2 : 1.2 });

      const dropText = drop
        ? drop.kind === "piece"
          ? `Piece (${drop.row + 1}, ${drop.col + 1})`
          : `★ ${drop.title}`
        : "";
      marker.setTooltipContent(
        `<b>Stop #${stopIdx + 1}</b> • ${ag.name}<br>${ag.wilaya_code} ${ag.wilaya_name} • ${dropText}`
      );
    }
  }

  _computeAutoZoomTarget() {
    if (!this.simData) return;
    const { legs, perm } = this.simData;
    const n = perm.length;

    this.targetCamLat = this.courierLat;
    this.targetCamLon = this.courierLon;

    if (this.completedStops === 0 || this.legIndex >= n) {
      // Gentle regional view at depot
      this.targetCamZoom = 7.8;
      return;
    }

    const leg = legs[this.legIndex];
    const dist = Math.max(0.5, leg.dist_km);

    // Calmer city/regional zoom range (5.3..9.0) so it never over-zooms into rooftops
    let endpointZoom = 7.2;
    if (dist < 25) endpointZoom = 9.0;
    else if (dist < 100) endpointZoom = 8.1;

    let cruiseZoom;
    if (dist < 20) cruiseZoom = 8.4;
    else if (dist < 80) cruiseZoom = 7.4;
    else if (dist < 250) cruiseZoom = 6.5;
    else if (dist < 600) cruiseZoom = 5.8;
    else cruiseZoom = 5.3;

    const midBell = Math.sin(Math.PI * Math.max(0, Math.min(1, this.legFraction)));
    this.targetCamZoom = endpointZoom - (endpointZoom - cruiseZoom) * midBell;
  }

  _applyCameraImmediate() {
    this.camLat = this.targetCamLat;
    this.camLon = this.targetCamLon;
    this.camZoom = this.targetCamZoom;
    this._syncCameraToActiveView();
  }

  _stepCameraSmooth(dt = 0.016) {
    if (this.cameraMode !== "auto-zoom") return;
    const posAlpha = 1 - Math.exp(-6.0 * dt);
    const zoomAlpha = 1 - Math.exp(-2.8 * dt);
    this.camLat += (this.targetCamLat - this.camLat) * posAlpha;
    this.camLon += (this.targetCamLon - this.camLon) * posAlpha;
    this.camZoom += (this.targetCamZoom - this.camZoom) * zoomAlpha;
    this._syncCameraToActiveView();
  }

  _syncCameraToActiveView() {
    if (this.cameraMode !== "auto-zoom") return;
    if (!this.isVector() && this.lMap) {
      this.lMap.setView([this.camLat, this.camLon], this.camZoom, { animate: false });
    } else if (this.isVector()) {
      const w = this.canvasEl.clientWidth || 640;
      const h = this.canvasEl.clientHeight || 520;
      const vectorZoom = Math.max(1, Math.min(6, Math.pow(1.28, this.camZoom - 5.1)));
      const base = this._projectBase(this.camLat, this.camLon, w, h);
      this.view.zoom = vectorZoom;
      this.view.panX = w / 2 - base.x * vectorZoom;
      this.view.panY = h / 2 - base.y * vectorZoom;
    }
  }

  updateProgress({ completedStops, legIndex, legFraction, dt = 0.016, snapCamera = false }) {
    if (!this.simData) return;
    const { agencies, perm, legs } = this.simData;
    const n = perm.length;

    const prevStops = this.completedStops;
    this.completedStops = completedStops;
    this.legIndex = legIndex;
    this.legFraction = legFraction;

    let activeSlice = null;
    if (legIndex >= n) {
      const startAg = agencies[perm[0]];
      this.courierLat = startAg.lat;
      this.courierLon = startAg.lon;
      this.activeFrom = null;
      this.activeTo = null;
    } else {
      const leg = legs[legIndex];
      this.activeFrom = agencies[leg.from_id];
      this.activeTo = agencies[leg.to_id];
      const path = this.legPaths[legIndex] || [
        [this.activeFrom.lat, this.activeFrom.lon],
        [this.activeTo.lat, this.activeTo.lon],
      ];
      activeSlice = interpolateAlongPath(path, legFraction);
      this.courierLat = activeSlice.lat;
      this.courierLon = activeSlice.lon;
    }
    this._lastActiveSlice = activeSlice;

    if (this.cameraMode === "auto-zoom") {
      this._computeAutoZoomTarget();
      if (snapCamera) {
        this._applyCameraImmediate();
      } else {
        this._stepCameraSmooth(dt);
      }
    }

    if (this.lMap) {
      let traveledCoords = [];
      if (completedStops >= n + 1) {
        traveledCoords = this._concatLegPaths(0, n);
      } else if (completedStops >= 1) {
        const doneLegs = Math.min(n, legIndex);
        traveledCoords = this._concatLegPaths(0, doneLegs);
        if (activeSlice && activeSlice.traveledSlice.length) {
          if (traveledCoords.length === 0) {
            traveledCoords = activeSlice.traveledSlice;
          } else {
            traveledCoords = traveledCoords.concat(activeSlice.traveledSlice.slice(1));
          }
        }
      }
      this.lTraveledLine?.setLatLngs(traveledCoords);

      if (activeSlice && activeSlice.remainingSlice.length >= 2) {
        this.lActiveLine?.setLatLngs(activeSlice.remainingSlice);
      } else {
        this.lActiveLine?.setLatLngs([]);
      }

      if (this.lCourierMarker) {
        this.lCourierMarker.setLatLng([this.courierLat, this.courierLon]);
      }
      if (prevStops !== completedStops) {
        this._refreshLeafletMarkers();
      }
    }

    if (this.isVector()) {
      this.pulsePhase = (this.pulsePhase + 0.12) % (Math.PI * 2);
      this.renderVector();
    }
  }

  fitAll() {
    if (this.lMap && this.simData) {
      const bounds = window.L.latLngBounds(
        this.simData.agencies.map((ag) => [ag.lat, ag.lon])
      );
      this.lMap.fitBounds(bounds.pad(0.08), { animate: false });
    }
    this.view.zoom = 1;
    this.view.panX = 0;
    this.view.panY = 0;
    if (this.isVector()) {
      this.renderVector();
    }
  }

  _projectBase(lat, lon, w, h) {
    const minLat = 18.2;
    const maxLat = 37.8;
    const minLon = -9.4;
    const maxLon = 12.6;
    const cosMid = Math.cos((29.0 * Math.PI) / 180);

    const worldW = (maxLon - minLon) * cosMid;
    const worldH = maxLat - minLat;
    const pad = 26;
    const scale = Math.min((w - pad * 2) / worldW, (h - pad * 2) / worldH);
    const offsetX = (w - worldW * scale) / 2;
    const offsetY = (h - worldH * scale) / 2;

    return {
      x: offsetX + (lon - minLon) * cosMid * scale,
      y: offsetY + (maxLat - lat) * scale,
    };
  }

  _project(lat, lon, w, h) {
    const base = this._projectBase(lat, lon, w, h);
    return {
      x: base.x * this.view.zoom + this.view.panX,
      y: base.y * this.view.zoom + this.view.panY,
    };
  }

  _drawLatLonPolyline(ctx, coords, w, h) {
    if (!coords || coords.length < 2) return;
    ctx.beginPath();
    for (let i = 0; i < coords.length; i++) {
      const pt = this._project(coords[i][0], coords[i][1], w, h);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
  }

  renderVector() {
    const canvas = this.canvasEl;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 520;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Background radial glow
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.42, Math.max(w, h) * 0.75);
    bg.addColorStop(0, "#132038");
    bg.addColorStop(1, "#070d19");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Lat/Lon Graticule
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    for (let lat = 20; lat <= 36; lat += 4) {
      const p1 = this._project(lat, -9.5, w, h);
      const p2 = this._project(lat, 12.8, w, h);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (let lon = -8; lon <= 12; lon += 4) {
      const p1 = this._project(18.0, lon, w, h);
      const p2 = this._project(37.8, lon, w, h);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Algeria Landmass Polygon
    ctx.beginPath();
    ALGERIA_BORDER.forEach(([lat, lon], idx) => {
      const pt = this._project(lat, lon, w, h);
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    const landGrad = ctx.createLinearGradient(0, 0, 0, h);
    landGrad.addColorStop(0, "rgba(30, 41, 59, 0.92)");
    landGrad.addColorStop(1, "rgba(15, 23, 42, 0.95)");
    ctx.fillStyle = landGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // City labels
    ctx.font = "10px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const city of KEY_CITIES) {
      const pt = this._project(city.lat, city.lon, w, h);
      ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
      ctx.fillText(city.name, pt.x + 6, pt.y - 6);
    }

    if (!this.simData) return;

    const { agencies, perm } = this.simData;
    const n = perm.length;

    // Project all agencies and cache screen coordinates
    this.screenPositions.clear();
    for (let i = 0; i < agencies.length; i++) {
      const ag = agencies[i];
      this.screenPositions.set(ag.id, this._project(ag.lat, ag.lon, w, h));
    }

    // 1. Planned real roads (faint dashed)
    ctx.save();
    ctx.strokeStyle = "rgba(100, 116, 139, 0.30)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 5]);
    this._drawLatLonPolyline(ctx, this._concatLegPaths(0, this.legPaths.length), w, h);
    ctx.restore();

    // 2. Traveled real roads (vibrant red glow)
    if (this.completedStops >= 1) {
      let traveledCoords = [];
      if (this.completedStops >= n + 1) {
        traveledCoords = this._concatLegPaths(0, n);
      } else {
        const doneLegs = Math.min(n, this.legIndex);
        traveledCoords = this._concatLegPaths(0, doneLegs);
        if (this._lastActiveSlice && this._lastActiveSlice.traveledSlice.length) {
          traveledCoords = traveledCoords.length
            ? traveledCoords.concat(this._lastActiveSlice.traveledSlice.slice(1))
            : this._lastActiveSlice.traveledSlice;
        }
      }
      ctx.save();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2.4;
      ctx.shadowColor = "rgba(239, 68, 68, 0.55)";
      ctx.shadowBlur = 8;
      this._drawLatLonPolyline(ctx, traveledCoords, w, h);
      ctx.restore();
    }

    // 3. Active leg road ahead
    if (this._lastActiveSlice && this._lastActiveSlice.remainingSlice.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2.1;
      ctx.setLineDash([5, 4]);
      this._drawLatLonPolyline(ctx, this._lastActiveSlice.remainingSlice, w, h);
      ctx.restore();
    }

    // 4. Agency pins
    for (let stopIdx = 0; stopIdx < n; stopIdx++) {
      const id = perm[stopIdx];
      const pt = this.screenPositions.get(id);
      const isStart = stopIdx === 0;
      const visited = stopIdx < this.completedStops;
      const isTarget = this.activeTo && this.activeTo.id === id;
      const isHover = this.hoverAgencyId === id;
      const drop = this.itemByAgency.get(id);
      const isSpecial = drop && drop.kind === "special";

      let radius = isStart ? 5.5 : 3.1;
      let fill = "#1e293b";
      let stroke = "#64748b";

      if (isStart) {
        fill = visited ? "#22c55e" : "#166534";
        stroke = "#86efac";
      } else if (isTarget) {
        fill = "#f59e0b";
        stroke = "#fef08a";
        radius = 5.2;
      } else if (visited) {
        fill = isSpecial ? "#f59e0b" : "#38bdf8";
        stroke = isSpecial ? "#fef08a" : "#bae6fd";
        radius = isSpecial ? 4.5 : 3.4;
      }
      if (isHover) radius += 2.5;

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = isStart || isTarget ? 1.8 : 1;
      ctx.stroke();

      if (isTarget) {
        const ringR = 8 + Math.sin(this.pulsePhase * 2) * 3;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 5. Courier / Person icon
    const cp = this._project(this.courierLat, this.courierLon, w, h);
    ctx.save();
    ctx.translate(cp.x, cp.y);

    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(0, -4, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(-5, 6);
    ctx.lineTo(-2.5, -0.5);
    ctx.lineTo(2.5, -0.5);
    ctx.lineTo(5, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(2, -1, 4.5, 4.5);

    ctx.restore();
  }
}
