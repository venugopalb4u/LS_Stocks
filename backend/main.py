"""Start the LS Stocks API:  python main.py   (from the backend folder)

Uses the project's .venv automatically, so it works even when `python` is the system Python.
Options: --port 8201  --no-reload
"""
import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENV_PY = HERE / ".venv" / "Scripts" / "python.exe"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8201)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--no-reload", action="store_true")
    args = ap.parse_args()

    # Hand over to the venv's Python if we were started with a different interpreter
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve():
        raise SystemExit(subprocess.call([str(VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]]))

    import uvicorn

    uvicorn.run("app.main:app", host=args.host, port=args.port, reload=not args.no_reload, app_dir=str(HERE))


if __name__ == "__main__":
    main()
