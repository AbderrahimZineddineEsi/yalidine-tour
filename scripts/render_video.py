"""CLI script to render a side-by-side 720p MP4 video of any Yalidine puzzle tour."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.video_renderer import render_comparison_video, render_side_by_side_video  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Render side-by-side MP4 video for a GA TSP tour.")
    parser.add_argument("--run", default="ga_seed0.json", help="Run filename in results/runs/")
    parser.add_argument(
        "--compare",
        default=None,
        help="Optional second run filename in results/runs/ for side-by-side comparison mode",
    )
    parser.add_argument("--label-a", default=None, help="Display label for --run in comparison mode")
    parser.add_argument("--label-b", default=None, help="Display label for --compare in comparison mode")
    parser.add_argument(
        "--compare-puzzle",
        action="store_true",
        help="Include compact 14x14 puzzle boards in comparison mode (default: maps only)",
    )
    parser.add_argument(
        "--out",
        default="results/videos/ga_seed0_puzzle.mp4",
        help="Output MP4 path",
    )
    parser.add_argument("--duration", type=float, default=24.0, help="Video duration in seconds (default: 24)")
    parser.add_argument("--fps", type=int, default=30, help="Frames per second (default: 30)")
    parser.add_argument("--seed", type=int, default=42, help="Puzzle shuffle seed (default: 42)")
    parser.add_argument(
        "--theme",
        choices=("algeria", "mosaic", "blueprint"),
        default="algeria",
        help="Puzzle artwork theme",
    )
    parser.add_argument(
        "--camera",
        choices=("fixed", "auto-zoom"),
        default="fixed",
        help="Map camera mode",
    )
    parser.add_argument(
        "--map-style",
        choices=("vector", "osm", "esri-dark", "esri-sat"),
        default="vector",
        help="Map background style (default: vector)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.compare:
        out = render_comparison_video(
            out_path=ROOT / args.out,
            run_a=args.run,
            run_b=args.compare,
            label_a=args.label_a,
            label_b=args.label_b,
            with_puzzle=args.compare_puzzle,
            duration_s=args.duration,
            fps=args.fps,
            puzzle_seed=args.seed,
            theme=args.theme,
            camera_mode=args.camera,
            map_style=args.map_style,
        )
        print(f"Generated comparison MP4 video: {out}")
    else:
        out = render_side_by_side_video(
            out_path=ROOT / args.out,
            run_filename=args.run,
            duration_s=args.duration,
            fps=args.fps,
            puzzle_seed=args.seed,
            theme=args.theme,
            camera_mode=args.camera,
            map_style=args.map_style,
        )
        print(f"Generated side-by-side MP4 video: {out}")


if __name__ == "__main__":
    main()
