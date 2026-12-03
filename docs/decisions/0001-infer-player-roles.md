# 0001 — Infer player roles from the feed

| Field | Value |
|---|---|
| Status | Accepted (2026-12-03) |
| Date | 2026-12-03 |
| Owner | Project owner (solo entrant) |
| Related | Spec F-1, F-2, F-6 (§7.3.1 per-role availability); plan `docs/superpowers/plans/2026-12-03-data-foundation-plan.md` |

## Context

The spec scores champion pools and Fearless availability **per role** (§7.3.1). The GRID League of Legends data does not say who played which role:

- `players[].roles` in the feed's series state is empty or null in every game sampled.
- Roster order in `meta/rosters.csv` matches the real role only about 65–75% of the time. Whole teams are listed in a different order from one game to the next.

## Decision

Roles are inferred during ingest (`backend/src/planner/ingest/roles.py`), in two steps.

**1. Per game and team, when all five players are present:**
- **Jungle:** the player with the most jungle-monster kills (`neutralMinion` in the end-of-game box score). Ties are broken by scuttle-crab kills, then by distance from every lane.
- **Support:** the remaining player with the fewest lane-minion kills (`minion`). When a game has no box score, the support is instead the only player who bought the support starting item (`World Atlas`).
- **Top, mid and bot:** the assignment of the remaining three players that minimises the total distance between each player's median early position (game time 90–480 s) and their lane.

**2. Per player:** the player's role is their most common detected role while playing for that team (`role_source = modal`). Two fallbacks settle conflicts:
- When two players in one game share a role, or a player has no detection, that game's own detection is used (`game`).
- Failing that, the free roles are given out in roster order (`slot`).
- A sixth active player in a team-game is stored as `substitute`.

The jungler is chosen before the support on purpose. Junglers also kill few lane minions, often fewer than the support, and choosing the support first mislabelled whole teams.

This adds two fields to the plan's `PlayerGameSignals` interface: `minion_kills` and `neutral_kills`. The support starting item alone was not enough: some feeds start after the opening purchases, and about a quarter of team-games in a probe had no detectable support item.

## Measured result

These figures are for the full data set, built on 2026-12-03.

| Measure | Value |
|---|---|
| Team-games with five active players | 3,477 |
| Team-games where per-game detection succeeded | 3,473 |
| Roster rows by role source | `modal` 17,402 · `game` 4 · `slot` 9 |
| Players with 10 or more valid games | 251 |
| …of whom keep one role in at least 90% of their games | 250. The exception changed role during the period. |
| Team-games without five distinct roles | 0 |

`backend/tests/test_real_data.py` checks these properties whenever `STL_DATA_DIR` is set.

## Consequences

- F-2 profiles group by the inferred `roster.role`. F-6 availability uses the same roles.
- A player who really changes role keeps a single modal role per team. Roles may need to be split by time window if this becomes visible in the scout view.
- If a later data release fills `players[].roles`, prefer it and keep this inference as a fallback.
