from datetime import UTC, datetime

import duckdb
import pytest
from killfactory import add_kills

from planner.early_game import POINT_LIMIT, REGIONS, region_of, team_early_game
from planner.profiles import ProfileQuery

LATER = ProfileQuery(as_of=datetime(2025, 6, 1, tzinfo=UTC))


def _open(db_path):
    return duckdb.connect(str(db_path), read_only=True)


@pytest.fixture
def con(tiny_db):
    add_kills(tiny_db)
    connection = _open(tiny_db)
    yield connection
    connection.close()


def _counts(items):
    return {item.region: item.count for item in items}


@pytest.mark.parametrize(
    ("u", "v", "expected"),
    [
        (0.20, 0.09, "base"),  # u + v is just under 0.30
        (0.15, 0.15, "mid"),  # u + v is exactly 0.30, which is not base
        (0.85, 0.86, "base"),  # u + v is just over 1.70
        (0.85, 0.85, "mid"),  # u + v is exactly 1.70, which is not base
        (0.05, 0.10, "base"),  # base is decided before the lanes
        (0.14, 0.50, "top"),
        (0.15, 0.50, "jungle"),  # u is exactly 0.15, which is not top
        (0.50, 0.86, "top"),
        (0.50, 0.85, "jungle"),  # v is exactly 0.85, which is not top
        (0.50, 0.14, "bot"),
        (0.50, 0.15, "jungle"),  # v is exactly 0.15, which is not bot
        (0.86, 0.50, "bot"),
        (0.85, 0.50, "jungle"),  # u is exactly 0.85, which is not bot
        (0.50, 0.59, "mid"),
        (0.50, 0.60, "jungle"),  # |u - v| is exactly 0.10, which is not mid
        (0.40, 0.30, "jungle"),  # |u - v| is exactly 0.10 the other way round
        (0.00, 0.00, "base"),
        (0.10, 0.90, "top"),
        (0.90, 0.10, "bot"),
        (0.14, 0.20, "top"),  # the top lane is checked before mid, which also matches here
        (0.86, 0.80, "bot"),  # the bot lane is checked before mid, which also matches here
    ],
)
def test_region_rules_at_their_boundaries(u, v, expected):
    assert region_of(u, v) == expected


def test_regions_are_listed_in_a_fixed_order():
    assert REGIONS == ("top", "mid", "bot", "jungle", "base")


def test_points_mark_kills_and_deaths_in_time_order(con):
    early = team_early_game(con, "alpha", LATER)
    assert early.games == 4
    assert [(p.game_time_s, p.kind, p.region) for p in early.points] == [
        (150.0, "kill", "top"),
        (200.0, "death", "bot"),
        (400.0, "kill", "mid"),
        (480.0, "kill", "mid"),
        (481.0, "kill", "mid"),
        (700.0, "death", "bot"),
        (900.0, "kill", "base"),
    ]
    first = early.points[0]
    assert (first.u, first.v) == pytest.approx((0.10, 0.50))


def test_window_keeps_900_seconds_and_drops_later_kills(con):
    times = [p.game_time_s for p in team_early_game(con, "alpha", LATER).points]
    assert 900.0 in times
    assert 900.5 not in times


def test_kill_regions_count_only_the_teams_positioned_kills(con):
    early = team_early_game(con, "alpha", LATER)
    assert [r.region for r in early.kill_regions] == list(REGIONS)
    # deaths (bot twice) and the kill without a position (g3, 300 s) are not counted
    assert _counts(early.kill_regions) == {"top": 1, "mid": 3, "bot": 0, "jungle": 0, "base": 1}


def test_a_kill_without_a_position_counts_for_first_blood_but_not_the_map(con):
    early = team_early_game(con, "alpha", LATER)
    # g3's first blood at 300 s has no position
    assert 300.0 not in [p.game_time_s for p in early.points]
    assert (early.first_blood.taken, early.first_blood.games) == (2, 3)


def test_first_blood_rate_and_median_time_leave_out_games_without_kills(con):
    alpha = team_early_game(con, "alpha", LATER)
    bravo = team_early_game(con, "bravo", LATER)
    # g1 Alpha at 150 s, g2 Bravo at 200 s, g3 Alpha at 300 s; g4 has no kills
    assert alpha.first_blood.rate == pytest.approx(2 / 3)
    assert alpha.first_blood_time_s == pytest.approx((150.0 + 300.0) / 2)
    assert (bravo.first_blood.taken, bravo.first_blood.games) == (1, 3)
    assert bravo.first_blood_time_s == pytest.approx(200.0)


def test_jungler_first_gank_as_the_killer_and_as_an_assister(con):
    early = team_early_game(con, "alpha", LATER)
    # g1: the jungler is the killer at 150 s (top); g2: the jungler only assists at 480 s (mid)
    assert _counts(early.first_gank) == {"top": 1, "mid": 1, "bot": 0, "jungle": 0, "base": 0}
    assert early.first_gank_games == 2
    assert early.first_gank_time_s == pytest.approx((150.0 + 480.0) / 2)


def test_a_game_without_a_jungler_kill_before_eight_minutes_is_no_early_gank(con):
    early = team_early_game(con, "alpha", LATER)
    # g3's jungler kill comes at 481 s, just after the window; g4 has no kills
    assert early.no_early_gank == 2
    assert sum(r.count for r in early.first_gank) == early.first_gank_games


def test_a_team_whose_jungler_never_fights_has_only_no_early_gank_games(con):
    bravo = team_early_game(con, "bravo", LATER)
    assert bravo.first_gank_games == 0
    assert bravo.no_early_gank == 4
    assert bravo.first_gank_time_s is None
    assert all(r.count == 0 for r in bravo.first_gank)


def test_games_without_a_roster_jungler_are_left_out_of_the_gank_lines(tiny_db):
    add_kills(tiny_db)
    setup = duckdb.connect(str(tiny_db))
    try:
        setup.execute("DELETE FROM roster WHERE game_id = 'g1' AND team_id = 'alpha' AND role = 'jungle'")
    finally:
        setup.close()
    con = _open(tiny_db)
    try:
        early = team_early_game(con, "alpha", LATER)
    finally:
        con.close()
    assert early.games == 4
    # g1 has no known jungler, so its gank is unknown rather than missing
    assert _counts(early.first_gank) == {"top": 0, "mid": 1, "bot": 0, "jungle": 0, "base": 0}
    assert early.first_gank_games == 1
    assert early.no_early_gank == 2


def test_gank_window_includes_480_seconds_and_excludes_481(con):
    early = team_early_game(con, "alpha", LATER)
    # g2's assist at exactly 480 s counts; g3's kill at 481 s does not
    assert early.first_gank_games == 2
    assert early.first_gank_time_s == pytest.approx(315.0)


def _first_gank_of_alpha(tiny_db, rows):
    add_kills(tiny_db, rows, replace=True)
    con = _open(tiny_db)
    try:
        return team_early_game(con, "alpha", LATER)
    finally:
        con.close()


def test_a_jungler_kill_without_a_position_is_still_the_first_gank(tiny_db):
    early = _first_gank_of_alpha(
        tiny_db,
        [
            ("g1", 200.0, "alpha-jungle", "bravo-top", None, None, []),
            ("g1", 400.0, "alpha-mid", "bravo-mid", 0.50, 0.55, ["alpha-jungle"]),
        ],
    )
    # the gank is at 200 s, not at the positioned kill that follows it, and it has no region to count
    assert early.first_gank_games == 1
    assert early.first_gank_time_s == pytest.approx(200.0)
    assert _counts(early.first_gank) == dict.fromkeys(REGIONS, 0)
    # the other three games have a jungler and no kill, so only they are "no early gank"
    assert early.no_early_gank == 3
    assert [p.game_time_s for p in early.points] == [400.0]


def test_an_unpositioned_jungler_assist_is_the_first_gank(tiny_db):
    early = _first_gank_of_alpha(
        tiny_db,
        [
            ("g1", 100.0, "alpha-mid", "bravo-mid", None, None, ["alpha-jungle"]),
            ("g1", 300.0, "alpha-jungle", "bravo-top", 0.10, 0.50, []),
        ],
    )
    assert early.first_gank_time_s == pytest.approx(100.0)
    assert early.first_gank_games == 1
    assert sum(r.count for r in early.first_gank) == 0


def test_an_unpositioned_jungler_kill_after_the_window_is_no_gank(tiny_db):
    early = _first_gank_of_alpha(tiny_db, [("g1", 481.0, "alpha-jungle", "bravo-top", None, None, [])])
    assert early.first_gank_games == 0
    assert early.first_gank_time_s is None
    assert early.no_early_gank == 4


# One kill row seen by both teams: raw (x, y) in the game's own frame, and the region both teams must report.
SHARED_FIGHTS = [
    ((0.10, 0.50), "top"),
    ((0.30, 0.90), "top"),
    ((0.90, 0.50), "bot"),
    ((0.90, 0.30), "bot"),
    ((0.50, 0.55), "mid"),
    ((0.40, 0.70), "jungle"),
    ((0.05, 0.10), "base"),
    ((0.95, 0.90), "base"),
]


@pytest.mark.parametrize(("position", "region"), SHARED_FIGHTS)
@pytest.mark.parametrize("alpha_kills", [True, False])
def test_one_kill_lands_in_the_same_region_for_both_teams(tiny_db, position, region, alpha_kills):
    # g1 has Alpha on blue and Bravo on red, so the same row is a kill for one team and a death for the other.
    killer, victim = ("alpha-top", "bravo-top") if alpha_kills else ("bravo-top", "alpha-top")
    add_kills(tiny_db, [("g1", 100.0, killer, victim, *position, [])], replace=True)
    con = _open(tiny_db)
    try:
        alpha = team_early_game(con, "alpha", LATER)
        bravo = team_early_game(con, "bravo", LATER)
    finally:
        con.close()
    assert [p.region for p in alpha.points] == [p.region for p in bravo.points] == [region]
    assert {p.kind for p in alpha.points} != {p.kind for p in bravo.points}


def test_a_top_lane_fight_stays_top_for_the_red_team(tiny_db):
    add_kills(tiny_db, [("g1", 100.0, "alpha-top", "bravo-top", 0.10, 0.50, [])], replace=True)
    con = _open(tiny_db)
    try:
        alpha = team_early_game(con, "alpha", LATER)
        bravo = team_early_game(con, "bravo", LATER)
    finally:
        con.close()
    # Blue sees the kill at its raw point; red is reflected across the anti-diagonal, (u, v) -> (1 - v, 1 - u)
    (alpha_kill,) = alpha.points
    (bravo_death,) = bravo.points
    assert (alpha_kill.kind, alpha_kill.region) == ("kill", "top")
    assert (alpha_kill.u, alpha_kill.v) == pytest.approx((0.10, 0.50))
    assert (bravo_death.kind, bravo_death.region) == ("death", "top")
    assert (bravo_death.u, bravo_death.v) == pytest.approx((0.50, 0.90))


def test_red_side_points_are_drawn_from_the_blue_corner(con):
    bravo = team_early_game(con, "bravo", LATER)
    # Alpha's death at raw (0.9, 0.5) at 700 s is Bravo's kill, shown at (1 - 0.5, 1 - 0.9) = (0.5, 0.1)
    kill = next(p for p in bravo.points if p.kind == "kill" and p.game_time_s == 700.0)
    assert (kill.u, kill.v) == pytest.approx((0.5, 0.1))
    assert kill.region == "bot"
    # Bravo's own kills at 200 s and 700 s are both on the bot side, as they are for Alpha
    assert _counts(bravo.kill_regions) == {"top": 0, "mid": 0, "bot": 2, "jungle": 0, "base": 0}
    # Alpha's kill at raw (0.05, 0.10) at 900 s is Bravo's death in its own base, shown at (0.9, 0.95)
    base_death = next(p for p in bravo.points if p.game_time_s == 900.0)
    assert (base_death.kind, base_death.region) == ("death", "base")
    assert (base_death.u, base_death.v) == pytest.approx((0.9, 0.95))


def test_invalid_games_are_ignored(con):
    # g5 is invalid and holds an Alpha jungler kill at 60 s
    early = team_early_game(con, "alpha", LATER)
    assert early.games == 4
    assert 60.0 not in [p.game_time_s for p in early.points]


def test_games_from_as_of_onwards_do_not_count(con):
    early = team_early_game(con, "alpha", ProfileQuery(as_of=datetime(2025, 3, 15, tzinfo=UTC)))
    assert early.games == 2
    assert (early.first_blood.taken, early.first_blood.games) == (1, 2)
    assert early.first_blood_time_s == pytest.approx(150.0)
    assert early.first_gank_games == 2
    assert early.no_early_gank == 0
    assert {p.game_time_s for p in early.points} == {150.0, 200.0, 400.0, 480.0, 700.0, 900.0}


def test_since_patch_and_league_filters_use_the_same_games(con):
    since = team_early_game(con, "alpha", ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, tzinfo=UTC)))
    patch = team_early_game(con, "alpha", ProfileQuery(as_of=LATER.as_of, patches=("15.6",)))
    for early in (since, patch):
        assert early.games == 2
        assert [p.game_time_s for p in early.points] == [481.0]
        assert (early.first_blood.taken, early.first_blood.games) == (1, 1)
        assert early.first_gank_games == 0
        assert early.no_early_gank == 2
    assert team_early_game(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LEC",))).games == 0
    assert team_early_game(con, "alpha", ProfileQuery(as_of=LATER.as_of, leagues=("LCS",))).games == 4


def test_point_cap_samples_evenly_across_time_and_reports_the_total(tiny_db):
    rows = [("g1", i * 0.2, "alpha-top", "bravo-top", 0.5, 0.5, []) for i in range(1, 4401)]
    add_kills(tiny_db, rows, replace=True)
    con = _open(tiny_db)
    try:
        early = team_early_game(con, "alpha", LATER)
    finally:
        con.close()
    assert POINT_LIMIT == 4000
    assert early.points_total == 4400
    assert len(early.points) == 2200
    times = [p.game_time_s for p in early.points]
    assert times == sorted(times)
    # every second point in time order, so the late fights stay on the map
    assert times[0] == 0.2 and times[1] == pytest.approx(0.6)
    assert times[-1] > 870.0
    # the shares are computed from every kill in the window, not from the sampled list
    assert _counts(early.kill_regions)["mid"] == 4400


def test_points_below_the_cap_are_all_kept(con):
    early = team_early_game(con, "alpha", LATER)
    assert early.points_total == len(early.points) == 7


def test_kills_in_the_same_second_keep_their_event_order(tiny_db):
    rows = [
        ("g1", 100.0, "bravo-top", "alpha-top", 0.5, 0.5, []),
        ("g1", 100.0, "alpha-mid", "bravo-mid", 0.5, 0.5, []),
    ]
    add_kills(tiny_db, rows, replace=True)
    con = _open(tiny_db)
    try:
        early = team_early_game(con, "alpha", LATER)
    finally:
        con.close()
    # "alpha-mid" sorts before "bravo-top", but the Bravo kill came first in the feed
    assert early.first_blood_time_s is None
    assert early.first_blood.taken == 0 and early.first_blood.games == 1


def test_empty_window_gives_zero_games_and_null_times(con):
    early = team_early_game(con, "alpha", ProfileQuery(as_of=datetime(2025, 1, 1, tzinfo=UTC)))
    assert early is not None
    assert early.games == 0
    assert early.points == []
    assert (early.first_blood.taken, early.first_blood.games, early.first_blood.rate) == (0, 0, None)
    assert early.first_blood_time_s is None
    assert early.first_gank_games == 0 and early.no_early_gank == 0
    assert early.first_gank_time_s is None
    assert _counts(early.first_gank) == dict.fromkeys(REGIONS, 0)
    assert _counts(early.kill_regions) == dict.fromkeys(REGIONS, 0)


def test_unknown_team_is_none(con):
    assert team_early_game(con, "nobody", LATER) is None
