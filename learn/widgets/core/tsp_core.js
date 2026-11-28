/**
 * Exact JavaScript ports of src/tsp/ core algorithms for step-by-step toy widgets
 * and parity verification (tests/test_learn_parity.py).
 */

export function tourCost(perm, matrix) {
  const n = perm.length;
  if (n === 0) return 0.0;
  let total = 0.0;
  for (let k = 0; k < n - 1; k++) {
    total += matrix[perm[k]][perm[k + 1]];
  }
  total += matrix[perm[n - 1]][perm[0]];
  return total;
}

export function tournamentSelectionWithIndices(costs, pickedIndices) {
  let bestIdx = pickedIndices[0];
  let bestCost = costs[bestIdx];
  for (let i = 1; i < pickedIndices.length; i++) {
    const idx = pickedIndices[i];
    const c = costs[idx];
    if (c < bestCost) {
      bestCost = c;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

export function oxCrossoverWithCuts(parent1, parent2, cutA, cutB) {
  const n = parent1.length;
  if (n <= 1) return parent1.slice();
  const i = Math.min(cutA, cutB);
  const j = Math.max(cutA, cutB);
  const child = new Array(n).fill(-1);
  const used = new Uint8Array(n);

  for (let idx = i; idx <= j; idx++) {
    const val = parent1[idx];
    child[idx] = val;
    used[val] = 1;
  }

  let writePos = (j + 1) % n;
  const fillSteps = [];
  for (let offset = 0; offset < n; offset++) {
    const readPos = (j + 1 + offset) % n;
    const val = parent2[readPos];
    if (used[val] === 0) {
      child[writePos] = val;
      used[val] = 1;
      fillSteps.push({ readPos, writePos, val });
      writePos = (writePos + 1) % n;
    }
  }
  return { child, i, j, fillSteps };
}

export function oxCrossover(parent1, parent2, cutA, cutB) {
  return oxCrossoverWithCuts(parent1, parent2, cutA, cutB).child;
}

export function mutateInversionAt(perm, iRaw, jRaw) {
  const out = perm.slice();
  const n = out.length;
  if (n < 2) return out;
  const i = Math.min(iRaw, jRaw);
  const j = Math.max(iRaw, jRaw);
  let left = i;
  let right = j;
  while (left < right) {
    const tmp = out[left];
    out[left] = out[right];
    out[right] = tmp;
    left += 1;
    right -= 1;
  }
  return out;
}

export function mutateSwapAt(perm, i, j) {
  const out = perm.slice();
  if (out.length < 2) return out;
  const tmp = out[i];
  out[i] = out[j];
  out[j] = tmp;
  return out;
}

export function mutateInsertionAt(perm, i, j) {
  const out = perm.slice();
  const n = out.length;
  if (n < 2) return out;
  const val = out[i];
  if (i < j) {
    for (let k = i; k < j; k++) out[k] = out[k + 1];
  } else {
    for (let k = i; k > j; k--) out[k] = out[k - 1];
  }
  out[j] = val;
  return out;
}

export function buildPrefixCosts(perm, matrix) {
  const n = perm.length;
  const fwd = new Array(n).fill(0.0);
  const bwd = new Array(n).fill(0.0);
  for (let k = 0; k < n - 1; k++) {
    const u = perm[k];
    const v = perm[k + 1];
    fwd[k + 1] = fwd[k] + matrix[u][v];
    bwd[k + 1] = bwd[k] + matrix[v][u];
  }
  return { fwd, bwd };
}

export function twoOptDelta(perm, matrix, fwd, bwd, i, j) {
  const n = perm.length;
  const prevIdx = i === 0 ? n - 1 : i - 1;
  const nextIdx = j === n - 1 ? 0 : j + 1;

  const uPrev = perm[prevIdx];
  const uI = perm[i];
  const uJ = perm[j];
  const uNext = perm[nextIdx];

  const boundaryDelta =
    (matrix[uPrev][uJ] + matrix[uI][uNext]) -
    (matrix[uPrev][uI] + matrix[uJ][uNext]);
  const innerDelta = (bwd[j] - bwd[i]) - (fwd[j] - fwd[i]);
  return boundaryDelta + innerDelta;
}

export function twoOptDeltaBreakdown(perm, matrix, fwd, bwd, i, j) {
  const n = perm.length;
  const prevIdx = i === 0 ? n - 1 : i - 1;
  const nextIdx = j === n - 1 ? 0 : j + 1;
  const uPrev = perm[prevIdx];
  const uI = perm[i];
  const uJ = perm[j];
  const uNext = perm[nextIdx];
  const removedBoundary = matrix[uPrev][uI] + matrix[uJ][uNext];
  const addedBoundary = matrix[uPrev][uJ] + matrix[uI][uNext];
  const boundaryDelta = addedBoundary - removedBoundary;
  const innerFwd = fwd[j] - fwd[i];
  const innerBwd = bwd[j] - bwd[i];
  const innerDelta = innerBwd - innerFwd;
  return {
    uPrev, uI, uJ, uNext,
    removedBoundary, addedBoundary, boundaryDelta,
    innerFwd, innerBwd, innerDelta,
    totalDelta: boundaryDelta + innerDelta,
  };
}

export function orOptDelta(perm, matrix, i, blockLen, p) {
  const n = perm.length;
  const prevI = i === 0 ? n - 1 : i - 1;
  const nextI = (i + blockLen) % n;
  const nextP = p === n - 1 ? 0 : p + 1;

  const uPrev = perm[prevI];
  const first = perm[i];
  const last = perm[i + blockLen - 1];
  const uNext = perm[nextI];
  const uP = perm[p];
  const uPnext = perm[nextP];

  const removed = matrix[uPrev][first] + matrix[last][uNext] + matrix[uP][uPnext];
  const added = matrix[uPrev][uNext] + matrix[uP][first] + matrix[last][uPnext];
  return added - removed;
}

export function fastNonDominatedSort(objs) {
  const m = objs.length;
  if (m === 0) return { fronts: [], ranks: [] };

  const domCount = new Array(m).fill(0);
  const domList = Array.from({ length: m }, () => []);
  const ranks = new Array(m).fill(0);
  const fronts = [[]];

  for (let p = 0; p < m; p++) {
    const p0 = objs[p][0];
    const p1 = objs[p][1];
    for (let q = 0; q < m; q++) {
      if (p === q) continue;
      const q0 = objs[q][0];
      const q1 = objs[q][1];
      if (p0 <= q0 && p1 <= q1 && (p0 < q0 || p1 < q1)) {
        domList[p].push(q);
      } else if (q0 <= p0 && q1 <= p1 && (q0 < p0 || q1 < p1)) {
        domCount[p] += 1;
      }
    }
    if (domCount[p] === 0) {
      ranks[p] = 0;
      fronts[0].push(p);
    }
  }

  let rankIdx = 0;
  while (fronts[rankIdx].length > 0) {
    const nextFront = [];
    for (const p of fronts[rankIdx]) {
      for (const q of domList[p]) {
        domCount[q] -= 1;
        if (domCount[q] === 0) {
          ranks[q] = rankIdx + 1;
          nextFront.push(q);
        }
      }
    }
    rankIdx += 1;
    if (nextFront.length > 0) fronts.push(nextFront);
    else break;
  }

  return { fronts, ranks };
}

export function crowdingDistance(objs, front) {
  const k = front.length;
  if (k === 0) return [];
  if (k <= 2) return new Array(k).fill(Infinity);

  const dist = new Array(k).fill(0.0);
  const nObj = objs[0].length;

  for (let m = 0; m < nObj; m++) {
    const order = Array.from({ length: k }, (_, pos) => pos).sort(
      (a, b) => objs[front[a]][m] - objs[front[b]][m]
    );
    dist[order[0]] = Infinity;
    dist[order[k - 1]] = Infinity;
    const minV = objs[front[order[0]]][m];
    const maxV = objs[front[order[k - 1]]][m];
    const span = maxV - minV;
    if (span <= 1e-12) continue;
    for (let pos = 1; pos < k - 1; pos++) {
      if (Number.isFinite(dist[order[pos]])) {
        dist[order[pos]] += (objs[front[order[pos + 1]]][m] - objs[front[order[pos - 1]]][m]) / span;
      }
    }
  }
  return dist;
}

export function hypervolume2d(points, refPoint) {
  if (!points || points.length === 0) return 0.0;
  const rx = refPoint[0];
  const ry = refPoint[1];
  const valid = points.filter((p) => p[0] < rx && p[1] < ry);
  if (valid.length === 0) return 0.0;

  const { fronts } = fastNonDominatedSort(valid);
  const nd = fronts[0].map((idx) => valid[idx]).sort((a, b) => a[0] - b[0]);

  let hv = 0.0;
  let prevY = ry;
  for (const [x, y] of nd) {
    if (y < prevY) {
      hv += (rx - x) * (prevY - y);
      prevY = y;
    }
  }
  return hv;
}
