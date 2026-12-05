from datetime import UTC, datetime

import duckdb
import pytest
from objectivefactory import add_champion_games, add_objectives

from planner.macro import team_macro
from planner.profiles import ProfileQuery

LATER = ProfileQuery(as_of=datetime(2025, 6, 1, tzinfo=UTC))


@pytest.fixture
def con(tiny_db):
    add_objectives(tiny_db)
    connection = duckdb.connect(str(tiny_db), read_only=True)
    yield connection
    connection.close()


def test_first_objective_shares_leave_out_games_where_nobody_took_it(con):
    macro = team_macro(con, "alpha", LATER)
    assert macro.games == 4
    # grubs: g1 Alpha, g3 Bravo (g2 and g4 have none); drake: g1 Bravo, g2 Alpha; herald: g1 Alpha, g2 Bravo
    assert (macro.first_grubs.taken, macro.first_grubs.games, macro.first_grubs.rate) == (1, 2, 0.5)
    assert (macro.first_drake.taken, macro.first_drake.games, macro.first_drake.rate) == (1, 2, 0.5)
    assert (macro.first_herald.taken, macro.first_herald.games, macro.first_herald.rate) == (1, 2, 0.5)


def test_elder_dragon_is_not_a_first_drake(con):
    macro = team_macro(con, "alpha", LATER)
    # Alpha's elder dragon at 300 s precedes every drake of g1; it must not make Alpha the first drake taker there.
    assert macro.first_drake.taken == 1
    assert macro.first_drake_time_s == pytest.approx((700.0 + 450.0) / 2)


def test_first_tower_belongs_to_the_destroying_team(con):
    alpha = team_macro(con, "alpha", LATER)
    bravo = team_macro(con, "bravo", LATER)
    # g1: Bravo's tower at 650 s precedes Alpha's at 700 s; g2 and g3 start with Alpha's tower.
    assert (alpha.first_tower.taken, alpha.first_tower.games) == (2, 3)
    assert alpha.first_tower.rate == pytest.approx(2 / 3)
    assert alpha.first_tower_time_s == pytest.approx((600.0 + 500.0) / 2)
    assert (bravo.first_tower.taken, bravo.first_tower.games) == (1, 3)
    assert bravo.first_tower_time_s == pytest.approx(650.0)


def test_first_drake_time_is_the_teams_own_first_drake(con):
    bravo = team_macro(con, "bravo", LATER)
    assert (bravo.first_drake.taken, bravo.first_drake.games) == (1, 2)
    assert bravo.first_drake_time_s == pytest.approx(500.0)


def test_side_records_count_games_and_wins(con):
    alpha = team_macro(con, "alpha", LATER)
    bravo = team_macro(con, "bravo", LATER)
    assert (alpha.blue.games, alpha.blue.wins, alpha.blue.win_rate) == (4, 2, 0.5)
    assert (alpha.red.games, alpha.red.wins, alpha.red.win_rate) == (0, 0, None)
    assert (bravo.red.games, bravo.red.wins, bravo.red.win_rate) == (4, 2, 0.5)
    assert (bravo.blue.games, bravo.blue.wins, bravo.blue.win_rate) == (0, 0, None)


def test_invalid_games_are_ignored(con):
    # g5 is invalid and holds an Alpha grub and tower at 100 s; Alpha's totals above stay unchanged.
    macro = team_macro(con, "alpha", LATER)
    assert macro.games == 4
    assert macro.first_tower.games == 3


def test_games_from_as_of_onwards_do_not_count(con):
    macro = team_macro(con, "alpha", ProfileQuery(as_of=datetime(2025, 3, 15, tzinfo=UTC)))
    assert macro.games == 2
    assert (macro.first_grubs.taken, macro.first_grubs.games) == (1, 1)
    assert (macro.first_tower.taken, macro.first_tower.games) == (1, 2)
    assert macro.first_tower_time_s == pytest.approx(600.0)


def test_since_and_patch_windows_use_the_same_games(con):
    since = team_macro(con, "alpha", ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, tzinfo=UTC)))
    patch = team_macro(con, "alpha", ProfileQuery(as_of=LATER.as_of, patches=("15.6",)))
    for macro in (since, patch):
        assert macro.games == 2
        assert (macro.first_grubs.taken, macro.first_grubs.games, macro.first_grubs.rate) == (0, 1, 0.0)
        # no drake in either game: zero denominator gives a null rate and time, not a division error
        assert (macro.first_drake.taken, macro.first_drake.games, macro.first_drake.rate) == (0, 0, None)
        assert macro.first_drake_time_s is None
        assert (macro.first_tower.taken, macro.first_tower.games) == (1, 1)


def test_league_filter_can_exclude_every_game(con):
    macro = team_macro(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LEC",)))
    assert macro.games == 0
    kept = team_macro(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LCS",)))
    assert kept.games == 4


def test_empty_window_gives_zero_games_and_null_rates(con):
    macro = team_macro(con, "alpha", ProfileQuery(as_of=datetime(2025, 1, 1, tzinfo=UTC)))
    assert macro is not None
    assert macro.games == 0
    for rate in (macro.first_grubs, macro.first_drake, macro.first_herald, macro.first_tower):
        assert (rate.taken, rate.games, rate.rate) == (0, 0, None)
    assert macro.first_tower_time_s is None
    assert macro.first_drake_time_s is None
    assert macro.blue.win_rate is None and macro.red.win_rate is None
    assert macro.champions == []


def test_unknown_team_is_none(con):
    assert team_macro(con, "nobody", LATER) is None


def test_games_without_objectives_still_count_as_games(con):
    # g4 has no objective rows, so it counts toward the games and side records only.
    macro = team_macro(con, "bravo", LATER)
    assert macro.games == 4
    assert macro.red.games == 4


@pytest.fixture
def champion_db(tiny_db):
    add_objectives(tiny_db)
    # c70: three games (g1, g2, g4); c71: two games, below the threshold of three
    add_champion_games(tiny_db, "c70", "alpha", ["g1", "g2", "g4"])
    add_champion_games(tiny_db, "c71", "alpha", ["g1", "g2"])
    return tiny_db


def test_champions_need_three_games_in_the_window(champion_db):
    con = duckdb.connect(str(champion_db), read_only=True)
    try:
        macro = team_macro(con, "alpha", LATER)
    finally:
        con.close()
    by_id = {c.champion_id: c for c in macro.champions}
    # the fixture itself has Alpha pick c7 in g1, g2 and g3, so it reaches the threshold on its own
    assert set(by_id) == {"c7", "c70"}
    champion = by_id["c70"]
    assert champion.champion_name == "Champion c70"
    assert champion.games == 3
    # games g1, g2, g4: grubs only in g1 (Alpha); drake g1 Bravo, g2 Alpha; herald g1 Alpha, g2 Bravo
    assert (champion.first_grubs.taken, champion.first_grubs.games, champion.first_grubs.rate) == (1, 1, 1.0)
    assert (champion.first_drake.taken, champion.first_drake.games, champion.first_drake.rate) == (1, 2, 0.5)
    assert (champion.first_herald.taken, champion.first_herald.games, champion.first_herald.rate) == (1, 2, 0.5)


def test_champion_list_is_most_played_first_and_capped_at_ten(tiny_db):
    add_objectives(tiny_db)
    for number in range(80, 92):
        add_champion_games(tiny_db, f"c{number}", "alpha", ["g1", "g2", "g3"])
    add_champion_games(tiny_db, "c99", "alpha", ["g1", "g2", "g3", "g4"])
    con = duckdb.connect(str(tiny_db), read_only=True)
    try:
        macro = team_macro(con, "alpha", LATER)
    finally:
        con.close()
    assert len(macro.champions) == 10
    assert macro.champions[0].champion_id == "c99"
    assert macro.champions[0].games == 4
    # equal games sort by name; the fixture's own c7 (three games) comes before c80 onwards
    assert [c.champion_id for c in macro.champions[1:]] == ["c7", *(f"c{n}" for n in range(80, 88))]
