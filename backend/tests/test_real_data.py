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


def test_plan_is_fast_enough_on_a_real_bo5(real_build):
    from planner.rules import PRESETS, GameDraft, PlayedAction
    from planner.simulator import SeriesState, plan_for

    _, _, con = real_build
    series_id = con.execute(
        "SELECT g.series_id FROM games AS g JOIN series AS s USING (series_id) "
        "WHERE g.valid AND s.format = 'best-of-5' AND g.game_number = 2 ORDER BY g.started_at DESC LIMIT 1"
    ).fetchone()[0]
    game_id, blue, red, first, winner, started = con.execute(
        "SELECT game_id, blue_team_id, red_team_id, first_team_id, winner_team_id, started_at "
        "FROM games WHERE series_id = ? AND game_number = 1",
        [series_id],
    ).fetchone()
    actions = tuple(
        PlayedAction(a, t, c)
        for a, t, c in con.execute(
            "SELECT action, team_id, champion_id FROM draft_actions WHERE game_id = ? ORDER BY seq", [game_id]
        ).fetchall()
    )
    state = SeriesState(5, PRESETS["hard"], blue, red, (GameDraft(1, blue, red, first, actions),), (winner,))
    result = plan_for(con, state, started)
    assert result.seconds < 2.0
    assert result.recommendations
