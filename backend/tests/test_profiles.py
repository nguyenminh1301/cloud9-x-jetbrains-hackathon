import shutil
from datetime import UTC, datetime

import duckdb
import pytest

from planner.profiles import (
    ROLES,
    ComfortParams,
    ProfileQuery,
    ban_tendencies,
    comfort_score,
    game_weight,
    patch_key,
    player_pool,
    role_players,
    team_role_pool,
)

LATER = ProfileQuery(as_of=datetime(2025, 6, 1, tzinfo=UTC))


@pytest.fixture
def con(tiny_db):
    connection = duckdb.connect(str(tiny_db), read_only=True)
    yield connection
    connection.close()


def test_weight_halves_after_half_life():
    assert game_weight(90, 0, ComfortParams()) == pytest.approx(0.5)


def test_patch_decay_applies_per_patch():
    assert game_weight(0, 2, ComfortParams()) == pytest.approx(0.85**2)


def test_comfort_is_zero_without_games():
    assert comfort_score(0, 0, ComfortParams()) == (0.5, 0.0)


def test_comfort_grows_with_experience_and_win_rate():
    p = ComfortParams()
    assert comfort_score(5, 5, p)[1] > comfort_score(5, 0, p)[1] > comfort_score(1, 1, p)[1]


def test_patch_order_is_numeric():
    assert patch_key("15.10") > patch_key("15.9")


def test_team_role_pool_has_all_roles_sorted(con):
    pool = team_role_pool(con, "alpha", LATER)
    assert list(pool) == list(ROLES)
    for champions in pool.values():
        assert [c.comfort for c in champions] == sorted((c.comfort for c in champions), reverse=True)
    # Alpha's jungler played c9 in g1 and g3 (both won) and c29 in g2 (lost).
    jungle = {c.champion_id: c for c in pool["jungle"]}
    assert (jungle["c9"].games, jungle["c9"].wins) == (2, 2)
    assert jungle["c9"].comfort > jungle["c29"].comfort


def test_game_at_as_of_is_excluded(con):
    at_g2 = ProfileQuery(as_of=datetime(2025, 3, 1, 11, 0, tzinfo=UTC))
    jungle = team_role_pool(con, "alpha", at_g2)["jungle"]
    assert [(c.champion_id, c.games) for c in jungle] == [("c9", 1)]


def test_invalid_games_are_ignored(tiny_db, tmp_path):
    copy = tmp_path / "copy.duckdb"
    shutil.copy(tiny_db, copy)
    writable = duckdb.connect(str(copy))
    writable.execute("UPDATE games SET valid = false WHERE game_id = 'g3'")
    jungle = {c.champion_id: c.games for c in team_role_pool(writable, "alpha", LATER)["jungle"]}
    writable.close()
    assert jungle == {"c9": 1, "c29": 1}


def test_league_and_since_filters(con):
    assert team_role_pool(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LEC",)))["jungle"] == []
    since_april = ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, tzinfo=UTC))
    assert [c.games for c in team_role_pool(con, "alpha", since_april)["jungle"]] == [1]


def test_player_pool_and_role_players(con):
    assert {c.champion_id for c in player_pool(con, "alpha-jungle", LATER)} == {"c9", "c29"}
    players = role_players(con, "alpha", LATER)
    assert players["jungle"] == [("alpha-jungle", "Alpha-Jungle", 3)]


def test_ban_tendencies_split_by_and_against_team(con):
    bans = {b.champion_id: b for b in ban_tendencies(con, "alpha", LATER)}
    # Alpha (blue) bans the odd draft actions 1, 3, 5, 13, 15: c1 and c13 in g1 and g3.
    assert bans["c1"].ban_rate_by_team > 0 and bans["c1"].ban_rate_against_team == 0
    assert bans["c2"].ban_rate_against_team > 0 and bans["c2"].ban_rate_by_team == 0
    assert bans["c1"].phase1_share_by_team == 1.0
    assert bans["c13"].phase1_share_by_team == 0.0


def test_team_without_history_has_empty_profiles(con):
    early = ProfileQuery(as_of=datetime(2024, 1, 1, tzinfo=UTC))
    assert all(champions == [] for champions in team_role_pool(con, "alpha", early).values())
    assert ban_tendencies(con, "alpha", early) == []
