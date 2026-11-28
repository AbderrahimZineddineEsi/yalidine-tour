"""Fetch, simplify, and cache real road polylines from OSRM for TSP tours."""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any

import requests

from tsp.instance import DEFAULT_DATA_DIR

DEFAULT_ROADS_CACHE = DEFAULT_DATA_DIR / "cache" / "osrm_roads.json"
OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving/{coords}"
HEADERS = {"User-Agent": "yalidine-puzzle-quest/0.1"}


def _perp_dist(pt: list[float], a: list[float], b: list[float]) -> float:
    """Approximate perpendicular distance in degrees from ``pt`` to segment ``a-b``."""
    dx = b[1] - a[1]
    dy = b[0] - a[0]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    t = ((pt[0] - a[0]) * dy + (pt[1] - a[1]) * dx) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    proj_lat = a[0] + t * dy
    proj_lon = a[1] + t * dx
    return math.hypot(pt[0] - proj_lat, pt[1] - proj_lon)


def simplify_path(points: list[list[float]], tolerance: float = 0.0018) -> list[list[float]]:
    """Simplify a ``[[lat, lon], ...]`` polyline via Ramer-Douglas-Peucker."""
    if len(points) <= 2:
        return [[round(p[0], 5), round(p[1], 5)] for p in points]

    stack: list[tuple[int, int]] = [(0, len(points) - 1)]
    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True

    while stack:
        start, end = stack.pop()
        max_d = 0.0
        max_idx = -1
        a = points[start]
        b = points[end]
        for i in range(start + 1, end):
            d = _perp_dist(points[i], a, b)
            if d > max_d:
                max_d = d
                max_idx = i
        if max_d > tolerance and max_idx != -1:
            keep[max_idx] = True
            stack.append((start, max_idx))
            stack.append((max_idx, end))

    return [[round(p[0], 5), round(p[1], 5)] for p, k in zip(points, keep) if k]


def load_roads_cache(cache_path: Path | None = None) -> dict[str, list[list[float]]]:
    """Load cached ``"u->v": [[lat, lon], ...]`` road geometries."""
    path = Path(cache_path) if cache_path is not None else DEFAULT_ROADS_CACHE
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_roads_cache(cache: dict[str, list[list[float]]], cache_path: Path | None = None) -> None:
    """Persist road geometry cache atomically."""
    path = Path(cache_path) if cache_path is not None else DEFAULT_ROADS_CACHE
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache, separators=(",", ":")), encoding="utf-8")
    tmp.replace(path)


def _fetch_chunk_legs(
    node_ids: list[int],
    agencies: list[dict[str, Any]],
) -> dict[str, list[list[float]]]:
    """Fetch per-leg road geometries for a contiguous chain of ``node_ids``."""
    coord_str = ";".join(
        f"{agencies[nid]['lon']:.6f},{agencies[nid]['lat']:.6f}" for nid in node_ids
    )
    url = OSRM_ROUTE_URL.format(coords=coord_str)
    params = {
        "steps": "true",
        "overview": "false",
        "geometries": "geojson",
    }

    last_err: str | None = None
    for attempt in range(4):
        try:
            resp = requests.get(url, params=params, headers=HEADERS, timeout=45)
            if resp.status_code == 200:
                payload = resp.json()
                if payload.get("code") == "Ok" and payload.get("routes"):
                    legs_data = payload["routes"][0].get("legs", [])
                    if len(legs_data) == len(node_ids) - 1:
                        out: dict[str, list[list[float]]] = {}
                        for k, leg in enumerate(legs_data):
                            u = node_ids[k]
                            v = node_ids[k + 1]
                            pts: list[list[float]] = [
                                [agencies[u]["lat"], agencies[u]["lon"]]
                            ]
                            for step in leg.get("steps", []):
                                coords = step.get("geometry", {}).get("coordinates", [])
                                for lon, lat in coords:
                                    if not pts or abs(pts[-1][0] - lat) > 1e-6 or abs(pts[-1][1] - lon) > 1e-6:
                                        pts.append([lat, lon])
                            end_pt = [agencies[v]["lat"], agencies[v]["lon"]]
                            if abs(pts[-1][0] - end_pt[0]) > 1e-6 or abs(pts[-1][1] - end_pt[1]) > 1e-6:
                                pts.append(end_pt)
                            out[f"{u}->{v}"] = simplify_path(pts)
                        return out
                last_err = f"OSRM unexpected payload: {payload.get('code')}"
            else:
                last_err = f"HTTP {resp.status_code}"
        except requests.RequestException as exc:
            last_err = str(exc)
        time.sleep(1.2 * (attempt + 1))

    raise RuntimeError(f"OSRM route chunk failed: {last_err}")


def fetch_tour_roads(
    perm: list[int],
    agencies: list[dict[str, Any]],
    cache_path: Path | None = None,
    chunk_nodes: int = 25,
    sleep_s: float = 0.6,
) -> dict[str, list[list[float]]]:
    """Fetch and cache real road geometries for all consecutive edges in ``perm``."""
    cache = load_roads_cache(cache_path)
    n = len(perm)
    edges = [(perm[i], perm[(i + 1) % n]) for i in range(n)]

    missing_indices = [i for i, (u, v) in enumerate(edges) if f"{u}->{v}" not in cache]
    if not missing_indices:
        return cache

    # Group consecutive missing edges into node chains of length <= chunk_nodes
    i = 0
    while i < len(missing_indices):
        start_edge_idx = missing_indices[i]
        chain = [edges[start_edge_idx][0], edges[start_edge_idx][1]]
        while (
            i + 1 < len(missing_indices)
            and missing_indices[i + 1] == missing_indices[i] + 1
            and len(chain) < chunk_nodes
        ):
            i += 1
            chain.append(edges[missing_indices[i]][1])
        i += 1

        chunk_result = _fetch_chunk_legs(chain, agencies)
        cache.update(chunk_result)
        save_roads_cache(cache, cache_path)
        if i < len(missing_indices):
            time.sleep(sleep_s)

    return cache
