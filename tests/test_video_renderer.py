"""Tests for the side-by-side MP4 video renderer and puzzle progression."""

from __future__ import annotations

from pathlib import Path

from tsp.video_renderer import (
    PUZZLE_PIECES_COUNT,
    build_puzzle_plan,
    evaluate_puzzle_steps,
    render_comparison_video,
    render_side_by_side_video,
)
from tsp.web_data import load_run_simulation


def test_puzzle_steps_converge_to_single_196_chain() -> None:
    sim = load_run_simulation("ga_seed0.json")
    plan = build_puzzle_plan(len(sim["perm"]), seed=42)
    snaps = evaluate_puzzle_steps(sim["perm"], plan)

    assert len(snaps) == 202
    assert snaps[0]["collected_count"] == 0
    final = snaps[-1]
    assert final["collected_count"] == PUZZLE_PIECES_COUNT
    assert len(final["loose"]) == 0
    assert len(final["chains"]) == 1
    assert final["largest_chain"] == PUZZLE_PIECES_COUNT
    assert len(final["special_found"]) == 5


def test_render_side_by_side_video_short_smoke(tmp_path: Path) -> None:
    out_mp4 = tmp_path / "smoke.mp4"
    result = render_side_by_side_video(
        out_path=out_mp4,
        run_filename="ga_seed0.json",
        duration_s=2.5,
        fps=12,
        puzzle_seed=42,
        theme="algeria",
        camera_mode="fixed",
    )
    assert result.exists()
    assert result.stat().st_size > 10_000


def test_render_comparison_video_maps_and_puzzle_smoke(tmp_path: Path) -> None:
    for with_puzzle, name in ((False, "cmp_maps.mp4"), (True, "cmp_puzzle.mp4")):
        out_mp4 = tmp_path / name
        result = render_comparison_video(
            out_path=out_mp4,
            run_a="ga_seed0.json",
            run_b="ga_seed0.json",
            label_a="Run A",
            label_b="Run B",
            with_puzzle=with_puzzle,
            duration_s=2.0,
            fps=10,
            puzzle_seed=42,
            theme="algeria",
            camera_mode="fixed",
        )
        assert result.exists()
        assert result.stat().st_size > 10_000
