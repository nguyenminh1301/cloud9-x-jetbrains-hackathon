"""Infer each player's role, because GRID leaves ``players[].roles`` empty for League of Legends.

Per game, the support is the player with the fewest lane-minion kills in the end-of-game box score (or, when
the box score is empty, the only player who bought a support starting item); the jungler has the most jungle
monster kills, then scuttle-crab kills, then distance from every lane; and top, mid and bot are the lane
assignment of the remaining three players with the smallest total distance from their early-game positions.
Single games are noisy (lane swaps, missing purchases), so a player's role is their most common detected
role while playing for one team; the per-game detection and finally roster order only settle conflicts.
See docs/decisions/0001-infer-player-roles.md.
"""

from __future__ import annotations

import itertools
import math
import statistics
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from planner.ingest.feeds import PlayerGameSignals

ROLES: tuple[str, ...] = ("top", "jungle", "mid", "bot", "support")
LANES: tuple[str, ...] = ("top", "mid", "bot")


@dataclass(frozen=True)
class RosterSlot:
    game_id: str
    team_id: str
    player_id: str
    slot: int


def lane_distances(x: float, y: float, size: float) -> dict[str, float]:
    """Distance from a map point to each lane; blue base is near (0, 0) and top lane runs up the left edge."""
    return {
        "top": min(x, size - y),
        "mid": abs(x - y) / math.sqrt(2),
        "bot": min(y, size - x),
    }


def _median_position(signals: PlayerGameSignals, size: float) -> tuple[float, float]:
    if not signals.early_positions:
        return (size / 2, size / 2)
    return (
        statistics.median(x for x, _ in signals.early_positions),
        statistics.median(y for _, y in signals.early_positions),
    )


def detect_game_roles(team_signals: Sequence[PlayerGameSignals], size: float) -> dict[str, str] | None:
    """Return player_id -> role for one team in one game, or None when the signals cannot settle it."""
    if len(team_signals) != 5:
        return None
    if any(s.minion_kills for s in team_signals):
        support = min(team_signals, key=lambda s: s.minion_kills)
    else:
        buyers = [s for s in team_signals if s.bought_support_item]
        if len(buyers) != 1:
            return None
        support = buyers[0]
    roles = {support.player_id: "support"}
    rest = [s for s in team_signals if s.player_id not in roles]
    distances = {s.player_id: lane_distances(*_median_position(s, size), size) for s in rest}
    jungler = max(
        rest, key=lambda s: (s.neutral_kills, s.scuttle_kills, min(distances[s.player_id].values()))
    )
    roles[jungler.player_id] = "jungle"
    laners = [s.player_id for s in rest if s.player_id != jungler.player_id]
    best = min(
        itertools.permutations(LANES),
        key=lambda lanes: sum(distances[p][lane] for p, lane in zip(laners, lanes)),
    )
    roles.update(zip(laners, best))
    return roles


def assign_roles(
    rosters: Sequence[RosterSlot],
    detections: Mapping[tuple[str, str], str],
) -> dict[tuple[str, str], tuple[str, str]]:
    """Map (game_id, player_id) to (role, role_source); role_source is modal, game or slot.

    ``detections`` maps (game_id, player_id) to the role detected in that game.
    """
    votes: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for row in rosters:
        detected = detections.get((row.game_id, row.player_id))
        if detected is not None:
            votes[(row.player_id, row.team_id)][detected] += 1
    modal: dict[tuple[str, str], str] = {}
    for key, counter in votes.items():
        top = max(counter.values())
        modal[key] = next(role for role in ROLES if counter[role] == top)

    teams: dict[tuple[str, str], list[RosterSlot]] = defaultdict(list)
    for row in rosters:
        teams[(row.game_id, row.team_id)].append(row)

    result: dict[tuple[str, str], tuple[str, str]] = {}
    for (game_id, _team_id), rows in teams.items():
        rows = sorted(rows, key=lambda r: r.slot)
        proposed = {r.player_id: modal.get((r.player_id, r.team_id)) for r in rows}
        counts = Counter(role for role in proposed.values() if role is not None)
        settled = {
            p: (role, "modal") for p, role in proposed.items() if role is not None and counts[role] == 1
        }
        unsettled = [r for r in rows if r.player_id not in settled]
        taken = {role for role, _ in settled.values()}
        # A conflict or a player without detections: first try this game's own detection.
        for row in list(unsettled):
            detected = detections.get((game_id, row.player_id))
            if detected is not None and detected not in taken:
                settled[row.player_id] = (detected, "game")
                taken.add(detected)
                unsettled.remove(row)
        # Whatever is left takes the free roles in roster order.
        free = [role for role in ROLES if role not in taken]
        for row, role in zip(unsettled, free):
            settled[row.player_id] = (role, "slot")
        for row in unsettled[len(free):]:
            settled[row.player_id] = ("substitute", "slot")
        for player_id, value in settled.items():
            result[(game_id, player_id)] = value
    return result
