"""Start the dashboard AND the learning site together (one shared training engine).

    uv run python scripts/serve_all.py            # dashboard :8765, learning site :8770
"""

from __future__ import annotations

import argparse
import sys
import threading
import webbrowser
from functools import partial
from pathlib import Path

import serve_learn
import serve_ui
from lab_backend import LabBackend

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(description="Serve the Yalidine Tour dashboard and the learning site.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--ui-port", type=int, default=8765)
    parser.add_argument("--learn-port", type=int, default=8770)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()

    print("Warming up the training engine (Numba JIT)...")
    lab = LabBackend()
    serve_ui.set_lab(lab)
    serve_ui.export_static_bundle()

    ui_port = serve_ui._pick_free_port(args.host, args.ui_port)
    learn_port = serve_learn._pick_free_port(args.host, args.learn_port)
    serve_ui.LEARN_PORT = learn_port
    serve_learn.LearnHTTPHandler.ui_port = ui_port
    ui = serve_ui.ReusableThreadingHTTPServer(
        (args.host, ui_port), partial(serve_ui.PuzzleUIHandler, directory=str(serve_ui.WEB_DIR))
    )
    learn = serve_learn.ReusableThreadingHTTPServer(
        (args.host, learn_port),
        partial(serve_learn.LearnHTTPHandler, state=lab.state, directory=str(serve_learn.LEARN_DIR)),
    )
    threading.Thread(target=learn.serve_forever, daemon=True).start()

    ui_url = f"http://{args.host}:{ui_port}/"
    print(f"Yalidine Tour dashboard : {ui_url}")
    print(f"Learning site          : http://{args.host}:{learn_port}/")
    print("Press Ctrl+C to stop.")
    if not args.no_open:
        webbrowser.open(ui_url)
    try:
        ui.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
    finally:
        ui.server_close()
        learn.shutdown()
        learn.server_close()


if __name__ == "__main__":
    main()
