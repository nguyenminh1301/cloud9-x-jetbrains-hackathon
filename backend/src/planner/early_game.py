"""Where a team fights in the first 15 minutes and how its jungler opens the game (spec F-18).

The SQL in ``planner/sql/`` returns one row per game and one per kill; this module mirrors red-side positions so
every team is drawn from the blue corner, assigns regions and aggregates. Counts are plain, not decayed, so every
rate reads as "k of n games".
"""

from __future__ import annotations

from dataclasses import dataclass
from statistics import median
from typing import Any, Literal

import duckdb

from planner.macro import Rate
from planner.profiles import ProfileQuery, _params, query_rows

# Both windows include their last second: a kill at exactly 900 s or 480 s still counts.
FIGHT_WINDOW_S = 900.0
GANK_WINDOW_S = 480.0
POINT_LIMIT = 4000
REGIONS: tuple[str, ...] = ("top", "mid", "bot", "jungle", "base")
_BASE_NEAR = 0.30
_BASE_FAR = 1.70
_LANE_EDGE = 0.15
_MID_BAND = 0.10
_DECIMALS = 9


@dataclass(frozen=True)
class KillPoint:
    """A kill by the team or a death of one of its players, in the frame where the team starts bottom-left."""

    u: float
    v: float
    kind: Literal["kill", "death"]
    game_time_s: float
    region: str


@dataclass(frozen=True)
class RegionCount:
    region: str
    count: int


@dataclass(frozen=True)
class TeamEarlyGame:
    """Early fights of a team.

    ``first_blood`` counts the games in which any team drew first blood; its denominator is the games with at least
    one kill, which can be fewer than ``games``. A game's first gank is the first kill at or before
    ``GANK_WINDOW_S`` in which the team's jungler was the killer or an assister, whether or not the kill has a
    position. ``first_gank_games`` and ``first_gank_time_s`` (the median time) cover every such game; ``first_gank``
    has one entry per region for those whose kill has a position, so its counts can add up to fewer than
    ``first_gank_games``. ``no_early_gank`` counts the games with a known jungler and no such kill. A game whose
    roster names no jungler is in none of these numbers. ``points`` holds at most ``POINT_LIMIT`` points: above that
    it keeps every k-th point in time order, and ``points_total`` is the count before sampling.
    """

    team_id: str
    games: int
    points: list[KillPoint]
    points_total: int
    first_blood: Rate
    first_blood_time_s: float | None
    first_gank: list[RegionCount]
    first_gank_games: int
    no_early_gank: int
    first_gank_time_s: float | None
    kill_regions: list[RegionCount]


def region_of(u: float, v: float) -> str:
    """Region of a point seen from the blue corner; the first matching rule wins."""
    total = round(u + v, _DECIMALS)
    if total < _BASE_NEAR or total > _BASE_FAR:
        return "base"
    if u < _LANE_EDGE or v > 1 - _LANE_EDGE:
        return "top"
    if v < _LANE_EDGE or u > 1 - _LANE_EDGE:
        return "bot"
    if round(abs(u - v), _DECIMALS) < _MID_BAND:
        return "mid"
    return "jungle"


def _frame(x: float, y: float, is_blue: bool) -> tuple[float, float]:
    """Blue positions stay; red positions are reflected across the anti-diagonal, (u, v) -> (1 - v, 1 - u).

    The red base moves to the bottom-left corner while top, bot, mid, the dragon and Baron stay where they are,
    and every region rule is symmetric under this reflection, so one kill has the same region for both teams.
    """
    if is_blue:
        return round(x, _DECIMALS), round(y, _DECIMALS)
    return round(1 - y, _DECIMALS), round(1 - x, _DECIMALS)


def _region_counts(regions: list[str]) -> list[RegionCount]:
    return [RegionCount(region, regions.count(region)) for region in REGIONS]


def _median(values: list[float]) -> float | None:
    return float(median(values)) if values else None


def team_early_game(con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery) -> TeamEarlyGame | None:
    """Early fights of a team over its valid games before ``q.as_of``; None for an unknown team."""
    if con.execute("SELECT 1 FROM teams WHERE team_id = $team_id", {"team_id": team_id}).fetchone() is None:
        return None
    games: dict[str, dict[str, Any]] = {}
    kills: list[dict[str, Any]] = []
    for row in query_rows(con, "team_early_game.sql", _params(q, team_id=team_id)):
        if row["kind"] == "game":
            games[row["game_id"]] = row
        else:
            kills.append(row)

    points: list[KillPoint] = []
    kill_regions: list[str] = []
    first_blood: dict[str, tuple[float, str]] = {}
    # game -> (time of the jungler's first kill or assist, its region or None when the kill has no position)
    first_gank: dict[str, tuple[float, str | None]] = {}
    # kills in the same second keep their feed order: ``seq`` is the row order the ingest wrote them in
    for kill in sorted(kills, key=lambda k: (k["game_time_s"], k["seq"])):
        game = games[kill["game_id"]]
        game_id, time_s = kill["game_id"], kill["game_time_s"]
        if game_id not in first_blood and kill["killer_team_id"] is not None:
            first_blood[game_id] = (time_s, kill["killer_team_id"])
        position = (kill["x"], kill["y"])
        region: str | None = None
        if None not in position:
            u, v = _frame(*position, game["is_blue"])
            region = region_of(u, v)
        # the first gank does not need a position: an unpositioned jungler kill is still the game's first gank
        involved = {kill["killer_player_id"], *(kill["assister_ids"] or ())}
        if time_s <= GANK_WINDOW_S and game_id not in first_gank and set(game["jungler_ids"] or ()) & involved:
            first_gank[game_id] = (time_s, region)
        if region is None or time_s > FIGHT_WINDOW_S:
            continue
        if kill["killer_team_id"] == team_id:
            kind: Literal["kill", "death"] = "kill"
        elif kill["victim_team_id"] == team_id:
            kind = "death"
        else:
            continue
        points.append(KillPoint(u, v, kind, time_s, region))
        if kind == "kill":
            kill_regions.append(region)

    own_blood_times = [time_s for time_s, owner in first_blood.values() if owner == team_id]
    ganked = list(first_gank.values())
    with_jungler = sum(bool(game["jungler_ids"]) for game in games.values())
    points.sort(key=lambda p: (p.game_time_s, p.kind, p.u, p.v))
    step = -(-len(points) // POINT_LIMIT) or 1
    return TeamEarlyGame(
        team_id=team_id,
        games=len(games),
        points=points[::step],
        points_total=len(points),
        first_blood=Rate(
            len(own_blood_times), len(first_blood), len(own_blood_times) / len(first_blood) if first_blood else None
        ),
        first_blood_time_s=_median(own_blood_times),
        first_gank=_region_counts([region for _, region in ganked if region is not None]),
        first_gank_games=len(ganked),
        no_early_gank=with_jungler - len(ganked),
        first_gank_time_s=_median([time_s for time_s, _ in ganked]),
        kill_regions=_region_counts(kill_regions),
    )
