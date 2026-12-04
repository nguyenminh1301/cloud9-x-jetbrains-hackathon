import re

import duckdb
import pytest

from conftest import GAMES
from planner.cli import main
from planner.ingest import build
from planner.ingest.build import build_database


def query(db_path, sql):
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def test_build_produces_expected_counts(tiny_data_dir, tmp_path):
    report = build_database(tiny_data_dir, tmp_path / "db" / "p.duckdb", workers=1)
    assert (report.series, report.games, report.valid_games) == (2, 4, 4)
    assert report.draft_actions == 4 * 20
    assert report.valid_games_with_20_actions == 4
    assert query(tmp_path / "db" / "p.duckdb", "SELECT format FROM series ORDER BY series_id") == [
        ("best-of-3",),
        ("best-of-3",),
    ]


def test_every_team_game_has_five_distinct_roles(tiny_db):
    rows = query(
        tiny_db,
        "SELECT game_id, team_id, count(DISTINCT role), count(*) FROM roster GROUP BY ALL",
    )
    assert len(rows) == 2 * len(GAMES)
    assert all(distinct == 5 and total == 5 for _, _, distinct, total in rows)
    assert query(tiny_db, "SELECT role FROM roster WHERE player_id = 'bravo-jungle' LIMIT 1") == [("jungle",)]


def test_in_series_repeat_is_noted(tiny_db):
    notes = query(tiny_db, "SELECT series_id, detail FROM ingest_notes WHERE kind = 'in_series_repeat'")
    assert len(notes) == 1
    assert notes[0][0] == "1001" and "c7" in notes[0][1]


def test_failed_build_leaves_previous_db_untouched(tiny_data_dir, tmp_path, monkeypatch):
    db_path = tmp_path / "p.duckdb"
    build_database(tiny_data_dir, db_path, workers=1)
    before = db_path.read_bytes()

    def broken(_path):
        raise RuntimeError("corrupt feed")

    monkeypatch.setattr(build, "read_feed", broken)
    with pytest.raises(RuntimeError):
        build_database(tiny_data_dir, db_path, workers=1)
    assert db_path.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir() if p.name.startswith("p.duckdb")) == ["p.duckdb"]


def test_setup_fails_cleanly_on_missing_data_dir(tmp_path, capsys):
    db_path = tmp_path / "p.duckdb"
    code = main(["setup", "--data", str(tmp_path / "nope"), "--db", str(db_path)])
    assert code == 1
    assert "lol" in capsys.readouterr().err
    assert not db_path.exists()


def test_setup_prints_report(tiny_data_dir, tmp_path, capsys):
    code = main(["setup", "--data", str(tiny_data_dir), "--db", str(tmp_path / "p.duckdb"), "--workers", "1"])
    assert code == 0
    out = capsys.readouterr().out
    assert re.search(r"^games:\s+4$", out, re.M)
    assert re.search(r"^in_series_repeats:\s+1$", out, re.M)


def test_first_team_is_recorded_from_draft(tiny_db):
    rows = dict(query(tiny_db, "SELECT game_id, first_team_id FROM games"))
    assert rows["g1"] == "alpha"
    assert rows["g4"] == "bravo"


def test_report_counts_red_first_drafts(tiny_data_dir, tmp_path):
    report = build_database(tiny_data_dir, tmp_path / "p.duckdb", workers=1)
    assert report.first_drafter_red == 1
