import re

import duckdb
import pytest
from conftest import GAMES

from planner.cli import main
from planner.ingest import build
from planner.ingest.build import build_database


def query(db_path, sql):
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def test_build_produces_expected_counts(tiny_data_dir, tmp_path):
    report = build_database(tiny_data_dir, tmp_path / "db" / "p.duckdb", workers=1)
    assert (report.series, report.games, report.valid_games) == (2, 4, 4)
    assert report.draft_actions == 4 * 20
    assert report.valid_games_with_20_actions == 4
    assert query(tmp_path / "db" / "p.duckdb", "SELECT format FROM series ORDER BY series_id") == [
        ("best-of-3",),
        ("best-of-3",),
    ]


def test_every_team_game_has_five_distinct_roles(tiny_db):
    rows = query(
        tiny_db,
        "SELECT game_id, team_id, count(DISTINCT role), count(*) FROM roster GROUP BY ALL",
    )
    assert len(rows) == 2 * len(GAMES)
    assert all(distinct == 5 and total == 5 for _, _, distinct, total in rows)
    assert query(tiny_db, "SELECT role FROM roster WHERE player_id = 'bravo-jungle' LIMIT 1") == [("jungle",)]


def test_in_series_repeat_is_noted(tiny_db):
    notes = query(tiny_db, "SELECT series_id, detail FROM ingest_notes WHERE kind = 'in_series_repeat'")
    assert len(notes) == 1
    assert notes[0][0] == "1001" and "c7" in notes[0][1]


def test_failed_build_leaves_previous_db_untouched(tiny_data_dir, tmp_path, monkeypatch):
    db_path = tmp_path / "p.duckdb"
    build_database(tiny_data_dir, db_path, workers=1)
    before = db_path.read_bytes()

    def broken(_path):
        raise RuntimeError("corrupt feed")

    monkeypatch.setattr(build, "read_feed", broken)
    with pytest.raises(RuntimeError):
        build_database(tiny_data_dir, db_path, workers=1)
    assert db_path.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir() if p.name.startswith("p.duckdb")) == ["p.duckdb"]


def test_setup_fails_cleanly_on_missing_data_dir(tmp_path, capsys):
    db_path = tmp_path / "p.duckdb"
    code = main(["setup", "--data", str(tmp_path / "nope"), "--db", str(db_path)])
    assert code == 1
    assert "lol" in capsys.readouterr().err
    assert not db_path.exists()


def test_setup_prints_report(tiny_data_dir, tmp_path, capsys):
    code = main(["setup", "--data", str(tiny_data_dir), "--db", str(tmp_path / "p.duckdb"), "--workers", "1"])
    assert code == 0
    out = capsys.readouterr().out
    assert re.search(r"^games:\s+4$", out, re.M)
    assert re.search(r"^in_series_repeats:\s+1$", out, re.M)


def test_first_team_is_recorded_from_draft(tiny_db):
    rows = dict(query(tiny_db, "SELECT game_id, first_team_id FROM games"))
    assert rows["g1"] == "alpha"
    assert rows["g4"] == "bravo"


def test_report_counts_red_first_drafts(tiny_data_dir, tmp_path):
    report = build_database(tiny_data_dir, tmp_path / "p.duckdb", workers=1)
    assert report.first_drafter_red == 1


def _kill_data_dir(tmp_path, *, recorded_kills: int = 0, box_score_kills: int | None = 0, extra_games=()):
    """Series 2001 whose game ``k1`` has Alpha's top laner kill Bravo's top laner ``recorded_kills`` times.

    ``box_score_kills`` is the kill total in the final state (None leaves the counters out).
    ``extra_games`` adds more games to the same feed session as ``(game_id, recorded_kills,
    box_score_kills, session_valid)`` tuples.
    """
    from feedfactory import (
        box_score,
        clock_started,
        draft,
        envelope,
        feed_ended,
        feed_started,
        final_state,
        game_state,
        player_kill,
        started_game,
        write_feed,
        write_meta,
    )

    champions = [f"c{i}" for i in range(1, 21)]
    specs = [("k1", recorded_kills, box_score_kills, True), *extra_games]
    events = [envelope(1, "2025-03-01T09:00:00Z", [feed_started()])]
    states = []
    for number, (game_id, recorded, box_total, _valid) in enumerate(specs, start=1):
        hour = 9 + number
        events += [
            envelope(10 * number, f"2025-03-01T{hour:02d}:00:00Z", [started_game(game_id)]),
            envelope(10 * number + 1, f"2025-03-01T{hour:02d}:01:00Z", [clock_started(game_id)]),
        ]
        events += [
            envelope(10 * number + 2 + i, f"2025-03-01T{hour:02d}:{5 + i:02d}:00Z", [
                player_kill("alpha-top", "alpha", "bravo-top", "bravo", victim_pos=(3000.0, 12000.0),
                            assisters=["alpha-jungle"]),
            ])
            for i in range(recorded)
        ]
        teams = [
            box_score("alpha", {"alpha-top": (0, 0)},
                      kills=None if box_total is None else {"alpha-top": box_total}),
            box_score("bravo", {"bravo-top": (0, 0)}, kills=None if box_total is None else {"bravo-top": 0}),
        ]
        states.append(game_state(game_id, draft(game_id, "alpha", "bravo", champions), teams=teams))
    events += [
        envelope(900, "2025-03-01T23:00:00Z", [final_state("2001", states)]),
        envelope(901, "2025-03-01T23:00:01Z", [feed_ended()]),
    ]
    data = tmp_path / "grid"
    write_feed(data / "lol" / "events_2001_grid.jsonl.zst", [events])
    roster = [
        {"series_id": "2001", "game_id": game_id, "game_number": number, "team_id": team,
         "team_name": team.title(), "side": side, "player_id": f"{team}-{role}",
         "player_name": f"{team}-{role}", "character_id": f"c{i}", "character_name": f"Champion c{i}",
         "participation_status": "active", "session": 1}
        for number, (game_id, *_rest) in enumerate(specs, start=1)
        for team, side, offset in (("alpha", "blue", 0), ("bravo", "red", 5))
        for i, role in enumerate(("top", "jungle", "mid", "bot", "support"), start=1 + offset)
    ]
    write_meta(
        data,
        series=[{"series_id": "2001", "event": "LCS - Split 1 2025", "stage": "Regular Season",
                 "scheduled_start": "2025-03-01T09:00:00Z", "teams": "Alpha vs Bravo",
                 "file": "lol/events_2001_grid.jsonl.zst"}],
        games=[{"series_id": "2001", "game_id": game_id, "game_number": number, "map": "Summoner's Rift",
                "patch": "15.4", "started_at": f"2025-03-01T{9 + number:02d}:00:00Z", "finished": "True",
                "winner_team_id": "alpha", "team1_id": "alpha", "team1_name": "Alpha", "team1_side": "blue",
                "team1_score": 1, "team2_id": "bravo", "team2_name": "Bravo", "team2_side": "red",
                "team2_score": 0, "session": 1, "session_valid": str(valid)}
               for number, (game_id, _recorded, _box_total, valid) in enumerate(specs, start=1)],
        rosters=roster,
        teams=[{"team_id": "alpha", "name": "Alpha"}, {"team_id": "bravo", "name": "Bravo"}],
        players=[{"player_id": r["player_id"], "name": r["player_name"]} for r in roster[:10]],
        champions=[{"character_id": f"c{i}", "name": f"Champion c{i}"} for i in range(1, 21)],
    )
    return data


def test_kills_table_row_is_written_and_read_back(tmp_path):
    data = _kill_data_dir(tmp_path, recorded_kills=1, box_score_kills=1)
    build_database(data, tmp_path / "p.duckdb", workers=1)
    rows = query(
        tmp_path / "p.duckdb",
        "SELECT game_id, game_time_s, killer_player_id, killer_team_id, victim_player_id, victim_team_id, "
        "x, y, assister_ids FROM kills",
    )
    assert rows == [("k1", 240.0, "alpha-top", "alpha", "bravo-top", "bravo", 0.2, 0.8, ["alpha-jungle"])]


def test_game_without_kills_has_no_rows_and_matches_a_zero_box_score(tmp_path):
    data = _kill_data_dir(tmp_path, recorded_kills=0, box_score_kills=0)
    report = build_database(data, tmp_path / "e.duckdb", workers=1)
    assert query(tmp_path / "e.duckdb", "SELECT count(*) FROM kills") == [(0,)]
    assert report.games_with_kill_count_mismatch == 0


def test_tiny_data_has_no_kill_rows_and_no_mismatch(tiny_db, tiny_data_dir, tmp_path):
    assert query(tiny_db, "SELECT count(*) FROM kills") == [(0,)]
    report = build_database(tiny_data_dir, tmp_path / "again.duckdb", workers=1)
    assert report.kills == 0
    assert report.games_with_kill_count_mismatch == 0


def test_report_counts_games_whose_kills_differ_from_the_box_score(tmp_path):
    matching = build_database(
        _kill_data_dir(tmp_path / "a", recorded_kills=2, box_score_kills=2), tmp_path / "a.duckdb", workers=1
    )
    assert (matching.kills, matching.games_with_kill_count_mismatch) == (2, 0)
    differing = build_database(
        _kill_data_dir(tmp_path / "b", recorded_kills=2, box_score_kills=3), tmp_path / "b.duckdb", workers=1
    )
    assert (differing.kills, differing.games_with_kill_count_mismatch) == (2, 1)


def test_kills_of_a_game_the_metadata_marks_invalid_are_not_stored(tmp_path):
    data = _kill_data_dir(
        tmp_path, recorded_kills=1, box_score_kills=1, extra_games=[("k2", 2, 5, False)]
    )
    report = build_database(data, tmp_path / "v.duckdb", workers=1)
    assert query(tmp_path / "v.duckdb", "SELECT game_id, count(*) FROM kills GROUP BY game_id") == [("k1", 1)]
    assert query(tmp_path / "v.duckdb", "SELECT count(*) FROM games WHERE valid") == [(1,)]
    assert report.kills == 1
    # k2's box score (5) differs from its two recorded kills, but an invalid game is not compared.
    assert report.games_with_kill_count_mismatch == 0
    assert report.games_checked_for_kill_count == 1


def test_report_counts_games_checked_for_the_kill_count(tmp_path):
    data = _kill_data_dir(
        tmp_path, recorded_kills=1, box_score_kills=1, extra_games=[("k2", 0, 0, True), ("k3", 2, 2, True)]
    )
    report = build_database(data, tmp_path / "c.duckdb", workers=1)
    assert (report.valid_games, report.games_checked_for_kill_count) == (3, 3)


def test_game_without_kill_counters_is_not_checked_rather_than_matched(tmp_path):
    data = _kill_data_dir(tmp_path, recorded_kills=2, box_score_kills=None)
    report = build_database(data, tmp_path / "n.duckdb", workers=1)
    assert report.kills == 2
    assert (report.games_checked_for_kill_count, report.games_with_kill_count_mismatch) == (0, 0)
