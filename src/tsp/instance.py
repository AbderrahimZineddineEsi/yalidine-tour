"""Problem instance loading and NaN handling for asymmetric TSP."""

from __future__ import annotations

import csv
import warnings
from dataclasses import dataclass
from pathlib import Path

import numpy as np

DEFAULT_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"


@dataclass
class Instance:
    """Asymmetric TSP instance with agency metadata and cost matrices."""

    names: list[str]
    coords: np.ndarray  # (N, 2) float64 [lat, lon]
    dist: np.ndarray  # (N, N) float64 km
    dur: np.ndarray  # (N, N) float64 seconds

    @property
    def n(self) -> int:
        """Number of nodes in the instance."""
        return len(self.names)


def _sanitize_matrix(matrix: np.ndarray, label: str) -> np.ndarray:
    """Return a float64 copy with NaN/non-finite entries replaced by 10x max finite."""
    arr = np.array(matrix, dtype=np.float64, copy=True)
    finite_mask = np.isfinite(arr)
    if not np.all(finite_mask):
        n_bad = int((~finite_mask).sum())
        finite_vals = arr[finite_mask]
        max_finite = float(np.max(finite_vals)) if finite_vals.size > 0 else 1.0
        penalty = 10.0 * max_finite if max_finite > 0.0 else 1.0
        arr[~finite_mask] = penalty
        warnings.warn(
            f"{label}: replaced {n_bad} non-finite entries with penalty {penalty:.4g}",
            RuntimeWarning,
            stacklevel=3,
        )
    return arr


def load_instance(
    source: str = "osrm",
    data_dir: str | Path | None = None,
) -> Instance:
    """Load an asymmetric TSP instance from data files.

    Parameters
    ----------
    source:
        Distance/duration matrix source: ``"osrm"`` (raw OSRM matrices) or
        ``"eta"`` (OSRM distances with calibrated ``eta_duration_s.npy`` durations).
    data_dir:
        Optional directory containing ``agencies.csv`` and matrix ``.npy`` files.
    """
    base = Path(data_dir) if data_dir is not None else DEFAULT_DATA_DIR
    if source == "osrm":
        dur_path = base / "osrm_duration_s.npy"
        dur_label = "osrm_duration_s"
    elif source == "eta":
        dur_path = base / "eta_duration_s.npy"
        dur_label = "eta_duration_s"
        if not dur_path.exists():
            raise FileNotFoundError(
                f"ETA duration matrix not found at {dur_path}. "
                "Run notebooks/04_eta_model.ipynb first to generate data/eta_duration_s.npy."
            )
    else:
        raise ValueError(f"Unsupported instance source: {source!r}")

    agencies_path = base / "agencies.csv"
    dist_path = base / "osrm_distance_km.npy"

    with agencies_path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    rows.sort(key=lambda r: int(r["id"]))
    ids = [int(r["id"]) for r in rows]
    expected_ids = list(range(len(rows)))
    if ids != expected_ids:
        raise ValueError("Agency IDs in agencies.csv must be contiguous 0..N-1")

    names = [r["name"] for r in rows]
    coords = np.array(
        [[float(r["lat"]), float(r["lon"])] for r in rows],
        dtype=np.float64,
    )

    dist = _sanitize_matrix(np.load(dist_path), "osrm_distance_km")
    dur = _sanitize_matrix(np.load(dur_path), dur_label)

    n = len(names)
    expected_shape = (n, n)
    if dist.shape != expected_shape or dur.shape != expected_shape:
        raise ValueError(
            f"Matrix shape mismatch: expected {expected_shape}, "
            f"got dist={dist.shape}, dur={dur.shape}"
        )

    return Instance(names=names, coords=coords, dist=dist, dur=dur)
