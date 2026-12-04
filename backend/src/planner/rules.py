"""Fearless draft rules: the draft order, the series locks and the legality of each action (spec F-4).

The module is pure: it never touches the database. The draft order is relative to the team that drafts
first, not to the blue side, because since 2026 the side and the right to draft first are chosen
separately (decision 0002).
"""

from __future__ import annotations

import sys
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from typing import Literal

FearlessMode = Literal["off", "soft", "hard"]
Action = Literal["ban", "pick"]
Drafter = Literal["first", "second"]


@dataclass(frozen=True)
class DraftStep:
    seq: int
    action: Action
    drafter: Drafter


_ACTION_PATTERN = "bbbbbbppppppbbbbpppp"
_DRAFTER_PATTERN = "FSFSFSFSSFFSSFSFSFFS"

STANDARD_ORDER: tuple[DraftStep, ...] = tuple(
    DraftStep(i, "ban" if a == "b" else "pick", "first" if d == "F" else "second")
    for i, (a, d) in enumerate(zip(_ACTION_PATTERN, _DRAFTER_PATTERN, strict=True), start=1)
)


@dataclass(frozen=True)
class RulePreset:
    name: str
    fearless: FearlessMode = "hard"
    final_game_reset: bool = False


PRESETS: dict[str, RulePreset] = {
    "hard": RulePreset("hard"),
    "hard-final-reset": RulePreset("hard-final-reset", "hard", True),
    "soft": RulePreset("soft", "soft"),
    "off": RulePreset("off", "off"),
}


@dataclass(frozen=True)
class PlayedAction:
    action: Action
    team_id: str
    champion_id: str


@dataclass(frozen=True)
class GameDraft:
    game_number: int
    blue_team_id: str
    red_team_id: str
    first_team_id: str
    actions: tuple[PlayedAction, ...] = ()


class IllegalAction(ValueError):
    pass


def step_at(game: GameDraft, index: int) -> tuple[DraftStep, str] | None:
    """The step at 0-based ``index`` and the team acting in it, or None after the last step."""
    if not 0 <= index < len(STANDARD_ORDER):
        return None
    step = STANDARD_ORDER[index]
    first = game.first_team_id
    second = game.red_team_id if first == game.blue_team_id else game.blue_team_id
    return step, first if step.drafter == "first" else second


def locked_champions(
    preset: RulePreset,
    best_of: int,
    previous: Sequence[GameDraft],
    team_id: str,
    game_number: int,
) -> frozenset[str]:
    """The champions ``team_id`` may not pick in this game because of earlier games of the series."""
    if preset.fearless == "off":
        return frozenset()
    if preset.final_game_reset and game_number == best_of:
        return frozenset()
    return frozenset(
        a.champion_id
        for g in previous
        for a in g.actions
        if a.action == "pick" and (preset.fearless == "hard" or a.team_id == team_id)
    )


def _teams(game: GameDraft) -> tuple[str, str]:
    return game.blue_team_id, game.red_team_id


def legal_champions(
    preset: RulePreset,
    best_of: int,
    previous: Sequence[GameDraft],
    game: GameDraft,
    pool: Iterable[str],
) -> frozenset[str]:
    """The champions from ``pool`` that may be picked or banned at the next step of ``game``."""
    nxt = step_at(game, len(game.actions))
    if nxt is None:
        return frozenset()
    step, acting = nxt
    used = {a.champion_id for a in game.actions}
    candidates = set(pool) - used
    locked = {
        team: locked_champions(preset, best_of, previous, team, game.game_number)
        for team in _teams(game)
    }
    if step.action == "pick":
        return frozenset(candidates - locked[acting])
    # A ban is pointless when the champion is already unavailable to both teams.
    return frozenset(c for c in candidates if any(c not in locked[t] for t in _teams(game)))


def apply(
    preset: RulePreset,
    best_of: int,
    previous: Sequence[GameDraft],
    game: GameDraft,
    champion_id: str,
) -> GameDraft:
    """Append the next action of ``game`` or raise ``IllegalAction`` with a readable message."""
    nxt = step_at(game, len(game.actions))
    if nxt is None:
        raise IllegalAction(f"the draft is complete; cannot add {champion_id}")
    step, acting = nxt
    if champion_id not in legal_champions(preset, best_of, previous, game, [champion_id]):
        raise IllegalAction(
            f"{champion_id} cannot be {'banned' if step.action == 'ban' else 'picked'} "
            f"at step {step.seq} by {acting}: it is already used in this game or locked by "
            f"the {preset.name} rules"
        )
    return replace(game, actions=(*game.actions, PlayedAction(step.action, acting, champion_id)))


def _check_database(path: str) -> int:
    """Replay every valid 20-action series through ``apply`` with the hard preset; return the illegal count."""
    import duckdb

    con = duckdb.connect(path, read_only=True)
    try:
        games = con.execute(
            """
            SELECT g.game_id, g.series_id, g.game_number, g.blue_team_id, g.red_team_id,
                   g.first_team_id, s.format
            FROM games g JOIN series s USING (series_id)
            WHERE g.valid
              AND (SELECT count(*) FROM draft_actions d WHERE d.game_id = g.game_id) = 20
            ORDER BY g.series_id, g.game_number
            """
        ).fetchall()
        actions: dict[str, list[tuple[str, str, str]]] = {}
        for game_id, action, team_id, champion_id in con.execute(
            "SELECT game_id, action, team_id, champion_id FROM draft_actions ORDER BY game_id, seq"
        ).fetchall():
            actions.setdefault(game_id, []).append((action, team_id, champion_id))
    finally:
        con.close()

    preset = PRESETS["hard"]
    illegal = 0
    series_ids: set[str] = set()
    previous_by_series: dict[str, list[GameDraft]] = {}
    for game_id, series_id, number, blue, red, first, fmt in games:
        series_ids.add(series_id)
        best_of = int(str(fmt).rsplit("-", 1)[-1])
        previous = previous_by_series.setdefault(series_id, [])
        draft = GameDraft(number, blue, red, first)
        for index, (action, team_id, champion_id) in enumerate(actions[game_id]):
            expected = step_at(draft, index)
            if expected is None or expected[0].action != action or expected[1] != team_id:
                illegal += 1
                break
            try:
                draft = apply(preset, best_of, previous, draft, champion_id)
            except IllegalAction:
                illegal += 1
                break
        previous.append(draft)
    print(f"series checked: {len(series_ids)}")
    print(f"games checked: {len(games)}")
    print(f"illegal games: {illegal}")
    return illegal


if __name__ == "__main__":
    if "--check" not in sys.argv[1:]:
        raise SystemExit("usage: python -m planner.rules --check")
    from planner.config import default_db_path

    raise SystemExit(1 if _check_database(str(default_db_path())) else 0)
