import re

import pytest

from planner.profiles import ROLES
from planner.rules import PRESETS, STANDARD_ORDER, GameDraft, PlayedAction
from planner.simulator import (
    Candidate,
    SeriesState,
    SimTeam,
    avail_for,
    candidates_for,
    locked_for,
    plan,
    simulate,
)

HARD = PRESETS["hard"]


def team(team_id: str, comfort: dict[str, dict[str, float]]) -> SimTeam:
    """A team whose pick and ban weights are flat over every champion it knows."""
    champions = {c for pool in comfort.values() for c in pool}
    flat = {c: 1.0 for c in champions}
    return SimTeam(team_id, comfort, flat, flat)


def pools(prefix: str, value: float = 0.5, depth: int = 3) -> dict[str, dict[str, float]]:
    return {role: {f"{prefix}-{role}-{i}": value - i * 0.05 for i in range(depth)} for role in ROLES}


def state(**kwargs) -> SeriesState:
    return SeriesState(**{"best_of": 3, "preset": HARD, "us": "u", "them": "t", **kwargs})


def test_avail_counts_missing_second_champion_as_zero():
    lonely = team("t", {"mid": {"a": 0.8}})
    assert avail_for(lonely, "mid", set()) == pytest.approx(0.4)
    assert avail_for(lonely, "mid", {"a"}) == 0.0
    assert avail_for(lonely, "top", set()) == 0.0


def test_objective_weights_games_by_play_probability():
    shared = pools("x")
    same = team("t", shared)
    objective, _ = simulate(state(), team("u", shared), same, playouts=8, seed=1)
    assert objective == pytest.approx(0.0)

    hollow = {**shared, "mid": {}}
    objective, means = simulate(state(), team("u", shared), team("t", hollow), playouts=8, seed=1)
    probabilities = {1: 1.0, 2: 1.0, 3: 0.5}
    expected = sum(p * means[("us", "mid", g)] for g, p in probabilities.items())
    assert objective == pytest.approx(expected)


def star_mid_team() -> SimTeam:
    """Many equally strong top laners, but a single comfortable mid champion."""
    theirs = pools("t", 0.3)
    theirs["top"] = {f"top{i}": 0.9 for i in range(8)}
    theirs["mid"] = {"star": 0.85}
    return team("t", theirs)


def deciding_game() -> SeriesState:
    played = (GameDraft(1, "u", "t", "u"), GameDraft(2, "u", "t", "t"))
    return state(previous=played, winners=("u", "t"))


def test_banning_their_only_comfort_pick_has_positive_gain():
    # In the deciding game nothing is saved for later, so removing their only mid comfort pick must help;
    # comfort-greedy bans would spend every ban on the equally strong top laners instead.
    us = team("u", pools("u"))
    base, _ = simulate(deciding_game(), us, star_mid_team(), playouts=16, seed=3)
    banned, _ = simulate(deciding_game(), us, star_mid_team(), playouts=16, seed=3, candidate=Candidate("ban", "star"))
    assert banned > base


def test_banning_early_can_keep_a_champion_alive_for_later_games():
    # Fearless twist: a ban in game 1 does not lock the champion, so it may still be picked in games 2 and 3.
    us = team("u", pools("u"))
    _, base = simulate(state(), us, star_mid_team(), playouts=32, seed=3)
    _, banned = simulate(state(), us, star_mid_team(), playouts=32, seed=3, candidate=Candidate("ban", "star"))
    assert banned[("them", "mid", 2)] >= base[("them", "mid", 2)]


def test_save_reserves_until_next_game():
    ours = pools("u", 0.3)
    ours["top"] = {"ace": 0.9, "backup": 0.5}
    us, them = team("u", ours), team("t", pools("t"))
    _, base = simulate(state(), us, them, playouts=16, seed=5)
    _, saved = simulate(state(), us, them, playouts=16, seed=5, candidate=Candidate("save", "ace"))
    assert saved[("us", "top", 2)] > base[("us", "top", 2)]


def test_soft_preset_locks_only_the_picking_team():
    picks = {"us": ["ahri"], "them": ["zed"]}
    assert locked_for(PRESETS["soft"], 3, picks, "them", 2) == {"zed"}
    assert locked_for(PRESETS["hard"], 3, picks, "them", 2) == {"ahri", "zed"}
    assert locked_for(PRESETS["off"], 3, picks, "them", 2) == set()
    assert locked_for(PRESETS["hard-final-reset"], 3, picks, "them", 3) == set()


def test_no_save_in_last_game():
    games = (GameDraft(1, "u", "t", "u"), GameDraft(2, "u", "t", "t"))
    last = state(previous=games, winners=("u", "t"))
    kinds = {c.kind for c in candidates_for(last, team("u", pools("u")), team("t", pools("t")))}
    assert "save" not in kinds and kinds


def full_draft(first: str, second: str) -> tuple[PlayedAction, ...]:
    actions = []
    for i, step in enumerate(STANDARD_ORDER):
        side = first if step.drafter == "first" else second
        actions.append(PlayedAction(step.action, side, f"{step.action}-{side}-{i}"))
    return tuple(actions)


def test_complete_current_game_offers_only_saves():
    current = GameDraft(1, "u", "t", "u", full_draft("u", "t"))
    found = candidates_for(state(current=current), team("u", pools("u")), team("t", pools("t")))
    assert found and {c.kind for c in found} == {"save"}


def test_same_seed_gives_same_plan():
    us, them = team("u", pools("u")), team("t", pools("t", 0.6))
    first = plan(state(), us, them, playouts=8, seed=11)
    second = plan(state(), us, them, playouts=8, seed=11)
    assert first.games == second.games
    assert first.recommendations == second.recommendations


def test_reasons_name_side_role_game_and_percent():
    result = plan(deciding_game(), team("u", pools("u")), star_mid_team(), playouts=16, seed=3)
    assert result.recommendations
    pattern = re.compile(r"^(Our|Their) \w+ comfort in game \d: [+−](\d+|<1)%$")
    for recommendation in result.recommendations:
        assert recommendation.reasons
        assert any(pattern.match(reason) for reason in recommendation.reasons)
