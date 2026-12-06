from datetime import UTC, datetime

import duckdb
import pytest
from tendencyfactory import ROSTER, add_game, rename_champions, write_drafts

from planner.profiles import ProfileQuery
from planner.tendencies import team_tendencies

LATER = ProfileQuery(as_of=datetime(2025, 6, 1, tzinfo=UTC))


def tendencies_of(db_path, team_id="alpha", query=LATER):
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        return team_tendencies(con, team_id, query)
    finally:
        con.close()


@pytest.fixture
def drafted_db(tiny_db):
    write_drafts(tiny_db)
    return tiny_db


def as_tuples(items):
    return [(i.champion_id, i.games, i.of) for i in items]


def test_first_pick_when_drafting_first(drafted_db):
    result = tendencies_of(drafted_db)
    assert result.games == 4
    # Alpha drafts first in g1, g2 and g3: c1 twice, c2 once
    assert as_tuples(result.first_picks_drafting_first) == [("c1", 2, 3), ("c2", 1, 3)]
    assert result.first_picks_drafting_first[0].champion_name == "Champion c1"


def test_first_pick_when_drafting_second(drafted_db):
    result = tendencies_of(drafted_db)
    # In g4 Bravo drafts first and picks c11, yet Alpha's own first pick is c3
    assert as_tuples(result.first_picks_drafting_second) == [("c3", 1, 1)]
    bravo = tendencies_of(drafted_db, "bravo")
    assert as_tuples(bravo.first_picks_drafting_first) == [("c11", 1, 1)]
    assert as_tuples(bravo.first_picks_drafting_second) == [("c11", 3, 3)]


def test_last_pick_is_the_final_pick_of_each_game(drafted_db):
    result = tendencies_of(drafted_db)
    assert as_tuples(result.last_picks) == [("c5", 3, 4), ("c6", 1, 4)]
    # bans never count: the game's final ban belongs to nobody's picks
    bravo = tendencies_of(drafted_db, "bravo")
    assert as_tuples(bravo.last_picks) == [("c15", 4, 4)]


def test_flex_champion_is_one_played_in_two_roles(drafted_db):
    result = tendencies_of(drafted_db)
    assert [f.champion_id for f in result.flex_picks] == ["c7"]
    flex = result.flex_picks[0]
    assert flex.champion_name == "Champion c7"
    assert [(r.role, r.games) for r in flex.roles] == [("mid", 2), ("top", 1)]
    # c8 is always played jungle and so is not flex
    assert "c8" not in {f.champion_id for f in result.flex_picks}


def test_role_that_changes_during_the_window_is_flex_only_while_both_roles_are_inside(drafted_db):
    # g3 is where c7 moves to top; before it c7 was only ever played mid
    before = tendencies_of(drafted_db, query=ProfileQuery(as_of=datetime(2025, 3, 15, tzinfo=UTC)))
    assert before.flex_picks == []
    since = tendencies_of(
        drafted_db, query=ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, tzinfo=UTC))
    )
    assert since.flex_picks == []


def test_pocket_pick_is_at_most_three_games_all_won_with_two_wins(drafted_db):
    result = tendencies_of(drafted_db)
    assert len(result.pocket_picks) == 1
    pocket = result.pocket_picks[0]
    assert (pocket.player_id, pocket.player_name, pocket.role) == ("alpha-bot", "Alpha-Bot", "bot")
    assert (pocket.champion_id, pocket.champion_name) == ("c9", "Champion c9")
    assert (pocket.games, pocket.wins) == (2, 2)
    # c10 has four games and two wins; c12 has three games and a loss
    assert {"c10", "c12"}.isdisjoint(p.champion_id for p in result.pocket_picks)


def test_four_games_or_a_single_win_is_not_a_pocket_pick(tiny_db):
    roster = [
        *(("g1", "alpha", "bot", "c9"), ("g2", "alpha", "bot", "c9"), ("g3", "alpha", "bot", "c9")),
        *((g, "alpha", "support", "c10") for g in ("g1", "g2", "g3", "g4")),
        ("g1", "alpha", "top", "c12"),
    ]
    write_drafts(tiny_db, roster=roster)
    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("UPDATE games SET winner_team_id = 'alpha'")
    finally:
        con.close()
    result = tendencies_of(tiny_db)
    # c9: three games, three wins; c10: four wins is too many games; c12: one win is too few
    assert [(p.champion_id, p.games, p.wins) for p in result.pocket_picks] == [("c9", 3, 3)]


def test_games_from_as_of_onwards_do_not_count(drafted_db):
    result = tendencies_of(drafted_db, query=ProfileQuery(as_of=datetime(2025, 3, 15, tzinfo=UTC)))
    assert result.games == 2
    assert as_tuples(result.first_picks_drafting_first) == [("c1", 2, 2)]
    assert result.first_picks_drafting_second == []
    assert as_tuples(result.last_picks) == [("c5", 1, 2), ("c6", 1, 2)]
    # c9 keeps one won game only, below the two wins a pocket pick needs
    assert result.pocket_picks == []


def test_patch_and_league_filters_use_the_same_games(drafted_db):
    patch = tendencies_of(drafted_db, query=ProfileQuery(as_of=LATER.as_of, patches=("15.6",)))
    assert patch.games == 2
    assert as_tuples(patch.first_picks_drafting_first) == [("c2", 1, 1)]
    assert as_tuples(patch.first_picks_drafting_second) == [("c3", 1, 1)]
    nothing = tendencies_of(drafted_db, query=ProfileQuery(as_of=LATER.as_of, leagues=("LEC",)))
    assert nothing.games == 0


def test_empty_window_gives_empty_lists(drafted_db):
    result = tendencies_of(drafted_db, query=ProfileQuery(as_of=datetime(2025, 1, 1, tzinfo=UTC)))
    assert result is not None
    assert result.games == 0
    assert result.first_picks_drafting_first == []
    assert result.first_picks_drafting_second == []
    assert result.last_picks == []
    assert result.flex_picks == []
    assert result.pocket_picks == []


def test_unknown_team_is_none(drafted_db):
    assert tendencies_of(drafted_db, "nobody") is None


def test_invalid_games_are_ignored(drafted_db):
    # g5 is invalid; give it a draft that would change every list if it counted
    con = duckdb.connect(str(drafted_db))
    try:
        con.execute("INSERT INTO draft_actions VALUES ('g5', 1, 'pick', 'alpha', 'c30')")
    finally:
        con.close()
    result = tendencies_of(drafted_db)
    assert result.games == 4
    assert "c30" not in {p.champion_id for p in result.first_picks_drafting_first + result.last_picks}


def test_games_without_an_observed_pick_still_count_toward_every_total(drafted_db):
    # one game Alpha opens and one Bravo opens, each with bans only
    add_game(drafted_db, "x1", "2025-05-02T10:00:00Z", "alpha", [], bans=[("alpha", "c40"), ("bravo", "c41")])
    add_game(drafted_db, "x2", "2025-05-03T10:00:00Z", "bravo", [], bans=[("bravo", "c41"), ("alpha", "c40")])
    result = tendencies_of(drafted_db)
    assert result.games == 6
    assert as_tuples(result.first_picks_drafting_first) == [("c1", 2, 4), ("c2", 1, 4)]
    assert as_tuples(result.first_picks_drafting_second) == [("c3", 1, 2)]
    assert as_tuples(result.last_picks) == [("c5", 3, 6), ("c6", 1, 6)]


def test_unknown_first_drafter_is_not_inferred_from_the_first_action(drafted_db):
    add_game(
        drafted_db,
        "x1",
        "2025-05-02T10:00:00Z",
        None,
        [("alpha", "c30"), ("bravo", "c31"), ("alpha", "c32")],
    )
    result = tendencies_of(drafted_db)
    assert result.games == 5
    # the game is in neither draft-order split, so those totals are unchanged
    assert as_tuples(result.first_picks_drafting_first) == [("c1", 2, 3), ("c2", 1, 3)]
    assert as_tuples(result.first_picks_drafting_second) == [("c3", 1, 1)]
    # it still counts for the last picks
    assert as_tuples(result.last_picks) == [("c5", 3, 5), ("c32", 1, 5), ("c6", 1, 5)]
    bravo = tendencies_of(drafted_db, "bravo")
    assert as_tuples(bravo.first_picks_drafting_first) == [("c11", 1, 1)]
    assert as_tuples(bravo.first_picks_drafting_second) == [("c11", 3, 3)]
    assert as_tuples(bravo.last_picks) == [("c15", 4, 5), ("c31", 1, 5)]


def test_an_unidentified_first_or_last_pick_is_not_replaced_by_another_pick(drafted_db):
    add_game(
        drafted_db,
        "x1",
        "2025-05-02T10:00:00Z",
        "alpha",
        [("alpha", None), ("alpha", "c30"), ("alpha", "c31"), ("alpha", None)],
    )
    result = tendencies_of(drafted_db)
    assert as_tuples(result.first_picks_drafting_first) == [("c1", 2, 4), ("c2", 1, 4)]
    assert as_tuples(result.last_picks) == [("c5", 3, 5), ("c6", 1, 5)]


def test_the_substitute_role_does_not_make_a_champion_flex(tiny_db):
    roster = [*ROSTER, ("g2", "alpha", "substitute", "c8"), ("g4", "alpha", "substitute", "c7")]
    write_drafts(tiny_db, roster=roster)
    result = tendencies_of(tiny_db)
    assert [f.champion_id for f in result.flex_picks] == ["c7"]
    assert [(r.role, r.games) for r in result.flex_picks[0].roles] == [("mid", 2), ("top", 1)]


def test_a_missing_role_does_not_make_a_champion_flex(tiny_db):
    write_drafts(tiny_db, roster=[*ROSTER, ("g4", "alpha", "top", "c8")])
    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("UPDATE roster SET role = NULL WHERE game_id = 'g4' AND champion_id = 'c8'")
    finally:
        con.close()
    result = tendencies_of(tiny_db)
    assert [f.champion_id for f in result.flex_picks] == ["c7"]


def test_a_loss_with_no_assigned_role_disqualifies_a_pocket_pick(tiny_db):
    # Alpha-Bot wins on c9 in g1 and g3 and loses in g2, where no role was assigned
    write_drafts(tiny_db, roster=[*ROSTER, ("g2", "alpha", "bot", "c9")])
    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("UPDATE roster SET role = NULL WHERE game_id = 'g2' AND player_id = 'alpha-bot'")
    finally:
        con.close()
    result = tendencies_of(tiny_db)
    assert result.pocket_picks == []


def test_a_pocket_pick_whose_games_all_lack_a_role_is_kept_with_no_role(tiny_db):
    write_drafts(tiny_db, roster=[("g1", "alpha", "bot", "c9"), ("g3", "alpha", "bot", "c9")])
    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("UPDATE roster SET role = NULL")
    finally:
        con.close()
    pockets = tendencies_of(tiny_db).pocket_picks
    assert [(p.champion_id, p.role, p.games, p.wins) for p in pockets] == [("c9", None, 2, 2)]


def test_a_pocket_pick_played_only_as_substitute_is_kept_with_that_label(tiny_db):
    write_drafts(tiny_db, roster=[("g1", "alpha", "substitute", "c9"), ("g3", "alpha", "substitute", "c9")])
    result = tendencies_of(tiny_db)
    assert [(p.champion_id, p.role, p.games, p.wins) for p in result.pocket_picks] == [("c9", "substitute", 2, 2)]
    # the label is a display role only: it never makes the champion flex
    assert result.flex_picks == []


def test_a_playing_role_wins_over_the_substitute_label_for_a_pocket_pick(tiny_db):
    write_drafts(tiny_db, roster=[("g1", "alpha", "bot", "c9"), ("g3", "alpha", "bot", "c9")])
    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("UPDATE roster SET role = 'substitute' WHERE game_id = 'g1'")
    finally:
        con.close()
    pockets = tendencies_of(tiny_db).pocket_picks
    assert [(p.champion_id, p.role, p.games, p.wins) for p in pockets] == [("c9", "bot", 2, 2)]


def test_pick_lists_are_capped_at_five_and_ties_sort_by_name_not_id(tiny_db):
    # names run opposite to ids: c25 sorts first and c20 last
    rename_champions(tiny_db, {f"c{20 + n}": f"{'FEDCBA'[n]} champion" for n in range(6)})
    write_drafts(tiny_db, picks={}, roster=[])
    for number in range(6):
        pick = f"c{20 + number}"
        add_game(tiny_db, f"x{number}", f"2025-05-{number + 2:02d}T10:00:00Z", "alpha", [("alpha", pick)])
        add_game(
            tiny_db, f"y{number}", f"2025-05-{number + 10:02d}T10:00:00Z", "bravo", [("bravo", "c11"), ("alpha", pick)]
        )
    result = tendencies_of(tiny_db)
    expected = ["c25", "c24", "c23", "c22", "c21"]
    # g1, g2 and g3 add Alpha-opened games without a pick; g4 adds a Bravo-opened one
    assert [(p.champion_id, p.games, p.of) for p in result.first_picks_drafting_first] == [(c, 1, 9) for c in expected]
    assert [(p.champion_id, p.games, p.of) for p in result.first_picks_drafting_second] == [(c, 1, 7) for c in expected]
    assert [(p.champion_id, p.games, p.of) for p in result.last_picks] == [(c, 2, 16) for c in expected]
    assert result.first_picks_drafting_first[0].champion_name == "A champion"


def test_flex_picks_are_capped_at_five_ranked_by_games_then_name(tiny_db):
    rename_champions(tiny_db, {f"c{20 + n}": f"{'FEDCBAZ'[n]} champion" for n in range(7)})
    # c26 is flex in all three games; c20 to c25 in two games each, which ties them across the cutoff
    roster = [
        *(("g1", "alpha", "mid", f"c{20 + n}") for n in range(6)),
        *(("g2", "alpha", "top", f"c{20 + n}") for n in range(6)),
        ("g1", "alpha", "mid", "c26"),
        ("g2", "alpha", "top", "c26"),
        ("g3", "alpha", "mid", "c26"),
    ]
    write_drafts(tiny_db, roster=roster)
    result = tendencies_of(tiny_db)
    assert [f.champion_id for f in result.flex_picks] == ["c26", "c25", "c24", "c23", "c22"]


def test_pocket_picks_are_capped_at_five_ranked_by_games_then_name(tiny_db):
    rename_champions(tiny_db, {f"c{20 + n}": f"{'FEDCBA'[n]} champion" for n in range(6)})
    # Alpha wins g1 and g3, so each of the six champions is a two-game, two-win pocket tied across the cutoff
    roster = [*((game, "alpha", "bot", f"c{20 + n}") for n in range(6) for game in ("g1", "g3"))]
    write_drafts(tiny_db, roster=roster)
    result = tendencies_of(tiny_db)
    assert [(p.champion_id, p.games) for p in result.pocket_picks] == [
        ("c25", 2), ("c24", 2), ("c23", 2), ("c22", 2), ("c21", 2)
    ]


def test_a_game_starting_exactly_at_as_of_is_excluded(drafted_db):
    # g3 starts at this instant
    result = tendencies_of(drafted_db, query=ProfileQuery(as_of=datetime(2025, 4, 1, 10, tzinfo=UTC)))
    assert result.games == 2
    just_after = tendencies_of(drafted_db, query=ProfileQuery(as_of=datetime(2025, 4, 1, 10, 0, 1, tzinfo=UTC)))
    assert just_after.games == 3


def test_a_game_starting_exactly_at_since_is_included(drafted_db):
    result = tendencies_of(
        drafted_db, query=ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, 10, tzinfo=UTC))
    )
    assert result.games == 2
    just_after = tendencies_of(
        drafted_db, query=ProfileQuery(as_of=LATER.as_of, since=datetime(2025, 4, 1, 10, 0, 1, tzinfo=UTC))
    )
    assert just_after.games == 1
