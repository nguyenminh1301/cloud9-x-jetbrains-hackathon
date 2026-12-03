import pytest

from planner.config import (
    REPO_ROOT,
    DataDirError,
    default_data_dir,
    default_db_path,
    resolve_data_dir,
)


def _make_data_dir(path):
    (path / "lol").mkdir(parents=True)
    (path / "meta").mkdir(parents=True)
    return path


def test_cli_value_wins_over_env(tmp_path, monkeypatch):
    a = _make_data_dir(tmp_path / "a")
    b = _make_data_dir(tmp_path / "b")
    monkeypatch.setenv("STL_DATA_DIR", str(b))
    assert resolve_data_dir(str(a)) == a.resolve()


def test_env_used_when_no_cli_value(tmp_path, monkeypatch):
    _make_data_dir(tmp_path / "a")
    b = _make_data_dir(tmp_path / "b")
    monkeypatch.setenv("STL_DATA_DIR", str(b))
    assert resolve_data_dir(None) == b.resolve()


def test_default_is_sibling_of_repo_root():
    assert default_data_dir() == REPO_ROOT.parent / "stl-hackathon-2026-grid-starter"


def test_missing_subfolder_is_named(tmp_path):
    (tmp_path / "meta").mkdir()
    with pytest.raises(DataDirError, match="lol"):
        resolve_data_dir(str(tmp_path))


def test_default_db_path_is_in_repo_cache(monkeypatch):
    monkeypatch.delenv("PLANNER_DB", raising=False)
    assert default_db_path() == REPO_ROOT / ".cache" / "planner.duckdb"
