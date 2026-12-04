"""Locations of the GRID data clone and the derived DuckDB file."""

import os
from pathlib import Path

REPO_ROOT: Path = Path(__file__).resolve().parents[3]

REQUIRED_SUBFOLDERS = ("lol", "meta")


class DataDirError(Exception):
    """The GRID data directory is missing or incomplete."""


def default_data_dir() -> Path:
    return REPO_ROOT.parent / "stl-hackathon-2026-grid-starter"


def resolve_data_dir(cli_value: str | None) -> Path:
    """Resolve the data directory: CLI value, then STL_DATA_DIR, then the default."""
    if cli_value:
        path = Path(cli_value)
    elif os.environ.get("STL_DATA_DIR"):
        path = Path(os.environ["STL_DATA_DIR"])
    else:
        path = default_data_dir()
    path = path.expanduser().resolve()
    missing = [name for name in REQUIRED_SUBFOLDERS if not (path / name).is_dir()]
    if missing:
        raise DataDirError(
            f"data directory {path} is missing required folder(s): {', '.join(missing)}"
        )
    return path


def default_ui_dir() -> Path:
    return REPO_ROOT / "frontend" / "dist"


def default_db_path() -> Path:
    override = os.environ.get("PLANNER_DB")
    if override:
        return Path(override)
    return REPO_ROOT / ".cache" / "planner.duckdb"
