from datetime import UTC, datetime
from importlib import resources

import duckdb
import pytest
from feedfactory import write_meta

from planner.ingest.meta import league_of, load_meta


@pytest.fixture
def con():
    connection = duckdb.connect(":memory:")
    connection.execute(resources.files("planner.ingest").joinpath("schema.sql").read_text("utf-8"))
    yield connection
    connection.close()


def make_game(game_id="g1", **overrides):
    row = {
        "series_id": "s1", "game_id": game_id, "game_number": 1, "patch": "15.10",
        "started_at": "2025-04-21T18:07:45.417Z", "finished": "True", "winner_team_id": "t1",
        "team1_id": "t1", "team1_name": "Alpha Fox", "team1_side": "blue",
        "team2_id": "t2", "team2_name": "Beta Owl", "team2_side": "red",
        "session": 1, "session_valid": "True",
    }
    row.update(overrides)
    return row


def make_roster(game_id, team_id, player_id, status="active", champion="c1", **overrides):
    row = {
        "series_id": "s1", "game_id": game_id, "team_id": team_id, "player_id": player_id,
        "player_name": f"name-{player_id}", "character_id": champion,
        "character_name": f"champ-{champion}", "participation_status": status, "session": 1,
    }
    row.update(overrides)
    return row


def test_only_lol_rows_are_loaded(tmp_path, con):
    write_meta(
        tmp_path,
        series=[{"series_id": "s1", "event": "LCK - Spring 2025"}],
        games=[make_game("g1"), make_game("gv", title="val", series_id="sv")],
        rosters=[make_roster("g1", "t1", "p1"), make_roster("gv", "tv", "pv", title="val")],
        teams=[{"team_id": "t1", "name": "Alpha Fox"}, {"team_id": "tv", "name": "Val Team", "title": "val"}],
        players=[{"player_id": "p1", "name": "Ann"}, {"player_id": "pv", "name": "Vee", "title": "val"}],
        champions=[{"character_id": "c1", "name": "Ahri"}, {"character_id": "cv", "name": "Jett", "title": "val"}],
    )
    load_meta(con, tmp_path)

    assert con.execute("SELECT game_id FROM games").fetchall() == [("g1",)]
    assert con.execute("SELECT DISTINCT game_id FROM roster").fetchall() == [("g1",)]
    assert con.execute("SELECT team_id FROM teams").fetchall() == [("t1",)]
    assert con.execute("SELECT player_id FROM players").fetchall() == [("p1",)]
    assert con.execute("SELECT champion_id FROM champions").fetchall() == [("c1",)]
    assert con.execute("SELECT series_id FROM series").fetchall() == [("s1",)]


def test_league_is_event_prefix():
    assert league_of("LTA North - Split 2 2025") == "LTA North"
    assert league_of("LCK") == "LCK"


def test_series_columns_are_loaded(tmp_path, con):
    write_meta(
        tmp_path,
        series=[{
            "series_id": "s1", "event": "LEC - Spring 2025", "stage": "Playoffs",
            "scheduled_start": "2025-04-21T17:00:00.000Z",
        }],
    )
    load_meta(con, tmp_path)

    row = con.execute("SELECT league, event, stage, scheduled_start, format FROM series").fetchone()
    assert row[:3] == ("LEC", "LEC - Spring 2025", "Playoffs")
    assert row[3] == datetime(2025, 4, 21, 17, 0, tzinfo=UTC)
    assert row[4] is None


def test_sides_map_to_blue_and_red(tmp_path, con):
    write_meta(
        tmp_path,
        games=[
            make_game("g1", team1_side="blue", team2_side="red"),
            make_game("g2", team1_side="red", team2_side="blue"),
        ],
    )
    load_meta(con, tmp_path)

    rows = dict(
        (game_id, (blue, red))
        for game_id, blue, red in con.execute(
            "SELECT game_id, blue_team_id, red_team_id FROM games"
        ).fetchall()
    )
    assert rows["g1"] == ("t1", "t2")
    assert rows["g2"] == ("t2", "t1")


def test_valid_requires_finished_and_session_valid(tmp_path, con):
    write_meta(
        tmp_path,
        games=[
            make_game("g1", finished="True", session_valid="False"),
            make_game("g2", finished="True", session_valid="True"),
            make_game("g3", finished="False", session_valid="True"),
        ],
    )
    load_meta(con, tmp_path)

    valid = dict(con.execute("SELECT game_id, valid FROM games").fetchall())
    assert valid == {"g1": False, "g2": True, "g3": False}


def test_game_columns_are_converted(tmp_path, con):
    write_meta(tmp_path, games=[make_game("g1", game_number=2, session=3)])
    load_meta(con, tmp_path)

    row = con.execute(
        "SELECT series_id, game_number, session, patch, started_at, winner_team_id FROM games"
    ).fetchone()
    assert row == ("s1", 2, 3, "15.10", datetime(2025, 4, 21, 18, 7, 45, 417000, tzinfo=UTC), "t1")


def test_inactive_roster_rows_are_dropped_and_slots_count_active_only(tmp_path, con):
    write_meta(
        tmp_path,
        games=[make_game("g1")],
        rosters=[
            make_roster("g1", "t1", "p1"),
            make_roster("g1", "t1", "p2", status="inactive"),
            make_roster("g1", "t1", "p3"),
            make_roster("g1", "t2", "p4"),
        ],
    )
    load_meta(con, tmp_path)

    rows = con.execute(
        "SELECT team_id, player_id, slot, champion_id, role, role_source FROM roster "
        "ORDER BY team_id, slot"
    ).fetchall()
    assert rows == [
        ("t1", "p1", 0, "c1", None, None),
        ("t1", "p3", 1, "c1", None, None),
        ("t2", "p4", 0, "c1", None, None),
    ]


def test_empty_patch_is_stored_as_null(tmp_path, con):
    write_meta(tmp_path, games=[make_game("g1", patch=""), make_game("g2", patch="16.9")])
    load_meta(con, tmp_path)

    patches = dict(con.execute("SELECT game_id, patch FROM games").fetchall())
    assert patches == {"g1": None, "g2": "16.9"}
