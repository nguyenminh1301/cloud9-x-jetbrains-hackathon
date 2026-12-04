"""Time-based hold-out evaluation of the next-action model against a popularity baseline (spec F-5).

Every valid game with a complete draft is replayed step by step. Each prediction uses profiles and
usage as of the start of the game's series, so nothing from the game itself or later leaks in
(spec §7.3.2). Mixture weights are fitted on a validation window that ends at the cutoff; the
reported metrics come only from games on or after the cutoff.
"""

from __future__ import annotations

import itertools
import json
import math
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

import duckdb

from planner.next_action import (
    Components,
    MixtureWeights,
    Priors,
    TeamContext,
    combine,
    components,
    load_priors,
)
from planner.profiles import ProfileQuery, ban_tendencies, team_role_pool
from planner.rules import PRESETS, GameDraft, IllegalAction, PlayedAction, RulePreset, apply

CUTOFF = datetime(2026, 4, 1, tzinfo=UTC)
VALIDATION_START = datetime(2026, 1, 1, tzinfo=UTC)
REPORT_NAME = "next_action_evaluation.json"
MIN_PROBABILITY = 1e-9

GAMES_SQL = """
SELECT
    g.game_id,
    g.series_id,
    g.game_number,
    g.blue_team_id,
    g.red_team_id,
    g.first_team_id,
    g.started_at,
    s.league,
    s.format,
    min(g.started_at) OVER (PARTITION BY g.series_id) AS series_start
FROM games AS g
JOIN series AS s USING (series_id)
WHERE g.valid
ORDER BY g.series_id, g.game_number
"""


@dataclass(frozen=True)
class Metrics:
    steps: int
    top1: float
    top5: float
    log_loss: float


@dataclass(frozen=True)
class EvaluationReport:
    cutoff: str
    weights: MixtureWeights
    train_games: int
    test_games: int
    skipped_games: int
    model: dict[str, Metrics]
    baseline: dict[str, Metrics]
    seconds: float


@dataclass(frozen=True)
class _Step:
    parts: Components
    truth: str


def _best_of(series_format: str | None) -> int:
    try:
        return int(str(series_format).rsplit("-", 1)[-1])
    except ValueError:
        return 1


def _collect(
    con: duckdb.DuckDBPyConnection, start: datetime | None, end: datetime | None, preset: RulePreset
) -> tuple[list[_Step], int, int]:
    """Replay the games with ``start <= started_at < end``; return the steps, replayed and skipped games."""
    actions: dict[str, list[tuple[str, str, str]]] = {}
    for game_id, action, team_id, champion_id in con.execute(
        "SELECT game_id, action, team_id, champion_id FROM draft_actions ORDER BY game_id, seq"
    ).fetchall():
        actions.setdefault(game_id, []).append((action, team_id, champion_id))
    champions = [row[0] for row in con.execute("SELECT champion_id FROM champions").fetchall()]
    priors_cache: dict[datetime, Priors] = {}
    teams_cache: dict[tuple[str, datetime, str], TeamContext] = {}

    def team(member: str, moment: datetime, member_league: str) -> TeamContext:
        key = (member, moment, member_league)
        if key not in teams_cache:
            q = ProfileQuery(as_of=moment)
            teams_cache[key] = TeamContext(
                member, member_league, team_role_pool(con, member, q), ban_tendencies(con, member, q)
            )
        return teams_cache[key]

    steps: list[_Step] = []
    replayed = skipped = 0
    previous: dict[str, list[GameDraft]] = {}
    for row in con.execute(GAMES_SQL).fetchall():
        game_id, series_id, number, blue, red, first, started, league, fmt, series_start = row
        played = actions.get(game_id, [])
        history = previous.setdefault(series_id, [])
        done = GameDraft(number, blue, red, first or blue, tuple(PlayedAction(a, t, c) for a, t, c in played))
        in_window = (start is None or started >= start) and (end is None or started < end)
        if not in_window or len(played) != 20:
            history.append(done)
            continue
        as_of = series_start
        if as_of not in priors_cache:
            priors_cache[as_of] = load_priors(con, as_of)
        game = GameDraft(number, blue, red, first or blue)
        best_of = _best_of(fmt)
        game_steps: list[_Step] = []
        try:
            for action, team_id, champion_id in played:
                opponent_id = red if team_id == blue else blue
                parts = components(
                    game, history, best_of, preset,
                    team(team_id, as_of, league), team(opponent_id, as_of, league),
                    priors_cache[as_of], champions,
                )
                if parts is None or parts.action != action:
                    raise IllegalAction(f"step {len(game.actions) + 1} of {game_id} does not match the standard order")
                game_steps.append(_Step(parts, champion_id))
                game = apply(preset, best_of, history, game, champion_id)
        except IllegalAction:
            skipped += 1
        else:
            steps.extend(game_steps)
            replayed += 1
        history.append(done)
    return steps, replayed, skipped


def _metrics(ranked: list[tuple[list[tuple[str, float]], str]]) -> Metrics:
    if not ranked:
        return Metrics(0, 0.0, 0.0, 0.0)
    top1 = top5 = 0
    loss = 0.0
    for distribution, truth in ranked:
        order = [c for c, _ in distribution]
        probability = dict(distribution).get(truth, 0.0)
        top1 += order[:1] == [truth]
        top5 += truth in order[:5]
        loss -= math.log(max(probability, MIN_PROBABILITY))
    n = len(ranked)
    return Metrics(n, top1 / n, top5 / n, loss / n)


def _score(steps: list[_Step], w: MixtureWeights) -> dict[str, Metrics]:
    ranked = [(combine(s.parts, w), s.truth, s.parts.action) for s in steps]
    return {
        "all": _metrics([(d, t) for d, t, _ in ranked]),
        "pick": _metrics([(d, t) for d, t, a in ranked if a == "pick"]),
        "ban": _metrics([(d, t) for d, t, a in ranked if a == "ban"]),
    }


def _baseline(steps: list[_Step]) -> dict[str, Metrics]:
    """Overall usage of the step's action alone: the mixture with all weight on the overall component."""
    return _score(steps, MixtureWeights(team=0.0, league=0.0, overall=1.0, own_bans=0.0))


def fit_weights(steps: list[_Step]) -> MixtureWeights:
    """Grid search on validation steps, maximising top-5 accuracy (ties broken by lower log loss)."""
    best: tuple[tuple[float, float], MixtureWeights] | None = None
    for team, league, own in itertools.product((0.3, 0.5, 0.7), (0.1, 0.2, 0.3), (0.2, 0.4, 0.6)):
        w = MixtureWeights(team=team, league=league, overall=round(1.0 - team - league, 10), own_bans=own)
        if w.overall < 0:
            continue
        m = _score(steps, w)["all"]
        key = (m.top5, -m.log_loss)
        if best is None or key > best[0]:
            best = (key, w)
    return best[1] if best else MixtureWeights()


def evaluate(
    con: duckdb.DuckDBPyConnection,
    cutoff: datetime = CUTOFF,
    validation_start: datetime = VALIDATION_START,
    preset: RulePreset = PRESETS["hard"],
) -> EvaluationReport:
    started = time.perf_counter()
    validation, _, _ = _collect(con, validation_start, cutoff, preset)
    weights = fit_weights(validation)
    test, replayed, skipped = _collect(con, cutoff, None, preset)
    train_games = con.execute(
        "SELECT count(*) FROM games WHERE valid AND started_at < CAST($cutoff AS TIMESTAMPTZ)",
        {"cutoff": cutoff.isoformat()},
    ).fetchone()[0]
    return EvaluationReport(
        cutoff=cutoff.isoformat(),
        weights=weights,
        train_games=int(train_games),
        test_games=replayed,
        skipped_games=skipped,
        model=_score(test, weights),
        baseline=_baseline(test),
        seconds=round(time.perf_counter() - started, 1),
    )


def write_report(report: EvaluationReport, path: Path) -> None:
    Path(path).write_text(json.dumps(asdict(report), indent=2) + "\n", encoding="utf-8")


def read_report(path: Path) -> EvaluationReport | None:
    path = Path(path)
    if not path.is_file():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return EvaluationReport(
        cutoff=data["cutoff"],
        weights=MixtureWeights(**data["weights"]),
        train_games=data["train_games"],
        test_games=data["test_games"],
        skipped_games=data["skipped_games"],
        model={k: Metrics(**v) for k, v in data["model"].items()},
        baseline={k: Metrics(**v) for k, v in data["baseline"].items()},
        seconds=data["seconds"],
    )


def report_path(db_path: Path) -> Path:
    return Path(db_path).with_name(REPORT_NAME)


def format_report(report: EvaluationReport) -> str:
    lines = [
        f"cutoff {report.cutoff}: {report.train_games} games before, {report.test_games} replayed after"
        f" ({report.skipped_games} skipped), weights {asdict(report.weights)}",
        f"{'':<6}{'steps':>7}{'model top1':>12}{'model top5':>12}{'base top1':>11}{'base top5':>11}",
    ]
    for key in ("pick", "ban", "all"):
        m, b = report.model[key], report.baseline[key]
        lines.append(f"{key:<6}{m.steps:>7}{m.top1:>12.3f}{m.top5:>12.3f}{b.top1:>11.3f}{b.top5:>11.3f}")
    lines.append(f"{report.seconds} s")
    return "\n".join(lines)
