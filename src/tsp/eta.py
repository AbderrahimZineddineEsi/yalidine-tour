"""ETA calibration models converting OSRM travel durations to Google-like durations."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
import pandas as pd
from scipy.stats import pearsonr
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

STRATA: tuple[str, ...] = ("north", "highlands", "south")
STRATUM_PAIRS: tuple[str, ...] = tuple(f"{s1}->{s2}" for s1 in STRATA for s2 in STRATA)
DISTANCE_BANDS: list[tuple[str, float, float]] = [
    ("<50", 0.0, 50.0),
    ("50-200", 50.0, 200.0),
    ("200-500", 200.0, 500.0),
    ("500-1000", 500.0, 1000.0),
    (">1000", 1000.0, math.inf),
]
CORRECTION_MIN = 0.5
CORRECTION_MAX = 2.0
LOG_CORRECTION_MIN = math.log(CORRECTION_MIN)
LOG_CORRECTION_MAX = math.log(CORRECTION_MAX)
MODEL_NAMES: tuple[str, ...] = ("identity", "global_scale", "linear", "gbm")
CV_SCHEMES: tuple[str, ...] = ("origin", "destination")

FEATURE_COLUMNS: list[str] = [
    "log_osrm_dur",
    "log_osrm_dist",
    "osrm_speed_kmh",
    "haversine_km",
    "detour_ratio",
    "orig_lat",
    "orig_lon",
    "dest_lat",
    "dest_lon",
    "orig_stratum_north",
    "orig_stratum_highlands",
    "orig_stratum_south",
    "dest_stratum_north",
    "dest_stratum_highlands",
    "dest_stratum_south",
    "same_wilaya",
    "orig_snap_m",
    "dest_snap_m",
]


def stratum_of(lat: float) -> str:
    """Classify latitude into north (>=35), highlands (32..35), or south (<32)."""
    if lat >= 35.0:
        return "north"
    if lat >= 32.0:
        return "highlands"
    return "south"


def assign_strata(lats: np.ndarray) -> np.ndarray:
    """Vectorized geographic stratum assignment for an array of latitudes."""
    lats_arr = np.asarray(lats, dtype=np.float64)
    return np.where(
        lats_arr >= 35.0,
        "north",
        np.where(lats_arr >= 32.0, "highlands", "south"),
    )


def haversine_km(
    lat1: np.ndarray,
    lon1: np.ndarray,
    lat2: np.ndarray,
    lon2: np.ndarray,
) -> np.ndarray:
    """Compute great-circle distance in km between arrays of (lat, lon) coordinates."""
    r_km = 6371.0
    phi1 = np.radians(lat1)
    phi2 = np.radians(lat2)
    dphi = np.radians(lat2 - lat1)
    dlambda = np.radians(lon2 - lon1)
    a = np.sin(dphi / 2.0) ** 2 + np.cos(phi1) * np.cos(phi2) * np.sin(dlambda / 2.0) ** 2
    c = 2.0 * np.arctan2(np.sqrt(a), np.sqrt(np.maximum(0.0, 1.0 - a)))
    return r_km * c


def _resolve_agencies_indexed(agencies_df: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of agencies_df indexed by agency id."""
    if "id" in agencies_df.columns:
        return agencies_df.set_index(agencies_df["id"].astype(int))
    return agencies_df


def _resolve_snap_array(
    snap_m: np.ndarray | Sequence[float] | pd.Series | pd.DataFrame,
    indices: np.ndarray,
) -> np.ndarray:
    """Extract snap distances (meters) aligned to agency indices."""
    if isinstance(snap_m, pd.DataFrame):
        if "id" in snap_m.columns:
            series = snap_m.set_index(snap_m["id"].astype(int))["snap_distance_m"]
            return series.loc[indices].to_numpy(dtype=np.float64)
        return snap_m["snap_distance_m"].to_numpy(dtype=np.float64)[indices]
    if isinstance(snap_m, pd.Series):
        return snap_m.loc[indices].to_numpy(dtype=np.float64)
    arr = np.asarray(snap_m, dtype=np.float64)
    return arr[indices]


def pair_features(
    i: Sequence[int] | np.ndarray,
    j: Sequence[int] | np.ndarray,
    agencies_df: pd.DataFrame,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
    snap_m: np.ndarray | Sequence[float] | pd.Series | pd.DataFrame,
) -> pd.DataFrame:
    """Build regression feature DataFrame for arrays of directed agency pairs (i, j)."""
    orig_idx = np.asarray(i, dtype=np.int64)
    dest_idx = np.asarray(j, dtype=np.int64)
    if orig_idx.shape != dest_idx.shape or orig_idx.ndim != 1:
        raise ValueError("i and j must be 1D arrays of equal length")

    ag = _resolve_agencies_indexed(agencies_df)
    orig_lat = ag.loc[orig_idx, "lat"].to_numpy(dtype=np.float64)
    orig_lon = ag.loc[orig_idx, "lon"].to_numpy(dtype=np.float64)
    dest_lat = ag.loc[dest_idx, "lat"].to_numpy(dtype=np.float64)
    dest_lon = ag.loc[dest_idx, "lon"].to_numpy(dtype=np.float64)

    orig_wilaya = ag.loc[orig_idx, "wilaya_code"].astype(str).str.strip().to_numpy()
    dest_wilaya = ag.loc[dest_idx, "wilaya_code"].astype(str).str.strip().to_numpy()
    same_wilaya = (orig_wilaya == dest_wilaya).astype(np.float64)

    d_dist = np.asarray(osrm_dist[orig_idx, dest_idx], dtype=np.float64)
    d_dur = np.asarray(osrm_dur[orig_idx, dest_idx], dtype=np.float64)

    safe_dist = np.maximum(d_dist, 1e-6)
    safe_dur = np.maximum(d_dur, 1e-6)
    log_osrm_dur = np.log(safe_dur)
    log_osrm_dist = np.log(safe_dist)
    osrm_speed_kmh = d_dist / np.maximum(d_dur / 3600.0, 1e-6)

    hav = haversine_km(orig_lat, orig_lon, dest_lat, dest_lon)
    detour_ratio = d_dist / np.maximum(hav, 1e-2)

    orig_strata = assign_strata(orig_lat)
    dest_strata = assign_strata(dest_lat)

    orig_snap = _resolve_snap_array(snap_m, orig_idx)
    dest_snap = _resolve_snap_array(snap_m, dest_idx)

    data: dict[str, np.ndarray] = {
        "log_osrm_dur": log_osrm_dur,
        "log_osrm_dist": log_osrm_dist,
        "osrm_speed_kmh": osrm_speed_kmh,
        "haversine_km": hav,
        "detour_ratio": detour_ratio,
        "orig_lat": orig_lat,
        "orig_lon": orig_lon,
        "dest_lat": dest_lat,
        "dest_lon": dest_lon,
        "orig_stratum_north": (orig_strata == "north").astype(np.float64),
        "orig_stratum_highlands": (orig_strata == "highlands").astype(np.float64),
        "orig_stratum_south": (orig_strata == "south").astype(np.float64),
        "dest_stratum_north": (dest_strata == "north").astype(np.float64),
        "dest_stratum_highlands": (dest_strata == "highlands").astype(np.float64),
        "dest_stratum_south": (dest_strata == "south").astype(np.float64),
        "same_wilaya": same_wilaya,
        "orig_snap_m": orig_snap,
        "dest_snap_m": dest_snap,
    }
    return pd.DataFrame(data, columns=FEATURE_COLUMNS)


class IdentityCorrectionModel(BaseEstimator, RegressorMixin):
    """Baseline model predicting zero log correction (raw OSRM durations)."""

    def fit(self, X: pd.DataFrame | np.ndarray, y: np.ndarray | None = None) -> "IdentityCorrectionModel":
        self.n_features_in_ = X.shape[1]
        return self

    def predict(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        return np.zeros(len(X), dtype=np.float64)


class GlobalScaleCorrectionModel(BaseEstimator, RegressorMixin):
    """Baseline model applying the global median duration ratio."""

    def fit(self, X: pd.DataFrame | np.ndarray, y: np.ndarray) -> "GlobalScaleCorrectionModel":
        self.n_features_in_ = X.shape[1]
        median_ratio = float(np.median(np.exp(np.asarray(y, dtype=np.float64))))
        clipped_ratio = float(np.clip(median_ratio, CORRECTION_MIN, CORRECTION_MAX))
        self.log_scale_ = math.log(clipped_ratio)
        return self

    def predict(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        return np.full(len(X), self.log_scale_, dtype=np.float64)


def build_model(model_name: str, random_state: int = 42) -> BaseEstimator:
    """Instantiate one of the supported ETA correction estimators."""
    if model_name == "identity":
        return IdentityCorrectionModel()
    if model_name == "global_scale":
        return GlobalScaleCorrectionModel()
    if model_name == "linear":
        return Pipeline(
            [
                ("scaler", StandardScaler()),
                ("ridge", Ridge(alpha=1.0)),
            ]
        )
    if model_name == "gbm":
        return HistGradientBoostingRegressor(
            max_depth=5,
            learning_rate=0.05,
            max_iter=400,
            early_stopping=True,
            validation_fraction=0.1,
            n_iter_no_change=20,
            l2_regularization=1.0,
            random_state=random_state,
        )
    raise ValueError(f"Unsupported model_name: {model_name!r}. Expected one of {MODEL_NAMES}")


def clip_correction_factors(log_yhat: np.ndarray) -> np.ndarray:
    """Convert predicted log corrections to multiplicative factors clipped to [0.5, 2.0]."""
    bounded_log = np.clip(np.asarray(log_yhat, dtype=np.float64), LOG_CORRECTION_MIN, LOG_CORRECTION_MAX)
    return np.clip(np.exp(bounded_log), CORRECTION_MIN, CORRECTION_MAX)


def predict_durations(
    model: BaseEstimator,
    X: pd.DataFrame,
    osrm_dur: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Predict calibrated durations (seconds) and clipped correction factors."""
    log_yhat = np.asarray(model.predict(X), dtype=np.float64)
    factors = clip_correction_factors(log_yhat)
    pred_s = np.asarray(osrm_dur, dtype=np.float64) * factors
    return pred_s, factors


def compute_duration_metrics(y_true_s: np.ndarray, y_pred_s: np.ndarray) -> dict[str, float]:
    """Compute duration error metrics in seconds/minutes/percent."""
    yt = np.asarray(y_true_s, dtype=np.float64)
    yp = np.asarray(y_pred_s, dtype=np.float64)
    if len(yt) == 0:
        return {
            "count": 0,
            "mae_min": math.nan,
            "mape_pct": math.nan,
            "median_ape_pct": math.nan,
            "p90_ape_pct": math.nan,
        }
    abs_err = np.abs(yp - yt)
    pos = yt > 0
    ape_pct = (abs_err[pos] / yt[pos]) * 100.0
    return {
        "count": int(len(yt)),
        "mae_min": float(np.mean(abs_err) / 60.0),
        "mape_pct": float(np.mean(ape_pct)) if ape_pct.size > 0 else math.nan,
        "median_ape_pct": float(np.median(ape_pct)) if ape_pct.size > 0 else math.nan,
        "p90_ape_pct": float(np.percentile(ape_pct, 90)) if ape_pct.size > 0 else math.nan,
    }


def compute_breakdown_metrics(
    y_true_s: np.ndarray,
    y_pred_s: np.ndarray,
    osrm_dist_km: np.ndarray,
    orig_strata: np.ndarray,
    dest_strata: np.ndarray,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Compute duration metrics broken down by OSRM distance band and stratum pair."""
    yt = np.asarray(y_true_s, dtype=np.float64)
    yp = np.asarray(y_pred_s, dtype=np.float64)
    dist = np.asarray(osrm_dist_km, dtype=np.float64)
    s_orig = np.asarray(orig_strata)
    s_dest = np.asarray(dest_strata)

    band_rows = []
    for label, lo, hi in DISTANCE_BANDS:
        mask = (dist >= lo) & (dist < hi)
        m = compute_duration_metrics(yt[mask], yp[mask])
        band_rows.append({"distance_band": label, **m})

    stratum_rows = []
    for s1 in STRATA:
        for s2 in STRATA:
            key = f"{s1}->{s2}"
            mask = (s_orig == s1) & (s_dest == s2)
            m = compute_duration_metrics(yt[mask], yp[mask])
            stratum_rows.append({"stratum_pair": key, **m})

    return pd.DataFrame(band_rows), pd.DataFrame(stratum_rows)


def load_agencies_and_snap(data_dir: str | Path) -> tuple[pd.DataFrame, np.ndarray]:
    """Load agencies.csv and osrm_snap_m.csv aligned to contiguous agency IDs 0..N-1."""
    base = Path(data_dir)
    agencies_df = pd.read_csv(base / "agencies.csv")
    agencies_df["id"] = agencies_df["id"].astype(int)
    agencies_df = agencies_df.sort_values("id").reset_index(drop=True)

    expected_ids = np.arange(len(agencies_df), dtype=np.int64)
    if not np.array_equal(agencies_df["id"].to_numpy(dtype=np.int64), expected_ids):
        raise ValueError("Agency IDs in agencies.csv must be contiguous 0..N-1")

    snap_df = pd.read_csv(base / "osrm_snap_m.csv")
    snap_df["id"] = snap_df["id"].astype(int)
    snap_series = snap_df.set_index("id")["snap_distance_m"]
    snap_m = snap_series.loc[expected_ids].to_numpy(dtype=np.float64)
    return agencies_df, snap_m


def load_google_pairs(
    google_csv_path: str | Path,
    agencies_df: pd.DataFrame,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
) -> pd.DataFrame:
    """Load valid off-diagonal Google vs OSRM pairs from google_sample.csv."""
    raw = pd.read_csv(google_csv_path)
    df = raw.copy()
    df["i"] = df["i"].astype(int)
    df["j"] = df["j"].astype(int)
    df = df[df["i"] != df["j"]]
    if "condition" in df.columns:
        df = df[df["condition"] == "ROUTE_EXISTS"]

    df["google_dist_km"] = pd.to_numeric(df["distance_km"], errors="coerce")
    df["google_dur_s"] = pd.to_numeric(df["duration_s"], errors="coerce")
    df = df.dropna(subset=["google_dist_km", "google_dur_s"])
    df = df[(df["google_dur_s"] > 0.0) & np.isfinite(df["google_dur_s"]) & np.isfinite(df["google_dist_km"])]

    ii = df["i"].to_numpy(dtype=np.int64)
    jj = df["j"].to_numpy(dtype=np.int64)
    o_dist = np.asarray(osrm_dist[ii, jj], dtype=np.float64)
    o_dur = np.asarray(osrm_dur[ii, jj], dtype=np.float64)

    valid_osrm = np.isfinite(o_dist) & np.isfinite(o_dur) & (o_dur > 0.0)
    df = df.iloc[valid_osrm].copy().reset_index(drop=True)
    ii = df["i"].to_numpy(dtype=np.int64)
    jj = df["j"].to_numpy(dtype=np.int64)
    df["osrm_dist_km"] = np.asarray(osrm_dist[ii, jj], dtype=np.float64)
    df["osrm_dur_s"] = np.asarray(osrm_dur[ii, jj], dtype=np.float64)

    ag = _resolve_agencies_indexed(agencies_df)
    orig_strata = assign_strata(ag.loc[ii, "lat"].to_numpy(dtype=np.float64))
    dest_strata = assign_strata(ag.loc[jj, "lat"].to_numpy(dtype=np.float64))
    df["orig_stratum"] = orig_strata
    df["dest_stratum"] = dest_strata
    df["stratum_pair"] = [f"{s1}->{s2}" for s1, s2 in zip(orig_strata, dest_strata)]
    df["ratio"] = df["google_dur_s"] / df["osrm_dur_s"]
    df["log_ratio"] = np.log(df["ratio"])
    return df


def cross_validate_models(
    pairs_df: pd.DataFrame,
    agencies_df: pd.DataFrame,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
    snap_m: np.ndarray | Sequence[float] | pd.Series | pd.DataFrame,
    models: Iterable[str] = MODEL_NAMES,
    schemes: Iterable[str] = CV_SCHEMES,
    n_splits: int = 5,
    random_state: int = 42,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Run leak-free GroupKFold CV grouped by origin and/or destination agency.

    Returns
    -------
    metrics_df:
        Tidy DataFrame with columns: scheme, model, fold, n_train, n_test,
        count, mae_min, mape_pct, median_ape_pct, p90_ape_pct.
    oof_df:
        DataFrame with out-of-fold duration predictions per scheme and pair.
    """
    model_list = tuple(models)
    scheme_list = tuple(schemes)

    ii = pairs_df["i"].to_numpy(dtype=np.int64)
    jj = pairs_df["j"].to_numpy(dtype=np.int64)
    X = pair_features(ii, jj, agencies_df, osrm_dist, osrm_dur, snap_m)

    if "osrm_dur_s" in pairs_df.columns:
        pair_osrm_dur = pairs_df["osrm_dur_s"].to_numpy(dtype=np.float64)
    else:
        pair_osrm_dur = np.asarray(osrm_dur[ii, jj], dtype=np.float64)

    if "osrm_dist_km" in pairs_df.columns:
        pair_osrm_dist = pairs_df["osrm_dist_km"].to_numpy(dtype=np.float64)
    else:
        pair_osrm_dist = np.asarray(osrm_dist[ii, jj], dtype=np.float64)

    google_col = "google_dur_s" if "google_dur_s" in pairs_df.columns else "duration_s"
    google_dur = pairs_df[google_col].to_numpy(dtype=np.float64)
    y = np.log(google_dur / pair_osrm_dur)

    ag = _resolve_agencies_indexed(agencies_df)
    orig_strata = assign_strata(ag.loc[ii, "lat"].to_numpy(dtype=np.float64))
    dest_strata = assign_strata(ag.loc[jj, "lat"].to_numpy(dtype=np.float64))

    metric_rows: list[dict[str, object]] = []
    oof_frames: list[pd.DataFrame] = []

    for scheme in scheme_list:
        if scheme == "origin":
            groups = ii
        elif scheme == "destination":
            groups = jj
        else:
            raise ValueError(f"Unsupported CV scheme: {scheme!r}. Expected one of {CV_SCHEMES}")

        n_unique = len(np.unique(groups))
        if n_unique < n_splits:
            raise ValueError(
                f"Scheme {scheme!r} has only {n_unique} unique groups; cannot run {n_splits}-fold GroupKFold"
            )

        gkf = GroupKFold(n_splits=n_splits)
        fold_ids = np.empty(len(pairs_df), dtype=np.int64)
        oof_preds: dict[str, np.ndarray] = {
            name: np.empty(len(pairs_df), dtype=np.float64) for name in model_list
        }

        for fold, (train_idx, test_idx) in enumerate(gkf.split(X, y, groups=groups)):
            fold_ids[test_idx] = fold
            X_train = X.iloc[train_idx]
            y_train = y[train_idx]
            X_test = X.iloc[test_idx]
            dur_test = pair_osrm_dur[test_idx]
            true_test = google_dur[test_idx]

            for model_name in model_list:
                est = build_model(model_name, random_state=random_state)
                est.fit(X_train, y_train)
                pred_s, _ = predict_durations(est, X_test, dur_test)
                oof_preds[model_name][test_idx] = pred_s

                m = compute_duration_metrics(true_test, pred_s)
                metric_rows.append(
                    {
                        "scheme": scheme,
                        "model": model_name,
                        "fold": fold,
                        "n_train": int(len(train_idx)),
                        "n_test": int(len(test_idx)),
                        **m,
                    }
                )

        scheme_oof = pd.DataFrame(
            {
                "scheme": scheme,
                "pair_idx": np.arange(len(pairs_df), dtype=np.int64),
                "i": ii,
                "j": jj,
                "fold": fold_ids,
                "google_dur_s": google_dur,
                "osrm_dur_s": pair_osrm_dur,
                "osrm_dist_km": pair_osrm_dist,
                "orig_stratum": orig_strata,
                "dest_stratum": dest_strata,
            }
        )
        for model_name in model_list:
            scheme_oof[f"pred_{model_name}"] = oof_preds[model_name]
        oof_frames.append(scheme_oof)

    metrics_df = pd.DataFrame(metric_rows)
    oof_df = pd.concat(oof_frames, ignore_index=True)
    return metrics_df, oof_df


def summarize_cv_metrics(metrics_df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate CV metrics (mean and std across folds) per scheme and model."""
    metric_cols = ["mae_min", "mape_pct", "median_ape_pct", "p90_ape_pct"]
    summary = (
        metrics_df.groupby(["scheme", "model"], sort=False)[metric_cols]
        .agg(["mean", "std"])
        .reset_index()
    )
    summary.columns = [
        f"{col[0]}_{col[1]}" if col[1] else col[0] for col in summary.columns.to_flat_index()
    ]
    return summary


def compute_gbm_permutation_importance(
    pairs_df: pd.DataFrame,
    agencies_df: pd.DataFrame,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
    snap_m: np.ndarray | Sequence[float] | pd.Series | pd.DataFrame,
    scheme: str = "origin",
    fold_idx: int = 0,
    n_splits: int = 5,
    n_repeats: int = 10,
    random_state: int = 42,
) -> pd.DataFrame:
    """Compute sklearn permutation importance for the GBM model on a held-out CV fold."""
    ii = pairs_df["i"].to_numpy(dtype=np.int64)
    jj = pairs_df["j"].to_numpy(dtype=np.int64)
    X = pair_features(ii, jj, agencies_df, osrm_dist, osrm_dur, snap_m)

    pair_osrm_dur = (
        pairs_df["osrm_dur_s"].to_numpy(dtype=np.float64)
        if "osrm_dur_s" in pairs_df.columns
        else np.asarray(osrm_dur[ii, jj], dtype=np.float64)
    )
    google_col = "google_dur_s" if "google_dur_s" in pairs_df.columns else "duration_s"
    google_dur = pairs_df[google_col].to_numpy(dtype=np.float64)
    y = np.log(google_dur / pair_osrm_dur)

    groups = ii if scheme == "origin" else jj
    gkf = GroupKFold(n_splits=n_splits)
    splits = list(gkf.split(X, y, groups=groups))
    train_idx, val_idx = splits[fold_idx]

    est = build_model("gbm", random_state=random_state)
    est.fit(X.iloc[train_idx], y[train_idx])

    X_val = X.iloc[val_idx]
    y_val = y[val_idx]
    dur_val = pair_osrm_dur[val_idx]
    true_val = google_dur[val_idx]

    def _neg_mape_scorer(model: BaseEstimator, X_eval: pd.DataFrame, _y_eval: np.ndarray) -> float:
        pred_s, _ = predict_durations(model, X_eval, dur_val)
        return -compute_duration_metrics(true_val, pred_s)["mape_pct"]

    result = permutation_importance(
        est,
        X_val,
        y_val,
        scoring=_neg_mape_scorer,
        n_repeats=n_repeats,
        random_state=random_state,
    )
    imp_df = pd.DataFrame(
        {
            "feature": FEATURE_COLUMNS,
            "importance_mean_mape_pp": result.importances_mean,
            "importance_std_mape_pp": result.importances_std,
        }
    ).sort_values("importance_mean_mape_pp", ascending=False, ignore_index=True)
    return imp_df


def fit_full_and_predict_matrix(
    model_name: str,
    pairs_df: pd.DataFrame,
    agencies_df: pd.DataFrame,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
    snap_m: np.ndarray | Sequence[float] | pd.Series | pd.DataFrame,
    random_state: int = 42,
) -> np.ndarray:
    """Fit model on all Google pairs and predict the full NxN duration matrix (diagonal=0)."""
    ii_train = pairs_df["i"].to_numpy(dtype=np.int64)
    jj_train = pairs_df["j"].to_numpy(dtype=np.int64)
    X_train = pair_features(ii_train, jj_train, agencies_df, osrm_dist, osrm_dur, snap_m)

    train_osrm_dur = (
        pairs_df["osrm_dur_s"].to_numpy(dtype=np.float64)
        if "osrm_dur_s" in pairs_df.columns
        else np.asarray(osrm_dur[ii_train, jj_train], dtype=np.float64)
    )
    google_col = "google_dur_s" if "google_dur_s" in pairs_df.columns else "duration_s"
    google_dur = pairs_df[google_col].to_numpy(dtype=np.float64)
    y_train = np.log(google_dur / train_osrm_dur)

    est = build_model(model_name, random_state=random_state)
    est.fit(X_train, y_train)

    n = len(agencies_df)
    if osrm_dist.shape != (n, n) or osrm_dur.shape != (n, n):
        raise ValueError(f"Expected ({n}, {n}) OSRM matrices, got {osrm_dist.shape} and {osrm_dur.shape}")

    off_i, off_j = np.where(~np.eye(n, dtype=bool))
    X_all = pair_features(off_i, off_j, agencies_df, osrm_dist, osrm_dur, snap_m)
    off_osrm_dur = np.asarray(osrm_dur[off_i, off_j], dtype=np.float64)
    pred_off, _ = predict_durations(est, X_all, off_osrm_dur)

    if not (np.all(np.isfinite(pred_off)) and np.all(pred_off > 0.0)):
        raise RuntimeError("Predicted ETA matrix contains non-finite or non-positive off-diagonal values")

    mat = np.zeros((n, n), dtype=np.float64)
    mat[off_i, off_j] = pred_off
    return mat


def compute_matrix_diagnostics(
    eta_dur: np.ndarray,
    osrm_dist: np.ndarray,
    osrm_dur: np.ndarray,
) -> dict[str, object]:
    """Summarize sanity checks, correction factors, asymmetry, and distance correlation."""
    n = eta_dur.shape[0]
    off_diag = ~np.eye(n, dtype=bool)
    eta_off = eta_dur[off_diag]
    osrm_dur_off = osrm_dur[off_diag]
    osrm_dist_off = osrm_dist[off_diag]

    factors = eta_off / osrm_dur_off
    eta_asym = np.abs(eta_dur[off_diag] - eta_dur.T[off_diag]) / eta_dur[off_diag]
    osrm_asym = np.abs(osrm_dur[off_diag] - osrm_dur.T[off_diag]) / osrm_dur[off_diag]

    r_eta, _ = pearsonr(osrm_dist_off, eta_off)
    r_osrm, _ = pearsonr(osrm_dist_off, osrm_dur_off)

    return {
        "shape": [int(n), int(n)],
        "diagonal_all_zero": bool(np.all(np.diag(eta_dur) == 0.0)),
        "off_diagonal_all_finite": bool(np.all(np.isfinite(eta_off))),
        "off_diagonal_all_positive": bool(np.all(eta_off > 0.0)),
        "correction_factor": {
            "min": float(np.min(factors)),
            "p05": float(np.percentile(factors, 5)),
            "median": float(np.median(factors)),
            "mean": float(np.mean(factors)),
            "p95": float(np.percentile(factors, 95)),
            "max": float(np.max(factors)),
        },
        "eta_asymmetry": {
            "mean": float(np.mean(eta_asym)),
            "median": float(np.median(eta_asym)),
            "p95": float(np.percentile(eta_asym, 95)),
            "max": float(np.max(eta_asym)),
        },
        "osrm_asymmetry": {
            "mean": float(np.mean(osrm_asym)),
            "median": float(np.median(osrm_asym)),
            "p95": float(np.percentile(osrm_asym, 95)),
            "max": float(np.max(osrm_asym)),
        },
        "pearson_r_dist_vs_eta_dur": float(r_eta),
        "pearson_r_dist_vs_osrm_dur": float(r_osrm),
    }


def build_metrics_report(
    chosen_model: str,
    metrics_df: pd.DataFrame,
    diagnostics: dict[str, object],
    n_pairs: int,
    n_origins: int,
    n_destinations: int,
    n_splits: int = 5,
    random_state: int = 42,
) -> dict[str, object]:
    """Assemble JSON-serializable report dictionary for results/eta_model_metrics.json."""
    summary_df = summarize_cv_metrics(metrics_df)
    cv_summary: dict[str, dict[str, dict[str, float]]] = {}
    for _, row in summary_df.iterrows():
        scheme = str(row["scheme"])
        model = str(row["model"])
        cv_summary.setdefault(scheme, {})[model] = {
            "mae_min_mean": float(row["mae_min_mean"]),
            "mae_min_std": float(row["mae_min_std"]),
            "mape_pct_mean": float(row["mape_pct_mean"]),
            "mape_pct_std": float(row["mape_pct_std"]),
            "median_ape_pct_mean": float(row["median_ape_pct_mean"]),
            "median_ape_pct_std": float(row["median_ape_pct_std"]),
            "p90_ape_pct_mean": float(row["p90_ape_pct_mean"]),
            "p90_ape_pct_std": float(row["p90_ape_pct_std"]),
        }

    return {
        "chosen_model": chosen_model,
        "config": {
            "target": "log(google_dur / osrm_dur)",
            "correction_clip": [CORRECTION_MIN, CORRECTION_MAX],
            "n_splits": int(n_splits),
            "cv_schemes": list(CV_SCHEMES),
            "random_state": int(random_state),
            "features": list(FEATURE_COLUMNS),
            "n_pairs": int(n_pairs),
            "n_origins": int(n_origins),
            "n_destinations": int(n_destinations),
        },
        "cv_summary": cv_summary,
        "cv_folds": metrics_df.to_dict(orient="records"),
        "matrix_diagnostics": diagnostics,
    }
