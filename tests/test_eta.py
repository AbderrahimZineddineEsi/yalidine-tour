"""Unit and integration tests for ETA calibration (synthetic data only)."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from tsp.eta import (
    CORRECTION_MAX,
    CORRECTION_MIN,
    FEATURE_COLUMNS,
    assign_strata,
    build_metrics_report,
    compute_breakdown_metrics,
    compute_gbm_permutation_importance,
    compute_matrix_diagnostics,
    cross_validate_models,
    fit_full_and_predict_matrix,
    haversine_km,
    load_agencies_and_snap,
    load_google_pairs,
    pair_features,
    summarize_cv_metrics,
)
from tsp.instance import load_instance


def _make_synthetic_dataset(
    n_agencies: int = 30,
    seed: int = 123,
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, np.ndarray, pd.DataFrame]:
    """Create a synthetic Algerian-like agency set, OSRM matrices, and Google pairs."""
    rng = np.random.default_rng(seed)

    # Balance across north (>=35), highlands (32..35), and south (<32)
    n_third = n_agencies // 3
    lats = np.concatenate(
        [
            rng.uniform(35.2, 36.8, size=n_third),
            rng.uniform(32.2, 34.8, size=n_third),
            rng.uniform(27.0, 31.5, size=n_agencies - 2 * n_third),
        ]
    )
    lons = rng.uniform(-1.5, 7.5, size=n_agencies)
    wilayas = (np.arange(n_agencies) // 3) + 1
    snap_m = rng.uniform(1.0, 50.0, size=n_agencies)

    agencies_df = pd.DataFrame(
        {
            "id": np.arange(n_agencies, dtype=int),
            "name": [f"Agency_{k}" for k in range(n_agencies)],
            "wilaya_code": wilayas,
            "wilaya_name": [f"Wilaya_{w}" for w in wilayas],
            "commune": [f"Commune_{k}" for k in range(n_agencies)],
            "address": [f"Addr_{k}" for k in range(n_agencies)],
            "lat": lats,
            "lon": lons,
            "source": ["synthetic"] * n_agencies,
        }
    )

    lat1 = lats[:, None]
    lon1 = lons[:, None]
    lat2 = lats[None, :]
    lon2 = lons[None, :]
    hav = haversine_km(lat1, lon1, lat2, lon2)
    detour = rng.uniform(1.15, 1.45, size=(n_agencies, n_agencies))
    osrm_dist = np.maximum(hav * detour, 0.5)
    np.fill_diagonal(osrm_dist, 0.0)

    speed_kmh = rng.uniform(55.0, 80.0, size=(n_agencies, n_agencies))
    osrm_dur = osrm_dist / (speed_kmh / 3600.0)
    np.fill_diagonal(osrm_dur, 0.0)

    # All off-diagonal pairs as synthetic "Google" observations
    ii, jj = np.where(~np.eye(n_agencies, dtype=bool))
    d_ij = osrm_dist[ii, jj]
    t_ij = osrm_dur[ii, jj]

    # Known smooth systematic bias depending on distance and origin latitude + small noise
    true_log_ratio = (
        0.22
        - 0.045 * np.log(np.maximum(d_ij, 1.0))
        + 0.025 * (35.0 - lats[ii])
        + rng.normal(0.0, 0.015, size=len(ii))
    )
    google_dur = t_ij * np.exp(true_log_ratio)
    google_dist = d_ij * rng.uniform(0.98, 1.02, size=len(ii))

    orig_strata = assign_strata(lats[ii])
    dest_strata = assign_strata(lats[jj])
    pairs_df = pd.DataFrame(
        {
            "i": ii,
            "j": jj,
            "google_dist_km": google_dist,
            "google_dur_s": google_dur,
            "osrm_dist_km": d_ij,
            "osrm_dur_s": t_ij,
            "orig_stratum": orig_strata,
            "dest_stratum": dest_strata,
            "stratum_pair": [f"{s1}->{s2}" for s1, s2 in zip(orig_strata, dest_strata)],
            "ratio": google_dur / t_ij,
            "log_ratio": np.log(google_dur / t_ij),
        }
    )
    return agencies_df, osrm_dist, osrm_dur, snap_m, pairs_df


def test_pair_features_shape_finite_and_same_wilaya() -> None:
    agencies_df, osrm_dist, osrm_dur, snap_m, pairs_df = _make_synthetic_dataset()
    ii = pairs_df["i"].to_numpy()
    jj = pairs_df["j"].to_numpy()

    feats = pair_features(ii, jj, agencies_df, osrm_dist, osrm_dur, snap_m)
    assert feats.shape == (len(pairs_df), len(FEATURE_COLUMNS))
    assert list(feats.columns) == FEATURE_COLUMNS
    assert np.isfinite(feats.to_numpy()).all()
    assert not feats.isna().any().any()

    expected_same = (
        agencies_df.set_index("id").loc[ii, "wilaya_code"].to_numpy()
        == agencies_df.set_index("id").loc[jj, "wilaya_code"].to_numpy()
    ).astype(np.float64)
    assert np.array_equal(feats["same_wilaya"].to_numpy(), expected_same)


def test_cv_models_beat_identity_and_folds_do_not_leak() -> None:
    agencies_df, osrm_dist, osrm_dur, snap_m, pairs_df = _make_synthetic_dataset()
    metrics_df, oof_df = cross_validate_models(
        pairs_df,
        agencies_df,
        osrm_dist,
        osrm_dur,
        snap_m,
        n_splits=5,
        random_state=42,
    )

    # Check both schemes and all 4 models x 5 folds are present
    assert len(metrics_df) == 2 * 4 * 5

    # Check GroupKFold disjointness: no agency in multiple folds under its grouping scheme
    for scheme, group_col in (("origin", "i"), ("destination", "j")):
        sub = oof_df[oof_df["scheme"] == scheme]
        assert len(sub) == len(pairs_df)
        for fold in range(5):
            in_fold = set(sub.loc[sub["fold"] == fold, group_col].unique())
            out_fold = set(sub.loc[sub["fold"] != fold, group_col].unique())
            assert in_fold.isdisjoint(out_fold)

    summary = summarize_cv_metrics(metrics_df)
    origin_mape = (
        summary[summary["scheme"] == "origin"]
        .set_index("model")["mape_pct_mean"]
        .to_dict()
    )
    assert origin_mape["linear"] < origin_mape["identity"]
    assert origin_mape["gbm"] < origin_mape["identity"]


def test_fit_full_and_predict_matrix_properties() -> None:
    agencies_df, osrm_dist, osrm_dur, snap_m, pairs_df = _make_synthetic_dataset()
    n = len(agencies_df)

    for model_name in ("identity", "global_scale", "linear", "gbm"):
        mat = fit_full_and_predict_matrix(
            model_name,
            pairs_df,
            agencies_df,
            osrm_dist,
            osrm_dur,
            snap_m,
            random_state=42,
        )
        assert mat.shape == (n, n)
        assert np.all(np.diag(mat) == 0.0)
        off_diag = ~np.eye(n, dtype=bool)
        assert np.all(np.isfinite(mat[off_diag]))
        assert np.all(mat[off_diag] > 0.0)

        factors = mat[off_diag] / osrm_dur[off_diag]
        assert np.all(factors >= CORRECTION_MIN - 1e-12)
        assert np.all(factors <= CORRECTION_MAX + 1e-12)


def test_load_instance_eta_and_missing_error(tmp_path) -> None:
    (tmp_path / "agencies.csv").write_text(
        "id,name,wilaya_code,wilaya_name,commune,address,lat,lon,source\n"
        "0,A,1,W,C,Addr,36.7,3.0,test\n"
        "1,B,1,W,C,Addr,36.8,3.1,test\n",
        encoding="utf-8",
    )
    dist = np.array([[0.0, 15.0], [16.0, 0.0]], dtype=np.float64)
    osrm_dur = np.array([[0.0, 900.0], [950.0, 0.0]], dtype=np.float64)
    np.save(tmp_path / "osrm_distance_km.npy", dist)
    np.save(tmp_path / "osrm_duration_s.npy", osrm_dur)

    with pytest.raises(FileNotFoundError, match="04_eta_model.ipynb"):
        load_instance(source="eta", data_dir=tmp_path)

    eta_dur = np.array([[0.0, 1050.0], [1100.0, 0.0]], dtype=np.float64)
    np.save(tmp_path / "eta_duration_s.npy", eta_dur)

    inst = load_instance(source="eta", data_dir=tmp_path)
    assert inst.n == 2
    assert np.allclose(inst.dist, dist)
    assert np.allclose(inst.dur, eta_dur)


def test_breakdown_importance_diagnostics_and_loaders(tmp_path) -> None:
    agencies_df, osrm_dist, osrm_dur, snap_m, pairs_df = _make_synthetic_dataset()

    agencies_df.to_csv(tmp_path / "agencies.csv", index=False)
    snap_df = pd.DataFrame(
        {
            "id": agencies_df["id"],
            "name": agencies_df["name"],
            "wilaya_code": agencies_df["wilaya_code"],
            "wilaya_name": agencies_df["wilaya_name"],
            "lat": agencies_df["lat"],
            "lon": agencies_df["lon"],
            "snap_distance_m": snap_m,
        }
    )
    snap_df.to_csv(tmp_path / "osrm_snap_m.csv", index=False)

    # Write a synthetic google_sample.csv including i==j and failed rows to verify filtering
    sample_rows = pd.DataFrame(
        {
            "i": np.concatenate([[0, 1], pairs_df["i"].to_numpy()]),
            "j": np.concatenate([[0, 2], pairs_df["j"].to_numpy()]),
            "distance_km": np.concatenate([[0.0, 10.0], pairs_df["google_dist_km"].to_numpy()]),
            "duration_s": np.concatenate([[0.0, 600.0], pairs_df["google_dur_s"].to_numpy()]),
            "condition": ["ROUTE_EXISTS", "ROUTE_NOT_FOUND"] + ["ROUTE_EXISTS"] * len(pairs_df),
        }
    )
    sample_rows.to_csv(tmp_path / "google_sample.csv", index=False)

    loaded_ag, loaded_snap = load_agencies_and_snap(tmp_path)
    assert len(loaded_ag) == len(agencies_df)
    assert np.allclose(loaded_snap, snap_m)

    loaded_pairs = load_google_pairs(
        tmp_path / "google_sample.csv", loaded_ag, osrm_dist, osrm_dur
    )
    assert len(loaded_pairs) == len(pairs_df)
    assert (loaded_pairs["i"] != loaded_pairs["j"]).all()

    metrics_df, oof_df = cross_validate_models(
        loaded_pairs, loaded_ag, osrm_dist, osrm_dur, loaded_snap, n_splits=5, random_state=42
    )
    oof_orig = oof_df[oof_df["scheme"] == "origin"]
    band_df, strat_df = compute_breakdown_metrics(
        oof_orig["google_dur_s"].to_numpy(),
        oof_orig["pred_gbm"].to_numpy(),
        oof_orig["osrm_dist_km"].to_numpy(),
        oof_orig["orig_stratum"].to_numpy(),
        oof_orig["dest_stratum"].to_numpy(),
    )
    assert len(band_df) == 5
    assert len(strat_df) == 9

    imp_df = compute_gbm_permutation_importance(
        loaded_pairs,
        loaded_ag,
        osrm_dist,
        osrm_dur,
        loaded_snap,
        scheme="origin",
        fold_idx=0,
        n_splits=5,
        n_repeats=3,
        random_state=42,
    )
    assert list(imp_df.columns) == ["feature", "importance_mean_mape_pp", "importance_std_mape_pp"]
    assert len(imp_df) == len(FEATURE_COLUMNS)

    eta_mat = fit_full_and_predict_matrix(
        "gbm", loaded_pairs, loaded_ag, osrm_dist, osrm_dur, loaded_snap, random_state=42
    )
    diag = compute_matrix_diagnostics(eta_mat, osrm_dist, osrm_dur)
    assert diag["diagonal_all_zero"] is True
    assert diag["off_diagonal_all_finite"] is True
    assert diag["off_diagonal_all_positive"] is True

    report = build_metrics_report(
        chosen_model="gbm",
        metrics_df=metrics_df,
        diagnostics=diag,
        n_pairs=len(loaded_pairs),
        n_origins=int(loaded_pairs["i"].nunique()),
        n_destinations=int(loaded_pairs["j"].nunique()),
    )
    assert report["chosen_model"] == "gbm"
    assert set(report["cv_summary"].keys()) == {"origin", "destination"}
