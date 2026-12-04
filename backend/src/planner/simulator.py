"""Monte-Carlo playouts of the rest of a Fearless series, and series-level recommendations (spec F-6, §7.3.1).

Objective: the expected sum, over the games still to come, of P(game is played) times
value(game) = sum over roles of avail(us) - avail(them), where avail is the mean of the two most
comfortable champions a team may still pick in that role after Fearless locks and the game's bans.
Our side plays comfort-greedy; the opponent samples from the next-action model's pick and ban
distributions. Every candidate replays the same random streams as the baseline, so a gain is the
effect of the candidate and not sampling noise.
"""

from __future__ import annotations

import random
import time
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

import duckdb

from planner.evaluation import read_report, report_path
from planner.next_action import MixtureWeights, Priors, TeamContext, combine, components, load_priors
from planner.profiles import ROLES, ProfileQuery, ban_tendencies, team_role_pool
from planner.rules import STANDARD_ORDER, GameDraft, PlayedAction, RulePreset
from planner.series import game_play_probabilities

Side = Literal["us", "them"]
BANS_PER_TEAM = 5
TOP_CANDIDATES = 5
MAX_RECOMMENDATIONS = 5
MINUS = "−"


@dataclass(frozen=True)
class SimTeam:
    team_id: str
    comfort: dict[str, dict[str, float]]
    pick_weight: dict[str, float]
    ban_weight: dict[str, float]
    ranked: dict[str, tuple[tuple[str, float], ...]] = field(default_factory=dict, compare=False, repr=False)
    ban_order: tuple[tuple[str, float], ...] = field(default=(), compare=False, repr=False)

    def __post_init__(self) -> None:
        ranked = {
            role: tuple(sorted(self.comfort.get(role, {}).items(), key=lambda item: (-item[1], item[0])))
            for role in ROLES
        }
        object.__setattr__(self, "ranked", ranked)
        # Sorted once, so a seed gives the same playout in every process (dict order follows hashing).
        object.__setattr__(self, "ban_order", tuple(sorted(self.ban_weight.items())))

    def best_role(self, champion: str, roles: Iterable[str]) -> str | None:
        best: tuple[float, str] | None = None
        for role in roles:
            value = self.comfort.get(role, {}).get(champion)
            if value is not None and (best is None or value > best[0]):
                best = (value, role)
        return best[1] if best else None


@dataclass(frozen=True)
class SeriesState:
    best_of: int
    preset: RulePreset
    us: str
    them: str
    previous: tuple[GameDraft, ...] = ()
    winners: tuple[str, ...] = ()
    current: GameDraft | None = None

    @property
    def current_number(self) -> int:
        return len(self.previous) + 1


@dataclass(frozen=True)
class Candidate:
    kind: Literal["ban", "take", "save"]
    champion_id: str


@dataclass(frozen=True)
class RoleOutlook:
    side: Side
    role: str
    avail: float


@dataclass(frozen=True)
class GameOutlook:
    game_number: int
    p_played: float
    rows: tuple[RoleOutlook, ...]


@dataclass(frozen=True)
class Recommendation:
    candidate: Candidate
    gain: float
    reasons: tuple[str, ...]
    from_game: int | None


@dataclass(frozen=True)
class SeriesPlan:
    games: tuple[GameOutlook, ...]
    recommendations: tuple[Recommendation, ...]
    playouts: int
    seconds: float


def avail_for(team: SimTeam, role: str, unavailable: frozenset[str] | set[str]) -> float:
    """Mean of the two most comfortable champions still available in a role; a missing one counts as 0."""
    found: list[float] = []
    for champion, value in team.ranked.get(role, ()):
        if champion not in unavailable:
            found.append(value)
            if len(found) == 2:
                break
    return sum(found) / 2


def locked_for(
    preset: RulePreset, best_of: int, picks: Mapping[Any, Iterable[str]], side: str, game_number: int
) -> set[str]:
    """Champions ``side`` may not pick in ``game_number`` given each side's earlier picks in the series."""
    if preset.fearless == "off" or (preset.final_game_reset and game_number == best_of):
        return set()
    if preset.fearless == "hard":
        return {c for champions in picks.values() for c in champions}
    return set(picks.get(side, ()))


def _weighted_choice(rng: random.Random, options: list[str], weights: list[float]) -> str | None:
    if not options:
        return None
    total = sum(weights)
    if total <= 0:
        return options[rng.randrange(len(options))]
    point = rng.random() * total
    for option, weight in zip(options, weights):
        point -= weight
        if point <= 0:
            return option
    return options[-1]


class _Playout:
    """One random playout of the remaining games; reused by every candidate with the same seed."""

    def __init__(self, state: SeriesState, us: SimTeam, them: SimTeam, seed: int, candidate: Candidate | None):
        self.state = state
        self.teams: dict[Side, SimTeam] = {"us": us, "them": them}
        self.rng = random.Random(seed)
        self.candidate = candidate
        self.picks: dict[Side, list[str]] = {"us": [], "them": []}
        self.side_of: dict[str, Side] = {state.us: "us", state.them: "them"}
        for game in state.previous:
            for action in game.actions:
                if action.action == "pick" and action.team_id in self.side_of:
                    self.picks[self.side_of[action.team_id]].append(action.champion_id)

    def locked(self, side: Side, game_number: int) -> set[str]:
        return locked_for(self.state.preset, self.state.best_of, self.picks, side, game_number)

    def play_game(self, game_number: int, known: GameDraft | None) -> dict[tuple[str, str], float]:
        state = self.state
        if known is not None:
            first: Side = self.side_of.get(known.first_team_id, "us")
            actions = list(known.actions)
        else:
            first = "us" if self.rng.random() < 0.5 else "them"
            actions = []
        second: Side = "them" if first == "us" else "us"
        locked = {side: self.locked(side, game_number) for side in ("us", "them")}
        used: set[str] = set()
        bans: set[str] = set()
        picked: dict[Side, dict[str, str]] = {"us": {}, "them": {}}
        for action in actions:
            side = self.side_of.get(action.team_id, "us")
            used.add(action.champion_id)
            if action.action == "ban":
                bans.add(action.champion_id)
            else:
                role = self.teams[side].best_role(action.champion_id, [r for r in ROLES if r not in picked[side]])
                picked[side][role or next(r for r in ROLES if r not in picked[side])] = action.champion_id
        is_current = game_number == state.current_number
        reserved = (
            self.candidate.champion_id
            if self.candidate and self.candidate.kind == "save" and game_number <= state.current_number
            else None
        )
        forced = self.candidate if (self.candidate and is_current and self.candidate.kind in ("ban", "take")) else None
        for step in STANDARD_ORDER[len(actions):]:
            side = first if step.drafter == "first" else second
            other: Side = "them" if side == "us" else "us"
            if step.action == "ban":
                choice = self._ban(side, other, used, locked, forced)
                if forced and forced.kind == "ban" and choice == forced.champion_id:
                    forced = None
                if choice:
                    used.add(choice)
                    bans.add(choice)
            else:
                choice, role = self._pick(side, picked[side], used, locked[side], reserved, forced)
                if forced and forced.kind == "take" and choice == forced.champion_id:
                    forced = None
                if role:
                    picked[side][role] = choice or ""
                if choice:
                    used.add(choice)
        values = {}
        for side in ("us", "them"):
            unavailable = locked[side] | bans
            for role in ROLES:
                values[(side, role)] = avail_for(self.teams[side], role, unavailable)
        for side in ("us", "them"):
            self.picks[side].extend(c for c in picked[side].values() if c)
        return values

    def _ban(self, side: Side, other: Side, used: set[str], locked: dict, forced: Candidate | None) -> str | None:
        enemy = self.teams[other]
        if side == "us":
            if forced and forced.kind == "ban" and forced.champion_id not in used:
                return forced.champion_id
            best: tuple[float, str] | None = None
            for role in ROLES:
                for champion, value in enemy.ranked.get(role, ()):
                    if champion in used or champion in locked[other]:
                        continue
                    if best is None or (value, champion) > best:
                        best = (value, champion)
                    break
            return best[1] if best else None
        both_locked = locked["us"] & locked["them"]
        options, weights = [], []
        for champion, weight in self.teams[side].ban_order:
            if champion not in used and champion not in both_locked:
                options.append(champion)
                weights.append(weight)
        return _weighted_choice(self.rng, options, weights)

    def _pick(
        self, side: Side, picked: dict[str, str], used: set[str], locked: set[str], reserved: str | None,
        forced: Candidate | None,
    ) -> tuple[str | None, str | None]:
        team = self.teams[side]
        open_roles = [r for r in ROLES if r not in picked]
        if not open_roles:
            return None, None
        if side == "us":
            if forced and forced.kind == "take" and forced.champion_id not in used and forced.champion_id not in locked:
                role = team.best_role(forced.champion_id, open_roles) or open_roles[0]
                return forced.champion_id, role
            best: tuple[float, str, str] | None = None
            for role in open_roles:
                for champion, value in team.ranked.get(role, ()):
                    if champion in used or champion in locked or champion == reserved:
                        continue
                    if best is None or value > best[0]:
                        best = (value, champion, role)
                    break
            if best is None:
                return None, open_roles[0]
            return best[1], best[2]
        options: list[str] = []
        seen: set[str] = set()
        for role in open_roles:
            for champion, _ in team.ranked.get(role, ()):
                if champion not in used and champion not in locked and champion not in seen:
                    seen.add(champion)
                    options.append(champion)
        weights = [team.pick_weight.get(c, 0.0) + 1e-9 for c in options]
        choice = _weighted_choice(self.rng, options, weights)
        if choice is None:
            return None, open_roles[0]
        return choice, team.best_role(choice, open_roles)


def _games(state: SeriesState) -> dict[int, float]:
    wins_us = sum(1 for w in state.winners if w == state.us)
    wins_them = sum(1 for w in state.winners if w == state.them)
    return {g: p for g, p in game_play_probabilities(state.best_of, wins_us, wins_them).items() if g >= state.current_number}


def simulate(
    state: SeriesState,
    us: SimTeam,
    them: SimTeam,
    playouts: int,
    seed: int,
    candidate: Candidate | None = None,
) -> tuple[float, dict[tuple[str, str, int], float]]:
    """Mean objective and mean avail per (side, role, game) over the playouts."""
    games = _games(state)
    totals: dict[tuple[str, str, int], float] = defaultdict(float)
    objective = 0.0
    for index in range(playouts):
        playout = _Playout(state, us, them, seed * 100_003 + index, candidate)
        for game_number in sorted(games):
            known = state.current if game_number == state.current_number else None
            values = playout.play_game(game_number, known)
            value = sum(values[("us", r)] for r in ROLES) - sum(values[("them", r)] for r in ROLES)
            objective += games[game_number] * value
            for (side, role), avail in values.items():
                totals[(side, role, game_number)] += avail
    return objective / playouts, {key: total / playouts for key, total in totals.items()}


def _current_counts(state: SeriesState) -> dict[tuple[Side, str], int]:
    counts: dict[tuple[Side, str], int] = defaultdict(int)
    if state.current:
        for action in state.current.actions:
            side: Side = "us" if action.team_id == state.us else "them"
            counts[(side, action.action)] += 1
    return counts


def _unavailable_now(state: SeriesState, side: Side) -> set[str]:
    playout = _Playout(state, *(_EMPTY, _EMPTY), seed=0, candidate=None)
    unavailable = playout.locked(side, state.current_number)
    if state.current:
        unavailable |= {a.champion_id for a in state.current.actions}
    return unavailable


_EMPTY = SimTeam("", {}, {}, {})


def candidates_for(state: SeriesState, us: SimTeam, them: SimTeam) -> list[Candidate]:
    games = _games(state)
    counts = _current_counts(state)
    ours_out = _unavailable_now(state, "us")
    theirs_out = _unavailable_now(state, "them")
    found: list[Candidate] = []

    def top(team: SimTeam, excluded: set[str]) -> list[str]:
        best: dict[str, float] = {}
        for role in ROLES:
            for champion, value in team.ranked.get(role, ()):
                if champion not in excluded:
                    best[champion] = max(best.get(champion, 0.0), value)
        return [c for c, _ in sorted(best.items(), key=lambda item: (-item[1], item[0]))[:TOP_CANDIDATES]]

    def threats(team: SimTeam, excluded: set[str]) -> list[str]:
        """Champions whose ban costs the team the most avail in their best role; comfort breaks ties."""
        drop: dict[str, tuple[float, float]] = {}
        for role in ROLES:
            before = avail_for(team, role, excluded)
            for champion, value in team.ranked.get(role, ()):
                if champion in excluded:
                    continue
                loss = before - avail_for(team, role, excluded | {champion})
                if champion not in drop or (loss, value) > drop[champion]:
                    drop[champion] = (loss, value)
        ranked = sorted(drop.items(), key=lambda item: (-item[1][0], -item[1][1], item[0]))
        return [c for c, _ in ranked[:TOP_CANDIDATES]]

    if counts[("us", "ban")] < BANS_PER_TEAM and state.current_number in games:
        found += [Candidate("ban", c) for c in threats(them, theirs_out)]
    if counts[("us", "pick")] < 5 and state.current_number in games:
        found += [Candidate("take", c) for c in top(us, ours_out)]
    if any(g > state.current_number and p > 0 for g, p in games.items()):
        found += [Candidate("save", c) for c in top(us, ours_out)]
    return found


def _reasons(
    candidate: Candidate,
    base: Mapping[tuple[str, str, int], float],
    alt: Mapping[tuple[str, str, int], float],
    games: Mapping[int, float],
    them: SimTeam,
    state: SeriesState,
) -> tuple[str, ...]:
    changes = []
    for key, before in base.items():
        side, role, game = key
        after = alt.get(key, before)
        if before <= 0 or games.get(game, 0) <= 0:
            continue
        weighted = (after - before) * games[game]
        relative = (after - before) / before * 100
        if abs(weighted) > 1e-9:
            changes.append((abs(weighted), side, role, game, relative))
    changes.sort(reverse=True)
    reasons = []
    for _, side, role, game, relative in changes[:2]:
        sign = "+" if relative > 0 else MINUS
        amount = f"{round(abs(relative))}%" if abs(relative) >= 0.5 else "<1%"
        reasons.append(f"{'Our' if side == 'us' else 'Their'} {role} comfort in game {game}: {sign}{amount}")
    if candidate.kind == "ban":
        role = them.best_role(candidate.champion_id, ROLES)
        if role:
            top4 = [c for c, _ in them.ranked.get(role, ())[:4]]
            gone = _unavailable_now(state, "them")
            k = sum(1 for c in top4 if c in gone and c != candidate.champion_id)
            if k >= 2:
                reasons.append(f"Their {role}: {k} of their top-4 champions are already used, banned or locked")
    return tuple(reasons)


def plan(state: SeriesState, us: SimTeam, them: SimTeam, playouts: int = 96, seed: int = 7) -> SeriesPlan:
    started = time.perf_counter()
    games = _games(state)
    base_objective, base = simulate(state, us, them, playouts, seed)
    recommendations = []
    for candidate in candidates_for(state, us, them):
        objective, alt = simulate(state, us, them, playouts, seed, candidate)
        gain = objective - base_objective
        if gain > 1e-9:
            recommendations.append(
                Recommendation(
                    candidate,
                    round(gain, 4),
                    _reasons(candidate, base, alt, games, them, state),
                    state.current_number + 1 if candidate.kind == "save" else None,
                )
            )
    recommendations.sort(key=lambda r: (-r.gain, r.candidate.kind, r.candidate.champion_id))
    outlook = tuple(
        GameOutlook(
            game,
            p,
            tuple(RoleOutlook(side, role, round(base.get((side, role, game), 0.0), 4)) for side in ("us", "them") for role in ROLES),
        )
        for game, p in sorted(games.items())
    )
    return SeriesPlan(outlook, tuple(recommendations[:MAX_RECOMMENDATIONS]), playouts, round(time.perf_counter() - started, 3))


def _league(con: duckdb.DuckDBPyConnection, team_id: str, as_of: datetime) -> str:
    row = con.execute(
        "SELECT s.league FROM games AS g JOIN series AS s USING (series_id) "
        "WHERE g.valid AND $team IN (g.blue_team_id, g.red_team_id) AND g.started_at < CAST($as_of AS TIMESTAMPTZ) "
        "ORDER BY g.started_at DESC LIMIT 1",
        {"team": team_id, "as_of": as_of.isoformat()},
    ).fetchone()
    return row[0] if row else ""


def _context(con: duckdb.DuckDBPyConnection, team_id: str, as_of: datetime) -> TeamContext:
    q = ProfileQuery(as_of=as_of)
    return TeamContext(team_id, _league(con, team_id, as_of), team_role_pool(con, team_id, q), ban_tendencies(con, team_id, q))


def build_team(
    team: TeamContext, opponent: TeamContext, priors: Priors, weights: MixtureWeights, champions: list[str]
) -> SimTeam:
    """Comfort per role, plus the next-action model's pick and ban distributions for an empty game."""
    opening = GameDraft(1, team.team_id, opponent.team_id, team.team_id)
    after_bans = GameDraft(
        1, team.team_id, opponent.team_id, team.team_id,
        tuple(PlayedAction("ban", team.team_id if i % 2 == 0 else opponent.team_id, f"__placeholder{i}") for i in range(6)),
    )
    preset = RulePreset("off", "off")
    ban_parts = components(opening, [], 1, preset, team, opponent, priors, champions)
    pick_parts = components(after_bans, [], 1, preset, team, opponent, priors, champions)
    return SimTeam(
        team.team_id,
        {role: {c.champion_id: c.comfort for c in team.pool.get(role, [])} for role in ROLES},
        dict(combine(pick_parts, weights)) if pick_parts else {},
        dict(combine(ban_parts, weights)) if ban_parts else {},
    )


def plan_for(
    con: duckdb.DuckDBPyConnection,
    state: SeriesState,
    as_of: datetime,
    db_path: Path | None = None,
    playouts: int = 96,
    seed: int = 7,
) -> SeriesPlan:
    started = time.perf_counter()
    priors = load_priors(con, as_of)
    report = read_report(report_path(db_path)) if db_path else None
    weights = report.weights if report else MixtureWeights()
    champions = [row[0] for row in con.execute("SELECT champion_id FROM champions").fetchall()]
    ours, theirs = _context(con, state.us, as_of), _context(con, state.them, as_of)
    us = build_team(ours, theirs, priors, weights, champions)
    them = build_team(theirs, ours, priors, weights, champions)
    result = plan(state, us, them, playouts, seed)
    return SeriesPlan(result.games, result.recommendations, result.playouts, round(time.perf_counter() - started, 3))
