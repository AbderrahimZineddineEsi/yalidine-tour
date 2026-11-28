"""Side-by-side 720p MP4 video renderer for Yalidine Tour tours."""

from __future__ import annotations

import math
import random
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from PIL import Image, ImageDraw, ImageEnhance, ImageFont
import requests

from tsp.instance import DEFAULT_DATA_DIR
from tsp.road_geometry import fetch_tour_roads
from tsp.web_data import load_run_simulation

GRID_SIZE = 14
PUZZLE_PIECES_COUNT = GRID_SIZE * GRID_SIZE  # 196

ALGERIA_BORDER = [
    (35.09, -2.21), (35.32, -1.45), (35.72, -0.65), (35.95, 0.05),
    (36.52, 1.30), (36.64, 2.19), (36.81, 2.95), (36.78, 3.30),
    (36.86, 4.10), (36.76, 5.08), (36.85, 5.76), (37.10, 6.57),
    (36.92, 6.95), (36.94, 7.75), (36.90, 8.64), (36.48, 8.38),
    (35.40, 8.35), (34.25, 7.90), (33.20, 8.85), (32.10, 9.52),
    (30.20, 9.95), (28.10, 9.92), (26.20, 9.55), (24.55, 10.25),
    (23.52, 11.98), (21.50, 10.30), (19.45, 5.75), (18.97, 3.30),
    (20.00, 1.40), (21.15, 0.00), (22.80, -1.60), (24.98, -4.82),
    (27.28, -8.67), (28.70, -8.67), (29.60, -6.90), (30.40, -5.00),
    (31.65, -3.50), (32.10, -1.20), (33.50, -1.65), (34.80, -1.78),
    (35.09, -2.21),
]

KEY_CITIES = [
    ("Alger", 36.753, 3.058),
    ("Oran", 35.697, -0.633),
    ("Constantine", 36.365, 6.614),
    ("Annaba", 36.900, 7.766),
    ("Bechar", 31.617, -2.216),
    ("Ouargla", 31.950, 5.330),
    ("Adrar", 27.874, -0.294),
    ("Tindouf", 27.670, -8.140),
    ("Tamanrasset", 22.790, 5.520),
    ("Djanet", 24.550, 9.480),
]

SPECIAL_ITEMS = [
    {"key": "empty_box", "title": "Empty Parcel", "tag": "EMPTY", "color": (251, 113, 133)},
    {"key": "golden_badge", "title": "Gold Crest", "tag": "BADGE", "color": (251, 191, 36)},
    {"key": "mint_tea", "title": "Mint Tea", "tag": "BOOST", "color": (52, 211, 153)},
    {"key": "turbo_stamp", "title": "Air Seal", "tag": "BONUS", "color": (56, 189, 248)},
    {"key": "wilaya_compass", "title": "58 Compass", "tag": "RELIC", "color": (192, 132, 252)},
]

CHAIN_COLORS = [
    (56, 189, 248),
    (245, 158, 11),
    (52, 211, 153),
    (244, 114, 182),
    (167, 139, 250),
    (251, 113, 133),
    (45, 212, 191),
    (250, 204, 21),
]


def _load_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = []
    if mono:
        candidates.append(
            "/usr/share/fonts/TTF/DejaVuSansMono-Bold.ttf"
            if bold
            else "/usr/share/fonts/TTF/DejaVuSansMono.ttf"
        )
    else:
        candidates.append(
            "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"
            if bold
            else "/usr/share/fonts/TTF/DejaVuSans.ttf"
        )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def _fmt_hours(seconds: float) -> str:
    total_min = int(round(seconds / 60.0))
    return f"{total_min // 60}h {total_min % 60:02d}m"


def _cubic_bezier(p0: tuple[float, float], p1: tuple[float, float], p2: tuple[float, float], p3: tuple[float, float], steps: int = 6) -> list[tuple[float, float]]:
    pts = []
    for s in range(1, steps + 1):
        t = s / steps
        u = 1.0 - t
        x = (u**3) * p0[0] + 3 * (u**2) * t * p1[0] + 3 * u * (t**2) * p2[0] + (t**3) * p3[0]
        y = (u**3) * p0[1] + 3 * (u**2) * t * p1[1] + 3 * u * (t**2) * p2[1] + (t**3) * p3[1]
        pts.append((x, y))
    return pts


def _jigsaw_side_points(x1: float, y1: float, x2: float, y2: float, tab_dir: int) -> list[tuple[float, float]]:
    if tab_dir == 0:
        return [(x2, y2)]
    dx = x2 - x1
    dy = y2 - y1
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    nx, ny = uy * tab_dir, -ux * tab_dir

    def p(t: float, n: float) -> tuple[float, float]:
        return (x1 + ux * (t * length) + nx * (n * length), y1 + uy * (t * length) + ny * (n * length))

    pts = [p(0.35, 0.0)]
    pts.extend(_cubic_bezier(p(0.35, 0.0), p(0.38, 0.04), p(0.34, 0.19), p(0.42, 0.22), 5))
    pts.extend(_cubic_bezier(p(0.42, 0.22), p(0.47, 0.25), p(0.53, 0.25), p(0.58, 0.22), 5))
    pts.extend(_cubic_bezier(p(0.58, 0.22), p(0.66, 0.19), p(0.62, 0.04), p(0.65, 0.0), 5))
    pts.append((x2, y2))
    return pts


def _piece_polygon(r: int, c: int, ox: float, oy: float, cell: float, h_tabs: list[list[int]], v_tabs: list[list[int]]) -> list[tuple[float, float]]:
    top = 0 if r == 0 else -h_tabs[r - 1][c]
    right = 0 if c == GRID_SIZE - 1 else v_tabs[r][c]
    bottom = 0 if r == GRID_SIZE - 1 else h_tabs[r][c]
    left = 0 if c == 0 else -v_tabs[r][c - 1]

    pts: list[tuple[float, float]] = [(ox, oy)]
    pts.extend(_jigsaw_side_points(ox, oy, ox + cell, oy, top))
    pts.extend(_jigsaw_side_points(ox + cell, oy, ox + cell, oy + cell, right))
    pts.extend(_jigsaw_side_points(ox + cell, oy + cell, ox, oy + cell, bottom))
    pts.extend(_jigsaw_side_points(ox, oy + cell, ox, oy, left))
    return pts


def _paint_master_artwork(theme: str, size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (15, 23, 42, 255))
    draw = ImageDraw.Draw(img)

    if theme == "mosaic":
        for y in range(size):
            t = y / max(1, size - 1)
            r = int(30 + 19 * math.sin(t * math.pi))
            g = int(27 + 25 * t)
            b = int(75 + 35 * (1 - t))
            draw.line([(0, y), (size, y)], fill=(r, g, b, 255))
        step = size / 7.0
        for gy in range(7):
            for gx in range(7):
                cx = (gx + 0.5) * step
                cy = (gy + 0.5) * step
                hue = ((gx * 34 + gy * 42) % 360) / 360.0
                # Simple HSV-like palette
                cr = int(128 + 110 * math.sin(hue * 6.28))
                cg = int(128 + 110 * math.sin(hue * 6.28 + 2.1))
                cb = int(128 + 110 * math.sin(hue * 6.28 + 4.2))
                pts = []
                rot = ((gx + gy) % 2) * (math.pi / 8)
                for i in range(16):
                    ang = rot + i * math.pi / 8
                    rad = step * (0.42 if i % 2 == 0 else 0.21)
                    pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
                draw.polygon(pts, fill=(cr, cg, cb, 110), outline=(251, 191, 36, 180))
        rad = size * 0.16
        draw.ellipse([size / 2 - rad, size / 2 - rad, size / 2 + rad, size / 2 + rad], fill=(220, 38, 38, 230), outline=(251, 191, 36, 255), width=4)
        f_big = _load_font(int(size * 0.052), bold=True)
        draw.text((size / 2, size / 2), "YALIDINE", fill=(255, 255, 255, 255), font=f_big, anchor="mm")
        return img

    if theme == "blueprint":
        draw.rectangle([0, 0, size, size], fill=(8, 47, 73, 255))
        step = size / GRID_SIZE
        for i in range(GRID_SIZE + 1):
            p = i * step
            draw.line([(p, 0), (p, size)], fill=(56, 189, 248, 55), width=1)
            draw.line([(0, p), (size, p)], fill=(56, 189, 248, 55), width=1)
        for rad in range(45, size // 2, 45):
            draw.ellipse([size / 2 - rad, size / 2 - rad, size / 2 + rad, size / 2 + rad], outline=(125, 211, 252, 95), width=2)
        f_big = _load_font(int(size * 0.052), bold=True, mono=True)
        draw.text((size / 2, size * 0.48), "ALGERIA 14x14", fill=(224, 242, 254, 255), font=f_big, anchor="mm")
        f_sm = _load_font(int(size * 0.03), bold=True, mono=True)
        draw.text((size / 2, size * 0.56), "OSRM PUZZLE TOUR", fill=(251, 191, 36, 255), font=f_sm, anchor="mm")
        return img

    # Default "algeria" sunset panorama
    for y in range(int(size * 0.68)):
        t = y / max(1, int(size * 0.68))
        if t < 0.5:
            u = t / 0.5
            r = int(15 + (30 - 15) * u)
            g = int(23 + (58 - 23) * u)
            b = int(42 + (138 - 42) * u)
        else:
            u = (t - 0.5) / 0.5
            r = int(30 + (245 - 30) * u)
            g = int(58 + (158 - 58) * u)
            b = int(138 + (11 - 138) * u)
        draw.line([(0, y), (size, y)], fill=(r, g, b, 255))

    rng = random.Random(77)
    for _ in range(55):
        sx = rng.uniform(4, size - 4)
        sy = rng.uniform(4, size * 0.40)
        sr = rng.uniform(0.8, 1.8)
        draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 255, 255, 200))

    # Crescent & star
    sun_x, sun_y = size * 0.5, size * 0.34
    draw.ellipse([sun_x - 36, sun_y - 36, sun_x + 24, sun_y + 24], fill=(239, 68, 68, 255))
    draw.ellipse([sun_x - 20, sun_y - 30, sun_x + 30, sun_y + 20], fill=(30, 58, 138, 255))
    star_pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = 12 if i % 2 == 0 else 5
        star_pts.append((sun_x + 12 + math.cos(ang) * rad, sun_y - 6 + math.sin(ang) * rad))
    draw.polygon(star_pts, fill=(239, 68, 68, 255))

    # Atlas mountains
    ridge = [
        (0, size * 0.62), (size * 0.14, size * 0.47), (size * 0.29, size * 0.56),
        (size * 0.46, size * 0.43), (size * 0.64, size * 0.55), (size * 0.81, size * 0.45),
        (size, size * 0.58), (size, size), (0, size),
    ]
    draw.polygon(ridge, fill=(30, 41, 59, 255))

    # Sahara dunes
    draw.polygon([(0, size * 0.67), (size * 0.35, size * 0.59), (size * 0.70, size * 0.68), (size, size * 0.63), (size, size), (0, size)], fill=(217, 119, 6, 255))
    draw.polygon([(0, size * 0.81), (size * 0.36, size * 0.74), (size * 0.75, size * 0.84), (size, size * 0.78), (size, size), (0, size)], fill=(245, 158, 11, 255))

    # Ribbon banner
    draw.rectangle([0, int(size * 0.86), size, size], fill=(15, 23, 42, 215))
    draw.rectangle([0, int(size * 0.86), size, int(size * 0.86) + 3], fill=(239, 68, 68, 255))
    f_banner = _load_font(int(size * 0.045), bold=True)
    draw.text((size / 2, size * 0.93), "YALIDINE PUZZLE QUEST", fill=(248, 250, 252, 255), font=f_banner, anchor="mm")
    return img


@dataclass
class PuzzleDropPlan:
    by_agency: dict[int, dict[str, Any]]
    h_tabs: list[list[int]]
    v_tabs: list[list[int]]


def build_puzzle_plan(n_agencies: int, seed: int = 42) -> PuzzleDropPlan:
    rng = random.Random(seed)
    items: list[dict[str, Any]] = []
    for r in range(GRID_SIZE):
        for c in range(GRID_SIZE):
            items.append({
                "kind": "piece",
                "piece_index": r * GRID_SIZE + c,
                "row": r,
                "col": c,
                "tilt": rng.uniform(-17.0, 17.0),
            })
    for sp in SPECIAL_ITEMS:
        items.append({"kind": "special", **sp})

    agency_ids = list(range(n_agencies))
    rng.shuffle(agency_ids)
    rng.shuffle(items)
    by_agency = {aid: items[i] for i, aid in enumerate(agency_ids)}

    tab_rng = random.Random(seed + 99991)
    h_tabs = [[1 if tab_rng.random() < 0.5 else -1 for _ in range(GRID_SIZE)] for _ in range(GRID_SIZE - 1)]
    v_tabs = [[1 if tab_rng.random() < 0.5 else -1 for _ in range(GRID_SIZE - 1)] for _ in range(GRID_SIZE)]
    return PuzzleDropPlan(by_agency=by_agency, h_tabs=h_tabs, v_tabs=v_tabs)


def evaluate_puzzle_steps(perm: list[int], plan: PuzzleDropPlan) -> list[dict[str, Any]]:
    """Precompute puzzle assembly snapshot after each stop 0..len(perm)."""
    collected: set[int] = set()
    parent = list(range(PUZZLE_PIECES_COUNT))
    size = [1] * PUZZLE_PIECES_COUNT
    special_found: list[dict[str, Any]] = []
    snapshots: list[dict[str, Any]] = [{
        "collected_count": 0,
        "chains": [],
        "loose": [],
        "largest_chain": 0,
        "special_found": [],
        "last_event": None,
        "flash": set(),
    }]

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> bool:
        ra, rb = find(a), find(b)
        if ra == rb:
            return False
        if size[ra] < size[rb]:
            ra, rb = rb, ra
        parent[rb] = ra
        size[ra] += size[rb]
        return True

    for step, agency_id in enumerate(perm):
        drop = plan.by_agency[agency_id]
        flash_set: set[int] = set()
        if drop["kind"] == "special":
            special_found = special_found + [{**drop, "step": step}]
            ev = {"type": "special", "drop": drop, "step": step, "agency_id": agency_id}
        else:
            idx = drop["piece_index"]
            r, c = drop["row"], drop["col"]
            collected.add(idx)
            nbs = []
            if r > 0:
                nbs.append((r - 1) * GRID_SIZE + c)
            if r < GRID_SIZE - 1:
                nbs.append((r + 1) * GRID_SIZE + c)
            if c > 0:
                nbs.append(r * GRID_SIZE + (c - 1))
            if c < GRID_SIZE - 1:
                nbs.append(r * GRID_SIZE + (c + 1))

            touched = set()
            pulled_loose = 0
            for nb in nbs:
                if nb in collected:
                    rt = find(nb)
                    if rt not in touched:
                        touched.add(rt)
                        if size[rt] == 1:
                            pulled_loose += 1
            for nb in nbs:
                if nb in collected:
                    union(idx, nb)

            new_root = find(idx)
            new_size = size[new_root]
            if new_size == 1:
                ev_type = "loose"
            elif len(touched) >= 2:
                ev_type = "merge"
            elif pulled_loose >= 1:
                ev_type = "new_chain"
            else:
                ev_type = "attach"

            if ev_type != "loose":
                flash_set.add(idx)
                if ev_type == "merge":
                    flash_set.update(m for m in collected if find(m) == new_root)

            ev = {
                "type": ev_type,
                "drop": drop,
                "step": step,
                "agency_id": agency_id,
                "chain_size": new_size,
                "merged_chains": len(touched),
            }

        loose: list[dict[str, Any]] = []
        chains_map: dict[int, list[int]] = {}
        for p_idx in collected:
            rt = find(p_idx)
            if size[rt] == 1:
                loose.append({
                    "piece_index": p_idx,
                    "row": p_idx // GRID_SIZE,
                    "col": p_idx % GRID_SIZE,
                })
            else:
                chains_map.setdefault(rt, []).append(p_idx)

        chains = sorted(
            [
                {
                    "root": rt,
                    "members": members,
                    "size": len(members),
                    "color": CHAIN_COLORS[rt % len(CHAIN_COLORS)],
                }
                for rt, members in chains_map.items()
            ],
            key=lambda ch: ch["size"],
            reverse=True,
        )
        snapshots.append({
            "collected_count": len(collected),
            "chains": chains,
            "loose": loose,
            "largest_chain": chains[0]["size"] if chains else 0,
            "special_found": list(special_found),
            "last_event": ev,
            "flash": flash_set,
        })
    return snapshots


def _interpolate_along_path(path: list[list[float]], frac: float) -> tuple[float, float, list[list[float]], list[list[float]]]:
    if len(path) == 1:
        return path[0][0], path[0][1], path, path
    f = max(0.0, min(1.0, frac))
    if f <= 0.0:
        return path[0][0], path[0][1], [path[0]], path
    if f >= 1.0:
        return path[-1][0], path[-1][1], path, [path[-1]]

    seg_lens = [math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]) for i in range(len(path) - 1)]
    total = sum(seg_lens)
    if total <= 1e-12:
        return path[0][0], path[0][1], [path[0]], [path[-1]]

    target = f * total
    accum = 0.0
    for i, sl in enumerate(seg_lens):
        if accum + sl >= target or i == len(seg_lens) - 1:
            t = (target - accum) / sl if sl > 1e-12 else 0.0
            lat = path[i][0] + (path[i + 1][0] - path[i][0]) * t
            lon = path[i][1] + (path[i + 1][1] - path[i][1]) * t
            cur = [lat, lon]
            return lat, lon, path[: i + 1] + [cur], [cur] + path[i + 1 :]
        accum += sl
    return path[-1][0], path[-1][1], path, [path[-1]]


def _build_piece_sprites(master: Image.Image, plan: PuzzleDropPlan, board_dim: int) -> tuple[list[Image.Image], list[tuple[int, int]], list[Image.Image]]:
    cell = board_dim / GRID_SIZE
    pad = int(math.ceil(cell * 0.35))
    sprite_dim = int(math.ceil(cell + 2 * pad))
    sprites: list[Image.Image] = []
    offsets: list[tuple[int, int]] = []
    mini_sprites: list[Image.Image] = []

    for r in range(GRID_SIZE):
        for c in range(GRID_SIZE):
            poly = _piece_polygon(r, c, float(pad), float(pad), cell, plan.h_tabs, plan.v_tabs)
            mask = Image.new("L", (sprite_dim, sprite_dim), 0)
            mdraw = ImageDraw.Draw(mask)
            mdraw.polygon(poly, fill=255)

            crop_x = int(round(c * cell)) - pad
            crop_y = int(round(r * cell)) - pad
            patch = Image.new("RGBA", (sprite_dim, sprite_dim), (0, 0, 0, 0))
            # Copy overlapping region from master safely
            sx0 = max(0, crop_x)
            sy0 = max(0, crop_y)
            sx1 = min(board_dim, crop_x + sprite_dim)
            sy1 = min(board_dim, crop_y + sprite_dim)
            if sx1 > sx0 and sy1 > sy0:
                sub = master.crop((sx0, sy0, sx1, sy1))
                patch.paste(sub, (sx0 - crop_x, sy0 - crop_y))

            sprite = Image.new("RGBA", (sprite_dim, sprite_dim), (0, 0, 0, 0))
            sprite.paste(patch, (0, 0), mask)
            sdraw = ImageDraw.Draw(sprite)
            sdraw.line(poly + [poly[0]], fill=(15, 23, 42, 160), width=1)
            sprites.append(sprite)
            offsets.append((crop_x, crop_y))

            mini = sprite.resize((30, 30), Image.Resampling.BILINEAR)
            mini_sprites.append(mini)

    return sprites, offsets, mini_sprites


def _mercator_world_xy(lat: float, lon: float, zoom: float) -> tuple[float, float]:
    """Return Web Mercator world pixel coordinates at ``zoom`` (256px tile scale)."""
    lat_c = max(-85.0, min(85.0, lat))
    lat_rad = math.radians(lat_c)
    scale = 256.0 * (2.0 ** zoom)
    wx = ((lon + 180.0) / 360.0) * scale
    wy = ((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0) * scale
    return wx, wy


def _fetch_tile(style: str, z: int, x: int, y: int) -> Image.Image:
    """Fetch and cache a 256x256 slippy map tile for ``osm``, ``esri-dark``, or ``esri-sat``."""
    cache_path = DEFAULT_DATA_DIR / "cache" / "map_tiles" / style / str(z) / str(x) / f"{y}.png"
    if cache_path.exists():
        try:
            return Image.open(cache_path).convert("RGB")
        except OSError:
            pass

    if style == "osm":
        url = f"https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    elif style == "esri-sat":
        url = f"https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
    else:
        url = f"https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"

    headers = {"User-Agent": "yalidine-puzzle-quest/0.1 (educational TSP visualizer)"}
    resp = requests.get(url, headers=headers, timeout=20)
    resp.raise_for_status()
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = cache_path.with_suffix(".tmp")
    tmp.write_bytes(resp.content)
    tmp.replace(cache_path)
    return Image.open(cache_path).convert("RGB")


def _render_slippy_map_background(
    style: str,
    center_lat: float,
    center_lon: float,
    zoom: float,
    width: int,
    height: int,
) -> Image.Image:
    """Stitch cached slippy tiles into a ``width x height`` Mercator viewport."""
    tile_z = max(4, min(9, int(math.ceil(zoom))))
    # Compute visible world bounds at view zoom
    c_wx, c_wy = _mercator_world_xy(center_lat, center_lon, zoom)
    ratio = 2.0 ** (tile_z - zoom)

    left_tz = (c_wx - width / 2.0) * ratio
    top_tz = (c_wy - height / 2.0) * ratio
    right_tz = (c_wx + width / 2.0) * ratio
    bottom_tz = (c_wy + height / 2.0) * ratio

    max_tile = (1 << tile_z) - 1
    tx0 = max(0, int(math.floor(left_tz / 256.0)))
    ty0 = max(0, int(math.floor(top_tz / 256.0)))
    tx1 = min(max_tile, int(math.floor(right_tz / 256.0)))
    ty1 = min(max_tile, int(math.floor(bottom_tz / 256.0)))

    stitched_w = (tx1 - tx0 + 1) * 256
    stitched_h = (ty1 - ty0 + 1) * 256
    stitched = Image.new("RGB", (stitched_w, stitched_h), (15, 23, 42))

    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            try:
                tile_img = _fetch_tile(style, tile_z, tx, ty)
                stitched.paste(tile_img, ((tx - tx0) * 256, (ty - ty0) * 256))
            except Exception:
                pass

    crop_x0 = left_tz - tx0 * 256.0
    crop_y0 = top_tz - ty0 * 256.0
    crop_x1 = right_tz - tx0 * 256.0
    crop_y1 = bottom_tz - ty0 * 256.0
    view = stitched.transform(
        (width, height),
        Image.Transform.EXTENT,
        (crop_x0, crop_y0, crop_x1, crop_y1),
        resample=Image.Resampling.BILINEAR,
    )
    if style == "osm":
        # Subtle dim so red/amber OSRM route polylines pop clearly on light OSM roads
        view = ImageEnhance.Brightness(view).enhance(0.86)
    return view


def render_side_by_side_video(
    out_path: str | Path,
    run_filename: str = "ga_seed0.json",
    sim_payload: dict[str, Any] | None = None,
    duration_s: float = 24.0,
    fps: int = 30,
    puzzle_seed: int = 42,
    theme: str = "algeria",
    camera_mode: str = "fixed",
    map_style: str = "vector",
    fetch_missing_roads: bool = False,
    progress_cb: Callable[[int, int], None] | None = None,
) -> Path:
    """Render a 1280x720 side-by-side H.264 MP4 video of the puzzle tour."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found in PATH.")

    sim = sim_payload if sim_payload is not None else load_run_simulation(run_filename)
    perm: list[int] = sim["perm"]
    agencies: list[dict[str, Any]] = sim["agencies"]
    legs: list[dict[str, Any]] = sim["legs"]
    totals: dict[str, Any] = sim["totals"]
    n = len(perm)

    if fetch_missing_roads and totals.get("roads_cached_legs", 0) < n:
        cache = fetch_tour_roads(perm, agencies)
        for i, leg in enumerate(legs):
            p = cache.get(f"{leg['from_id']}->{leg['to_id']}")
            if p:
                leg["path"] = p

    leg_paths: list[list[list[float]]] = []
    for leg in legs:
        if isinstance(leg.get("path"), list) and len(leg["path"]) >= 2:
            leg_paths.append(leg["path"])
        else:
            u, v = leg["from_id"], leg["to_id"]
            leg_paths.append([[agencies[u]["lat"], agencies[u]["lon"]], [agencies[v]["lat"], agencies[v]["lon"]]])

    plan = build_puzzle_plan(n, seed=puzzle_seed)
    snapshots = evaluate_puzzle_steps(perm, plan)

    W, H = 1280, 720
    MAP_RECT = (12, 56, 634, 708)  # 622 x 652
    MAP_W = MAP_RECT[2] - MAP_RECT[0]
    MAP_H = MAP_RECT[3] - MAP_RECT[1]

    BOARD_X, BOARD_Y, BOARD_DIM = 652, 88, 350  # 25px per cell
    master_art = _paint_master_artwork(theme, BOARD_DIM)
    piece_sprites, piece_offsets, mini_sprites = _build_piece_sprites(master_art, plan, BOARD_DIM)

    f_title = _load_font(16, bold=True)
    f_sub = _load_font(11)
    f_hdr = _load_font(12, bold=True)
    f_kpi_lbl = _load_font(10, bold=True)
    f_kpi_val = _load_font(16, bold=True, mono=True)
    f_mono = _load_font(11, mono=True)
    f_mono_sm = _load_font(10, mono=True)
    f_city = _load_font(10)

    use_tiles = map_style in ("osm", "esri-dark", "esri-sat")

    # Fit Algeria nicely in Mercator for fixed slippy-tile view
    min_lat_b = min(ag["lat"] for ag in agencies)
    max_lat_b = max(ag["lat"] for ag in agencies)
    min_lon_b = min(ag["lon"] for ag in agencies)
    max_lon_b = max(ag["lon"] for ag in agencies)
    fixed_center_lat = (min_lat_b + max_lat_b) / 2.0
    fixed_center_lon = (min_lon_b + max_lon_b) / 2.0
    wx0, wy0 = _mercator_world_xy(max_lat_b, min_lon_b, 0.0)
    wx1, wy1 = _mercator_world_xy(min_lat_b, max_lon_b, 0.0)
    pad_frac = 0.86
    zoom_x = math.log2((MAP_W * pad_frac) / max(1e-6, wx1 - wx0))
    zoom_y = math.log2((MAP_H * pad_frac) / max(1e-6, wy1 - wy0))
    fixed_merc_zoom = min(zoom_x, zoom_y)

    def project_base(lat: float, lon: float) -> tuple[float, float]:
        if use_tiles:
            cwx, cwy = _mercator_world_xy(fixed_center_lat, fixed_center_lon, fixed_merc_zoom)
            px, py = _mercator_world_xy(lat, lon, fixed_merc_zoom)
            return MAP_W / 2.0 + (px - cwx), MAP_H / 2.0 + (py - cwy)
        min_lat, max_lat = 18.2, 37.8
        min_lon, max_lon = -9.4, 12.6
        cos_mid = math.cos(math.radians(29.0))
        world_w = (max_lon - min_lon) * cos_mid
        world_h = max_lat - min_lat
        pad = 24.0
        scale = min((MAP_W - pad * 2) / world_w, (MAP_H - pad * 2) / world_h)
        ox = (MAP_W - world_w * scale) / 2.0
        oy = (MAP_H - world_h * scale) / 2.0
        return ox + (lon - min_lon) * cos_mid * scale, oy + (max_lat - lat) * scale

    def make_projector(cam_lat: float, cam_lon: float, cam_zoom: float) -> Callable[[float, float], tuple[float, float]]:
        if camera_mode != "auto-zoom":
            return project_base
        if use_tiles:
            cwx, cwy = _mercator_world_xy(cam_lat, cam_lon, cam_zoom)

            def proj_merc(lat: float, lon: float) -> tuple[float, float]:
                px, py = _mercator_world_xy(lat, lon, cam_zoom)
                return MAP_W / 2.0 + (px - cwx), MAP_H / 2.0 + (py - cwy)

            return proj_merc
        vec_zoom = max(1.0, min(6.0, 1.28 ** (cam_zoom - 5.1)))
        cx, cy = project_base(cam_lat, cam_lon)
        px_off = MAP_W / 2.0 - cx * vec_zoom
        py_off = MAP_H / 2.0 - cy * vec_zoom

        def proj(lat: float, lon: float) -> tuple[float, float]:
            bx, by = project_base(lat, lon)
            return bx * vec_zoom + px_off, by * vec_zoom + py_off

        return proj

    def draw_overlay_and_markers(
        pane: Image.Image,
        proj: Callable[[float, float], tuple[float, float]],
        completed_stops: int,
        leg_idx: int,
        active_slice: tuple[float, float, list[list[float]], list[list[float]]] | None,
        courier_lat: float,
        courier_lon: float,
    ) -> None:
        d = ImageDraw.Draw(pane, "RGBA")
        if active_slice is not None:
            t_pts = [proj(p[0], p[1]) for p in active_slice[2]]
            if len(t_pts) >= 2:
                d.line(t_pts, fill=(239, 68, 68, 235), width=3)
            r_pts = [proj(p[0], p[1]) for p in active_slice[3]]
            if len(r_pts) >= 2:
                d.line(r_pts, fill=(251, 191, 36, 220), width=2)

        active_to_id = legs[leg_idx]["to_id"] if leg_idx < n else None
        for stop_idx, aid in enumerate(perm):
            ag = agencies[aid]
            ax, ay = proj(ag["lat"], ag["lon"])
            is_start = stop_idx == 0
            visited = stop_idx < completed_stops
            is_target = active_to_id == aid
            is_special = plan.by_agency[aid]["kind"] == "special"

            rad = 5.0 if is_start else (5.0 if is_target else (4.2 if (visited and is_special) else 3.2))
            if is_start:
                fill = (34, 197, 94, 255) if visited else (22, 101, 52, 255)
                outline = (134, 239, 172, 255)
            elif is_target:
                fill = (245, 158, 11, 255)
                outline = (254, 240, 138, 255)
            elif visited:
                fill = (245, 158, 11, 255) if is_special else (56, 189, 248, 255)
                outline = (254, 240, 138, 255) if is_special else (186, 230, 253, 255)
            else:
                fill = (30, 41, 59, 255)
                outline = (100, 116, 139, 220)
            d.ellipse([ax - rad, ay - rad, ax + rad, ay + rad], fill=fill, outline=outline, width=1)

        cx, cy = proj(courier_lat, courier_lon)
        d.ellipse([cx - 14, cy - 14, cx + 14, cy + 14], fill=(245, 158, 11, 55))
        d.ellipse([cx - 10, cy - 10, cx + 10, cy + 10], fill=(15, 23, 42, 255), outline=(245, 158, 11, 255), width=2)
        d.ellipse([cx - 3, cy - 7, cx + 3, cy - 1], fill=(251, 191, 36, 255))
        d.polygon([(cx - 5, cy + 6), (cx - 2, cy), (cx + 2, cy), (cx + 5, cy + 6)], fill=(239, 68, 68, 255))
        d.rectangle([cx + 2, cy - 1, cx + 6, cy + 3], fill=(56, 189, 248, 255))

    def render_map_static_base(
        proj: Callable[[float, float], tuple[float, float]],
        bg_lat: float | None = None,
        bg_lon: float | None = None,
        bg_zoom: float | None = None,
    ) -> Image.Image:
        if use_tiles:
            pane = _render_slippy_map_background(
                map_style,
                bg_lat if bg_lat is not None else fixed_center_lat,
                bg_lon if bg_lon is not None else fixed_center_lon,
                bg_zoom if bg_zoom is not None else fixed_merc_zoom,
                MAP_W,
                MAP_H,
            )
            d = ImageDraw.Draw(pane, "RGBA")
            planned_col = (15, 23, 42, 110) if map_style == "osm" else (100, 116, 139, 105)
            for lp in leg_paths:
                pts = [proj(p[0], p[1]) for p in lp]
                if len(pts) >= 2:
                    d.line(pts, fill=planned_col, width=2 if map_style == "osm" else 1)
            return pane

        pane = Image.new("RGB", (MAP_W, MAP_H), (7, 13, 25))
        d = ImageDraw.Draw(pane, "RGBA")
        for lat in range(20, 37, 4):
            d.line([proj(lat, -9.5), proj(lat, 12.8)], fill=(148, 163, 184, 22), width=1)
        for lon in range(-8, 13, 4):
            d.line([proj(18.0, lon), proj(37.8, lon)], fill=(148, 163, 184, 22), width=1)
        d.polygon([proj(lat, lon) for lat, lon in ALGERIA_BORDER], fill=(21, 32, 51, 240), outline=(56, 189, 248, 115))
        for cname, clat, clon in KEY_CITIES:
            cx, cy = proj(clat, clon)
            d.text((cx + 5, cy - 5), cname, fill=(148, 163, 184, 150), font=f_city)
        for lp in leg_paths:
            pts = [proj(p[0], p[1]) for p in lp]
            if len(pts) >= 2:
                d.line(pts, fill=(100, 116, 139, 95), width=1)
        return pane

    def render_map_pane(
        proj: Callable[[float, float], tuple[float, float]],
        completed_stops: int,
        leg_idx: int,
        active_slice: tuple[float, float, list[list[float]], list[list[float]]] | None,
        courier_lat: float,
        courier_lon: float,
        bg_lat: float | None = None,
        bg_lon: float | None = None,
        bg_zoom: float | None = None,
    ) -> Image.Image:
        pane = render_map_static_base(proj, bg_lat, bg_lon, bg_zoom)
        d = ImageDraw.Draw(pane, "RGBA")
        done_legs = n if completed_stops >= n + 1 else min(n, leg_idx)
        for i in range(done_legs):
            pts = [proj(p[0], p[1]) for p in leg_paths[i]]
            if len(pts) >= 2:
                d.line(pts, fill=(220, 38, 38, 240), width=3)
        draw_overlay_and_markers(pane, proj, completed_stops, leg_idx, active_slice, courier_lat, courier_lon)
        return pane

    fixed_traveled_pane: Image.Image | None = None
    fixed_drawn_legs = 0
    if camera_mode != "auto-zoom":
        fixed_traveled_pane = render_map_static_base(project_base)

    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)

    total_frames = max(60, int(round(duration_s * fps)))
    hold_end_frames = int(round(1.8 * fps))
    travel_frames = max(30, total_frames - hold_end_frames)

    cmd = [
        ffmpeg_bin,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(fps),
        "-i", "-",
        "-an",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_file),
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    cam_lat = agencies[perm[0]]["lat"]
    cam_lon = agencies[perm[0]]["lon"]
    cam_zoom = 7.8
    dt = 1.0 / fps
    last_stop_seen = 0
    flash_timers: dict[int, float] = {}

    try:
        for f_idx in range(total_frames):
            if f_idx >= travel_frames:
                progress = float(n + 1)
            else:
                u = f_idx / max(1, travel_frames - 1)
                progress = 1.0 + u * float(n)

            completed_stops = min(n + 1, int(math.floor(progress + 1e-6)))
            pickup_stops = min(n, completed_stops)

            if completed_stops >= n + 1:
                leg_idx = n
                leg_frac = 0.0
            else:
                leg_idx = min(n - 1, max(0, completed_stops - 1))
                leg_frac = progress - completed_stops

            # Trigger flash for newly arrived stops
            if pickup_stops > last_stop_seen:
                for s in range(last_stop_seen + 1, pickup_stops + 1):
                    for pid in snapshots[s]["flash"]:
                        flash_timers[pid] = 0.55
                last_stop_seen = pickup_stops
            for pid in list(flash_timers.keys()):
                flash_timers[pid] -= dt
                if flash_timers[pid] <= 0:
                    del flash_timers[pid]

            # Active road interpolation
            if leg_idx < n:
                active_slice = _interpolate_along_path(leg_paths[leg_idx], leg_frac)
                courier_lat, courier_lon = active_slice[0], active_slice[1]
            else:
                active_slice = None
                courier_lat = agencies[perm[0]]["lat"]
                courier_lon = agencies[perm[0]]["lon"]

            # Camera update
            if camera_mode == "auto-zoom":
                if leg_idx >= n:
                    target_zoom = 7.8
                else:
                    dist_km = max(0.5, legs[leg_idx]["dist_km"])
                    ep = 9.0 if dist_km < 25 else (8.1 if dist_km < 100 else 7.2)
                    cr = 8.4 if dist_km < 20 else (7.4 if dist_km < 80 else (6.5 if dist_km < 250 else (5.8 if dist_km < 600 else 5.3)))
                    target_zoom = ep - (ep - cr) * math.sin(math.pi * max(0.0, min(1.0, leg_frac)))
                pos_a = 1.0 - math.exp(-6.0 * dt)
                zoom_a = 1.0 - math.exp(-2.8 * dt)
                cam_lat += (courier_lat - cam_lat) * pos_a
                cam_lon += (courier_lon - cam_lon) * pos_a
                cam_zoom += (target_zoom - cam_zoom) * zoom_a

            frame = Image.new("RGB", (W, H), (7, 12, 23))
            fd = ImageDraw.Draw(frame, "RGBA")

            # Header bar
            fd.rectangle([0, 0, W, 48], fill=(11, 18, 34, 255))
            fd.line([(0, 48), (W, 48)], fill=(148, 163, 184, 45), width=1)
            fd.rounded_rectangle([14, 9, 44, 39], radius=7, fill=(239, 68, 68, 255))
            fd.text((29, 24), "Y", fill=(255, 255, 255, 255), font=f_title, anchor="mm")
            fd.text((54, 11), "Yalidine Tour • Algeria 14x14 Tour", fill=(241, 245, 249, 255), font=f_title)
            fd.text((54, 30), f"Run: {sim['meta']['run_name']} | 201 Agencies | Real OSRM Roads | {map_style.upper()} • {camera_mode.upper()}", fill=(148, 163, 184, 255), font=f_sub)

            pct_tour = min(100.0, (progress / float(n + 1)) * 100.0)
            fd.text((W - 210, 14), f"Stop {pickup_stops}/{n} ({pct_tour:.0f}%)", fill=(241, 245, 249, 255), font=f_mono)
            fd.rounded_rectangle([W - 210, 32, W - 16, 40], radius=4, fill=(30, 41, 59, 255))
            bar_w = int(round(194 * (pct_tour / 100.0)))
            if bar_w > 0:
                fd.rounded_rectangle([W - 210, 32, W - 210 + bar_w, 40], radius=4, fill=(239, 68, 68, 255))

            # Left: Map Pane
            proj = make_projector(cam_lat, cam_lon, cam_zoom)
            if fixed_traveled_pane is not None:
                done_legs = n if completed_stops >= n + 1 else min(n, leg_idx)
                if done_legs > fixed_drawn_legs:
                    fd_tr = ImageDraw.Draw(fixed_traveled_pane, "RGBA")
                    for li in range(fixed_drawn_legs, done_legs):
                        pts = [project_base(p[0], p[1]) for p in leg_paths[li]]
                        if len(pts) >= 2:
                            fd_tr.line(pts, fill=(239, 68, 68, 235), width=3)
                    fixed_drawn_legs = done_legs
                map_pane = fixed_traveled_pane.copy()
                draw_overlay_and_markers(map_pane, project_base, completed_stops, leg_idx, active_slice, courier_lat, courier_lon)
            else:
                map_pane = render_map_pane(proj, completed_stops, leg_idx, active_slice, courier_lat, courier_lon, cam_lat, cam_lon, cam_zoom)
            frame.paste(map_pane, (MAP_RECT[0], MAP_RECT[1]))
            fd.rectangle(MAP_RECT, outline=(148, 163, 184, 55), width=1)

            # Map HUD overlay
            fd.rounded_rectangle([22, MAP_RECT[3] - 62, 430, MAP_RECT[3] - 10], radius=8, fill=(11, 18, 34, 225), outline=(148, 163, 184, 65))
            if leg_idx < n:
                lg = legs[leg_idx]
                f_ag, t_ag = agencies[lg["from_id"]], agencies[lg["to_id"]]
                hud_top = f"LEG {leg_idx + 1}/{n} • {lg['dist_km']:.1f} km ({lg['speed_kmh']} km/h)"
                hud_mid = f"{f_ag['wilaya_name']} -> {t_ag['wilaya_name']}"
                hud_bot = f"{t_ag['name'][:48]}"
            else:
                hud_top = "TOUR COMPLETE"
                hud_mid = f"Returned to {agencies[perm[0]]['wilaya_name']}"
                hud_bot = f"Total: {totals['total_dist_km']:,.1f} km • 196/196 pieces"
            fd.text((32, MAP_RECT[3] - 55), hud_top, fill=(251, 191, 36, 255), font=f_mono_sm)
            fd.text((32, MAP_RECT[3] - 40), hud_mid, fill=(241, 245, 249, 255), font=f_hdr)
            fd.text((32, MAP_RECT[3] - 24), hud_bot, fill=(148, 163, 184, 255), font=f_sub)

            # Right Panel Background
            fd.rounded_rectangle([644, 56, 1268, 708], radius=9, fill=(14, 22, 40, 255), outline=(148, 163, 184, 45))
            snap = snapshots[pickup_stops]
            fd.text((654, 64), f"14x14 PUZZLE ASSEMBLY  •  {snap['collected_count']}/196 pcs", fill=(241, 245, 249, 255), font=f_hdr)

            # Puzzle Board Base
            fd.rounded_rectangle([BOARD_X - 3, BOARD_Y - 3, BOARD_X + BOARD_DIM + 3, BOARD_Y + BOARD_DIM + 3], radius=6, fill=(8, 13, 25, 255), outline=(56, 189, 248, 75))
            ghost = master_art.copy()
            ghost.putalpha(22)
            frame.paste(ghost, (BOARD_X, BOARD_Y), ghost)
            cell = BOARD_DIM / GRID_SIZE
            for g in range(1, GRID_SIZE):
                gx = int(round(BOARD_X + g * cell))
                gy = int(round(BOARD_Y + g * cell))
                fd.line([(gx, BOARD_Y), (gx, BOARD_Y + BOARD_DIM)], fill=(148, 163, 184, 26))
                fd.line([(BOARD_X, gy), (BOARD_X + BOARD_DIM, gy)], fill=(148, 163, 184, 26))

            # Stamp chained pieces (size >= 2)
            for ch in snap["chains"]:
                ch_col = ch["color"]
                mset = set(ch["members"])
                for idx in ch["members"]:
                    ox, oy = piece_offsets[idx]
                    spr = piece_sprites[idx]
                    frame.paste(spr, (BOARD_X + ox, BOARD_Y + oy), spr)
                    if idx in flash_timers:
                        r, c = idx // GRID_SIZE, idx % GRID_SIZE
                        px, py = BOARD_X + c * cell, BOARD_Y + r * cell
                        fd.rectangle([px, py, px + cell, py + cell], fill=(251, 191, 36, 95))
                    # Chain border highlights on exposed edges
                    if not (snap["collected_count"] == PUZZLE_PIECES_COUNT and len(snap["chains"]) == 1):
                        r, c = idx // GRID_SIZE, idx % GRID_SIZE
                        px, py = BOARD_X + c * cell, BOARD_Y + r * cell
                        if r == 0 or ((r - 1) * GRID_SIZE + c) not in mset:
                            fd.line([(px, py), (px + cell, py)], fill=ch_col + (220,), width=2)
                        if r == GRID_SIZE - 1 or ((r + 1) * GRID_SIZE + c) not in mset:
                            fd.line([(px, py + cell), (px + cell, py + cell)], fill=ch_col + (220,), width=2)
                        if c == 0 or (r * GRID_SIZE + c - 1) not in mset:
                            fd.line([(px, py), (px, py + cell)], fill=ch_col + (220,), width=2)
                        if c == GRID_SIZE - 1 or (r * GRID_SIZE + c + 1) not in mset:
                            fd.line([(px + cell, py), (px + cell, py + cell)], fill=ch_col + (220,), width=2)

            # Loose Unchained Pieces Tray (right of puzzle board)
            fd.rounded_rectangle([1014, 86, 1258, 326], radius=7, fill=(7, 12, 23, 220), outline=(148, 163, 184, 40))
            fd.text((1022, 93), f"LOOSE PIECES ({len(snap['loose'])} waiting)", fill=(251, 191, 36, 255), font=f_kpi_lbl)
            shown_loose = snap["loose"][-20:]
            for li, lp in enumerate(shown_loose):
                lx = 1022 + (li % 5) * 44
                ly = 112 + (li // 5) * 46
                ms = mini_sprites[lp["piece_index"]]
                frame.paste(ms, (lx + 4, ly), ms)
                fd.text((lx + 19, ly + 33), f"{lp['row'] + 1},{lp['col'] + 1}", fill=(148, 163, 184, 255), font=f_mono_sm, anchor="mm")

            # Special Drops (5)
            fd.rounded_rectangle([1014, 336, 1258, 438], radius=7, fill=(7, 12, 23, 220), outline=(148, 163, 184, 40))
            fd.text((1022, 343), f"SPECIAL DROPS ({len(snap['special_found'])}/5)", fill=(253, 224, 71, 255), font=f_kpi_lbl)
            found_keys = {sp["key"] for sp in snap["special_found"]}
            for si, sp in enumerate(SPECIAL_ITEMS):
                sx = 1022 + (si % 3) * 78
                sy = 362 + (si // 3) * 35
                hit = sp["key"] in found_keys
                col = sp["color"] + (255,) if hit else (100, 116, 139, 90)
                fill = sp["color"] + (38,) if hit else (15, 23, 42, 180)
                fd.rounded_rectangle([sx, sy, sx + 72, sy + 29], radius=5, fill=fill, outline=col)
                fd.text((sx + 36, sy + 9), sp["tag"], fill=col, font=f_mono_sm, anchor="mm")
                fd.text((sx + 36, sy + 21), sp["title"][:10], fill=(241, 245, 249, 255) if hit else (100, 116, 139, 255), font=f_mono_sm, anchor="mm")

            # Latest Event Banner
            ev = snap["last_event"]
            fd.rounded_rectangle([652, 448, 1258, 504], radius=7, fill=(19, 31, 55, 255), outline=(56, 189, 248, 90))
            if ev is None:
                ev_title = "Ready at Starting Depot"
                ev_sub = "Press Play to collect the 196 puzzle pieces + 5 special agency drops"
            else:
                ag = agencies[ev["agency_id"]]
                ev_title = f"Stop #{ev['step'] + 1} • {ag['name'][:45]} ({ag['wilaya_name']})"
                if ev["type"] == "special":
                    ev_sub = f"SPECIAL DROP: {ev['drop']['title']}!"
                elif ev["type"] == "loose":
                    ev_sub = f"Piece ({ev['drop']['row'] + 1}, {ev['drop']['col'] + 1}) -> Waiting in Loose Tray"
                elif ev["type"] == "merge":
                    ev_sub = f"Piece ({ev['drop']['row'] + 1}, {ev['drop']['col'] + 1}) -> CHAIN MERGE! ({ev['chain_size']} pcs linked)"
                elif ev["type"] == "new_chain":
                    ev_sub = f"Piece ({ev['drop']['row'] + 1}, {ev['drop']['col'] + 1}) -> New Chain Formed ({ev['chain_size']} pcs)"
                else:
                    ev_sub = f"Piece ({ev['drop']['row'] + 1}, {ev['drop']['col'] + 1}) -> Snapped to chain ({ev['chain_size']} pcs)"
            fd.text((662, 456), ev_title, fill=(148, 163, 184, 255), font=f_sub)
            fd.text((662, 476), ev_sub, fill=(251, 191, 36, 255) if ev and ev["type"] in ("merge", "special") else (241, 245, 249, 255), font=f_hdr)

            # Live KPI Cards (4 boxes)
            dist_now = 0.0
            osrm_now = 0.0
            eta_now = 0.0
            if completed_stops >= 2:
                done_l = min(n, completed_stops - 1)
                dist_now = legs[done_l - 1]["cum_dist_km"]
                osrm_now = legs[done_l - 1]["cum_osrm_dur_s"]
                eta_now = legs[done_l - 1]["cum_eta_dur_s"]
            if 1 <= completed_stops <= n and leg_idx < n:
                dist_now += legs[leg_idx]["dist_km"] * leg_frac
                osrm_now += legs[leg_idx]["osrm_dur_s"] * leg_frac
                eta_now += legs[leg_idx]["eta_dur_s"] * leg_frac

            wilayas_cov = len({agencies[perm[k]]["wilaya_code"] for k in range(pickup_stops)})
            kpis = [
                ("DISTANCE TRAVELED", f"{dist_now:,.1f} km", f"of {totals['total_dist_km']:,.1f} km"),
                ("OSRM / ETA TIME", _fmt_hours(osrm_now), f"ETA: {_fmt_hours(eta_now)}"),
                ("PUZZLE CHAINS", f"{len(snap['chains'])} active", f"Largest: {snap['largest_chain']} pcs"),
                ("AGENCIES & WILAYAS", f"{pickup_stops} / {n}", f"{wilayas_cov} / {totals['n_wilayas']} wilayas"),
            ]
            for ki, (klbl, kval, ksub) in enumerate(kpis):
                kx = 652 + (ki % 2) * 306
                ky = 514 + (ki // 2) * 92
                fd.rounded_rectangle([kx, ky, kx + 298, ky + 84], radius=7, fill=(19, 31, 55, 255), outline=(148, 163, 184, 40))
                fd.text((kx + 12, ky + 12), klbl, fill=(148, 163, 184, 255), font=f_kpi_lbl)
                fd.text((kx + 12, ky + 34), kval, fill=(241, 245, 249, 255), font=f_kpi_val)
                fd.text((kx + 12, ky + 62), ksub, fill=(56, 189, 248, 255), font=f_mono_sm)

            proc.stdin.write(frame.tobytes())
            if progress_cb and f_idx % 30 == 0:
                progress_cb(f_idx + 1, total_frames)

        proc.stdin.close()
        stderr = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"ffmpeg failed (exit {ret}): {stderr[-500:]}")
    finally:
        if proc.stdin and not proc.stdin.closed:
            proc.stdin.close()

    return out_file


def _prepare_run_context(
    run_filename: str,
    puzzle_seed: int,
    with_puzzle: bool,
    fetch_missing_roads: bool,
) -> dict[str, Any]:
    """Load run simulation, leg polylines, and optional puzzle plan/snapshots."""
    sim = load_run_simulation(run_filename)
    perm: list[int] = sim["perm"]
    agencies: list[dict[str, Any]] = sim["agencies"]
    legs: list[dict[str, Any]] = sim["legs"]
    totals: dict[str, Any] = sim["totals"]
    n = len(perm)

    if fetch_missing_roads and totals.get("roads_cached_legs", 0) < n:
        cache = fetch_tour_roads(perm, agencies)
        for leg in legs:
            p = cache.get(f"{leg['from_id']}->{leg['to_id']}")
            if p:
                leg["path"] = p

    leg_paths: list[list[list[float]]] = []
    for leg in legs:
        if isinstance(leg.get("path"), list) and len(leg["path"]) >= 2:
            leg_paths.append(leg["path"])
        else:
            u, v = leg["from_id"], leg["to_id"]
            leg_paths.append(
                [[agencies[u]["lat"], agencies[u]["lon"]], [agencies[v]["lat"], agencies[v]["lon"]]]
            )

    plan = build_puzzle_plan(n, seed=puzzle_seed) if with_puzzle else None
    snapshots = evaluate_puzzle_steps(perm, plan) if plan is not None else None
    return {
        "sim": sim,
        "perm": perm,
        "agencies": agencies,
        "legs": legs,
        "totals": totals,
        "n": n,
        "leg_paths": leg_paths,
        "plan": plan,
        "snapshots": snapshots,
        "cam_lat": agencies[perm[0]]["lat"],
        "cam_lon": agencies[perm[0]]["lon"],
        "cam_zoom": 7.8,
        "last_stop_seen": 0,
        "flash_timers": {},
        "fixed_drawn_legs": 0,
    }


def _make_pane_projector(
    agencies: list[dict[str, Any]],
    map_w: int,
    map_h: int,
    map_style: str,
    camera_mode: str,
) -> tuple[
    float,
    float,
    float,
    Callable[[float, float], tuple[float, float]],
    Callable[[float, float, float], Callable[[float, float], tuple[float, float]]],
]:
    """Create base and camera-aware coordinate projectors for a map pane."""
    use_tiles = map_style in ("osm", "esri-dark", "esri-sat")
    min_lat_b = min(ag["lat"] for ag in agencies)
    max_lat_b = max(ag["lat"] for ag in agencies)
    min_lon_b = min(ag["lon"] for ag in agencies)
    max_lon_b = max(ag["lon"] for ag in agencies)
    fixed_center_lat = (min_lat_b + max_lat_b) / 2.0
    fixed_center_lon = (min_lon_b + max_lon_b) / 2.0
    wx0, wy0 = _mercator_world_xy(max_lat_b, min_lon_b, 0.0)
    wx1, wy1 = _mercator_world_xy(min_lat_b, max_lon_b, 0.0)
    pad_frac = 0.86
    zoom_x = math.log2((map_w * pad_frac) / max(1e-6, wx1 - wx0))
    zoom_y = math.log2((map_h * pad_frac) / max(1e-6, wy1 - wy0))
    fixed_merc_zoom = min(zoom_x, zoom_y)

    def project_base(lat: float, lon: float) -> tuple[float, float]:
        if use_tiles:
            cwx, cwy = _mercator_world_xy(fixed_center_lat, fixed_center_lon, fixed_merc_zoom)
            px, py = _mercator_world_xy(lat, lon, fixed_merc_zoom)
            return map_w / 2.0 + (px - cwx), map_h / 2.0 + (py - cwy)
        min_lat, max_lat = 18.2, 37.8
        min_lon, max_lon = -9.4, 12.6
        cos_mid = math.cos(math.radians(29.0))
        world_w = (max_lon - min_lon) * cos_mid
        world_h = max_lat - min_lat
        pad = 16.0
        scale = min((map_w - pad * 2) / world_w, (map_h - pad * 2) / world_h)
        ox = (map_w - world_w * scale) / 2.0
        oy = (map_h - world_h * scale) / 2.0
        return ox + (lon - min_lon) * cos_mid * scale, oy + (max_lat - lat) * scale

    def make_projector(cam_lat: float, cam_lon: float, cam_zoom: float) -> Callable[[float, float], tuple[float, float]]:
        if camera_mode != "auto-zoom":
            return project_base
        if use_tiles:
            cwx, cwy = _mercator_world_xy(cam_lat, cam_lon, cam_zoom)

            def proj_merc(lat: float, lon: float) -> tuple[float, float]:
                px, py = _mercator_world_xy(lat, lon, cam_zoom)
                return map_w / 2.0 + (px - cwx), map_h / 2.0 + (py - cwy)

            return proj_merc
        vec_zoom = max(1.0, min(6.0, 1.28 ** (cam_zoom - 5.1)))
        cx, cy = project_base(cam_lat, cam_lon)
        px_off = map_w / 2.0 - cx * vec_zoom
        py_off = map_h / 2.0 - cy * vec_zoom

        def proj(lat: float, lon: float) -> tuple[float, float]:
            bx, by = project_base(lat, lon)
            return bx * vec_zoom + px_off, by * vec_zoom + py_off

        return proj

    return fixed_center_lat, fixed_center_lon, fixed_merc_zoom, project_base, make_projector


def _render_compare_map_base(
    leg_paths: list[list[list[float]]],
    map_w: int,
    map_h: int,
    map_style: str,
    proj: Callable[[float, float], tuple[float, float]],
    center_lat: float,
    center_lon: float,
    zoom: float,
    f_city: ImageFont.FreeTypeFont | ImageFont.ImageFont,
) -> Image.Image:
    """Render static map background + light planned tour edges for one comparison pane."""
    use_tiles = map_style in ("osm", "esri-dark", "esri-sat")
    if use_tiles:
        pane = _render_slippy_map_background(map_style, center_lat, center_lon, zoom, map_w, map_h)
        d = ImageDraw.Draw(pane, "RGBA")
        planned_col = (15, 23, 42, 95) if map_style == "osm" else (100, 116, 139, 95)
        for lp in leg_paths:
            pts = [proj(p[0], p[1]) for p in lp]
            if len(pts) >= 2:
                d.line(pts, fill=planned_col, width=1)
        return pane

    pane = Image.new("RGB", (map_w, map_h), (7, 13, 25))
    d = ImageDraw.Draw(pane, "RGBA")
    for lat in range(20, 37, 4):
        d.line([proj(lat, -9.5), proj(lat, 12.8)], fill=(148, 163, 184, 22), width=1)
    for lon in range(-8, 13, 4):
        d.line([proj(18.0, lon), proj(37.8, lon)], fill=(148, 163, 184, 22), width=1)
    d.polygon([proj(lat, lon) for lat, lon in ALGERIA_BORDER], fill=(21, 32, 51, 240), outline=(56, 189, 248, 115))
    for cname, clat, clon in KEY_CITIES:
        cx, cy = proj(clat, clon)
        d.text((cx + 4, cy - 4), cname, fill=(148, 163, 184, 135), font=f_city)
    for lp in leg_paths:
        pts = [proj(p[0], p[1]) for p in lp]
        if len(pts) >= 2:
            d.line(pts, fill=(100, 116, 139, 85), width=1)
    return pane


def render_comparison_video(
    out_path: str | Path,
    run_a: str,
    run_b: str,
    label_a: str | None = None,
    label_b: str | None = None,
    with_puzzle: bool = False,
    duration_s: float = 24.0,
    fps: int = 30,
    puzzle_seed: int = 42,
    theme: str = "algeria",
    camera_mode: str = "fixed",
    map_style: str = "vector",
    fetch_missing_roads: bool = False,
    progress_cb: Callable[[int, int], None] | None = None,
) -> Path:
    """Render a 1280x720 side-by-side comparison MP4 between two runs (with or without puzzle)."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found in PATH.")

    ctx_a = _prepare_run_context(run_a, puzzle_seed, with_puzzle, fetch_missing_roads)
    ctx_b = _prepare_run_context(run_b, puzzle_seed, with_puzzle, fetch_missing_roads)
    ctx_a["label"] = label_a or Path(run_a).stem
    ctx_b["label"] = label_b or Path(run_b).stem
    ctx_a["accent"] = (239, 68, 68)   # Red
    ctx_b["accent"] = (34, 197, 94)   # Emerald

    W, H = 1280, 720
    PANE_RECTS = [(12, 56, 634, 708), (646, 56, 1268, 708)]
    PANE_W = 622
    MAP_H = 344 if with_puzzle else 550
    BOARD_DIM = 238  # 17px * 14 = 238

    f_title = _load_font(16, bold=True)
    f_sub = _load_font(11)
    f_hdr = _load_font(12, bold=True)
    f_kpi_lbl = _load_font(10, bold=True)
    f_kpi_val = _load_font(15, bold=True, mono=True)
    f_mono = _load_font(11, mono=True)
    f_mono_sm = _load_font(10, mono=True)
    f_city = _load_font(9)

    puzzle_assets: tuple[Image.Image, list[Image.Image], list[tuple[int, int]], list[Image.Image]] | None = None
    if with_puzzle and ctx_a["plan"] is not None:
        master_art = _paint_master_artwork(theme, BOARD_DIM)
        sprites, offsets, minis = _build_piece_sprites(master_art, ctx_a["plan"], BOARD_DIM)
        puzzle_assets = (master_art, sprites, offsets, minis)

    for ctx in (ctx_a, ctx_b):
        fc_lat, fc_lon, f_zoom, p_base, mk_proj = _make_pane_projector(
            ctx["agencies"], PANE_W, MAP_H, map_style, camera_mode
        )
        ctx["fixed_lat"] = fc_lat
        ctx["fixed_lon"] = fc_lon
        ctx["fixed_zoom"] = f_zoom
        ctx["project_base"] = p_base
        ctx["make_projector"] = mk_proj
        ctx["fixed_pane"] = (
            _render_compare_map_base(
                ctx["leg_paths"], PANE_W, MAP_H, map_style, p_base, fc_lat, fc_lon, f_zoom, f_city
            )
            if camera_mode != "auto-zoom"
            else None
        )

    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)

    total_frames = max(60, int(round(duration_s * fps)))
    hold_end_frames = int(round(1.8 * fps))
    travel_frames = max(30, total_frames - hold_end_frames)

    cmd = [
        ffmpeg_bin,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(fps),
        "-i", "-",
        "-an",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_file),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    dt = 1.0 / fps
    tot_a = ctx_a["totals"]["total_dist_km"]
    tot_b = ctx_b["totals"]["total_dist_km"]
    diff_final = tot_b - tot_a
    pct_final = (diff_final / tot_a * 100.0) if tot_a > 0 else 0.0

    try:
        for f_idx in range(total_frames):
            u = 1.0 if f_idx >= travel_frames else (f_idx / max(1, travel_frames - 1))

            frame = Image.new("RGB", (W, H), (7, 12, 23))
            fd = ImageDraw.Draw(frame, "RGBA")

            # Global Header Bar
            fd.rectangle([0, 0, W, 48], fill=(11, 18, 34, 255))
            fd.line([(0, 48), (W, 48)], fill=(148, 163, 184, 45), width=1)
            fd.rounded_rectangle([14, 9, 44, 39], radius=7, fill=(56, 189, 248, 255))
            fd.text((29, 24), "VS", fill=(15, 23, 42, 255), font=f_hdr, anchor="mm")
            mode_tag = "MAP + PUZZLE COMPARISON" if with_puzzle else "SIDE-BY-SIDE ROUTE COMPARISON"
            fd.text((54, 11), f"{ctx_a['label']}  vs  {ctx_b['label']}", fill=(241, 245, 249, 255), font=f_title)
            fd.text(
                (54, 30),
                f"{mode_tag} • 201 Agencies • {map_style.upper()} • {camera_mode.upper()}",
                fill=(148, 163, 184, 255),
                font=f_sub,
            )

            badge_col = (34, 197, 94, 255) if diff_final < 0 else (251, 191, 36, 255)
            fd.rounded_rectangle([W - 350, 9, W - 14, 39], radius=7, fill=(19, 31, 55, 255), outline=badge_col)
            fd.text(
                (W - 182, 24),
                f"Final Delta: {diff_final:+,.1f} km ({pct_final:+.1f}%)  •  {u * 100:.0f}%",
                fill=badge_col,
                font=f_mono,
                anchor="mm",
            )

            for ctx, rect in ((ctx_a, PANE_RECTS[0]), (ctx_b, PANE_RECTS[1])):
                px0, py0, px1, py1 = rect
                n = ctx["n"]
                agencies = ctx["agencies"]
                perm = ctx["perm"]
                legs = ctx["legs"]
                leg_paths = ctx["leg_paths"]
                accent = ctx["accent"]

                progress = float(n + 1) if f_idx >= travel_frames else (1.0 + u * float(n))
                completed_stops = min(n + 1, int(math.floor(progress + 1e-6)))
                pickup_stops = min(n, completed_stops)
                if completed_stops >= n + 1:
                    leg_idx = n
                    leg_frac = 0.0
                else:
                    leg_idx = min(n - 1, max(0, completed_stops - 1))
                    leg_frac = progress - completed_stops

                if with_puzzle and ctx["snapshots"] is not None:
                    if pickup_stops > ctx["last_stop_seen"]:
                        for s in range(ctx["last_stop_seen"] + 1, pickup_stops + 1):
                            for pid in ctx["snapshots"][s]["flash"]:
                                ctx["flash_timers"][pid] = 0.55
                        ctx["last_stop_seen"] = pickup_stops
                    for pid in list(ctx["flash_timers"].keys()):
                        ctx["flash_timers"][pid] -= dt
                        if ctx["flash_timers"][pid] <= 0:
                            del ctx["flash_timers"][pid]

                if leg_idx < n:
                    active_slice = _interpolate_along_path(leg_paths[leg_idx], leg_frac)
                    courier_lat, courier_lon = active_slice[0], active_slice[1]
                else:
                    active_slice = None
                    courier_lat = agencies[perm[0]]["lat"]
                    courier_lon = agencies[perm[0]]["lon"]

                if camera_mode == "auto-zoom":
                    if leg_idx >= n:
                        target_zoom = 7.8
                    else:
                        dist_km = max(0.5, legs[leg_idx]["dist_km"])
                        ep = 8.6 if dist_km < 25 else (7.8 if dist_km < 100 else 7.0)
                        cr = 8.0 if dist_km < 20 else (7.2 if dist_km < 80 else (6.3 if dist_km < 250 else 5.2))
                        target_zoom = ep - (ep - cr) * math.sin(math.pi * max(0.0, min(1.0, leg_frac)))
                    ctx["cam_lat"] += (courier_lat - ctx["cam_lat"]) * (1.0 - math.exp(-6.0 * dt))
                    ctx["cam_lon"] += (courier_lon - ctx["cam_lon"]) * (1.0 - math.exp(-6.0 * dt))
                    ctx["cam_zoom"] += (target_zoom - ctx["cam_zoom"]) * (1.0 - math.exp(-2.8 * dt))

                dist_now = 0.0
                eta_now = 0.0
                if completed_stops >= 2:
                    done_l = min(n, completed_stops - 1)
                    dist_now = legs[done_l - 1]["cum_dist_km"]
                    eta_now = legs[done_l - 1]["cum_eta_dur_s"]
                if 1 <= completed_stops <= n and leg_idx < n:
                    dist_now += legs[leg_idx]["dist_km"] * leg_frac
                    eta_now += legs[leg_idx]["eta_dur_s"] * leg_frac

                # Outer Pane Card & Top Banner
                fd.rounded_rectangle(rect, radius=9, fill=(14, 22, 40, 255), outline=(148, 163, 184, 50))
                fd.rectangle([px0, py0, px1, py0 + 40], fill=(17, 27, 48, 255))
                fd.ellipse([px0 + 12, py0 + 14, px0 + 24, py0 + 26], fill=accent + (255,))
                fd.text((px0 + 32, py0 + 7), ctx["label"], fill=(241, 245, 249, 255), font=f_hdr)
                fd.text(
                    (px0 + 32, py0 + 23),
                    f"Total: {ctx['totals']['total_dist_km']:,.1f} km  •  ETA {_fmt_hours(ctx['totals']['total_eta_dur_s'])}",
                    fill=(148, 163, 184, 255),
                    font=f_mono_sm,
                )
                fd.text(
                    (px1 - 12, py0 + 12),
                    f"{dist_now:,.1f} km",
                    fill=accent + (255,),
                    font=f_kpi_val,
                    anchor="ra",
                )
                fd.text(
                    (px1 - 12, py0 + 28),
                    f"Stop {pickup_stops}/{n} • {_fmt_hours(eta_now)}",
                    fill=(148, 163, 184, 255),
                    font=f_mono_sm,
                    anchor="ra",
                )

                # Map Pane
                map_y0 = py0 + 42
                proj = ctx["make_projector"](ctx["cam_lat"], ctx["cam_lon"], ctx["cam_zoom"])
                done_legs = n if completed_stops >= n + 1 else min(n, leg_idx)
                if ctx["fixed_pane"] is not None:
                    if done_legs > ctx["fixed_drawn_legs"]:
                        fd_tr = ImageDraw.Draw(ctx["fixed_pane"], "RGBA")
                        for li in range(ctx["fixed_drawn_legs"], done_legs):
                            pts = [ctx["project_base"](p[0], p[1]) for p in leg_paths[li]]
                            if len(pts) >= 2:
                                fd_tr.line(pts, fill=accent + (230,), width=3)
                        ctx["fixed_drawn_legs"] = done_legs
                    map_pane = ctx["fixed_pane"].copy()
                else:
                    map_pane = _render_compare_map_base(
                        leg_paths,
                        PANE_W,
                        MAP_H,
                        map_style,
                        proj,
                        ctx["cam_lat"],
                        ctx["cam_lon"],
                        ctx["cam_zoom"],
                        f_city,
                    )
                    dm = ImageDraw.Draw(map_pane, "RGBA")
                    for li in range(done_legs):
                        pts = [proj(p[0], p[1]) for p in leg_paths[li]]
                        if len(pts) >= 2:
                            dm.line(pts, fill=accent + (230,), width=3)

                md = ImageDraw.Draw(map_pane, "RGBA")
                if active_slice is not None:
                    t_pts = [proj(p[0], p[1]) for p in active_slice[2]]
                    if len(t_pts) >= 2:
                        md.line(t_pts, fill=accent + (245,), width=3)
                    r_pts = [proj(p[0], p[1]) for p in active_slice[3]]
                    if len(r_pts) >= 2:
                        md.line(r_pts, fill=(251, 191, 36, 220), width=2)

                for stop_idx, aid in enumerate(perm):
                    ag = agencies[aid]
                    ax, ay = proj(ag["lat"], ag["lon"])
                    visited = stop_idx < completed_stops
                    is_start = stop_idx == 0
                    rad = 4.2 if is_start else 2.5
                    col = (
                        (251, 191, 36, 255)
                        if is_start
                        else (accent + (235,) if visited else (51, 65, 85, 220))
                    )
                    md.ellipse([ax - rad, ay - rad, ax + rad, ay + rad], fill=col)

                cx, cy = proj(courier_lat, courier_lon)
                md.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(15, 23, 42, 255), outline=(251, 191, 36, 255), width=2)
                md.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=accent + (255,))
                frame.paste(map_pane, (px0, map_y0))

                # Bottom Area: either Compact Puzzle + KPIs OR Clean Leg HUD
                bot_y0 = map_y0 + MAP_H + 4
                if with_puzzle and puzzle_assets is not None and ctx["snapshots"] is not None:
                    master_art, sprites, offsets, minis = puzzle_assets
                    snap = ctx["snapshots"][pickup_stops]
                    bx, by = px0 + 10, bot_y0 + 4
                    fd.rounded_rectangle(
                        [bx - 2, by - 2, bx + BOARD_DIM + 2, by + BOARD_DIM + 2],
                        radius=5,
                        fill=(8, 13, 25, 255),
                        outline=(56, 189, 248, 70),
                    )
                    ghost = master_art.copy()
                    ghost.putalpha(20)
                    frame.paste(ghost, (bx, by), ghost)
                    cell = BOARD_DIM / GRID_SIZE
                    for ch in snap["chains"]:
                        ch_col = ch["color"]
                        mset = set(ch["members"])
                        for idx in ch["members"]:
                            ox, oy = offsets[idx]
                            spr = sprites[idx]
                            frame.paste(spr, (bx + ox, by + oy), spr)
                            if idx in ctx["flash_timers"]:
                                r, c = idx // GRID_SIZE, idx % GRID_SIZE
                                fd.rectangle(
                                    [bx + c * cell, by + r * cell, bx + (c + 1) * cell, by + (r + 1) * cell],
                                    fill=(251, 191, 36, 95),
                                )
                            if not (snap["collected_count"] == PUZZLE_PIECES_COUNT and len(snap["chains"]) == 1):
                                r, c = idx // GRID_SIZE, idx % GRID_SIZE
                                px_c, py_c = bx + c * cell, by + r * cell
                                if r == 0 or ((r - 1) * GRID_SIZE + c) not in mset:
                                    fd.line([(px_c, py_c), (px_c + cell, py_c)], fill=ch_col + (210,), width=1)
                                if r == GRID_SIZE - 1 or ((r + 1) * GRID_SIZE + c) not in mset:
                                    fd.line([(px_c, py_c + cell), (px_c + cell, py_c + cell)], fill=ch_col + (210,), width=1)
                                if c == 0 or (r * GRID_SIZE + c - 1) not in mset:
                                    fd.line([(px_c, py_c), (px_c, py_c + cell)], fill=ch_col + (210,), width=1)
                                if c == GRID_SIZE - 1 or (r * GRID_SIZE + c + 1) not in mset:
                                    fd.line([(px_c + cell, py_c), (px_c + cell, py_c + cell)], fill=ch_col + (210,), width=1)

                    info_x = bx + BOARD_DIM + 14
                    info_w = px1 - info_x - 10
                    fd.rounded_rectangle([info_x, by, info_x + info_w, by + 114], radius=6, fill=(7, 12, 23, 220), outline=(148, 163, 184, 40))
                    fd.text((info_x + 10, by + 8), f"PUZZLE: {snap['collected_count']}/196 pcs", fill=(241, 245, 249, 255), font=f_hdr)
                    fd.text(
                        (info_x + 10, by + 26),
                        f"Chains: {len(snap['chains'])} active (max {snap['largest_chain']})",
                        fill=(56, 189, 248, 255),
                        font=f_mono_sm,
                    )
                    fd.text(
                        (info_x + 10, by + 42),
                        f"Loose tray: {len(snap['loose'])} waiting",
                        fill=(251, 191, 36, 255),
                        font=f_mono_sm,
                    )
                    for li, lp in enumerate(snap["loose"][-8:]):
                        mx = info_x + 10 + li * 40
                        my = by + 64
                        if mx + 30 <= info_x + info_w - 6:
                            frame.paste(minis[lp["piece_index"]], (mx, my), minis[lp["piece_index"]])

                    fd.rounded_rectangle([info_x, by + 122, info_x + info_w, by + BOARD_DIM], radius=6, fill=(19, 31, 55, 255), outline=(148, 163, 184, 40))
                    if leg_idx < n:
                        lg = legs[leg_idx]
                        f_ag, t_ag = agencies[lg["from_id"]], agencies[lg["to_id"]]
                        fd.text((info_x + 10, by + 132), f"LEG {leg_idx + 1}/{n} • {lg['dist_km']:.1f} km", fill=(251, 191, 36, 255), font=f_mono_sm)
                        fd.text((info_x + 10, by + 150), f"{f_ag['wilaya_name']} -> {t_ag['wilaya_name']}", fill=(241, 245, 249, 255), font=f_hdr)
                        fd.text((info_x + 10, by + 170), f"{t_ag['name'][:36]}", fill=(148, 163, 184, 255), font=f_sub)
                    else:
                        fd.text((info_x + 10, by + 136), "TOUR COMPLETE", fill=accent + (255,), font=f_hdr)
                        fd.text((info_x + 10, by + 158), f"196/196 pieces • {len(snap['special_found'])}/5 drops", fill=(241, 245, 249, 255), font=f_sub)
                        fd.text((info_x + 10, by + 178), f"Final: {ctx['totals']['total_dist_km']:,.1f} km", fill=(56, 189, 248, 255), font=f_mono)
                else:
                    fd.rounded_rectangle([px0 + 10, bot_y0, px1 - 10, py1 - 8], radius=7, fill=(19, 31, 55, 255), outline=(148, 163, 184, 45))
                    if leg_idx < n:
                        lg = legs[leg_idx]
                        f_ag, t_ag = agencies[lg["from_id"]], agencies[lg["to_id"]]
                        fd.text((px0 + 22, bot_y0 + 8), f"LEG {leg_idx + 1}/{n} • {lg['dist_km']:.1f} km ({lg['speed_kmh']} km/h)", fill=(251, 191, 36, 255), font=f_mono_sm)
                        fd.text((px0 + 22, bot_y0 + 24), f"{f_ag['wilaya_name']} -> {t_ag['wilaya_name']}  •  {t_ag['name'][:40]}", fill=(241, 245, 249, 255), font=f_hdr)
                    else:
                        fd.text((px0 + 22, bot_y0 + 8), "TOUR COMPLETE", fill=accent + (255,), font=f_mono_sm)
                        fd.text(
                            (px0 + 22, bot_y0 + 24),
                            f"Final: {ctx['totals']['total_dist_km']:,.1f} km  •  ETA {_fmt_hours(ctx['totals']['total_eta_dur_s'])}",
                            fill=(241, 245, 249, 255),
                            font=f_hdr,
                        )

            proc.stdin.write(frame.tobytes())
            if progress_cb and f_idx % 30 == 0:
                progress_cb(f_idx + 1, total_frames)

        proc.stdin.close()
        stderr = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"ffmpeg failed (exit {ret}): {stderr[-500:]}")
    finally:
        if proc.stdin and not proc.stdin.closed:
            proc.stdin.close()

    return out_file
