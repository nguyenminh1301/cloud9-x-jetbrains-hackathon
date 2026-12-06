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
    player_kill,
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


def test_kill_uses_the_victim_position_scaled_by_the_map_size(tmp_path):
    extra = [
        envelope(
            4,
            at(20 + 305.5),
            [player_kill("k", "blue", "v", "red", killer_pos=(100.0, 100.0), victim_pos=(3000.0, 12000.0))],
        )
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [kill] = session.kills
    assert (kill.game_id, kill.game_time_s) == ("g1", 305.5)
    assert (kill.killer_player_id, kill.killer_team_id) == ("k", "blue")
    assert (kill.victim_player_id, kill.victim_team_id) == ("v", "red")
    assert (kill.x, kill.y) == (0.2, 0.8)
    assert kill.assister_ids == ()


def test_kill_position_is_scaled_by_the_game_map_bounds(tmp_path):
    events = one_game_session(
        extra=[envelope(4, at(100), [player_kill("k", "blue", "v", "red", victim_pos=(5000.0, 2500.0))])]
    )
    events[-2] = envelope(
        99, at(3000), [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS), size=10000.0)])]
    )
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    [kill] = session.kills
    assert (kill.x, kill.y) == (0.5, 0.25)


def test_each_kill_is_scaled_by_the_map_bounds_of_its_own_game(tmp_path):
    small, large = 10000.0, 20000.0
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("g1")]),
        envelope(3, at(20), [clock_started("g1")]),
        envelope(4, at(100), [player_kill("k", "blue", "v", "red", victim_pos=(5000.0, 5000.0))]),
        envelope(5, at(1000), [started_game("g2")]),
        envelope(6, at(1010), [clock_started("g2")]),
        envelope(7, at(1100), [player_kill("k", "blue", "v", "red", victim_pos=(10000.0, 10000.0))]),
        envelope(
            99,
            at(3000),
            [
                final_state(
                    "s1",
                    [
                        game_state("g1", draft("g1", "blue", "red", CHAMPS), size=small),
                        game_state("g2", draft("g2", "blue", "red", CHAMPS), size=large),
                    ],
                )
            ],
        ),
        envelope(100, at(3001), [feed_ended()]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert [(k.game_id, k.x, k.y) for k in session.kills] == [("g1", 0.5, 0.5), ("g2", 0.5, 0.5)]


def test_a_game_without_map_bounds_uses_the_default_size_while_others_keep_their_own(tmp_path):
    no_bounds = game_state("g2", draft("g2", "blue", "red", CHAMPS))
    del no_bounds["map"]
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("g1")]),
        envelope(3, at(20), [clock_started("g1")]),
        envelope(4, at(100), [player_kill("k", "blue", "v", "red", victim_pos=(5000.0, 5000.0))]),
        envelope(5, at(1000), [started_game("g2")]),
        envelope(6, at(1010), [clock_started("g2")]),
        envelope(7, at(1100), [player_kill("k", "blue", "v", "red", victim_pos=(7500.0, 7500.0))]),
        envelope(
            99,
            at(3000),
            [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS), size=10000.0), no_bounds])],
        ),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert [(k.game_id, k.x, k.y) for k in session.kills] == [("g1", 0.5, 0.5), ("g2", 0.5, 0.5)]


def test_kill_falls_back_to_the_killer_position(tmp_path):
    extra = [envelope(4, at(100), [player_kill("k", "blue", "v", "red", killer_pos=(7500.0, 1500.0))])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [kill] = session.kills
    assert (kill.x, kill.y) == (0.5, 0.1)


def test_kill_without_any_position_is_kept_with_null_coordinates(tmp_path):
    extra = [envelope(4, at(100), [player_kill("k", "blue", "v", "red")])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [kill] = session.kills
    assert (kill.x, kill.y) == (None, None)
    assert kill.game_time_s == 80.0


def test_assisters_are_the_killers_teammates_whose_assist_counter_rose(tmp_path):
    extra = [envelope(4, at(100), [player_kill("k", "blue", "v", "red", assisters=["a1", "a2"])])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [kill] = session.kills
    assert kill.assister_ids == ("a1", "a2")


def test_victim_and_killer_are_not_assisters(tmp_path):
    kill_event = player_kill("k", "blue", "v", "red", assisters=["a1"])
    delta_teams = kill_event["seriesStateDelta"]["games"][0]["teams"]
    # An opposing player whose assist counter changed in the same event is not the killer's assister.
    [victim_team] = [team for team in delta_teams if team["id"] == "red"]
    victim_team["players"].append({"id": "enemy", "killAssistsGiven": 4})
    extra = [envelope(4, at(100), [kill_event])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    [kill] = session.kills
    assert kill.assister_ids == ("a1",)


def test_rolled_back_kill_is_removed(tmp_path):
    extra = [
        envelope(4, at(100), [player_kill("k", "blue", "v", "red", victim_pos=(100.0, 100.0))]),
        envelope(5, at(200), [player_kill("k", "blue", "v", "red", victim_pos=(200.0, 200.0))]),
        envelope(6, at(201), [player_kill("k", "blue", "v", "red", victim_pos=(200.0, 200.0), undo=True)]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    assert [k.game_time_s for k in session.kills] == [80.0]


def test_kill_in_a_dropped_game_is_dropped(tmp_path):
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("abandoned")]),
        envelope(3, at(20), [clock_started("abandoned")]),
        envelope(4, at(300), [player_kill("k", "blue", "v", "red", victim_pos=(1.0, 1.0))]),
        envelope(5, at(800), [rolled_back_game("abandoned")]),
        envelope(6, at(900), [started_game("g1")]),
        envelope(7, at(910), [clock_started("g1")]),
        envelope(8, at(1000), [player_kill("k", "blue", "v", "red", victim_pos=(1.0, 1.0))]),
        envelope(9, at(3000), [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS))])]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert [(k.game_id, k.game_time_s) for k in session.kills] == [("g1", 90.0)]


def test_kill_without_a_victim_team_is_not_a_kill_row(tmp_path):
    extra = [envelope(4, at(100), [player_seen("top", "blue", (1000.0, 1000.0))])]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [one_game_session(extra=extra)]))
    assert session.kills == ()


def test_box_score_kills_are_summed_per_game(tmp_path):
    teams = [
        box_score("blue", {"a": (1, 1), "b": (1, 1)}, kills={"a": 3, "b": 1}),
        box_score("red", {"c": (1, 1)}, kills={"c": 2}),
    ]
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("g1")]),
        envelope(3, at(3000), [final_state("s1", [game_state("g1", draft("g1", "blue", "red", CHAMPS), teams=teams)])]),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert session.box_score_kills == (("g1", 6),)


def test_a_game_with_a_missing_or_partial_kill_counter_has_no_box_score_total(tmp_path):
    complete = [box_score("blue", {"a": (1, 1)}, kills={"a": 2}), box_score("red", {"c": (1, 1)}, kills={"c": 1})]
    partial = [box_score("blue", {"a": (1, 1)}, kills={"a": 2}), box_score("red", {"c": (1, 1)})]
    absent = [box_score("blue", {"a": (1, 1)}), box_score("red", {"c": (1, 1)})]
    events = [
        envelope(1, at(0), [feed_started()]),
        envelope(2, at(10), [started_game("g1")]),
        envelope(
            3,
            at(3000),
            [
                final_state(
                    "s1",
                    [
                        game_state("g1", draft("g1", "blue", "red", CHAMPS), teams=complete),
                        game_state("g2", draft("g2", "blue", "red", CHAMPS), teams=partial),
                        game_state("g3", draft("g3", "blue", "red", CHAMPS), teams=absent),
                    ],
                )
            ],
        ),
    ]
    [session] = read_feed(write_feed(tmp_path / "f.jsonl.zst", [events]))
    assert session.box_score_kills == (("g1", 3),)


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
