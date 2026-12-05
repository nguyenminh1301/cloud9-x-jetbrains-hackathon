"""How a team plays the early map: first void grubs, first drake, Rift Herald and tower, and its side record.

Counts are plain, not decayed, so every rate reads as "k of n games". The SQL in ``planner/sql/`` returns one row
per game and picked champion; this module aggregates it (spec F-9).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import duckdb

from planner.profiles import ProfileQuery, _params, query_rows

CHAMPION_MIN_GAMES = 3
CHAMPION_LIMIT = 10
_CHAMPION_RATES = ("first_grubs_team", "first_drake_team", "first_herald_team")


@dataclass(frozen=True)
class Rate:
    """``taken`` of ``games`` where the objective was taken by anyone; ``rate`` is None without such games."""

    taken: int
    games: int
    rate: float | None


@dataclass(frozen=True)
class SideRecord:
    games: int
    wins: int
    win_rate: float | None


@dataclass(frozen=True)
class ChampionTempo:
    champion_id: str
    champion_name: str
    games: int
    first_grubs: Rate
    first_drake: Rate
    first_herald: Rate


@dataclass(frozen=True)
class TeamMacro:
    team_id: str
    games: int
    first_grubs: Rate
    first_drake: Rate
    first_herald: Rate
    first_tower: Rate
    first_tower_time_s: float | None
    first_drake_time_s: float | None
    blue: SideRecord
    red: SideRecord
    champions: list[ChampionTempo]


def _rate(games: list[dict[str, Any]], team_id: str, column: str) -> Rate:
    """Share of the games where somebody took the objective in which the team did."""
    owners = [g[column] for g in games if g[column] is not None]
    taken = sum(owner == team_id for owner in owners)
    return Rate(taken, len(owners), taken / len(owners) if owners else None)


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _side(games: list[dict[str, Any]]) -> SideRecord:
    wins = sum(bool(g["won"]) for g in games)
    return SideRecord(len(games), wins, wins / len(games) if games else None)


def team_macro(con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery) -> TeamMacro | None:
    """Map tempo of a team over its valid games before ``q.as_of``; None for an unknown team."""
    if con.execute("SELECT 1 FROM teams WHERE team_id = $team_id", {"team_id": team_id}).fetchone() is None:
        return None
    games: dict[str, dict[str, Any]] = {}
    picked: dict[str, list[str]] = {}
    names: dict[str, str] = {}
    for row in query_rows(con, "team_objectives.sql", _params(q, team_id=team_id)):
        games.setdefault(row["game_id"], row)
        if row["champion_id"] is not None:
            picked.setdefault(row["champion_id"], []).append(row["game_id"])
            names[row["champion_id"]] = row["champion_name"] or row["champion_id"]
    all_games = list(games.values())
    tower_times = [g["first_tower_time_s"] for g in all_games if g["first_tower_team"] == team_id]
    drake_times = [g["own_first_drake_time_s"] for g in all_games if g["own_first_drake_time_s"] is not None]
    champions = [
        ChampionTempo(
            champion_id,
            names[champion_id],
            len(game_ids),
            *(_rate([games[i] for i in game_ids], team_id, column) for column in _CHAMPION_RATES),
        )
        for champion_id, game_ids in picked.items()
        if len(game_ids) >= CHAMPION_MIN_GAMES
    ]
    champions.sort(key=lambda c: (-c.games, c.champion_name, c.champion_id))
    return TeamMacro(
        team_id=team_id,
        games=len(all_games),
        first_grubs=_rate(all_games, team_id, "first_grubs_team"),
        first_drake=_rate(all_games, team_id, "first_drake_team"),
        first_herald=_rate(all_games, team_id, "first_herald_team"),
        first_tower=_rate(all_games, team_id, "first_tower_team"),
        first_tower_time_s=_mean(tower_times),
        first_drake_time_s=_mean(drake_times),
        blue=_side([g for g in all_games if g["is_blue"]]),
        red=_side([g for g in all_games if not g["is_blue"]]),
        champions=champions[:CHAMPION_LIMIT],
    )
