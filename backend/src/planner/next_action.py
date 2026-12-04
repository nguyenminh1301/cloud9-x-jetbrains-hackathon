"""Next-action model: a probability for every legal champion at the next draft step (spec F-5).

The score mixes three distributions over the legal candidates:
the acting team's own habits (comfort in its open roles for picks; its ban habits and the opponent's
comfort for bans), the league's recent usage and the overall usage. Every input is computed as of a
moment, so a replay never sees the game it predicts (spec §7.3.2).
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime

import duckdb

from planner.profiles import (
    ROLES,
    BanTendency,
    ChampionComfort,
    ComfortParams,
    GameWeigher,
    ProfileQuery,
    query_rows,
)
from planner.rules import GameDraft, RulePreset, legal_champions, step_at

FLOOR = 1e-6


@dataclass(frozen=True)
class Usage:
    picks: dict[str, float] = field(default_factory=dict)
    bans: dict[str, float] = field(default_factory=dict)

    def of(self, action: str) -> dict[str, float]:
        return self.picks if action == "pick" else self.bans


@dataclass(frozen=True)
class Priors:
    league: dict[str, Usage]
    overall: Usage
    role_share: dict[str, dict[str, float]]


@dataclass(frozen=True)
class MixtureWeights:
    team: float = 0.5
    league: float = 0.3
    overall: float = 0.2
    own_bans: float = 0.4


@dataclass(frozen=True)
class TeamContext:
    team_id: str
    league: str
    pool: dict[str, list[ChampionComfort]]
    bans: list[BanTendency]


def load_priors(con: duckdb.DuckDBPyConnection, as_of: datetime, p: ComfortParams = ComfortParams()) -> Priors:
    """Weighted pick and ban usage per league and overall, and each champion's role shares, as of ``as_of``."""
    query = ProfileQuery(as_of=as_of)
    weigh = GameWeigher(con, query, p)
    params = {"as_of": weigh.as_of_iso}
    league_picks: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    league_bans: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    picks: dict[str, float] = defaultdict(float)
    bans: dict[str, float] = defaultdict(float)
    for row in query_rows(con, "champion_usage.sql", params):
        weight = weigh(row["started_epoch"], row["patch"])
        target, by_league = (picks, league_picks) if row["action"] == "pick" else (bans, league_bans)
        target[row["champion_id"]] += weight
        by_league[row["league"]][row["champion_id"]] += weight
    roles: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for row in query_rows(con, "champion_roles.sql", params):
        roles[row["champion_id"]][row["role"]] += weigh(row["started_epoch"], row["patch"])
    leagues = set(league_picks) | set(league_bans)
    return Priors(
        league={name: Usage(dict(league_picks[name]), dict(league_bans[name])) for name in leagues},
        overall=Usage(dict(picks), dict(bans)),
        role_share={champion: _normalised(shares) for champion, shares in roles.items()},
    )


def _normalised(scores: Mapping[str, float]) -> dict[str, float]:
    total = sum(scores.values())
    return {key: value / total for key, value in scores.items()} if total else {}


def _comfort_by_role(pool: Mapping[str, Sequence[ChampionComfort]]) -> dict[str, dict[str, float]]:
    return {role: {c.champion_id: c.comfort for c in pool.get(role, [])} for role in ROLES}


def open_roles(
    picks: Sequence[str],
    pool: Mapping[str, Sequence[ChampionComfort]],
    role_share: Mapping[str, Mapping[str, float]],
) -> tuple[str, ...]:
    """The roles a team has not filled yet; each pick, in order, takes its most likely free role."""
    comfort = _comfort_by_role(pool)
    free = list(ROLES)
    for champion in picks:
        if not free:
            break
        shares = role_share.get(champion, {})
        best = max(free, key=lambda role: shares.get(role, 0.0) + comfort[role].get(champion, 0.0))
        free.remove(best)
    return tuple(free)


def _distribution(scores: Mapping[str, float], candidates: Sequence[str]) -> dict[str, float]:
    """Normalise over the candidates; all-zero scores give a uniform distribution."""
    values = {c: max(0.0, scores.get(c, 0.0)) for c in candidates}
    if not any(values.values()):
        return {c: 1.0 / len(candidates) for c in candidates}
    total = sum(v + FLOOR for v in values.values())
    return {c: (v + FLOOR) / total for c, v in values.items()}


def _role_comfort(team: TeamContext, game: GameDraft, priors: Priors) -> dict[str, float]:
    picks = [a.champion_id for a in game.actions if a.action == "pick" and a.team_id == team.team_id]
    comfort = _comfort_by_role(team.pool)
    scores: dict[str, float] = defaultdict(float)
    for role in open_roles(picks, team.pool, priors.role_share):
        for champion, value in comfort[role].items():
            scores[champion] += value
    return scores


def _candidates(
    game: GameDraft, previous: Sequence[GameDraft], best_of: int, preset: RulePreset, champions: Iterable[str]
) -> tuple[str, list[str]] | None:
    step = step_at(game, len(game.actions))
    if step is None:
        return None
    candidates = sorted(legal_champions(preset, best_of, previous, game, champions))
    return (step[0].action, candidates) if candidates else None


@dataclass(frozen=True)
class Components:
    """The distributions ``predict`` mixes for one step, kept apart so weights can be refitted cheaply."""

    action: str
    candidates: list[str]
    team: dict[str, float]
    own_bans: dict[str, float]
    league: dict[str, float]
    overall: dict[str, float]


def components(
    game: GameDraft,
    previous: Sequence[GameDraft],
    best_of: int,
    preset: RulePreset,
    acting: TeamContext,
    opponent: TeamContext,
    priors: Priors,
    champions: Iterable[str],
) -> Components | None:
    """The per-step distributions over the legal candidates, or None when no step or candidate is left."""
    found = _candidates(game, previous, best_of, preset, champions)
    if found is None:
        return None
    action, candidates = found
    if action == "pick":
        team = _distribution(_role_comfort(acting, game, priors), candidates)
        own: dict[str, float] = {}
    else:
        team = _distribution(_role_comfort(opponent, game, priors), candidates)
        own = _distribution({b.champion_id: b.ban_rate_by_team for b in acting.bans}, candidates)
    return Components(
        action,
        candidates,
        team,
        own,
        _distribution(priors.league.get(acting.league, Usage()).of(action), candidates),
        _distribution(priors.overall.of(action), candidates),
    )


def combine(parts: Components, w: MixtureWeights) -> list[tuple[str, float]]:
    """Mix the components with the weights; highest probability first."""
    mixed = {}
    for c in parts.candidates:
        team = parts.team[c]
        if parts.action == "ban":
            team = w.own_bans * parts.own_bans[c] + (1 - w.own_bans) * team
        mixed[c] = w.team * team + w.league * parts.league[c] + w.overall * parts.overall[c]
    total = sum(mixed.values())
    return sorted(((c, v / total) for c, v in mixed.items()), key=lambda item: (-item[1], item[0]))


def predict(
    game: GameDraft,
    previous: Sequence[GameDraft],
    best_of: int,
    preset: RulePreset,
    acting: TeamContext,
    opponent: TeamContext,
    priors: Priors,
    champions: Iterable[str],
    w: MixtureWeights = MixtureWeights(),
) -> list[tuple[str, float]]:
    """Probability of each legal champion at the next step, highest first; empty when the draft is over."""
    parts = components(game, previous, best_of, preset, acting, opponent, priors, champions)
    return [] if parts is None else combine(parts, w)


def popularity_baseline(
    game: GameDraft,
    previous: Sequence[GameDraft],
    best_of: int,
    preset: RulePreset,
    priors: Priors,
    champions: Iterable[str],
) -> list[tuple[str, float]]:
    """The baseline the model must beat: overall usage of the step's action over the legal champions."""
    found = _candidates(game, previous, best_of, preset, champions)
    if found is None:
        return []
    action, candidates = found
    scores = _distribution(priors.overall.of(action), candidates)
    return sorted(scores.items(), key=lambda item: (-item[1], item[0]))
