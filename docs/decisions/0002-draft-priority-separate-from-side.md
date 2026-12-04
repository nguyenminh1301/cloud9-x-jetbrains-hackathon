# 0002 — Draft priority is separate from side

| Field | Value |
|---|---|
| Status | Accepted (2026-12-04) |
| Date | 2026-12-04 |
| Owner | Project owner (solo entrant) |
| Related | Spec F-4, F-6, F-8; plan `docs/superpowers/plans/2026-12-04-draft-rules-and-next-action-model-plan.md` |

## Context

The approved spec describes the draft as a standard order with a "side per game", which assumes that the blue side drafts first. The data disagrees:

- Every valid game follows the same 20-step order **relative to the team that drafts first**:
  - bans: first, second, first, second, first, second;
  - picks: first, second, second, first, first, second;
  - bans: second, first, second, first;
  - picks: second, first, first, second.
- In **240 of 1,697 valid games, all played in 2026**, the team that drafts first is on the red side. The GRID feed confirms both the side and the first drafter.
- Under the 2026 competitive rules the side (blue or red) and the right to draft first are therefore separate choices.

## Decision

- Ingest stores `games.first_team_id`: the team of draft action 1.
- The rule engine (F-4) defines the draft order relative to the first drafter. Each game is described by its blue team, its red team and its first drafter.
- The next-action model (F-5), the simulator (F-6) and the series board (F-8) take the side **and** the draft priority as separate inputs per game.
  - For historical replays the values come from the data.
  - For live use the coach enters both.

## Consequences

- The spec's F-4 row now reads "side and draft priority (who drafts first) per game, chosen independently".
- Side statistics (for example side win rates in F-9) keep using `blue_team_id` and `red_team_id`. Draft-order statistics use `first_team_id`.
- The series board needs one extra input per game. It defaults to blue drafting first, which matches every game before 2026.
