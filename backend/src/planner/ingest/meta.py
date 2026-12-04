"""Load the LoL rows of the GRID ``meta/`` CSVs and ``lol/series.csv`` into DuckDB."""

import csv
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import duckdb

LOL_TITLE = "lol"


def league_of(event: str) -> str:
    """Return the league: the event text before the first ``" - "``."""
    return event.split(" - ", 1)[0].strip()


def _read_rows(path: Path, *, lol_only: bool = True) -> Iterator[dict[str, str]]:
    with path.open("r", newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if lol_only and row.get("title") != LOL_TITLE:
                continue
            yield row


def _text(value: str | None) -> str | None:
    return value if value else None


def _integer(value: str | None) -> int | None:
    return int(value) if value else None


def _timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _flag(value: str | None) -> bool:
    return value == "True"


def _insert(con: duckdb.DuckDBPyConnection, table: str, rows: list[tuple]) -> None:
    if not rows:
        return
    placeholders = ", ".join("?" * len(rows[0]))
    con.executemany(f"INSERT INTO {table} VALUES ({placeholders})", rows)


def load_meta(con: duckdb.DuckDBPyConnection, data_dir: Path) -> None:
    """Fill ``series``, ``games``, ``teams``, ``players``, ``champions`` and ``roster``.

    Only rows with ``title = 'lol'`` are loaded. The tables must already exist;
    ``series.format`` stays NULL because it comes from the feeds.
    """
    meta_dir = data_dir / "meta"

    series_rows = []
    for row in _read_rows(data_dir / "lol" / "series.csv", lol_only=False):
        event = row["event"]
        series_rows.append((
            row["series_id"], league_of(event), event, _text(row["stage"]),
            _timestamp(row["scheduled_start"]), None,
        ))
    _insert(con, "series", series_rows)

    game_rows = []
    for row in _read_rows(meta_dir / "games.csv"):
        team1_is_blue = row["team1_side"] == "blue"
        blue_id, red_id = (
            (row["team1_id"], row["team2_id"]) if team1_is_blue else (row["team2_id"], row["team1_id"])
        )
        game_rows.append((
            row["game_id"], row["series_id"], _integer(row["game_number"]), _integer(row["session"]),
            _text(row["patch"]), _timestamp(row["started_at"]), blue_id, red_id,
            _text(row["winner_team_id"]), _flag(row["finished"]) and _flag(row["session_valid"]),
            None,  # first_team_id comes from the feed's draft
        ))
    _insert(con, "games", game_rows)

    team_rows = [(row["team_id"], row["name"]) for row in _read_rows(meta_dir / "teams.csv")]
    _insert(con, "teams", team_rows)
    player_rows = [(row["player_id"], row["name"]) for row in _read_rows(meta_dir / "players.csv")]
    _insert(con, "players", player_rows)
    champion_rows = [
        (row["character_id"], row["name"]) for row in _read_rows(meta_dir / "characters.csv")
    ]
    _insert(con, "champions", champion_rows)

    roster_rows = []
    next_slot: dict[tuple[str, str], int] = {}
    for row in _read_rows(meta_dir / "rosters.csv"):
        if row["participation_status"] != "active":
            continue
        key = (row["game_id"], row["team_id"])
        slot = next_slot.get(key, 0)
        next_slot[key] = slot + 1
        roster_rows.append((
            row["game_id"], row["team_id"], row["player_id"], row["character_id"], slot, None, None,
        ))
    _insert(con, "roster", roster_rows)
