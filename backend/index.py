"""Vercel entrypoint: exposes the FastAPI `app`.

The derived DuckDB file is never committed (GRID licence). On Vercel it is downloaded once per
cold start from the project's private Blob store into /tmp, using BLOB_STORE_ID and
BLOB_READ_WRITE_TOKEN; PLANNER_DB_BASE_URL and PLANNER_DB_TOKEN override them.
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


def _blob_base_url() -> str | None:
    """PLANNER_DB_BASE_URL, else the private Blob store URL derived from BLOB_STORE_ID."""
    explicit = os.environ.get("PLANNER_DB_BASE_URL", "").strip()
    if explicit:
        return explicit
    store_id = os.environ.get("BLOB_STORE_ID", "").strip()
    if not store_id:
        return None
    return f"https://{store_id.removeprefix('store_').lower()}.private.blob.vercel-storage.com"


def _database_path() -> Path:
    local = default_db_path()
    if local.is_file():
        return local
    base_url = _blob_base_url()
    target = TARGET_DIR / FILES[0]
    if base_url and not target.is_file():
        TARGET_DIR.mkdir(parents=True, exist_ok=True)
        token = os.environ.get("PLANNER_DB_TOKEN", "").strip() or os.environ.get("BLOB_READ_WRITE_TOKEN")
        try:
            for name in FILES:
                _download(base_url, name, token)
        except (OSError, urllib.error.URLError) as error:
            # Keep the app up: /api/health works and data routes answer 503 until the file is reachable.
            print(f"planner: could not download the database: {error}", file=sys.stderr)
    return target if base_url else local


app = create_app(_database_path())
