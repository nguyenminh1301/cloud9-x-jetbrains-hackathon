from datetime import datetime, timedelta, timezone

from planner.ingest.feeds import read_feed

from feedfactory import (
    box_score,
    clock_started,
    draft,
    envelope,
    feed_ended,
    feed_started,
    final_state,
    game_state,
    npc_kill,
    player_seen,
    purchase,
    rolled_back_game,
    started_game,
    write_feed,
)

BASE = datetime(2025, 3, 1, 12, 0, tzinfo=timezone.utc)
CHAMPS = [f"c{i}" for i in range(1, 21)]


def at(seconds: float) -> str:
    return (BASE + timedelta(seconds=seconds)).isoformat().replace("+00:00", "Z")


def one_game_session(game_id: str = "g1", extra: list[dict] | None = None) -> list[dict]:
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game(game_id)]),
        envelope(3, at(20), [clock_started(game_id)]),
        *(extra or []),
        envelope(99, at(3000), [final_state("s1", [game_state(game_id, draft(game_id, "blue", "red", CHAMPS))])]),
        envelope(100, at(3001), [feed_ended()]),
    ]
    return events


def test_draft_actions_come_from_final_state_in_sequence_order(tmp_path):
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session()]))
    assert [a.seq for a in session.draft_actions] == list(range(1, 21))
    assert "".join(a.action[0] for a in session.draft_actions) == "bbbbbbppppppbbbbpppp"
    assert session.draft_actions[0].team_id == "blue"
    assert session.draft_actions[0].champion_id == "c1"
    assert session.format == "best-of-3" and session.valid is True
    assert session.game_ids == ("g1",)
    assert session.map_size == 15000.0


def test_second_session_does_not_erase_first_session_drafts(tmp_path):
    second = [
        envelope(1, at(90000), [feed_started()]),
        envelope(2, at(90010), [final_state("s1", [], valid=False)]),
        envelope(3, at(90020), [feed_ended()]),
    ]
    result = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(), second]))
    assert [s.session for s in result] == [1, 2]
    assert len(result[0].draft_actions) == 20
    assert result[1].draft_actions == ()
    assert result[1].game_ids == ()
    assert result[1].valid is False


def test_rolled_back_game_is_dropped(tmp_path):
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("abandoned")]),
        envelope(3, at(20), [clock_started("abandoned")]),
        envelope(4, at(700), [npc_kill("A", "p1", "blue", "cloudDrake")]),
        envelope(5, at(800), [rolled_back_game("abandoned")]),
        envelope(6, at(900), [started_game("g1")]),
        envelope(7, at(910), [clock_started("g1")]),
        envelope(8, at(1510), [npc_kill("A", "p1", "blue", "oceanDrake")]),
        envelope(9, at(3000), [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS))])]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert [(o.game_id, o.target) for o in session.objectives] == [("g1", "oceanDrake")]
    assert {s.game_id for s in session.signals} == {"g1"}


def test_objective_game_time_is_relative_to_game_clock_start(tmp_path):
    extra = [envelope(4, at(620), [npc_kill("A", "p1", "blue", "infernalDrake")])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [objective] = session.objectives
    assert objective.game_time_s == 600.0
    assert (objective.kind, objective.team_id, objective.player_id) == ("player-killed-ATierNPC", "blue", "p1")


def test_support_item_and_scuttle_signals(tmp_path):
    extra = [
        envelope(4, at(30), [purchase("sup", "blue", "World Atlas"), purchase("mid", "blue", "Doran's Ring")]),
        envelope(5, at(230), [npc_kill("B", "jg", "blue", "riftScuttlerTop")]),
        envelope(6, at(240), [npc_kill("B", "jg", "blue", "riftScuttlerBot")]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    by_player = {s.player_id: s for s in session.signals}
    assert by_player["sup"].bought_support_item is True
    assert by_player["mid"].bought_support_item is False
    assert by_player["jg"].scuttle_kills == 2
    assert by_player["jg"].team_id == "blue"


def test_positions_outside_early_window_are_ignored(tmp_path):
    extra = [
        envelope(4, at(20 + 60), [player_seen("top", "blue", (1.0, 1.0))]),
        envelope(5, at(20 + 120), [player_seen("top", "blue", (1000.0, 14000.0))]),
        envelope(6, at(20 + 600), [player_seen("top", "blue", (7500.0, 7500.0))]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [signals] = [s for s in session.signals if s.player_id == "top"]
    assert signals.early_positions == ((1000.0, 14000.0),)


def test_box_score_minion_and_monster_kills(tmp_path):
    teams = [box_score("blue", {"jg": (20, 180), "sup": (15, 0)})]
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("g1")]),
        envelope(3, at(3000), [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS), teams=teams)])]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    by_player = {s.player_id: s for s in session.signals}
    assert (by_player["jg"].minion_kills, by_player["jg"].neutral_kills) == (20, 180)
    assert (by_player["sup"].minion_kills, by_player["sup"].team_id) == (15, "blue")
