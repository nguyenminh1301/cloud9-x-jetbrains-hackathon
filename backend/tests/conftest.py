"""Shared fixtures: a tiny hand-made GRID data directory and a database built from it.

Teams Alpha (blue) and Bravo (red) play series 1001 (two games) and series 1002 (one game).
Every id, name and number is invented. Game g2 deliberately repeats a champion that Alpha
picked in g1, so the build has exactly one in-series Fearless repeat to report. In g4 Bravo drafts
first from the red side, as the 2026 rules allow.
"""

from pathlib import Path

import pytest

from feedfactory import (
    DRAFT_PATTERN,
    DRAFTER_PATTERN,
    box_score,
    clock_started,
    draft,
    envelope,
    feed_ended,
    feed_started,
    final_state,
    game_state,
    player_seen,
    started_game,
    write_feed,
    write_meta,
)

ROLES = ("top", "jungle", "mid", "bot", "support")
TEAMS = {"alpha": "Alpha", "bravo": "Bravo"}
PLAYERS = {team: [f"{team}-{role}" for role in ROLES] for team in TEAMS}
# Early-game spots per role (both sides stand in the same lanes) and box-score kills.
SPOTS = {
    "top": (1500.0, 12500.0),
    "jungle": (4500.0, 9000.0),
    "mid": (7000.0, 7300.0),
    "bot": (12500.0, 1500.0),
    "support": (12000.0, 2000.0),
}
KILLS = {"top": (240, 8), "jungle": (30, 190), "mid": (250, 12), "bot": (270, 4), "support": (20, 0)}
GAMES = [
    # game id, series id, game number, patch, start, champions in draft order, winner
    ("g1", "1001", 1, "15.4", "2025-03-01T10:00:00Z", [f"c{i}" for i in range(1, 21)], "alpha"),
    ("g2", "1001", 2, "15.4", "2025-03-01T11:00:00Z", ["c7" if i == 27 else f"c{i}" for i in range(21, 41)], "bravo"),
    ("g3", "1002", 1, "15.6", "2025-04-01T10:00:00Z", [f"c{i}" for i in range(1, 21)], "alpha"),
    ("g4", "1002", 2, "15.6", "2025-04-01T11:00:00Z", [f"c{i}" for i in range(41, 61)], "bravo"),
]
# The team that drafts first in each game; Alpha is always on the blue side.
FIRST_DRAFTER = {"g4": "bravo"}


def picks_by_team(champions: list[str], first: str = "alpha") -> dict[str, list[str]]:
    """Picks per team in draft order, following the standard order of who drafts at each step."""
    second = "bravo" if first == "alpha" else "alpha"
    picks: dict[str, list[str]] = {"alpha": [], "bravo": []}
    for kind, drafter, champion in zip(DRAFT_PATTERN, DRAFTER_PATTERN, champions):
        if kind == "p":
            picks[first if drafter == "F" else second].append(champion)
    return picks


def make_tiny_data_dir(root: Path) -> Path:
    series_rows, game_rows, roster_rows = [], [], []
    feeds: dict[str, list[dict]] = {}
    for game_id, series_id, number, patch, start, champions, winner in GAMES:
        first = FIRST_DRAFTER.get(game_id, "alpha")
        picks = picks_by_team(champions, first)
        game_rows.append({
            "series_id": series_id, "game_id": game_id, "game_number": number, "map": "Summoner's Rift",
            "patch": patch, "started_at": start, "finished": "True", "winner_team_id": winner,
            "team1_id": "alpha", "team1_name": "Alpha", "team1_side": "blue", "team1_score": 1,
            "team2_id": "bravo", "team2_name": "Bravo", "team2_side": "red", "team2_score": 0,
            "session": 1, "session_valid": "True",
        })
        for team in TEAMS:
            for player, champion in zip(PLAYERS[team], picks[team]):
                roster_rows.append({
                    "series_id": series_id, "game_id": game_id, "game_number": number, "team_id": team,
                    "team_name": TEAMS[team], "side": "blue" if team == "alpha" else "red",
                    "player_id": player, "player_name": player.title(), "character_id": champion,
                    "character_name": f"Champion {champion}", "participation_status": "active", "session": 1,
                })
        seen = [
            player_seen(player, team, SPOTS[role])
            for team in TEAMS
            for player, role in zip(PLAYERS[team], ROLES)
        ]
        teams = [box_score(team, {p: KILLS[r] for p, r in zip(PLAYERS[team], ROLES)}) for team in TEAMS]
        second = "bravo" if first == "alpha" else "alpha"
        state = game_state(game_id, draft(game_id, first, second, champions), teams=teams)
        feeds.setdefault(series_id, []).append((game_id, seen, state))
    for series_id, games in feeds.items():
        series_rows.append({
            "series_id": series_id, "event": "LCS - Split 1 2025", "stage": "Regular Season",
            "scheduled_start": "2025-03-01T09:00:00Z", "teams": "Alpha vs Bravo",
            "file": f"lol/events_{series_id}_grid.jsonl.zst",
        })
        events, seq, clock = [envelope(1, "2025-03-01T09:00:00Z", [feed_started()])], 2, 0
        for game_id, seen, _state in games:
            clock += 3600
            events += [
                envelope(seq, _at(clock), [started_game(game_id)]),
                envelope(seq + 1, _at(clock + 60), [clock_started(game_id)]),
                envelope(seq + 2, _at(clock + 60 + 200), seen),
            ]
            seq += 3
        events.append(envelope(seq, _at(clock + 3000), [final_state(series_id, [s for _, _, s in games])]))
        events.append(envelope(seq + 1, _at(clock + 3001), [feed_ended()]))
        write_feed(root / "lol" / f"events_{series_id}_grid.jsonl.zst", [events])
    write_meta(
        root,
        series=series_rows,
        games=game_rows,
        rosters=roster_rows,
        teams=[{"team_id": t, "name": n} for t, n in TEAMS.items()],
        players=[{"player_id": p, "name": p.title()} for ps in PLAYERS.values() for p in ps],
        champions=[{"character_id": f"c{i}", "name": f"Champion c{i}"} for i in range(1, 61)],
    )
    return root


def _at(seconds: int) -> str:
    hours, rest = divmod(seconds, 3600)
    minutes, secs = divmod(rest, 60)
    return f"2025-03-01T{9 + hours:02d}:{minutes:02d}:{secs:02d}Z"


@pytest.fixture
def tiny_data_dir(tmp_path: Path) -> Path:
    return make_tiny_data_dir(tmp_path / "grid")


@pytest.fixture
def tiny_db(tiny_data_dir: Path, tmp_path: Path) -> Path:
    import duckdb

    from planner.ingest.build import build_database

    db_path = tmp_path / "cache" / "planner.duckdb"
    build_database(tiny_data_dir, db_path, workers=1)
    # Series 1003 has an invalid game and no complete draft, so replay endpoints must skip it.
    con = duckdb.connect(str(db_path))
    try:
        con.execute(
            "INSERT INTO series VALUES ('1003', 'LCS', 'LCS - Split 1 2025', 'Regular Season', "
            "'2025-05-01T09:00:00Z', 'best-of-3')"
        )
        con.execute(
            "INSERT INTO games VALUES ('g5', '1003', 1, 1, '15.6', '2025-05-01T10:00:00Z', "
            "'alpha', 'bravo', 'alpha', false, 'alpha')"
        )
    finally:
        con.close()
    return db_path
