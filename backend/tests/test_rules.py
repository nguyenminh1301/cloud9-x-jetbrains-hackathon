from __future__ import annotations

import pytest

from planner.rules import (
    PRESETS,
    STANDARD_ORDER,
    GameDraft,
    IllegalAction,
    PlayedAction,
    apply,
    legal_champions,
    locked_champions,
    step_at,
)


def played_game(game_number: int, picks_a: list[str], picks_b: list[str]) -> GameDraft:
    """A finished game where team a (blue) picked picks_a and team b (red) picked picks_b."""
    actions = tuple(PlayedAction("pick", "a", c) for c in picks_a) + tuple(
        PlayedAction("pick", "b", c) for c in picks_b
    )
    return GameDraft(game_number, "a", "b", "a", actions)


def fresh_game(game_number: int, first: str = "a") -> GameDraft:
    return GameDraft(game_number, "a", "b", first)


def test_standard_order_has_ten_bans_and_ten_picks_in_fearless_pattern():
    assert "".join(s.action[0] for s in STANDARD_ORDER) == "bbbbbbppppppbbbbpppp"
    assert "".join(s.drafter[0].upper() for s in STANDARD_ORDER) == "FSFSFSFSSFFSSFSFSFFS"
    assert [s.seq for s in STANDARD_ORDER] == list(range(1, 21))


def test_order_follows_first_drafter_not_side():
    game = GameDraft(1, "blue", "red", "red")
    assert step_at(game, 0)[1] == "red"
    assert step_at(game, 1)[1] == "blue"
    assert step_at(game, 6)[1] == "red"


def test_hard_locks_both_teams_picks():
    previous = [played_game(1, ["c1"], ["c2"])]
    for team in ("a", "b"):
        assert locked_champions(PRESETS["hard"], 3, previous, team, 2) == {"c1", "c2"}


def test_soft_locks_only_own_picks():
    previous = [played_game(1, ["c1"], ["c2"])]
    assert locked_champions(PRESETS["soft"], 3, previous, "a", 2) == {"c1"}
    assert locked_champions(PRESETS["soft"], 3, previous, "b", 2) == {"c2"}


def test_off_locks_nothing():
    previous = [played_game(1, ["c1"], ["c2"])]
    assert locked_champions(PRESETS["off"], 3, previous, "a", 2) == frozenset()


def test_final_game_reset_only_in_last_possible_game():
    preset = PRESETS["hard-final-reset"]
    previous = [played_game(1, ["c1"], ["c2"]), played_game(2, ["c3"], ["c4"])]
    assert locked_champions(preset, 3, previous, "a", 3) == frozenset()
    assert locked_champions(preset, 5, previous, "a", 5) == frozenset()
    assert locked_champions(preset, 5, previous, "a", 3) == {"c1", "c2", "c3", "c4"}
    assert locked_champions(PRESETS["hard"], 3, previous, "a", 3) == {"c1", "c2", "c3", "c4"}


def test_bans_are_not_locked_by_fearless():
    previous = [GameDraft(1, "a", "b", "a", (PlayedAction("ban", "a", "c9"),))]
    assert locked_champions(PRESETS["hard"], 3, previous, "a", 2) == frozenset()
    game = fresh_game(2)
    for _ in range(6):
        game = apply(PRESETS["hard"], 3, previous, game, f"x{len(game.actions)}")
    assert "c9" in legal_champions(PRESETS["hard"], 3, previous, game, ["c9", "c1"])


def test_cannot_ban_a_champion_locked_for_both():
    previous = [played_game(1, ["c1"], ["c2"])]
    game = fresh_game(2)
    assert legal_champions(PRESETS["hard"], 3, previous, game, ["c1", "c3"]) == {"c3"}
    with pytest.raises(IllegalAction, match="c1"):
        apply(PRESETS["hard"], 3, previous, game, "c1")


def test_soft_ban_allows_champion_locked_for_one_team_only():
    previous = [played_game(1, ["c1"], ["c2"])]
    assert legal_champions(PRESETS["soft"], 3, previous, fresh_game(2), ["c1", "c3"]) == {"c1", "c3"}


def test_pick_excludes_locked_champions_for_the_acting_team_only():
    previous = [played_game(1, ["c1"], ["c2"])]
    game = fresh_game(2)
    for i in range(6):
        game = apply(PRESETS["soft"], 3, previous, game, f"x{i}")
    # Step 7 is a pick by the first drafter (a), who picked c1 earlier; c2 is free for a.
    assert legal_champions(PRESETS["soft"], 3, previous, game, ["c1", "c2"]) == {"c2"}


def test_apply_rejects_repeat_and_names_champion():
    game = apply(PRESETS["hard"], 3, [], fresh_game(1), "c7")
    with pytest.raises(IllegalAction, match="c7"):
        apply(PRESETS["hard"], 3, [], game, "c7")


def test_apply_after_twenty_steps_raises():
    game = fresh_game(1)
    for i in range(20):
        game = apply(PRESETS["hard"], 3, [], game, f"c{i}")
    assert len(game.actions) == 20
    assert step_at(game, 20) is None
    assert legal_champions(PRESETS["hard"], 3, [], game, ["z"]) == frozenset()
    with pytest.raises(IllegalAction):
        apply(PRESETS["hard"], 3, [], game, "z")
