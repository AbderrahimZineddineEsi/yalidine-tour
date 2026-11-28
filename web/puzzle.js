/**
 * 14x14 Jigsaw Puzzle Assembly & Realistic Chaining Engine
 * - 196 interlocking jigsaw pieces + 5 special/empty/bonus drops = 201 agencies
 * - Isolated pieces wait in the Loose Pieces Tray until an adjacent piece is found
 * - Adjacent pieces snap & merge into connected chains on the 14x14 board
 */

export const GRID_SIZE = 14;
export const PUZZLE_PIECES_COUNT = GRID_SIZE * GRID_SIZE; // 196

export const SPECIAL_ITEMS = [
  {
    key: "empty_box",
    title: "Empty Parcel",
    icon: "📦",
    badge: "DECOY",
    color: "#fb7185",
    desc: "Shipping slip inside, zero puzzle pieces!",
  },
  {
    key: "golden_badge",
    title: "Yalidine Gold Crest",
    icon: "🏅",
    badge: "BADGE",
    color: "#fbbf24",
    desc: "Founder's Express commemorative crest.",
  },
  {
    key: "mint_tea",
    title: "Sahara Mint Tea",
    icon: "🫖",
    badge: "BOOST",
    color: "#34d399",
    desc: "Desert pitstop! Courier morale +100%.",
  },
  {
    key: "turbo_stamp",
    title: "Priority Air Seal",
    icon: "⚡",
    badge: "BONUS",
    color: "#38bdf8",
    desc: "VIP express routing stamp unlocked.",
  },
  {
    key: "wilaya_compass",
    title: "58-Wilaya Compass",
    icon: "🧭",
    badge: "RELIC",
    color: "#c084fc",
    desc: "Golden navigator relic across Algeria.",
  },
];

const CHAIN_COLORS = [
  "#38bdf8",
  "#f59e0b",
  "#34d399",
  "#f472b6",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
  "#facc15",
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(arr, rng) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Assign 196 puzzle pieces + 5 special drops across 201 agency IDs deterministically.
 */
export function generateAgencyDrops(nAgencies, seed = 42) {
  const rng = mulberry32(seed);
  const items = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      items.push({
        kind: "piece",
        pieceIndex: r * GRID_SIZE + c,
        row: r,
        col: c,
        tiltDeg: (rng() - 0.5) * 34, // -17..+17 deg for loose tray realism
      });
    }
  }
  for (const sp of SPECIAL_ITEMS) {
    items.push({
      kind: "special",
      ...sp,
    });
  }

  // Pad if ever tested with != 201 nodes, or slice safely
  while (items.length < nAgencies) {
    items.push({
      kind: "special",
      key: `extra_${items.length}`,
      title: "Bonus Parcel",
      icon: "🎁",
      badge: "BONUS",
      color: "#94a3b8",
      desc: "Extra logistics parcel.",
    });
  }

  const agencyOrder = shuffled(
    Array.from({ length: nAgencies }, (_, i) => i),
    rng
  );
  const shuffledItems = shuffled(items.slice(0, nAgencies), rng);

  const byAgency = new Map();
  for (let i = 0; i < nAgencies; i++) {
    byAgency.set(agencyOrder[i], shuffledItems[i]);
  }
  return byAgency;
}

/**
 * Union-Find evaluation of collected pieces & chains up to `completedStops`.
 */
export function evaluatePuzzleProgress(perm, itemByAgency, completedStops) {
  const collected = new Set();
  const parent = Array.from({ length: PUZZLE_PIECES_COUNT }, (_, i) => i);
  const size = Array(PUZZLE_PIECES_COUNT).fill(1);
  const specialFound = [];

  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };

  const union = (a, b) => {
    let ra = find(a);
    let rb = find(b);
    if (ra === rb) return false;
    if (size[ra] < size[rb]) {
      const tmp = ra;
      ra = rb;
      rb = tmp;
    }
    parent[rb] = ra;
    size[ra] += size[rb];
    return true;
  };

  let lastEvent = null;
  const limit = Math.min(completedStops, perm.length);

  for (let step = 0; step < limit; step++) {
    const agencyId = perm[step];
    const drop = itemByAgency.get(agencyId);
    if (!drop) continue;

    if (drop.kind === "special") {
      specialFound.push({ ...drop, step, agencyId });
      if (step === limit - 1) {
        lastEvent = {
          type: "special",
          drop,
          step,
          agencyId,
          chainDelta: 0,
        };
      }
      continue;
    }

    const idx = drop.pieceIndex;
    const r = drop.row;
    const c = drop.col;
    collected.add(idx);

    const neighbors = [];
    if (r > 0) neighbors.push((r - 1) * GRID_SIZE + c);
    if (r < GRID_SIZE - 1) neighbors.push((r + 1) * GRID_SIZE + c);
    if (c > 0) neighbors.push(r * GRID_SIZE + (c - 1));
    if (c < GRID_SIZE - 1) neighbors.push(r * GRID_SIZE + (c + 1));

    const touchedRootsBefore = new Set();
    let pulledLooseCount = 0;
    for (const nb of neighbors) {
      if (collected.has(nb)) {
        const root = find(nb);
        if (!touchedRootsBefore.has(root)) {
          touchedRootsBefore.add(root);
          if (size[root] === 1) pulledLooseCount++;
        }
      }
    }

    let mergedCount = 0;
    for (const nb of neighbors) {
      if (collected.has(nb)) {
        if (union(idx, nb)) mergedCount++;
      }
    }

    const newRoot = find(idx);
    const newSize = size[newRoot];

    if (step === limit - 1) {
      let type = "loose";
      if (newSize >= 2) {
        if (touchedRootsBefore.size >= 2) type = "merge";
        else if (pulledLooseCount >= 1 && touchedRootsBefore.size === 1) type = "new_chain";
        else type = "attach";
      }
      lastEvent = {
        type,
        drop,
        step,
        agencyId,
        chainSize: newSize,
        pulledLooseCount,
        mergedChains: touchedRootsBefore.size,
        mergedCount,
      };
    }
  }

  // Group pieces into chains (size >= 2) and loose pieces (size === 1)
  const loosePieces = [];
  const chainsByRoot = new Map();

  for (const idx of collected) {
    const r = find(idx);
    if (size[r] === 1) {
      const row = Math.floor(idx / GRID_SIZE);
      const col = idx % GRID_SIZE;
      loosePieces.push({ pieceIndex: idx, row, col });
    } else {
      if (!chainsByRoot.has(r)) chainsByRoot.set(r, []);
      chainsByRoot.get(r).push(idx);
    }
  }

  const chains = Array.from(chainsByRoot.entries())
    .map(([root, members]) => ({
      root,
      members,
      size: members.length,
      color: CHAIN_COLORS[root % CHAIN_COLORS.length],
    }))
    .sort((a, b) => b.size - a.size);

  const rootOfPiece = new Map();
  const colorOfRoot = new Map();
  for (const ch of chains) {
    colorOfRoot.set(ch.root, ch.color);
    for (const m of ch.members) {
      rootOfPiece.set(m, ch.root);
    }
  }

  return {
    collectedCount: collected.size,
    collectedSet: collected,
    loosePieces,
    chains,
    largestChain: chains.length ? chains[0].size : 0,
    specialFound,
    rootOfPiece,
    colorOfRoot,
    lastEvent,
    isComplete: collected.size === PUZZLE_PIECES_COUNT && chains.length === 1,
  };
}

/**
 * Generates deterministic jigsaw tab polarity (+1 out, -1 in, 0 flat) for 14x14 grid.
 */
function buildTabGrid(seed) {
  const rng = mulberry32(seed + 99991);
  // hTabs[r][c] is bottom edge of (r, c) for r in 0..12
  const hTabs = Array.from({ length: GRID_SIZE - 1 }, () =>
    Array.from({ length: GRID_SIZE }, () => (rng() < 0.5 ? 1 : -1))
  );
  // vTabs[r][c] is right edge of (r, c) for c in 0..12
  const vTabs = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE - 1 }, () => (rng() < 0.5 ? 1 : -1))
  );
  return { hTabs, vTabs };
}

function traceJigsawSide(ctx, x1, y1, x2, y2, tabDir) {
  if (tabDir === 0) {
    ctx.lineTo(x2, y2);
    return;
  }
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  // Normal pointing outward relative to clockwise traversal
  const nx = uy * tabDir;
  const ny = -ux * tabDir;

  const p = (t, n) => [x1 + ux * (t * len) + nx * (n * len), y1 + uy * (t * len) + ny * (n * len)];

  const [a1x, a1y] = p(0.35, 0);
  const [c1x, c1y] = p(0.38, 0.04);
  const [c2x, c2y] = p(0.34, 0.19);
  const [m1x, m1y] = p(0.42, 0.22);

  const [c3x, c3y] = p(0.47, 0.25);
  const [c4x, c4y] = p(0.53, 0.25);
  const [m2x, m2y] = p(0.58, 0.22);

  const [c5x, c5y] = p(0.66, 0.19);
  const [c6x, c6y] = p(0.62, 0.04);
  const [b1x, b1y] = p(0.65, 0);

  ctx.lineTo(a1x, a1y);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, m1x, m1y);
  ctx.bezierCurveTo(c3x, c3y, c4x, c4y, m2x, m2y);
  ctx.bezierCurveTo(c5x, c5y, c6x, c6y, b1x, b1y);
  ctx.lineTo(x2, y2);
}

function tracePiecePath(ctx, r, c, x, y, cellSize, tabs) {
  const top = r === 0 ? 0 : -tabs.hTabs[r - 1][c];
  const right = c === GRID_SIZE - 1 ? 0 : tabs.vTabs[r][c];
  const bottom = r === GRID_SIZE - 1 ? 0 : tabs.hTabs[r][c];
  const left = c === 0 ? 0 : -tabs.vTabs[r][c - 1];

  ctx.beginPath();
  ctx.moveTo(x, y);
  traceJigsawSide(ctx, x, y, x + cellSize, y, top);
  traceJigsawSide(ctx, x + cellSize, y, x + cellSize, y + cellSize, right);
  traceJigsawSide(ctx, x + cellSize, y + cellSize, x, y + cellSize, bottom);
  traceJigsawSide(ctx, x, y + cellSize, x, y, left);
  ctx.closePath();
}

/**
 * Paints rich procedural master artwork onto an offscreen canvas (700x700)
 */
function paintMasterArtwork(theme = "algeria", size = 700) {
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const ctx = off.getContext("2d");

  if (theme === "mosaic") {
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, "#1e1b4b");
    bg.addColorStop(0.5, "#312e81");
    bg.addColorStop(1, "#0f172a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    const step = size / 7;
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 7; gx++) {
        const cx = (gx + 0.5) * step;
        const cy = (gy + 0.5) * step;
        const hue = (gx * 34 + gy * 42) % 360;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(((gx + gy) % 2) * (Math.PI / 8));
        ctx.fillStyle = `hsla(${hue}, 78%, 55%, 0.35)`;
        ctx.strokeStyle = `hsla(${(hue + 45) % 360}, 90%, 70%, 0.72)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const ang = (i * Math.PI) / 8;
          const rad = i % 2 === 0 ? step * 0.44 : step * 0.22;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    // Center medallion
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(239, 68, 68, 0.88)";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#fbbf24";
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${size * 0.048}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("YALIDINE", size / 2, size / 2 - 12);
    ctx.font = `bold ${size * 0.03}px ui-monospace, monospace`;
    ctx.fillStyle = "#fde68a";
    ctx.fillText("201 AGENCIES", size / 2, size / 2 + 22);
    return off;
  }

  if (theme === "blueprint") {
    ctx.fillStyle = "#082f49";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = 1;
    const step = size / 14;
    for (let i = 0; i <= 14; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }
    // Concentric radar rings
    for (let r = 80; r <= 320; r += 60) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(125, 211, 252, 0.35)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    // Diagonal express vectors
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size * 0.14, size * 0.28);
    ctx.quadraticCurveTo(size * 0.45, size * 0.12, size * 0.85, size * 0.22);
    ctx.quadraticCurveTo(size * 0.72, size * 0.65, size * 0.56, size * 0.86);
    ctx.quadraticCurveTo(size * 0.24, size * 0.72, size * 0.14, size * 0.28);
    ctx.stroke();

    ctx.fillStyle = "#e0f2fe";
    ctx.font = `bold ${size * 0.05}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.fillText("ALGERIA TSP 14×14", size / 2, size * 0.5);
    ctx.fillStyle = "#fbbf24";
    ctx.font = `bold ${size * 0.028}px ui-monospace, monospace`;
    ctx.fillText("OPTIMIZED PUZZLE NETWORK", size / 2, size * 0.56);
    return off;
  }

  // Default: "algeria" Panorama (Sunset Sahara + Atlas + Mediterranean + Crescent Emblem)
  const sky = ctx.createLinearGradient(0, 0, 0, size * 0.68);
  sky.addColorStop(0, "#0f172a");
  sky.addColorStop(0.45, "#1e3a8a");
  sky.addColorStop(0.82, "#c2410c");
  sky.addColorStop(1, "#f59e0b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, size, size);

  // Stars
  const rng = mulberry32(77);
  for (let i = 0; i < 65; i++) {
    const sx = rng() * size;
    const sy = rng() * size * 0.42;
    const sr = 0.8 + rng() * 1.8;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + rng() * 0.6})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glowing Sun / Crescent Halo
  const sunX = size * 0.5;
  const sunY = size * 0.36;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, size * 0.28);
  sunGlow.addColorStop(0, "rgba(254, 240, 138, 0.95)");
  sunGlow.addColorStop(0.45, "rgba(251, 146, 60, 0.45)");
  sunGlow.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, size * 0.28, 0, Math.PI * 2);
  ctx.fill();

  // Crescent & Star emblem in sky
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(sunX - 8, sunY - 10, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1e3a8a";
  ctx.beginPath();
  ctx.arc(sunX + 8, sunY - 12, 39, 0, Math.PI * 2);
  ctx.fill();

  // 5-point star
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? 18 : 7.5;
    const px = sunX + 18 + Math.cos(ang) * rad;
    const py = sunY - 12 + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Atlas Mountain Ridge
  ctx.fillStyle = "#1e293b";
  ctx.beginPath();
  ctx.moveTo(0, size * 0.62);
  ctx.lineTo(size * 0.14, size * 0.47);
  ctx.lineTo(size * 0.29, size * 0.56);
  ctx.lineTo(size * 0.46, size * 0.43);
  ctx.lineTo(size * 0.64, size * 0.55);
  ctx.lineTo(size * 0.81, size * 0.45);
  ctx.lineTo(size, size * 0.58);
  ctx.lineTo(size, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  // Maqam Echahid (Martyrs' Memorial) silhouette on ridge
  const mx = size * 0.46;
  const my = size * 0.44;
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.moveTo(mx - 18, my + 24);
  ctx.quadraticCurveTo(mx - 6, my - 26, mx, my - 46);
  ctx.quadraticCurveTo(mx + 6, my - 26, mx + 18, my + 24);
  ctx.closePath();
  ctx.fill();

  // Mediterranean Sea band on left-mid + Sahara dunes foreground
  const dune1 = ctx.createLinearGradient(0, size * 0.58, 0, size);
  dune1.addColorStop(0, "#d97706");
  dune1.addColorStop(1, "#78350f");
  ctx.fillStyle = dune1;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.66);
  ctx.quadraticCurveTo(size * 0.28, size * 0.56, size * 0.56, size * 0.68);
  ctx.quadraticCurveTo(size * 0.82, size * 0.77, size, size * 0.62);
  ctx.lineTo(size, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  const dune2 = ctx.createLinearGradient(0, size * 0.74, 0, size);
  dune2.addColorStop(0, "#f59e0b");
  dune2.addColorStop(1, "#92400e");
  ctx.fillStyle = dune2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.82);
  ctx.quadraticCurveTo(size * 0.34, size * 0.72, size * 0.68, size * 0.84);
  ctx.quadraticCurveTo(size * 0.88, size * 0.9, size, size * 0.8);
  ctx.lineTo(size, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  // Oasis palms silhouette
  const drawPalm = (px, py, scale) => {
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + 6 * scale, py - 24 * scale, px + 2 * scale, py - 44 * scale);
    ctx.stroke();
    ctx.fillStyle = "#166534";
    for (let a = -2.4; a <= 0.8; a += 0.65) {
      ctx.beginPath();
      ctx.ellipse(
        px + 2 * scale + Math.cos(a) * 14 * scale,
        py - 44 * scale + Math.sin(a) * 8 * scale,
        14 * scale,
        4 * scale,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  };
  drawPalm(size * 0.2, size * 0.78, 1.3);
  drawPalm(size * 0.25, size * 0.8, 1.0);
  drawPalm(size * 0.79, size * 0.79, 1.2);

  // Express Banner Ribbon at bottom
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillRect(0, size * 0.87, size, size * 0.13);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(0, size * 0.87, size, 4);
  ctx.fillStyle = "#f8fafc";
  ctx.font = `bold ${size * 0.044}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("YALIDINE PUZZLE QUEST • ALGERIA", size / 2, size * 0.935);

  return off;
}

export class PuzzleBoardRenderer {
  constructor(boardCanvas, trayContainer) {
    this.boardCanvas = boardCanvas;
    this.trayContainer = trayContainer;
    this.theme = "algeria";
    this.seed = 42;
    this.tabs = buildTabGrid(this.seed);
    this.masterCanvas = paintMasterArtwork(this.theme, 700);
    this.flashPieces = new Map(); // pieceIndex -> expiry timestamp
  }

  setTheme(theme) {
    this.theme = theme;
    this.masterCanvas = paintMasterArtwork(theme, 700);
  }

  setSeed(seed) {
    this.seed = seed;
    this.tabs = buildTabGrid(seed);
  }

  triggerFlash(pieceIndices, durationMs = 750) {
    const until = performance.now() + durationMs;
    for (const idx of pieceIndices) {
      this.flashPieces.set(idx, until);
    }
  }

  renderBoard(state) {
    const canvas = this.boardCanvas;
    const dpr = window.devicePixelRatio || 1;
    const cssSize = Math.min(canvas.clientWidth || 380, canvas.clientHeight || 380);
    const boxW = canvas.clientWidth || 380;
    const boxH = canvas.clientHeight || 380;

    if (canvas.width !== Math.round(boxW * dpr) || canvas.height !== Math.round(boxH * dpr)) {
      canvas.width = Math.round(boxW * dpr);
      canvas.height = Math.round(boxH * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, boxW, boxH);

    const pad = 12;
    const boardDim = Math.max(140, cssSize - pad * 2);
    const cell = boardDim / GRID_SIZE;
    const ox = (boxW - boardDim) / 2;
    const oy = (boxH - boardDim) / 2;

    // Board recessed base
    ctx.fillStyle = "#090f1d";
    ctx.strokeStyle = state.isComplete ? "#fbbf24" : "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = state.isComplete ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(ox - 4, oy - 4, boardDim + 8, boardDim + 8, 8);
    ctx.fill();
    ctx.stroke();

    // Subtle blueprint ghost of master image (5% opacity) + 14x14 grid slots
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.drawImage(this.masterCanvas, ox, oy, boardDim, boardDim);
    ctx.restore();

    ctx.strokeStyle = "rgba(148, 163, 184, 0.11)";
    ctx.lineWidth = 0.8;
    for (let i = 1; i < GRID_SIZE; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + i * cell, oy);
      ctx.lineTo(ox + i * cell, oy + boardDim);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ox, oy + i * cell);
      ctx.lineTo(ox + boardDim, oy + i * cell);
      ctx.stroke();
    }

    const now = performance.now();
    const masterCell = this.masterCanvas.width / GRID_SIZE;

    // Render chained pieces (components of size >= 2) onto the 14x14 board
    for (const ch of state.chains) {
      for (const idx of ch.members) {
        const r = Math.floor(idx / GRID_SIZE);
        const c = idx % GRID_SIZE;
        const px = ox + c * cell;
        const py = oy + r * cell;

        ctx.save();
        tracePiecePath(ctx, r, c, px, py, cell, this.tabs);
        ctx.clip();

        // Draw exact piece region from master artwork (scaled cleanly)
        const scale = cell / masterCell;
        ctx.drawImage(
          this.masterCanvas,
          0,
          0,
          this.masterCanvas.width,
          this.masterCanvas.height,
          ox,
          oy,
          this.masterCanvas.width * scale,
          this.masterCanvas.height * scale
        );

        // Flash overlay on newly snapped pieces
        const flashUntil = this.flashPieces.get(idx);
        if (flashUntil && flashUntil > now) {
          const alpha = ((flashUntil - now) / 750) * 0.55;
          ctx.fillStyle = `rgba(251, 191, 36, ${alpha.toFixed(3)})`;
          ctx.fillRect(px - cell * 0.3, py - cell * 0.3, cell * 1.6, cell * 1.6);
        }
        ctx.restore();

        // Stroke jigsaw seam: subtle inside chain, bright chain color along outer exposed edges
        ctx.save();
        tracePiecePath(ctx, r, c, px, py, cell, this.tabs);
        ctx.strokeStyle = state.isComplete
          ? "rgba(251, 191, 36, 0.22)"
          : "rgba(15, 23, 42, 0.55)";
        ctx.lineWidth = state.isComplete ? 0.6 : 1.0;
        ctx.stroke();
        ctx.restore();
      }

      // Draw luminous chain perimeter highlight if puzzle isn't 100% finished yet
      if (!state.isComplete) {
        const memberSet = new Set(ch.members);
        ctx.save();
        ctx.strokeStyle = ch.color;
        ctx.lineWidth = 2.0;
        ctx.shadowColor = ch.color;
        ctx.shadowBlur = 6;
        for (const idx of ch.members) {
          const r = Math.floor(idx / GRID_SIZE);
          const c = idx % GRID_SIZE;
          const px = ox + c * cell;
          const py = oy + r * cell;

          const edges = [
            { nr: r - 1, nc: c, x1: px, y1: py, x2: px + cell, y2: py, tab: r === 0 ? 0 : -this.tabs.hTabs[r - 1][c] },
            { nr: r, nc: c + 1, x1: px + cell, y1: py, x2: px + cell, y2: py + cell, tab: c === GRID_SIZE - 1 ? 0 : this.tabs.vTabs[r][c] },
            { nr: r + 1, nc: c, x1: px + cell, y1: py + cell, x2: px, y2: py + cell, tab: r === GRID_SIZE - 1 ? 0 : this.tabs.hTabs[r][c] },
            { nr: r, nc: c - 1, x1: px, y1: py + cell, x2: px, y2: py, tab: c === 0 ? 0 : -this.tabs.vTabs[r][c - 1] },
          ];

          for (const ed of edges) {
            const hasNeighbor =
              ed.nr >= 0 &&
              ed.nr < GRID_SIZE &&
              ed.nc >= 0 &&
              ed.nc < GRID_SIZE &&
              memberSet.has(ed.nr * GRID_SIZE + ed.nc);
            if (!hasNeighbor) {
              ctx.beginPath();
              ctx.moveTo(ed.x1, ed.y1);
              traceJigsawSide(ctx, ed.x1, ed.y1, ed.x2, ed.y2, ed.tab);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }
    }
  }

  renderLooseTray(state, itemByAgency, perm, completedStops) {
    const container = this.trayContainer;
    if (!container) return;

    if (!state.loosePieces.length) {
      container.innerHTML = `<div class="tray-empty">${
        state.isComplete
          ? "All 196 pieces chained and locked!"
          : completedStops === 0
          ? "Start the tour to collect puzzle pieces..."
          : "No loose waiting pieces right now — every collected piece is chained!"
      }</div>`;
      return;
    }

    // Build lookup for tilt angle of each loose piece
    const tiltByIndex = new Map();
    for (let s = 0; s < Math.min(completedStops, perm.length); s++) {
      const drop = itemByAgency.get(perm[s]);
      if (drop && drop.kind === "piece") {
        tiltByIndex.set(drop.pieceIndex, drop.tiltDeg || 0);
      }
    }

    // Render miniature canvas chips for loose pieces (up to 40 visible smoothly, with overflow badge)
    const maxShow = 36;
    const shown = state.loosePieces.slice(-maxShow);
    const hiddenCount = state.loosePieces.length - shown.length;

    container.innerHTML = "";
    const masterCell = this.masterCanvas.width / GRID_SIZE;

    for (const lp of shown) {
      const chip = document.createElement("div");
      chip.className = "loose-piece-chip";
      const tilt = tiltByIndex.get(lp.pieceIndex) ?? 0;
      chip.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
      chip.title = `Loose Piece (Row ${lp.row + 1}, Col ${lp.col + 1}) — waiting for adjacent match!`;

      const mini = document.createElement("canvas");
      mini.width = 44;
      mini.height = 44;
      const mctx = mini.getContext("2d");
      const pad = 8;
      const cSize = 28;
      mctx.save();
      tracePiecePath(mctx, lp.row, lp.col, pad, pad, cSize, this.tabs);
      mctx.clip();
      const scale = cSize / masterCell;
      mctx.drawImage(
        this.masterCanvas,
        0,
        0,
        this.masterCanvas.width,
        this.masterCanvas.height,
        pad - lp.col * cSize,
        pad - lp.row * cSize,
        this.masterCanvas.width * scale,
        this.masterCanvas.height * scale
      );
      mctx.restore();

      mctx.save();
      tracePiecePath(mctx, lp.row, lp.col, pad, pad, cSize, this.tabs);
      mctx.strokeStyle = "#f59e0b";
      mctx.lineWidth = 1.4;
      mctx.stroke();
      mctx.restore();

      const lbl = document.createElement("span");
      lbl.className = "loose-coord";
      lbl.textContent = `${lp.row + 1},${lp.col + 1}`;

      chip.appendChild(mini);
      chip.appendChild(lbl);
      container.appendChild(chip);
    }

    if (hiddenCount > 0) {
      const more = document.createElement("div");
      more.className = "loose-overflow";
      more.textContent = `+${hiddenCount} more`;
      container.appendChild(more);
    }
  }
}
