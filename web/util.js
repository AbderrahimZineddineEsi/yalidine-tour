/** Small shared helpers for the dashboard modules. */

export function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function fmtNum(v, digits = 1) {
  return typeof v === "number" && Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 }) : "-";
}

export function fmtHours(seconds) {
  if (!Number.isFinite(seconds)) return "-";
  const totalMin = Math.round(seconds / 60);
  return `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, "0")}m`;
}

/** Cost of a catalog entry in display units (km or hours). */
export function displayCost(entry) {
  if (typeof entry.cost !== "number") return "-";
  return entry.objective === "dur" ? `${(entry.cost / 3600).toFixed(1)} h` : `${fmtNum(entry.cost, 1)} km`;
}

export function gapClass(pct) {
  if (pct == null) return "gap-none";
  if (pct <= 0.5) return "gap-great";
  if (pct <= 3) return "gap-good";
  if (pct <= 10) return "gap-ok";
  return "gap-bad";
}

export function gapChip(label, pct) {
  if (pct == null) return "";
  const v = Math.abs(pct) < 0.005 ? 0 : pct;
  const sign = v > 0 ? "+" : "";
  return `<span class="gap-chip ${gapClass(v)}" title="${esc(label)}">${esc(label)} ${sign}${v.toFixed(2)}%</span>`;
}

/** Fun rank for a distance run, from its gap to the reference tour. */
export function rankFor(gapRefPct) {
  if (gapRefPct == null) return null;
  if (gapRefPct <= 0.005) return { icon: "👑", title: "Legend", note: "You matched the reference tour." };
  if (gapRefPct <= 0.5) return { icon: "🏆", title: "Grand master courier", note: "Within 0.5% of the best-known tour." };
  if (gapRefPct <= 2) return { icon: "🥇", title: "Road master", note: "Within 2% of the best-known tour." };
  if (gapRefPct <= 5) return { icon: "🚚", title: "Seasoned courier", note: "Within 5%: a very usable route." };
  if (gapRefPct <= 15) return { icon: "🛵", title: "Apprentice courier", note: "Plenty of detours left to remove." };
  return { icon: "🐢", title: "Lost in the Sahara", note: "The search has not converged yet: give it more budget or local search." };
}

export async function getJson(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function postJson(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
