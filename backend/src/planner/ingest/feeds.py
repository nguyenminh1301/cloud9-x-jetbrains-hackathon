"""Stream one GRID League of Legends feed file into per-session draft, objective and role-signal records.

A feed file holds one or more feed sessions, each running from ``grid-started-feed`` to ``grid-ended-feed``.
The last full ``seriesState`` of a session lists the games that were actually played, so events of games
that were rolled back or abandoned are dropped by keeping only those game IDs.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

import zstandard

SUPPORT_ITEMS: frozenset[str] = frozenset({"World Atlas"})
EARLY_WINDOW_S: tuple[float, float] = (90.0, 480.0)
MAX_EARLY_POSITIONS = 120
DEFAULT_MAP_SIZE = 15000.0
OBJECTIVE_TYPES = frozenset(
    {"player-killed-ATierNPC", "player-killed-STierNPC", "player-destroyed-tower"}
)


@dataclass(frozen=True)
class DraftAction:
    game_id: str
    seq: int
    action: Literal["ban", "pick"]
    team_id: str
    champion_id: str


@dataclass(frozen=True)
class ObjectiveEvent:
    game_id: str
    team_id: str
    player_id: str
    kind: str
    target: str
    game_time_s: float


@dataclass(frozen=True)
class PlayerGameSignals:
    game_id: str
    team_id: str
    player_id: str
    bought_support_item: bool
    scuttle_kills: int
    early_positions: tuple[tuple[float, float], ...]
    minion_kills: int = 0
    neutral_kills: int = 0


@dataclass(frozen=True)
class SessionResult:
    session: int
    format: str | None
    valid: bool | None
    game_ids: tuple[str, ...]
    draft_actions: tuple[DraftAction, ...]
    objectives: tuple[ObjectiveEvent, ...]
    signals: tuple[PlayerGameSignals, ...]
    map_size: float


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


@dataclass
class _PlayerState:
    team_id: str
    bought_support_item: bool = False
    scuttle_kills: int = 0
    early_positions: list[tuple[float, float]] = field(default_factory=list)


@dataclass
class _Session:
    number: int
    current_game: str | None = None
    clock_start: dict[str, datetime] = field(default_factory=dict)
    final_state: dict[str, Any] | None = None
    objectives: list[ObjectiveEvent] = field(default_factory=list)
    players: dict[tuple[str, str], _PlayerState] = field(default_factory=dict)

    def game_time(self, occurred_at: datetime) -> float | None:
        start = self.clock_start.get(self.current_game or "")
        return None if start is None else (occurred_at - start).total_seconds()

    def handle(self, event: dict[str, Any], occurred_at: datetime) -> None:
        kind = event.get("type", "")
        if kind == "series-started-game":
            self.current_game = (event.get("target") or {}).get("id")
        elif kind == "game-started-gameClock" and self.current_game:
            self.clock_start.setdefault(self.current_game, occurred_at)
        if event.get("includesFullState") and event.get("seriesState"):
            self.final_state = event["seriesState"]
        actor = event.get("actor") or {}
        game_id = self.current_game
        player_id: str = actor.get("id") or ""
        if actor.get("type") != "player" or game_id is None or not player_id:
            return
        state = actor.get("state") or {}
        team_id: str = state.get("teamId") or ""
        if not team_id:
            return
        player = self.players.setdefault((game_id, player_id), _PlayerState(team_id))
        target = event.get("target") or {}
        target_name = (target.get("state") or {}).get("name") or target.get("id") or ""
        if kind == "player-purchased-item" and target_name in SUPPORT_ITEMS:
            player.bought_support_item = True
        elif kind == "player-killed-BTierNPC":
            player.scuttle_kills += 1
        game_time = self.game_time(occurred_at)
        if game_time is None:
            return
        if kind in OBJECTIVE_TYPES:
            self.objectives.append(
                ObjectiveEvent(game_id, team_id, player_id, kind, target_name, game_time)
            )
        position = (state.get("game") or {}).get("position") or {}
        low, high = EARLY_WINDOW_S
        if (
            "x" in position
            and "y" in position
            and low <= game_time <= high
            and len(player.early_positions) < MAX_EARLY_POSITIONS
        ):
            player.early_positions.append((float(position["x"]), float(position["y"])))

    def result(self) -> SessionResult:
        state = self.final_state or {}
        games = state.get("games") or []
        game_ids = tuple(g["id"] for g in games)
        kept = set(game_ids)
        drafts: list[DraftAction] = []
        for game in games:
            ordered = sorted(game.get("draftActions") or [], key=lambda a: a.get("sequenceNumber", 0))
            for seq, action in enumerate(ordered, start=1):
                drafts.append(
                    DraftAction(
                        game["id"],
                        seq,
                        action["type"],
                        action["drafter"]["id"],
                        action["draftable"]["id"],
                    )
                )
        # End-of-game box score: lane minions and jungle monsters killed by each player.
        kills: dict[tuple[str, str], tuple[int, int]] = {}
        for game in games:
            for team in game.get("teams") or []:
                for player in team.get("players") or []:
                    counts = {u.get("unitName"): u.get("count") or 0 for u in player.get("unitKills") or []}
                    key = (game["id"], player["id"])
                    kills[key] = (int(counts.get("minion", 0)), int(counts.get("neutralMinion", 0)))
                    self.players.setdefault(key, _PlayerState(team["id"]))
        signals = tuple(
            PlayerGameSignals(
                game_id,
                p.team_id,
                player_id,
                p.bought_support_item,
                p.scuttle_kills,
                tuple(p.early_positions),
                *kills.get((game_id, player_id), (0, 0)),
            )
            for (game_id, player_id), p in self.players.items()
            if game_id in kept
        )
        return SessionResult(
            session=self.number,
            format=state.get("format"),
            valid=state.get("valid"),
            game_ids=game_ids,
            draft_actions=tuple(drafts),
            objectives=tuple(o for o in self.objectives if o.game_id in kept),
            signals=signals,
            map_size=_map_size(games),
        )


def _map_size(games: list[dict[str, Any]]) -> float:
    for game in games:
        bounds = (game.get("map") or {}).get("bounds") or {}
        high = bounds.get("max") or {}
        if "x" in high and "y" in high:
            return float(max(high["x"], high["y"]))
    return DEFAULT_MAP_SIZE


def read_feed(path: Path) -> list[SessionResult]:
    """Read one ``.jsonl.zst`` feed and return one result per feed session, numbered from 1."""
    sessions: list[_Session] = []
    with zstandard.open(path, "rt", encoding="utf-8") as stream:
        for line in stream:
            if not line.strip():
                continue
            envelope = json.loads(line)
            occurred_at = parse_time(envelope["occurredAt"])
            for event in envelope.get("events") or []:
                starts_session = event.get("type") == "grid-started-feed"
                if starts_session or not sessions:
                    sessions.append(_Session(len(sessions) + 1))
                if not starts_session:
                    sessions[-1].handle(event, occurred_at)
    return [s.result() for s in sessions]
