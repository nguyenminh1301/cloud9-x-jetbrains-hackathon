"""Series arithmetic under a neutral prior: every game is a 50/50 coin flip (spec §7.3.1).

The prior is not a result prediction; it only says how likely later games are to be played at all.
"""

from __future__ import annotations

from functools import lru_cache


def wins_needed(best_of: int) -> int:
    return best_of // 2 + 1


def game_play_probabilities(best_of: int, wins_a: int, wins_b: int) -> dict[int, float]:
    """For each game still to come, the probability that it is played."""
    need = wins_needed(best_of)
    first = wins_a + wins_b + 1

    @lru_cache(maxsize=None)
    def reach(a: int, b: int) -> float:
        """Probability that the series passes through score (a, b) starting from (wins_a, wins_b)."""
        if a < wins_a or b < wins_b:
            return 0.0
        if (a, b) == (wins_a, wins_b):
            return 1.0
        total = 0.0
        if a > wins_a and a - 1 < need and b < need:
            total += 0.5 * reach(a - 1, b)
        if b > wins_b and b - 1 < need and a < need:
            total += 0.5 * reach(a, b - 1)
        return total

    result: dict[int, float] = {}
    for game in range(first, best_of + 1):
        played_before = game - 1
        result[game] = sum(
            reach(a, played_before - a)
            for a in range(0, played_before + 1)
            if a < need and played_before - a < need
        )
    return result
