"""Helpers that write small hand-made GRID-shaped fixtures into a temporary directory."""

import csv
import json
from collections.abc import Iterable, Mapping
from pathlib import Path

import zstandard

SERIES_COLUMNS = ["series_id", "event", "stage", "scheduled_start", "teams", "file"]
GAMES_COLUMNS = [
    "title", "series_id", "game_id", "game_number", "map", "patch", "started_at", "finished",
    "winner_team_id", "team1_id", "team1_name", "team1_side", "team1_score", "team2_id",
    "team2_name", "team2_side", "team2_score", "session", "session_valid",
]
ROSTERS_COLUMNS = [
    "title", "series_id", "game_id", "game_number", "team_id", "team_name", "side", "player_id",
    "player_name", "character_id", "character_name", "participation_status", "session",
]
TEAMS_COLUMNS = [
    "title", "team_id", "name", "other_names", "series_count", "events", "first_seen", "last_seen",
]
PLAYERS_COLUMNS = [
    "title", "player_id", "name", "other_names", "latest_team_id", "latest_team_name", "team_ids",
    "series_count", "first_seen", "last_seen",
]
CHAMPIONS_COLUMNS = ["title", "character_id", "name", "games_played"]


def _write_csv(
    path: Path, columns: list[str], rows: Iterable[Mapping[str, object]], default_title: str | None
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            unknown = set(row) - set(columns)
            if unknown:
                raise ValueError(f"unknown columns for {path.name}: {sorted(unknown)}")
            full = {column: "" for column in columns}
            if default_title is not None:
                full["title"] = default_title
            full.update({key: str(value) for key, value in row.items()})
            writer.writerow(full)


def write_meta(
    data_dir: Path,
    *,
    series: Iterable[Mapping[str, object]] = (),
    games: Iterable[Mapping[str, object]] = (),
    rosters: Iterable[Mapping[str, object]] = (),
    teams: Iterable[Mapping[str, object]] = (),
    players: Iterable[Mapping[str, object]] = (),
    champions: Iterable[Mapping[str, object]] = (),
) -> None:
    """Write minimal CSVs with the real column headers under ``data_dir``.

    Rows are dicts keyed by column name; omitted columns are written empty and the
    ``title`` column defaults to ``lol``. ``lol/series.csv`` has no ``title`` column.
    """
    _write_csv(data_dir / "lol" / "series.csv", SERIES_COLUMNS, series, None)
    meta = data_dir / "meta"
    _write_csv(meta / "games.csv", GAMES_COLUMNS, games, "lol")
    _write_csv(meta / "rosters.csv", ROSTERS_COLUMNS, rosters, "lol")
    _write_csv(meta / "teams.csv", TEAMS_COLUMNS, teams, "lol")
    _write_csv(meta / "players.csv", PLAYERS_COLUMNS, players, "lol")
    _write_csv(meta / "characters.csv", CHAMPIONS_COLUMNS, champions, "lol")


# --- Hand-made GRID feeds ---------------------------------------------------------------------
# Only the fields the feed reader uses are written; every id and name below is invented.

DRAFT_PATTERN = "bbbbbbppppppbbbbpppp"
# Who acts at each of the 20 steps: F = the team that drafts first, S = the other team.
DRAFTER_PATTERN = "FSFSFSFSSFFSSFSFSFFS"


def envelope(seq: int, occurred_at: str, events: list[dict]) -> dict:
    return {"id": f"env-{seq}", "occurredAt": occurred_at, "sequenceNumber": seq, "events": events}


def feed_started() -> dict:
    return {"type": "grid-started-feed"}


def feed_ended() -> dict:
    return {"type": "grid-ended-feed"}


def started_game(game_id: str) -> dict:
    return {"type": "series-started-game", "target": {"type": "game", "id": game_id}}


def rolled_back_game(game_id: str) -> dict:
    return {"type": "series-!started-game", "target": {"type": "game", "id": game_id}}


def clock_started(game_id: str) -> dict:
    return {
        "type": "game-started-gameClock",
        "actor": {"type": "game", "id": game_id},
        "target": {"type": "gameClock", "id": game_id},
    }


def _player_actor(player_id: str, team_id: str, pos: tuple[float, float] | None) -> dict:
    game: dict = {"id": f"state-{player_id}"}
    if pos is not None:
        game["position"] = {"x": pos[0], "y": pos[1]}
    return {"type": "player", "id": player_id, "state": {"id": player_id, "teamId": team_id, "game": game}}


def purchase(player_id: str, team_id: str, item: str, pos: tuple[float, float] | None = None) -> dict:
    return {
        "type": "player-purchased-item",
        "actor": _player_actor(player_id, team_id, pos),
        "target": {"type": "item", "id": f"item-{item}", "state": {"name": item}},
    }


def npc_kill(tier: str, player_id: str, team_id: str, name: str, pos: tuple[float, float] | None = None) -> dict:
    return {
        "type": f"player-killed-{tier}TierNPC",
        "actor": _player_actor(player_id, team_id, pos),
        "target": {"type": "npc", "id": f"npc-{name}", "state": {"name": name}},
    }


def player_seen(player_id: str, team_id: str, pos: tuple[float, float]) -> dict:
    """Any player-actor event that carries a position (a kill on another player here)."""
    return {
        "type": "player-killed-player",
        "actor": _player_actor(player_id, team_id, pos),
        "target": {"type": "player", "id": "someone-else"},
    }


def player_kill(
    killer_id: str,
    killer_team: str,
    victim_id: str,
    victim_team: str,
    killer_pos: tuple[float, float] | None = None,
    victim_pos: tuple[float, float] | None = None,
    assisters: Iterable[str] = (),
    undo: bool = False,
) -> dict:
    """A ``player-killed-player`` event (or its rollback, ``player-!killed-player``) with a state delta.

    Like the real feed, the delta lists the victim with ``deaths``, the killer with ``kills`` and each
    assister as an object that holds only ``id`` and ``killAssistsGiven``.
    """
    teams: dict[str, list[dict]] = {killer_team: [], victim_team: []}
    teams[victim_team].append({"id": victim_id, "deaths": 1, "alive": False})
    teams[killer_team].append({"id": killer_id, "kills": 1})
    teams[killer_team].extend({"id": assister, "killAssistsGiven": 1} for assister in assisters)
    victim_game: dict = {"id": f"state-{victim_id}"}
    if victim_pos is not None:
        victim_game["position"] = {"x": victim_pos[0], "y": victim_pos[1]}
    return {
        "type": "player-!killed-player" if undo else "player-killed-player",
        "actor": _player_actor(killer_id, killer_team, killer_pos),
        "target": {
            "type": "player",
            "id": victim_id,
            "state": {"id": victim_id, "teamId": victim_team, "game": victim_game},
        },
        "seriesStateDelta": {
            "games": [{"teams": [{"id": team, "players": players} for team, players in teams.items()]}]
        },
    }


def draft(game_id: str, first: str, second: str, champions: list[str]) -> list[dict]:
    """20 draft actions in the standard order; champions[i] goes to action i (``first`` drafts first)."""
    actions = []
    for i, (kind, champion) in enumerate(zip(DRAFT_PATTERN, champions), start=1):
        team = first if DRAFTER_PATTERN[i - 1] == "F" else second
        actions.append(
            {
                "id": f"{game_id}-d{i}",
                "sequenceNumber": i,
                "type": "ban" if kind == "b" else "pick",
                "drafter": {"id": team, "type": "team"},
                "draftable": {"id": champion, "type": "character", "name": f"Champion {champion}"},
            }
        )
    return actions


def box_score(
    team_id: str, players: dict[str, tuple[int, int]], kills: dict[str, int] | None = None
) -> dict:
    """A team in the final game state; players maps player id to (lane minions, jungle monsters) killed.

    ``kills`` optionally gives each player's final kill count, written as the ``kills`` counter.
    """
    rows = []
    for player_id, (minions, monsters) in players.items():
        row: dict = {
            "id": player_id,
            "unitKills": [
                {"unitName": "minion", "count": minions},
                {"unitName": "neutralMinion", "count": monsters},
            ],
        }
        if kills is not None:
            row["kills"] = kills.get(player_id, 0)
        rows.append(row)
    return {"id": team_id, "players": rows}


def game_state(
    game_id: str, draft_actions: list[dict], size: float = 15000.0, teams: list[dict] | None = None
) -> dict:
    return {
        "id": game_id,
        "map": {"name": "Summoner's Rift", "bounds": {"min": {"x": 0, "y": 0}, "max": {"x": size, "y": size}}},
        "draftActions": draft_actions,
        "teams": teams or [],
    }


def final_state(series_id: str, games: list[dict], valid: bool = True, fmt: str = "best-of-3") -> dict:
    return {
        "type": "series-ended-series",
        "includesFullState": True,
        "seriesState": {"id": series_id, "format": fmt, "valid": valid, "games": games},
    }


def write_feed(path: Path, sessions: list[list[dict]]) -> Path:
    """Write envelopes as zstd-compressed JSON lines; sessions are concatenated in order."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with zstandard.open(path, "wt", encoding="utf-8") as stream:
        for session in sessions:
            for env in session:
                stream.write(json.dumps(env) + "\n")
    return path
