"""Compare OSRM full matrices against Google Routes API sample.

Usage:
  uv run python scripts/compare_sources.py
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.stats import pearsonr

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RESULTS_DIR = ROOT / "results"
FIG_DIR = RESULTS_DIR / "figures"

AGENCIES_PATH = DATA_DIR / "agencies.csv"
OSRM_DIST_PATH = DATA_DIR / "osrm_distance_km.npy"
OSRM_DUR_PATH = DATA_DIR / "osrm_duration_s.npy"
GOOGLE_SAMPLE_PATH = DATA_DIR / "google_sample.csv"
OUT_JSON = RESULTS_DIR / "source_comparison.json"

STRATA = ("north", "highlands", "south")
DISTANCE_BANDS = [
    ("<50", 0.0, 50.0),
    ("50-200", 50.0, 200.0),
    ("200-500", 200.0, 500.0),
    ("500-1000", 500.0, 1000.0),
    (">1000", 1000.0, math.inf),
]


def stratum_of(lat: float) -> str:
    """Classify latitude into north (>=35), highlands (32..35), or south (<32)."""
    if lat >= 35.0:
        return "north"
    if lat >= 32.0:
        return "highlands"
    return "south"


def safe_pearson(x: np.ndarray, y: np.ndarray) -> float | None:
    """Compute Pearson r, returning None if fewer than 2 points or zero variance."""
    if len(x) < 2 or np.std(x) == 0.0 or np.std(y) == 0.0:
        return None
    r, _ = pearsonr(x, y)
    return float(r)


def compute_pair_metrics(osrm_vals: np.ndarray, google_vals: np.ndarray) -> dict:
    """Compute MAE, MAPE%, median ratio (osrm/google), and Pearson r."""
    if len(osrm_vals) == 0:
        return {
            "count": 0,
            "mae": None,
            "mape_pct": None,
            "median_ratio": None,
            "pearson_r": None,
        }
    diff = np.abs(osrm_vals - google_vals)
    pos = google_vals > 0
    mape = float(np.mean(diff[pos] / google_vals[pos]) * 100.0) if np.any(pos) else None
    med_ratio = float(np.median(osrm_vals[pos] / google_vals[pos])) if np.any(pos) else None
    return {
        "count": int(len(osrm_vals)),
        "mae": float(np.mean(diff)),
        "mape_pct": mape,
        "median_ratio": med_ratio,
        "pearson_r": safe_pearson(osrm_vals, google_vals),
    }


def compute_asymmetry(mat: np.ndarray) -> dict:
    """Compute off-diagonal asymmetry |m_ij - m_ji| / m_ij for positive finite pairs."""
    n = mat.shape[0]
    off_diag = ~np.eye(n, dtype=bool)
    valid = off_diag & np.isfinite(mat) & np.isfinite(mat.T) & (mat > 0)
    rel = np.abs(mat[valid] - mat.T[valid]) / mat[valid]
    if len(rel) == 0:
        return {"count": 0, "mean": None, "median": None, "p95": None, "max": None}
    return {
        "count": int(len(rel)),
        "mean": float(np.mean(rel)),
        "median": float(np.median(rel)),
        "p95": float(np.percentile(rel, 95)),
        "max": float(np.max(rel)),
    }


def load_agencies() -> list[dict[str, str]]:
    """Load agencies sorted by id."""
    with AGENCIES_PATH.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=lambda r: int(r["id"]))
    return rows


def load_valid_pairs(
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
    agencies: list[dict[str, str]],
) -> dict[str, object]:
    """Load valid Google vs OSRM comparison pairs (excluding i==j and failed pairs)."""
    g_dist, o_dist = [], []
    g_dur, o_dur = [], []
    src_strata, dst_strata = [], []
    total_rows = 0
    skipped_diag = 0
    skipped_failed = 0

    with GOOGLE_SAMPLE_PATH.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            total_rows += 1
            i, j = int(row["i"]), int(row["j"])
            if i == j:
                skipped_diag += 1
                continue
            if row["condition"] != "ROUTE_EXISTS" or not row["distance_km"] or not row["duration_s"]:
                skipped_failed += 1
                continue
            gd = float(row["distance_km"])
            gt = float(row["duration_s"])
            od = float(osrm_dist[i, j])
            ot = float(osrm_dur[i, j])
            if not (math.isfinite(gd) and math.isfinite(gt) and math.isfinite(od) and math.isfinite(ot)):
                skipped_failed += 1
                continue
            g_dist.append(gd)
            o_dist.append(od)
            g_dur.append(gt)
            o_dur.append(ot)
            src_strata.append(stratum_of(float(agencies[i]["lat"])))
            dst_strata.append(stratum_of(float(agencies[j]["lat"])))

    return {
        "total_rows": total_rows,
        "skipped_diag": skipped_diag,
        "skipped_failed": skipped_failed,
        "g_dist": np.array(g_dist, dtype=np.float64),
        "o_dist": np.array(o_dist, dtype=np.float64),
        "g_dur": np.array(g_dur, dtype=np.float64),
        "o_dur": np.array(o_dur, dtype=np.float64),
        "src_strata": np.array(src_strata),
        "dst_strata": np.array(dst_strata),
    }


def make_figures(
    g_dist: np.ndarray,
    o_dist: np.ndarray,
    g_dur: np.ndarray,
    o_dur: np.ndarray,
) -> None:
    """Save diagnostic comparison figures to results/figures/."""
    FIG_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Scatter OSRM vs Google duration (log axes, y=x line)
    pos = (g_dur > 0) & (o_dur > 0)
    fig, ax = plt.subplots(figsize=(6.5, 6.0))
    if np.any(pos):
        gx = g_dur[pos] / 60.0  # minutes for readability
        oy = o_dur[pos] / 60.0
        ax.scatter(gx, oy, alpha=0.45, s=18, edgecolors="none", label="Pairs (OSRM vs Google)")
        lo = min(float(np.min(gx)), float(np.min(oy))) * 0.8
        hi = max(float(np.max(gx)), float(np.max(oy))) * 1.25
        ax.plot([lo, hi], [lo, hi], "r--", linewidth=1.2, label="y = x")
        ax.set_xlim(lo, hi)
        ax.set_ylim(lo, hi)
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlabel("Google duration (minutes, log scale)")
    ax.set_ylabel("OSRM duration (minutes, log scale)")
    ax.set_title(f"OSRM vs Google Route Duration (n={int(np.sum(pos))})")
    ax.grid(True, which="both", linestyle=":", alpha=0.5)
    ax.legend()
    fig.tight_layout()
    fig.savefig(FIG_DIR / "osrm_vs_google_duration.png", dpi=150)
    plt.close(fig)

    # 2. Ratio (OSRM / Google) vs Google distance
    pos_r = (g_dist > 0) & (g_dur > 0) & (o_dur > 0) & (o_dist > 0)
    fig, ax = plt.subplots(figsize=(7.5, 5.0))
    if np.any(pos_r):
        x_km = g_dist[pos_r]
        dur_ratio = o_dur[pos_r] / g_dur[pos_r]
        dist_ratio = o_dist[pos_r] / g_dist[pos_r]
        ax.scatter(x_km, dur_ratio, alpha=0.55, s=20, label="Duration ratio (OSRM / Google)")
        ax.scatter(x_km, dist_ratio, alpha=0.45, s=18, marker="^", label="Distance ratio (OSRM / Google)")
        ax.axhline(1.0, color="red", linestyle="--", linewidth=1.1, label="Ratio = 1.0")
    ax.set_xlabel("Google distance (km)")
    ax.set_ylabel("Ratio (OSRM / Google)")
    ax.set_title(f"OSRM / Google Ratio vs Distance (n={int(np.sum(pos_r))})")
    ax.grid(True, linestyle=":", alpha=0.5)
    ax.legend()
    fig.tight_layout()
    fig.savefig(FIG_DIR / "osrm_google_ratio_vs_distance.png", dpi=150)
    plt.close(fig)


def main() -> None:
    agencies = load_agencies()
    osrm_dist = np.load(OSRM_DIST_PATH)
    osrm_dur = np.load(OSRM_DUR_PATH)

    pairs = load_valid_pairs(osrm_dist, osrm_dur, agencies)
    g_dist = pairs["g_dist"]
    o_dist = pairs["o_dist"]
    g_dur = pairs["g_dur"]
    o_dur = pairs["o_dur"]
    src_strata = pairs["src_strata"]
    dst_strata = pairs["dst_strata"]

    dist_metrics = compute_pair_metrics(o_dist, g_dist)
    dist_metrics["mae_km"] = dist_metrics.pop("mae")

    dur_metrics = compute_pair_metrics(o_dur, g_dur)
    dur_metrics["mae_s"] = dur_metrics.pop("mae")
    dur_metrics["mae_min"] = dur_metrics["mae_s"] / 60.0 if dur_metrics["mae_s"] is not None else None

    by_band: dict[str, dict] = {}
    dur_pos = g_dur > 0
    for label, lo, hi in DISTANCE_BANDS:
        mask = (g_dist >= lo) & (g_dist < hi) & dur_pos
        cnt = int(np.sum(mask))
        by_band[label] = {
            "count": cnt,
            "median_ratio": float(np.median(o_dur[mask] / g_dur[mask])) if cnt > 0 else None,
        }

    by_stratum_pair: dict[str, dict] = {}
    for s1 in STRATA:
        for s2 in STRATA:
            key = f"{s1}->{s2}"
            mask = (src_strata == s1) & (dst_strata == s2) & dur_pos
            cnt = int(np.sum(mask))
            by_stratum_pair[key] = {
                "count": cnt,
                "median_ratio": float(np.median(o_dur[mask] / g_dur[mask])) if cnt > 0 else None,
            }

    # Within OSRM full matrix
    n = osrm_dist.shape[0]
    off_diag = ~np.eye(n, dtype=bool)
    valid_osrm = off_diag & np.isfinite(osrm_dist) & np.isfinite(osrm_dur)
    osrm_internal = {
        "n_agencies": int(n),
        "valid_off_diagonal_pairs": int(np.sum(valid_osrm)),
        "missing_off_diagonal_pairs": int(np.sum(off_diag & ~valid_osrm)),
        "pearson_r_distance_duration": safe_pearson(osrm_dist[valid_osrm], osrm_dur[valid_osrm]),
        "distance_asymmetry": compute_asymmetry(osrm_dist),
        "duration_asymmetry": compute_asymmetry(osrm_dur),
    }

    report = {
        "sample_counts": {
            "google_sample_rows": pairs["total_rows"],
            "skipped_diagonal": pairs["skipped_diag"],
            "skipped_failed_or_nan": pairs["skipped_failed"],
            "valid_compared_pairs": int(len(g_dist)),
        },
        "distance_osrm_vs_google": dist_metrics,
        "duration_osrm_vs_google": {
            **dur_metrics,
            "median_ratio_by_distance_band_km": by_band,
            "median_ratio_by_stratum_pair": by_stratum_pair,
        },
        "osrm_full_matrix": osrm_internal,
    }

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    with OUT_JSON.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    make_figures(g_dist, o_dist, g_dur, o_dur)

    print("=== Source Comparison Summary (OSRM vs Google) ===")
    print(
        f"Compared pairs: {report['sample_counts']['valid_compared_pairs']} "
        f"(from {pairs['total_rows']} rows in google_sample.csv)"
    )
    print(
        f"Distance: MAE={dist_metrics['mae_km']:.2f} km, MAPE={dist_metrics['mape_pct']:.2f}%, "
        f"median_ratio={dist_metrics['median_ratio']:.4f}, r={dist_metrics['pearson_r']}"
    )
    print(
        f"Duration: MAE={dur_metrics['mae_min']:.2f} min ({dur_metrics['mae_s']:.1f} s), "
        f"MAPE={dur_metrics['mape_pct']:.2f}%, median_ratio={dur_metrics['median_ratio']:.4f}, "
        f"r={dur_metrics['pearson_r']}"
    )
    print("Duration median ratio by distance band:", {k: v["median_ratio"] for k, v in by_band.items() if v["count"] > 0})
    print("Duration median ratio by stratum pair:", {k: v["median_ratio"] for k, v in by_stratum_pair.items() if v["count"] > 0})
    print(
        f"OSRM internal: r(dist, dur)={osrm_internal['pearson_r_distance_duration']:.6f}, "
        f"dist_asym_mean={osrm_internal['distance_asymmetry']['mean']:.5f}, "
        f"dur_asym_mean={osrm_internal['duration_asymmetry']['mean']:.5f}"
    )
    print(f"Saved JSON to {OUT_JSON} and figures to {FIG_DIR}")


if __name__ == "__main__":
    main()
