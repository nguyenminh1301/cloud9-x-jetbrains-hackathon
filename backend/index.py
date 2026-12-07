"""Vercel entrypoint: exposes the FastAPI `app`.

The derived DuckDB file is never committed (GRID licence). On Vercel it is downloaded once per
cold start from a private store into /tmp. Set PLANNER_DB_BASE_URL (and PLANNER_DB_TOKEN for a
private store) in the project's environment variables.
"""

import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from planner.api.app import create_app  # noqa: E402
from planner.config import default_db_path  # noqa: E402

FILES = ("planner.duckdb", "next_action_evaluation.json")
OPTIONAL = {"next_action_evaluation.json"}
TARGET_DIR = Path("/tmp/planner")


def _download(base_url: str, name: str, token: str | None) -> None:
    request = urllib.request.Request(f"{base_url.rstrip('/')}/{name}")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    target = TARGET_DIR / name
    partial = target.with_suffix(target.suffix + ".part")
    try:
        with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
    except urllib.error.URLError:
        partial.unlink(missing_ok=True)
        if name in OPTIONAL:
            return
        raise
    partial.replace(target)


def _database_path() -> Path:
    local = default_db_path()
    if local.is_file():
        return local
    base_url = os.environ.get("PLANNER_DB_BASE_URL")
    target = TARGET_DIR / FILES[0]
    if base_url and not target.is_file():
        TARGET_DIR.mkdir(parents=True, exist_ok=True)
        token = os.environ.get("PLANNER_DB_TOKEN")
        for name in FILES:
            _download(base_url, name, token)
    return target if base_url else local


app = create_app(_database_path())
