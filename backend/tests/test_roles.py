import random

from planner.ingest.feeds import PlayerGameSignals
from planner.ingest.roles import ROLES, RosterSlot, assign_roles, detect_game_roles, lane_distances

SIZE = 15000.0
# Typical early positions per role for the blue side.
SPOTS = {"top": (1500.0, 12000.0), "jungle": (4000.0, 8500.0), "mid": (6500.0, 6700.0), "bot": (11500.0, 1500.0), "support": (11000.0, 1800.0)}


def signals(game_id, player_id, role, *, support_item=None, scuttles=None, pos=None):
    return PlayerGameSignals(
        game_id=game_id,
        team_id="t1",
        player_id=player_id,
        bought_support_item=(role == "support") if support_item is None else support_item,
        scuttle_kills=(2 if role == "jungle" else 0) if scuttles is None else scuttles,
        early_positions=(pos or SPOTS[role],),
    )


def team(game_id="g1", order=ROLES):
    return [signals(game_id, f"p-{role}", role) for role in order]


def test_lane_distances_for_corners():
    top = lane_distances(1000, 14000, SIZE)
    bot = lane_distances(14000, 1000, SIZE)
    assert min(top, key=top.get) == "top"
    assert min(bot, key=bot.get) == "bot"
    assert lane_distances(7500, 7500, SIZE)["mid"] == 0


def test_detect_assigns_all_five_roles():
    assert detect_game_roles(team(), SIZE) == {f"p-{role}": role for role in ROLES}


def test_box_score_beats_support_item():
    # The bot laner bought the support item by mistake; the box score still shows who supported.
    sigs = [
        PlayerGameSignals("g1", "t1", f"p-{r}", r == "bot", 0, (SPOTS[r],),
                          minion_kills={"top": 250, "jungle": 30, "mid": 260, "bot": 280, "support": 25}[r],
                          neutral_kills={"jungle": 190}.get(r, 5))
        for r in ROLES
    ]
    assert detect_game_roles(sigs, SIZE) == {f"p-{role}": role for role in ROLES}


def test_jungler_with_fewer_minions_than_support_is_still_jungle():
    sigs = [
        PlayerGameSignals("g1", "t1", f"p-{r}", False, 0, (SPOTS[r],),
                          minion_kills={"top": 250, "jungle": 22, "mid": 260, "bot": 280, "support": 37}[r],
                          neutral_kills={"jungle": 210, "top": 24}.get(r, 3))
        for r in ROLES
    ]
    assert detect_game_roles(sigs, SIZE) == {f"p-{role}": role for role in ROLES}


def test_detect_returns_none_without_unique_support_item():
    no_support = [signals("g1", f"p-{r}", r, support_item=False) for r in ROLES]
    two_supports = [signals("g1", f"p-{r}", r, support_item=r in ("bot", "support")) for r in ROLES]
    assert detect_game_roles(no_support, SIZE) is None
    assert detect_game_roles(two_supports, SIZE) is None
    assert detect_game_roles(team()[:4], SIZE) is None


def slots(game_id, players, team_id="t1"):
    return [RosterSlot(game_id, team_id, p, i) for i, p in enumerate(players)]


def test_modal_role_overrides_one_noisy_game():
    games = [f"g{i}" for i in range(5)]
    rosters = [row for g in games for row in slots(g, ["a", "b"])]
    detections = {(g, "a"): "top" for g in games} | {(g, "b"): "bot" for g in games}
    detections[("g4", "a")] = "bot"
    detections[("g4", "b")] = "top"
    result = assign_roles(rosters, detections)
    assert {result[(g, "a")] for g in games} == {("top", "modal")}
    assert {result[(g, "b")] for g in games} == {("bot", "modal")}


def test_conflict_falls_back_to_game_detection_then_slot():
    # "a" and "b" are both modally mid; in g9 only "b" has its own detection (top).
    rosters = slots("g1", ["a"]) + slots("g2", ["b"]) + slots("g3", ["b"]) + slots("g9", ["a", "b", "c"])
    detections = {("g1", "a"): "mid", ("g2", "b"): "mid", ("g3", "b"): "mid", ("g9", "b"): "top"}
    result = assign_roles(rosters, detections)
    assert result[("g9", "b")] == ("top", "game")
    # "a" is still a conflict and "c" has no detections: they take the free roles in slot order.
    assert result[("g9", "a")] == ("jungle", "slot")
    assert result[("g9", "c")] == ("mid", "slot")


def test_every_team_game_gets_five_distinct_roles():
    rng = random.Random(20261203)
    players = [f"p{i}" for i in range(8)]
    rosters, detections = [], {}
    for g in range(50):
        game_id = f"g{g}"
        five = rng.sample(players, 5)
        rosters += slots(game_id, five)
        for p in five:
            if rng.random() < 0.7:
                detections[(game_id, p)] = rng.choice(ROLES)
    result = assign_roles(rosters, detections)
    for g in range(50):
        roles = [role for (game_id, _), (role, _) in result.items() if game_id == f"g{g}"]
        assert sorted(roles) == sorted(ROLES)
