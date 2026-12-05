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

    def __post_init__(self) -> None:
        teams = {self.us, self.them}
        if len(self.winners) != len(self.previous):
            raise ValueError("each previous game needs exactly one winner")
        if any(winner not in teams for winner in self.winners):
            raise ValueError("every winner must be one of the two teams")
        games = (*self.previous, *((self.current,) if self.current else ()))
        for game in games:
            if game.first_team_id not in teams:
                raise ValueError(f"game {game.game_number} names an unknown team as first drafter")
            for action in game.actions:
                if action.team_id not in teams:
                    raise ValueError(f"draft action by unknown team {action.team_id}")
        if self.current and self.current.game_number != self.current_number:
            raise ValueError(f"the current game must be game {self.current_number}")

    @property
    def current_number(self) -> int:
        return len(self.previous) + 1

    @property
    def draft_complete(self) -> bool:
        return self.current is not None and len(self.current.actions) >= len(STANDARD_ORDER)

    @property
    def open_game(self) -> int:
        """The first game whose draft can still change: the next one when the current draft is finished."""
        return self.current_number + 1 if self.draft_complete else self.current_number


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
    reason_items: tuple[dict, ...]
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


def _weighted_choice(u: float, options: list[str], weights: list[float]) -> str | None:
    """Pick with probability proportional to weight, driven by one uniform number ``u`` in [0, 1)."""
    if not options:
        return None
    total = sum(weights)
    if total <= 0:
        return options[min(int(u * len(options)), len(options) - 1)]
    point = u * total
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
        # Common random numbers: every (game, step) has its own uniform, drawn up front, so a candidate that
        # skips or adds a draw cannot shift the draws of later steps and games.
        rng = random.Random(seed)
        steps = len(STANDARD_ORDER) + 1
        self.uniforms = {g: [rng.random() for _ in range(steps)] for g in range(state.current_number, state.best_of + 1)}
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
        """Play one game; each role's avail is frozen when its team picks for it (later bans cannot touch it)."""
        state = self.state
        uniforms = self.uniforms[game_number]
        if known is not None:
            first: Side = self.side_of[known.first_team_id]
            actions = list(known.actions)
        else:
            first = "us" if uniforms[-1] < 0.5 else "them"
            actions = []
        second: Side = "them" if first == "us" else "us"
        locked = {side: self.locked(side, game_number) for side in ("us", "them")}
        candidate = self.candidate
        reserved = (
            {candidate.champion_id}
            if candidate and candidate.kind == "save" and game_number <= state.open_game
            else set()
        )
        forced = candidate if (candidate and game_number == state.current_number and candidate.kind in ("ban", "take")) else None
        used: set[str] = set()
        picked: dict[Side, dict[str, str]] = {"us": {}, "them": {}}
        values: dict[tuple[str, str], float] = {}

        def record(side: Side, role: str, champion: str | None) -> None:
            unavailable = locked[side] | used | (reserved if side == "us" else set())
            values[(side, role)] = avail_for(self.teams[side], role, unavailable)
            picked[side][role] = champion or ""
            if champion:
                used.add(champion)

        for action in actions:
            side = self.side_of[action.team_id]
            if action.action == "ban":
                used.add(action.champion_id)
                continue
            open_roles = [r for r in ROLES if r not in picked[side]]
            if open_roles:
                record(side, self.teams[side].best_role(action.champion_id, open_roles) or open_roles[0], action.champion_id)
        for index in range(len(actions), len(STANDARD_ORDER)):
            step = STANDARD_ORDER[index]
            side = first if step.drafter == "first" else second
            other: Side = "them" if side == "us" else "us"
            u = uniforms[index]
            if step.action == "ban":
                choice = self._ban(side, other, used, locked, picked, forced, u)
                if forced and forced.kind == "ban" and choice == forced.champion_id:
                    forced = None
                if choice:
                    used.add(choice)
            else:
                choice, role = self._pick(side, picked[side], used, locked[side], reserved if side == "us" else set(), forced, u)
                if forced and forced.kind == "take" and choice == forced.champion_id:
                    forced = None
                if role:
                    record(side, role, choice)
        for side in ("us", "them"):
            for role in ROLES:
                if (side, role) not in values:
                    values[(side, role)] = avail_for(self.teams[side], role, locked[side] | used)
        for side in ("us", "them"):
            self.picks[side].extend(c for c in picked[side].values() if c)
        return values

    def _ban(
        self, side: Side, other: Side, used: set[str], locked: dict, picked: dict, forced: Candidate | None, u: float
    ) -> str | None:
        enemy = self.teams[other]
        if side == "us":
            if forced and forced.kind == "ban" and forced.champion_id not in used:
                return forced.champion_id
            best: tuple[float, str] | None = None
            for role in (r for r in ROLES if r not in picked[other]):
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
        return _weighted_choice(u, options, weights)

    def _pick(
        self, side: Side, picked: dict[str, str], used: set[str], locked: set[str], reserved: set[str],
        forced: Candidate | None, u: float,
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
                    if champion in used or champion in locked or champion in reserved:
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
        choice = _weighted_choice(u, options, weights)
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


def _open_roles(state: SeriesState, side: Side, team: SimTeam) -> list[str]:
    """Roles a side has not filled yet in the current game, assigning its recorded picks like the playouts do."""
    filled: list[str] = []
    side_team = state.us if side == "us" else state.them
    if state.current:
        for action in state.current.actions:
            if action.action == "pick" and action.team_id == side_team:
                free = [r for r in ROLES if r not in filled]
                if free:
                    filled.append(team.best_role(action.champion_id, free) or free[0])
    return [r for r in ROLES if r not in filled]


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

    def top(team: SimTeam, excluded: set[str], roles: Iterable[str] = ROLES) -> list[str]:
        best: dict[str, float] = {}
        for role in roles:
            for champion, value in team.ranked.get(role, ()):
                if champion not in excluded:
                    best[champion] = max(best.get(champion, 0.0), value)
        return [c for c, _ in sorted(best.items(), key=lambda item: (-item[1], item[0]))[:TOP_CANDIDATES]]

    def threats(team: SimTeam, excluded: set[str], roles: Iterable[str]) -> list[str]:
        """Champions whose ban costs the team the most avail in an open role; comfort breaks ties."""
        drop: dict[str, tuple[float, float]] = {}
        for role in roles:
            before = avail_for(team, role, excluded)
            for champion, value in team.ranked.get(role, ()):
                if champion in excluded:
                    continue
                loss = before - avail_for(team, role, excluded | {champion})
                if champion not in drop or (loss, value) > drop[champion]:
                    drop[champion] = (loss, value)
        ranked = sorted(drop.items(), key=lambda item: (-item[1][0], -item[1][1], item[0]))
        return [c for c, _ in ranked[:TOP_CANDIDATES]]

    live = not state.draft_complete and state.current_number in games
    if live and counts[("us", "ban")] < BANS_PER_TEAM:
        found += [Candidate("ban", c) for c in threats(them, theirs_out, _open_roles(state, "them", them))]
    if live and counts[("us", "pick")] < 5:
        found += [Candidate("take", c) for c in top(us, ours_out, _open_roles(state, "us", us))]
    if any(g > state.open_game and p > 0 for g, p in games.items()):
        found += [Candidate("save", c) for c in top(us, ours_out)]
    return found


def _reason_text(item: Mapping[str, object]) -> str:
    """English sentence for one structured reason item."""
    if item["kind"] == "comfort":
        # Rounding undoes the float error of change = relative / 100 so x.5 boundaries format as before.
        relative = round(float(item["change"]) * 100, 9)  # type: ignore[arg-type]
        sign = "+" if relative > 0 else MINUS
        amount = f"{round(abs(relative))}%" if abs(relative) >= 0.5 else "<1%"
        return f"{'Our' if item['side'] == 'us' else 'Their'} {item['role']} comfort in game {item['game']}: {sign}{amount}"
    return f"Their {item['role']}: {item['used']} of their top-4 champions are already used, banned or locked"


def _reasons(
    candidate: Candidate,
    base: Mapping[tuple[str, str, int], float],
    alt: Mapping[tuple[str, str, int], float],
    games: Mapping[int, float],
    them: SimTeam,
    state: SeriesState,
) -> tuple[tuple[str, ...], tuple[dict, ...]]:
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
    items: list[dict] = []
    for _, side, role, game, relative in changes[:2]:
        items.append({"kind": "comfort", "side": side, "role": role, "game": game, "change": relative / 100})
    if candidate.kind == "ban":
        role = them.best_role(candidate.champion_id, ROLES)
        if role:
            top4 = [c for c, _ in them.ranked.get(role, ())[:4]]
            gone = _unavailable_now(state, "them")
            k = sum(1 for c in top4 if c in gone and c != candidate.champion_id)
            if k >= 2:
                items.append({"kind": "exhausted", "role": role, "used": k, "of": 4})
    return tuple(_reason_text(i) for i in items), tuple(items)


def plan(state: SeriesState, us: SimTeam, them: SimTeam, playouts: int = 96, seed: int = 7) -> SeriesPlan:
    started = time.perf_counter()
    games = _games(state)
    base_objective, base = simulate(state, us, them, playouts, seed)
    recommendations = []
    for candidate in candidates_for(state, us, them):
        objective, alt = simulate(state, us, them, playouts, seed, candidate)
        gain = objective - base_objective
        if gain > 1e-9:
            reasons, reason_items = _reasons(candidate, base, alt, games, them, state)
            recommendations.append(
                Recommendation(
                    candidate,
                    round(gain, 4),
                    reasons,
                    reason_items,
                    state.open_game + 1 if candidate.kind == "save" else None,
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
