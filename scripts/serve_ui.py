"""Local web server and static bundle exporter for the Yalidine Tour UI."""

from __future__ import annotations

import argparse
import json
import mimetypes
import socket
import sys
import threading
import webbrowser
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from tsp.lab import build_catalog  # noqa: E402
from tsp.road_geometry import fetch_tour_roads  # noqa: E402
from tsp.video_renderer import render_comparison_video, render_side_by_side_video  # noqa: E402
from tsp.web_data import (  # noqa: E402
    build_simulation_payload,
    list_runs,
    load_agency_metadata,
    load_run_simulation,
    validate_perm,
)

WEB_DIR = ROOT / "web"

LEARN_PORT: int | None = None  # set by serve_all.py so the dashboard can link to the learning site

_LAB_LOCK = threading.Lock()
_LAB: Any = None  # LabBackend, created lazily (it warms up the Numba JIT)


def get_lab() -> Any:
    """Return the shared live-training backend, creating it on first use."""
    global _LAB
    with _LAB_LOCK:
        if _LAB is None:
            from lab_backend import LabBackend  # noqa: PLC0415  (imports numba / ortools: keep startup light)

            _LAB = LabBackend()
        return _LAB


def set_lab(lab: Any) -> None:
    """Share an existing backend (``serve_all.py`` shares one engine with the learning site)."""
    global _LAB
    with _LAB_LOCK:
        _LAB = lab


def export_static_bundle(default_run: str = "ga_seed0.json") -> Path:
    """Write ``web/data/runs_index.json`` and ``web/data/default_run.json``."""
    data_dir = WEB_DIR / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    runs = [r for r in list_runs() if not r["filename"].startswith("live_")]  # never bake live runs into the repo bundle
    _write_if_changed(data_dir / "runs_index.json", json.dumps({"runs": runs}, separators=(",", ":")))

    sim_payload = load_run_simulation(default_run)
    default_out = data_dir / "default_run.json"
    _write_if_changed(default_out, json.dumps(sim_payload, separators=(",", ":")))
    return default_out


def _write_if_changed(path: Path, text: str) -> None:
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return
    path.write_text(text, encoding="utf-8")


class PuzzleUIHandler(SimpleHTTPRequestHandler):
    """HTTP handler serving static ``web/`` assets and dynamic JSON APIs."""

    def __init__(self, *args: Any, directory: str | None = None, **kwargs: Any) -> None:
        super().__init__(*args, directory=directory or str(WEB_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, payload: Any) -> None:
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/runs":
            self._send_json(HTTPStatus.OK, {"runs": list_runs()})
            return

        if parsed.path == "/api/config":
            self._send_json(HTTPStatus.OK, {"learn_port": LEARN_PORT})
            return

        if parsed.path == "/api/lab/catalog":
            self._send_json(HTTPStatus.OK, build_catalog())
            return

        if parsed.path == "/api/lab/spec":
            try:
                self._send_json(HTTPStatus.OK, get_lab().spec())
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
            return

        if parsed.path.startswith("/api/job/"):
            job = get_lab().state.get_job(parsed.path[len("/api/job/") :].strip("/"))
            if job is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown job"})
            else:
                self._send_json(HTTPStatus.OK, job)
            return

        if parsed.path == "/api/simulation":
            qs = parse_qs(parsed.query)
            run_name = qs.get("run", ["ga_seed0.json"])[0]
            try:
                payload = load_run_simulation(run_name)
                self._send_json(HTTPStatus.OK, payload)
            except FileNotFoundError as exc:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path in ("/api/lab/train", "/api/lab/lower_bound"):
            try:
                length = int(self.headers.get("Content-Length", "0"))
                req = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                kind = "train" if parsed.path.endswith("train") else "lower_bound"
                job_id = get_lab().submit(kind, req)
                self._send_json(HTTPStatus.ACCEPTED, {"job_id": job_id, "status": "running"})
            except RuntimeError as exc:  # another job is running
                self._send_json(HTTPStatus.CONFLICT, {"error": str(exc)})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if parsed.path.startswith("/api/job/") and parsed.path.endswith("/cancel"):
            job_id = parsed.path[len("/api/job/") : -len("/cancel")].strip("/")
            ok = get_lab().state.cancel_job(job_id)
            self._send_json(HTTPStatus.OK if ok else HTTPStatus.NOT_FOUND, {"id": job_id, "cancelled": ok})
            return

        if parsed.path == "/api/render_compare":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                req = json.loads(self.rfile.read(length).decode("utf-8"))
                run_a, run_b = str(req["run_a"]), str(req["run_b"])
                label_a = str(req.get("label_a") or run_a)[:60]
                label_b = str(req.get("label_b") or run_b)[:60]
                duration_s = max(8.0, min(60.0, float(req.get("duration_s", 20.0))))
                map_style = str(req.get("map_style", "vector"))
                safe = lambda r: "".join(c if c.isalnum() or c in "-_" else "_" for c in r.replace(".json", ""))  # noqa: E731
                out_file = ROOT / "results" / "videos" / "exports" / f"compare_{safe(run_a)}__{safe(run_b)}_{map_style}.mp4"
                render_comparison_video(
                    out_path=out_file, run_a=run_a, run_b=run_b, label_a=label_a, label_b=label_b,
                    with_puzzle=bool(req.get("with_puzzle", False)), duration_s=duration_s, fps=30,
                    puzzle_seed=int(req.get("puzzle_seed", 42)), map_style=map_style,
                )
                video_bytes = out_file.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Disposition", f'attachment; filename="{out_file.name}"')
                self.send_header("Content-Length", str(len(video_bytes)))
                self.end_headers()
                self.wfile.write(video_bytes)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if parsed.path == "/api/render_video":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                req = json.loads(self.rfile.read(length).decode("utf-8"))
                sim_payload = req.get("simData")
                run_name = str(req.get("run", "ga_seed0.json"))
                duration_s = float(req.get("duration_s", 24.0))
                duration_s = max(8.0, min(90.0, duration_s))
                puzzle_seed = int(req.get("puzzle_seed", 42))
                theme = str(req.get("theme", "algeria"))
                camera_mode = str(req.get("camera_mode", "fixed"))
                map_style = str(req.get("map_style", "vector"))

                safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in run_name.replace(".json", ""))
                out_file = ROOT / "results" / "videos" / "exports" / f"{safe_name}_{map_style}_{camera_mode}_seed{puzzle_seed}.mp4"
                render_side_by_side_video(
                    out_path=out_file,
                    run_filename=run_name,
                    sim_payload=sim_payload,
                    duration_s=duration_s,
                    fps=30,
                    puzzle_seed=puzzle_seed,
                    theme=theme,
                    camera_mode=camera_mode,
                    map_style=map_style,
                )
                video_bytes = out_file.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Disposition", f'attachment; filename="{out_file.name}"')
                self.send_header("Content-Length", str(len(video_bytes)))
                self.end_headers()
                self.wfile.write(video_bytes)
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if parsed.path == "/api/fetch_roads":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw_json = json.loads(self.rfile.read(length).decode("utf-8"))
                agencies = load_agency_metadata()
                perm = validate_perm(raw_json["perm"], len(agencies))
                cache = fetch_tour_roads(perm, agencies)
                paths = [
                    cache.get(f"{perm[i]}->{perm[(i + 1) % len(perm)]}")
                    for i in range(len(perm))
                ]
                self._send_json(HTTPStatus.OK, {"cached_legs": sum(1 for p in paths if p), "paths": paths})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if parsed.path != "/api/simulate_custom":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown API endpoint"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            raw_json = json.loads(body.decode("utf-8"))
            if isinstance(raw_json, list):
                run_payload = {"perm": raw_json, "objective": "dist", "unit": "km"}
                run_name = "custom_perm"
            elif isinstance(raw_json, dict) and "perm" in raw_json:
                run_payload = raw_json
                run_name = str(raw_json.get("name") or raw_json.get("run_name") or "custom_run")
            else:
                raise ValueError("Expected a JSON array of agency IDs or an object with a 'perm' key.")

            sim = build_simulation_payload(run_payload, run_name=run_name)
            self._send_json(HTTPStatus.OK, sim)
        except Exception as exc:  # noqa: BLE001
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep console output clean
        return


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def _pick_free_port(host: str, start_port: int) -> int:
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((host, port))
                return port
            except OSError:
                continue
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve the Yalidine Tour web simulation.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Preferred port (default: 8765)")
    parser.add_argument(
        "--run",
        default="ga_seed0.json",
        help="Default run filename in results/runs/ (default: ga_seed0.json)",
    )
    parser.add_argument(
        "--export-only",
        action="store_true",
        help="Export static JSON bundles into web/data/ and exit without starting server",
    )
    parser.add_argument("--no-open", action="store_true", help="Do not auto-open browser")
    return parser.parse_args()


def main() -> None:
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")

    args = parse_args()
    export_path = export_static_bundle(default_run=args.run)
    print(f"Exported static simulation bundle: {export_path}")

    if args.export_only:
        return

    # Warm up the training engine (Numba JIT) in the background so the first "Train" click is instant.
    threading.Thread(target=get_lab, daemon=True).start()

    port = _pick_free_port(args.host, args.port)
    handler = partial(PuzzleUIHandler, directory=str(WEB_DIR))
    server = ReusableThreadingHTTPServer((args.host, port), handler)
    actual_port = server.server_address[1]
    url = f"http://{args.host}:{actual_port}/?run={args.run}"
    print(f"Yalidine Tour UI running at: {url}")
    print("Press Ctrl+C to stop.")

    if not args.no_open:
        try:
            webbrowser.open(url)
        except Exception:
            pass

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
