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
    role_player_champions,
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
    # Alpha's jungler played c10 in g1 and g3 (both won), c30 in g2 and c49 in g4 (both lost).
    jungle = {c.champion_id: c for c in pool["jungle"]}
    assert (jungle["c10"].games, jungle["c10"].wins) == (2, 2)
    assert jungle["c10"].comfort > jungle["c30"].comfort


def test_game_at_as_of_is_excluded(con):
    at_g2 = ProfileQuery(as_of=datetime(2025, 3, 1, 11, 0, tzinfo=UTC))
    jungle = team_role_pool(con, "alpha", at_g2)["jungle"]
    assert [(c.champion_id, c.games) for c in jungle] == [("c10", 1)]


def test_invalid_games_are_ignored(tiny_db, tmp_path):
    copy = tmp_path / "copy.duckdb"
    shutil.copy(tiny_db, copy)
    writable = duckdb.connect(str(copy))
    writable.execute("UPDATE games SET valid = false WHERE game_id = 'g3'")
    jungle = {c.champion_id: c.games for c in team_role_pool(writable, "alpha", LATER)["jungle"]}
    writable.close()
    assert jungle == {"c10": 1, "c30": 1, "c49": 1}


def test_league_and_since_filters(con):
    assert team_role_pool(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LEC",)))["jungle"] == []
    since_april = ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, tzinfo=UTC))
    assert [c.games for c in team_role_pool(con, "alpha", since_april)["jungle"]] == [1, 1]


def test_player_pool_and_role_players(con):
    assert {c.champion_id for c in player_pool(con, "alpha-jungle", LATER)} == {"c10", "c30", "c49"}
    players = role_players(con, "alpha", LATER)
    assert players["jungle"] == [("alpha-jungle", "Alpha-Jungle", 4)]


def test_role_player_champions_are_scoped_to_the_player_in_that_role(con):
    champions = role_player_champions(con, "alpha", LATER)
    assert list(champions) == list(ROLES)
    jungle = champions["jungle"]["alpha-jungle"]
    pooled = {c.champion_id: c for c in team_role_pool(con, "alpha", LATER)["jungle"]}
    # With one player in the role, the player's own list equals the role-wide list.
    assert [(c.champion_id, c.games, c.wins) for c in jungle] == [
        (c.champion_id, c.games, c.wins) for c in pooled.values()
    ]
    assert [c.comfort for c in jungle] == sorted((c.comfort for c in jungle), reverse=True)


def test_role_player_champions_keep_a_substitute_apart(tiny_db, tmp_path):
    copy = tmp_path / "copy.duckdb"
    shutil.copy(tiny_db, copy)
    writable = duckdb.connect(str(copy))
    writable.execute("INSERT INTO players VALUES ('alpha-sub', 'Alpha-Sub')")
    writable.execute("UPDATE roster SET player_id = 'alpha-sub' WHERE game_id = 'g4' AND player_id = 'alpha-jungle'")
    by_player = role_player_champions(writable, "alpha", LATER)["jungle"]
    writable.close()
    assert {c.champion_id for c in by_player["alpha-sub"]} == {"c49"}
    assert {c.champion_id for c in by_player["alpha-jungle"]} == {"c10", "c30"}


def test_ban_tendencies_split_by_and_against_team(con):
    bans = {b.champion_id: b for b in ban_tendencies(con, "alpha", LATER)}
    # Alpha drafts first in g1 and g3 and bans at steps 1, 3, 5 (phase 1) and 14, 16 (phase 2).
    assert bans["c1"].ban_rate_by_team > 0 and bans["c1"].ban_rate_against_team == 0
    assert bans["c2"].ban_rate_against_team > 0 and bans["c2"].ban_rate_by_team == 0
    assert bans["c1"].phase1_share_by_team == 1.0
    assert bans["c14"].phase1_share_by_team == 0.0


def test_team_without_history_has_empty_profiles(con):
    early = ProfileQuery(as_of=datetime(2024, 1, 1, tzinfo=UTC))
    assert all(champions == [] for champions in team_role_pool(con, "alpha", early).values())
    assert ban_tendencies(con, "alpha", early) == []
