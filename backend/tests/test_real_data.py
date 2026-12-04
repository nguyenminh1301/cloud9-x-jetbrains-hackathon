"""Checks on the full GRID data set; run with ``STL_DATA_DIR=... uv run pytest -m real_data``.

Nothing here copies data into the repository: the database is built inside pytest's temporary directory.
"""

import csv
import os
from pathlib import Path

import duckdb
import pytest

from planner.ingest.build import build_database

pytestmark = pytest.mark.real_data


@pytest.fixture(scope="module")
def real_build(tmp_path_factory):
    data_dir = os.environ.get("STL_DATA_DIR")
    if not data_dir:
        pytest.skip("STL_DATA_DIR is not set")
    db_path = tmp_path_factory.mktemp("real") / "planner.duckdb"
    report = build_database(Path(data_dir), db_path)
    con = duckdb.connect(str(db_path), read_only=True)
    yield Path(data_dir), report, con
    con.close()


def test_counts_match_metadata(real_build):
    data_dir, report, _ = real_build
    with (data_dir / "meta" / "games.csv").open(encoding="utf-8", newline="") as handle:
        lol_games = sum(1 for row in csv.DictReader(handle) if row["title"] == "lol")
    assert report.series == 745
    assert report.games == lol_games
    assert report.valid_games_with_20_actions / report.valid_games >= 0.98


def test_every_full_team_game_has_five_distinct_roles(real_build):
    _, _, con = real_build
    broken = con.execute(
        "SELECT count(*) FROM (SELECT game_id, team_id FROM roster GROUP BY ALL "
        "HAVING count(*) = 5 AND count(DISTINCT role) < 5)"
    ).fetchone()[0]
    assert broken == 0


def test_players_keep_one_role(real_build):
    _, _, con = real_build
    players, consistent = con.execute(
        """
        WITH per_role AS (
            SELECT r.player_id, r.role, count(*) AS games
            FROM roster AS r JOIN games AS g USING (game_id)
            WHERE g.valid
            GROUP BY ALL
        ), per_player AS (
            SELECT player_id, sum(games) AS total, max(games) AS main
            FROM per_role GROUP BY player_id HAVING sum(games) >= 10
        )
        SELECT count(*), count(*) FILTER (WHERE main / total >= 0.9) FROM per_player
        """
    ).fetchone()
    assert consistent / players >= 0.9


def test_build_takes_a_few_minutes_at_most(real_build):
    _, report, _ = real_build
    assert report.seconds < 300


def test_model_beats_popularity_baseline(real_build):
    from planner.evaluation import evaluate

    _, _, con = real_build
    report = evaluate(con)
    assert report.test_games > 0
    assert report.model["all"].top5 > report.baseline["all"].top5
    assert report.seconds < 600
