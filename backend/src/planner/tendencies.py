"""How a team drafts: its first and last picks, the champions it flexes between roles and its pocket picks.

Counts are plain, not decayed, so every entry reads as "k of n games". The SQL in ``planner/sql/`` returns one
row per game, pick or roster entry; this module aggregates it (spec F-16).
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Any

import duckdb

from planner.profiles import ROLES, ProfileQuery, _params, query_rows

LIST_LIMIT = 5
FLEX_MIN_ROLES = 2
POCKET_MAX_GAMES = 3
POCKET_MIN_WINS = 2


@dataclass(frozen=True)
class PickCount:
    """``games`` of the ``of`` eligible games in one situation in which the team made this pick.

    Every game in the situation is eligible, including one with no observed pick or an unidentified one.
    """

    champion_id: str
    champion_name: str
    games: int
    of: int


@dataclass(frozen=True)
class RoleCount:
    role: str
    games: int


@dataclass(frozen=True)
class FlexPick:
    champion_id: str
    champion_name: str
    roles: list[RoleCount]


@dataclass(frozen=True)
class PocketPick:
    player_id: str
    player_name: str
    role: str | None
    champion_id: str
    champion_name: str
    games: int
    wins: int


@dataclass(frozen=True)
class TeamTendencies:
    team_id: str
    games: int
    first_picks_drafting_first: list[PickCount]
    first_picks_drafting_second: list[PickCount]
    last_picks: list[PickCount]
    flex_picks: list[FlexPick]
    pocket_picks: list[PocketPick]


def _role_order(role: str) -> tuple[int, str]:
    return (ROLES.index(role) if role in ROLES else len(ROLES), role)


def _pick_counts(rows: list[dict[str, Any]], eligible: int, names: dict[str, str]) -> list[PickCount]:
    """Count champions over ``rows``, one per game; ``eligible`` is every game in the situation, picked or not."""
    counts: dict[str, int] = defaultdict(int)
    for row in rows:
        if row["champion_id"] is not None:
            counts[row["champion_id"]] += 1
    picks = [PickCount(champion_id, names[champion_id], games, eligible) for champion_id, games in counts.items()]
    picks.sort(key=lambda p: (-p.games, p.champion_name, p.champion_id))
    return picks[:LIST_LIMIT]


def _flex_picks(played: list[dict[str, Any]], names: dict[str, str]) -> list[FlexPick]:
    games_by_role: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for row in played:
        if row["role"] in ROLES:
            games_by_role[row["champion_id"]][row["role"]].add(row["game_id"])
    flex = []
    for champion_id, by_role in games_by_role.items():
        if len(by_role) < FLEX_MIN_ROLES:
            continue
        roles = sorted(
            (RoleCount(role, len(ids)) for role, ids in by_role.items()),
            key=lambda r: (-r.games, _role_order(r.role)),
        )
        total = len(set().union(*by_role.values()))
        flex.append((total, FlexPick(champion_id, names[champion_id], roles)))
    flex.sort(key=lambda item: (-item[0], item[1].champion_name, item[1].champion_id))
    return [pick for _, pick in flex[:LIST_LIMIT]]


def _display_role(rows: list[dict[str, Any]]) -> str | None:
    """The role to show for a pocket pick: its most common playing role, else the most common recorded label.

    A label that is not a playing role (such as ``substitute``) is shown but never counts towards flex picks;
    None means no appearance recorded any role.
    """
    for allowed in (lambda r: r in ROLES, lambda r: r is not None):
        role_games: dict[str, set[str]] = defaultdict(set)
        for row in rows:
            if allowed(row["role"]):
                role_games[row["role"]].add(row["game_id"])
        if role_games:
            return min(role_games, key=lambda r: (-len(role_games[r]), _role_order(r)))
    return None


def _pocket_picks(played: list[dict[str, Any]], won: dict[str, bool], names: dict[str, str]) -> list[PocketPick]:
    entries: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in played:
        entries[(row["player_id"], row["champion_id"])].append(row)
    pockets = []
    for (player_id, champion_id), rows in entries.items():
        game_ids = {row["game_id"] for row in rows}
        wins = sum(won[game_id] for game_id in game_ids)
        if len(game_ids) > POCKET_MAX_GAMES or wins != len(game_ids) or wins < POCKET_MIN_WINS:
            continue
        role = _display_role(rows)
        pockets.append(
            PocketPick(
                player_id,
                rows[0]["player_name"] or player_id,
                role,
                champion_id,
                names[champion_id],
                len(game_ids),
                wins,
            )
        )
    pockets.sort(key=lambda p: (-p.games, p.champion_name, p.player_name, p.player_id))
    return pockets[:LIST_LIMIT]


def team_tendencies(con: duckdb.DuckDBPyConnection, team_id: str, q: ProfileQuery) -> TeamTendencies | None:
    """Draft tendencies of a team over its valid games before ``q.as_of``; None for an unknown team."""
    if con.execute("SELECT 1 FROM teams WHERE team_id = $team_id", {"team_id": team_id}).fetchone() is None:
        return None
    by_kind: dict[str, list[dict[str, Any]]] = defaultdict(list)
    names: dict[str, str] = {}
    for row in query_rows(con, "team_draft_tendencies.sql", _params(q, team_id=team_id)):
        by_kind[row["kind"]].append(row)
        if row["champion_id"] is not None:
            names[row["champion_id"]] = row["champion_name"] or row["champion_id"]
    firsts = by_kind["first_pick"]
    games = by_kind["game"]
    won = {row["game_id"]: bool(row["won"]) for row in games}
    # a game whose first drafter is unknown (drafted_first is None) belongs to neither draft-order split
    opened = [r["game_id"] for r in games if r["drafted_first"] is True]
    followed = [r["game_id"] for r in games if r["drafted_first"] is False]
    return TeamTendencies(
        team_id=team_id,
        games=len(games),
        first_picks_drafting_first=_pick_counts([r for r in firsts if r["drafted_first"] is True], len(opened), names),
        first_picks_drafting_second=_pick_counts(
            [r for r in firsts if r["drafted_first"] is False], len(followed), names
        ),
        last_picks=_pick_counts(by_kind["last_pick"], len(games), names),
        flex_picks=_flex_picks(by_kind["played"], names),
        pocket_picks=_pocket_picks(by_kind["played"], won, names),
    )
