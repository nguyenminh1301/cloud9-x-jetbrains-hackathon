"""Champion comfort and ban tendencies computed *as of* a moment, so replays never see the future.

The SQL in ``planner/sql/`` returns one row per game; this module applies the recency and patch weights
and the smoothed win rate, so the scoring lives in one tested function (spec F-2, §7.3.2).
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from importlib.resources import files
from typing import Any

import duckdb

ROLES: tuple[str, ...] = ("top", "jungle", "mid", "bot", "support")
SECONDS_PER_DAY = 86400.0


@dataclass(frozen=True)
class ProfileQuery:
    as_of: datetime
    since: datetime | None = None
    leagues: tuple[str, ...] = ()
    patches: tuple[str, ...] = ()


@dataclass(frozen=True)
class ComfortParams:
    half_life_days: float = 90.0
    patch_decay: float = 0.85
    prior_wins: float = 2.0
    prior_losses: float = 2.0
    experience_scale: float = 3.0


@dataclass(frozen=True)
class ChampionComfort:
    champion_id: str
    champion_name: str
    games: int
    wins: int
    n_eff: float
    win_rate_smoothed: float
    comfort: float
    last_played: datetime


@dataclass(frozen=True)
class BanTendency:
    champion_id: str
    champion_name: str
    ban_rate_by_team: float
    ban_rate_against_team: float
    phase1_share_by_team: float


def game_weight(age_days: float, patch_distance: int, p: ComfortParams) -> float:
    return 0.5 ** (age_days / p.half_life_days) * p.patch_decay**patch_distance


def comfort_score(n_eff: float, wins_eff: float, p: ComfortParams) -> tuple[float, float]:
    """Return (smoothed win rate, comfort in [0, 1]) from weighted games and wins."""
    win_rate = (wins_eff + p.prior_wins) / (n_eff + p.prior_wins + p.prior_losses)
    experience = 1.0 - math.exp(-n_eff / p.experience_scale)
    return win_rate, experience * (0.5 + win_rate) / 1.5


def patch_key(patch: str) -> tuple[int, ...]:
    """Numeric order for patches such as ``15.9`` < ``15.10``."""
    return tuple(int(part) for part in patch.split(".") if part.isdigit())


def _sql(name: str) -> str:
    return files("planner.sql").joinpath(name).read_text(encoding="utf-8")


def _utc(moment: datetime) -> datetime:
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)


def _params(q: ProfileQuery, **extra: Any) -> dict[str, Any]:
    return {
        "as_of": _utc(q.as_of).isoformat(),
        "since": _utc(q.since).isoformat() if q.since else None,
        "leagues": list(q.leagues),
        "patches": list(q.patches),
        **extra,
    }


def query_rows(con: duckdb.DuckDBPyConnection, name: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    cursor = con.execute(_sql(name), params)
    columns = [d[0] for d in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


class GameWeigher:
    """Weight per game: age from ``as_of`` and the number of newer patches seen before ``as_of``."""

    def __init__(self, con: duckdb.DuckDBPyConnection, q: ProfileQuery, p: ComfortParams) -> None:
        self.as_of = _utc(q.as_of).timestamp()
        self.as_of_iso = _utc(q.as_of).isoformat()
        self.p = p
        patches = con.execute(
            "SELECT DISTINCT patch FROM games WHERE valid AND patch IS NOT NULL "
            "AND started_at < CAST($as_of AS TIMESTAMPTZ)",
            {"as_of": _utc(q.as_of).isoformat()},
        ).fetchall()
        ordered = sorted({row[0] for row in patches}, key=patch_key, reverse=True)
        self.newer = {patch: index for index, patch in enumerate(ordered)}

    def __call__(self, started_epoch: float, patch: str | None) -> float:
        age_days = max(0.0, (self.as_of - started_epoch) / SECONDS_PER_DAY)
        distance = self.newer.get(patch, 0) if patch else 0
        return game_weight(age_days, distance, self.p)


def _comforts(rows: Iterable[dict[str, Any]], weigh: GameWeigher, p: ComfortParams) -> list[ChampionComfort]:
    acc: dict[str, dict[str, Any]] = {}
    for row in rows:
        entry = acc.setdefault(
            row["champion_id"],
            {"name": row["champion_name"] or row["champion_id"], "games": 0, "wins": 0, "n": 0.0, "w": 0.0, "last": 0.0},
        )
        weight = weigh(row["started_epoch"], row["patch"])
        entry["games"] += 1
        entry["wins"] += int(bool(row["won"]))
        entry["n"] += weight
        entry["w"] += weight * bool(row["won"])
        entry["last"] = max(entry["last"], row["started_epoch"])
    result = []
    for champion_id, e in acc.items():
        win_rate, comfort = comfort_score(e["n"], e["w"], p)
        result.append(
            ChampionComfort(
                champion_id, e["name"], e["games"], e["wins"], e["n"], win_rate, comfort,
                datetime.fromtimestamp(e["last"], UTC),
            )
        )
    return sorted(result, key=lambda c: (-c.comfort, c.champion_name))


def team_role_pool(
    con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()
) -> dict[str, list[ChampionComfort]]:
    weigh = GameWeigher(con, q, p)
    by_role: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in query_rows(con, "team_role_pool.sql", _params(q, team_id=team_id)):
        by_role[row["role"]].append(row)
    return {role: _comforts(by_role.get(role, []), weigh, p) for role in ROLES}


def player_pool(
    con: duckdb.DuckDBPyConnection, player_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()
) -> list[ChampionComfort]:
    weigh = GameWeigher(con, q, p)
    return _comforts(query_rows(con, "player_pool.sql", _params(q, player_id=player_id)), weigh, p)


def role_players(
    con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery
) -> dict[str, list[tuple[str, str, int]]]:
    """Players per role for a team, most games first: (player_id, name, games)."""
    result: dict[str, list[tuple[str, str, int]]] = {role: [] for role in ROLES}
    games: dict[tuple[str, str], int] = defaultdict(int)
    names: dict[str, str] = {}
    for row in query_rows(con, "team_role_pool.sql", _params(q, team_id=team_id)):
        games[(row["role"], row["player_id"])] += 1
        names[row["player_id"]] = row["player_name"] or row["player_id"]
    for (role, player_id), count in sorted(games.items(), key=lambda item: (-item[1], item[0][1])):
        if role in result:
            result[role].append((player_id, names[player_id], count))
    return result


def role_player_champions(
    con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()
) -> dict[str, dict[str, list[ChampionComfort]]]:
    """Each player's own champions in each role for a team, most comfortable first: role -> player_id -> list."""
    weigh = GameWeigher(con, q, p)
    rows: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in query_rows(con, "team_role_pool.sql", _params(q, team_id=team_id)):
        rows[(row["role"], row["player_id"])].append(row)
    result: dict[str, dict[str, list[ChampionComfort]]] = {role: {} for role in ROLES}
    for (role, player_id), player_rows in rows.items():
        if role in result:
            result[role][player_id] = _comforts(player_rows, weigh, p)
    return result


def ban_tendencies(
    con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()
) -> list[BanTendency]:
    """Weighted ban rates by and against a team, as a share of the team's weighted games."""
    weigh = GameWeigher(con, q, p)
    params = _params(q, team_id=team_id)
    game_weight_total = sum(weigh(r["started_epoch"], r["patch"]) for r in query_rows(con, "team_games.sql", params))
    if game_weight_total == 0:
        return []
    acc: dict[str, dict[str, Any]] = {}
    for row in query_rows(con, "ban_tendencies.sql", params):
        entry = acc.setdefault(row["champion_id"], {"name": row["champion_name"] or row["champion_id"], "by": 0.0, "against": 0.0, "phase1": 0.0})
        weight = weigh(row["started_epoch"], row["patch"])
        if row["by_team"]:
            entry["by"] += weight
            entry["phase1"] += weight * (row["seq"] <= 6)
        else:
            entry["against"] += weight
    tendencies = [
        BanTendency(
            champion_id,
            e["name"],
            e["by"] / game_weight_total,
            e["against"] / game_weight_total,
            e["phase1"] / e["by"] if e["by"] else 0.0,
        )
        for champion_id, e in acc.items()
    ]
    return sorted(tendencies, key=lambda t: (-t.ban_rate_against_team, -t.ban_rate_by_team, t.champion_name))
