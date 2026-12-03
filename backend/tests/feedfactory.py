"""Helpers that write small hand-made GRID-shaped fixtures into a temporary directory."""

import csv
from collections.abc import Iterable, Mapping
from pathlib import Path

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
