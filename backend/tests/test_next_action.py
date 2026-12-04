from datetime import UTC, datetime

import duckdb
import pytest

from planner.next_action import (
    MixtureWeights,
    Priors,
    TeamContext,
    Usage,
    load_priors,
    open_roles,
    popularity_baseline,
    predict,
)
from planner.profiles import ROLES, BanTendency, ChampionComfort
from planner.rules import PRESETS, GameDraft, PlayedAction

HARD = PRESETS["hard"]
WHEN = datetime(2025, 1, 1, tzinfo=UTC)
CHAMPS = ["aatrox", "ahri", "lee", "sejuani", "jinx", "thresh"]


def comfort(champion: str, value: float) -> ChampionComfort:
    return ChampionComfort(champion, champion.title(), 5, 3, 3.0, 0.6, value, WHEN)


def pool(**roles: list[tuple[str, float]]) -> dict[str, list[ChampionComfort]]:
    return {role: [comfort(c, v) for c, v in roles.get(role, [])] for role in ROLES}


def team(team_id: str, roles: dict | None = None, bans: list[BanTendency] | None = None) -> TeamContext:
    return TeamContext(team_id, "LCS", pool(**(roles or {})), bans or [])


EMPTY_PRIORS = Priors(league={}, overall=Usage({}, {}), role_share={})


def game_at_pick(actions: list[PlayedAction] | None = None) -> GameDraft:
    """A game whose six opening bans are done, so the next step is the first drafter's first pick."""
    bans = [PlayedAction("ban", "a" if i % 2 == 0 else "b", f"banned{i}") for i in range(6)]
    return GameDraft(1, "a", "b", "a", tuple(bans + (actions or [])))


def test_probabilities_sum_to_one_over_legal_champions():
    result = predict(game_at_pick(), [], 3, HARD, team("a"), team("b"), EMPTY_PRIORS, CHAMPS)
    assert {c for c, _ in result} == set(CHAMPS)
    assert sum(p for _, p in result) == pytest.approx(1.0)


def test_locked_and_used_champions_get_no_probability():
    earlier = GameDraft(1, "a", "b", "a", (PlayedAction("pick", "b", "jinx"),))
    game = GameDraft(2, "a", "b", "a", game_at_pick().actions)
    result = dict(predict(game, [earlier], 3, HARD, team("a"), team("b"), EMPTY_PRIORS, CHAMPS + ["banned0"]))
    assert "jinx" not in result and "banned0" not in result


def test_pick_prefers_comfort_in_open_roles():
    roles = {"top": [("aatrox", 0.9)], "jungle": [("lee", 0.5)]}
    w = MixtureWeights(team=1.0, league=0.0, overall=0.0)
    first = predict(game_at_pick(), [], 3, HARD, team("a", roles), team("b"), EMPTY_PRIORS, CHAMPS, w)
    assert first[0][0] == "aatrox"
    # Once Alpha has a top laner (a champion only ever played top), Aatrox no longer fills an open role.
    shares = Priors(league={}, overall=Usage({}, {}), role_share={"ahri": {"top": 1.0}})
    later = game_at_pick([PlayedAction("pick", "a", "ahri"), PlayedAction("pick", "b", "jinx"),
                          PlayedAction("pick", "b", "thresh")])
    second = predict(later, [], 3, HARD, team("a", roles), team("b"), shares, CHAMPS, w)
    assert second[0][0] == "lee"


def test_ban_targets_opponent_comfort():
    game = GameDraft(1, "a", "b", "a")
    w = MixtureWeights(team=1.0, league=0.0, overall=0.0, own_bans=0.0)
    result = predict(game, [], 3, HARD, team("a"), team("b", {"mid": [("ahri", 0.95)]}), EMPTY_PRIORS, CHAMPS, w)
    assert result[0][0] == "ahri"


def test_prediction_falls_back_when_team_has_no_available_history():
    priors = Priors(league={"LCS": Usage({"jinx": 10.0}, {})}, overall=Usage({"thresh": 5.0}, {}), role_share={})
    result = dict(predict(game_at_pick(), [], 3, HARD, team("a"), team("b"), priors, CHAMPS))
    assert result["jinx"] > result["thresh"] > result["aatrox"] > 0


def test_open_roles_assigns_flex_pick_to_best_free_role():
    shares = {"sejuani": {"top": 0.3, "jungle": 0.7}, "aatrox": {"top": 1.0}}
    assert open_roles(["aatrox", "sejuani"], pool(), shares) == ("mid", "bot", "support")
    # Comfort counts too: a player comfortable on Sejuani top keeps the top role despite the jungle share.
    assert open_roles(["sejuani"], pool(top=[("sejuani", 0.9)]), shares) == ("jungle", "mid", "bot", "support")


def test_baseline_ranks_by_overall_usage():
    priors = Priors(league={}, overall=Usage({"thresh": 3.0, "jinx": 9.0}, {}), role_share={})
    result = popularity_baseline(game_at_pick(), [], 3, HARD, priors, CHAMPS)
    assert [c for c, _ in result[:2]] == ["jinx", "thresh"]


def test_load_priors_respects_as_of(tiny_db):
    con = duckdb.connect(str(tiny_db), read_only=True)
    try:
        march = load_priors(con, datetime(2025, 3, 1, 11, 0, tzinfo=UTC))
        june = load_priors(con, datetime(2025, 6, 1, tzinfo=UTC))
    finally:
        con.close()
    # Only g1 started before 11:00 on 2025-03-01: its 10 picks, and nothing from later games.
    assert set(march.overall.picks) == {f"c{i}" for i in (7, 8, 9, 10, 11, 12, 17, 18, 19, 20)}
    assert "c49" in june.overall.picks and "LCS" in june.league
    assert june.role_share["c10"] == {"jungle": 1.0}
