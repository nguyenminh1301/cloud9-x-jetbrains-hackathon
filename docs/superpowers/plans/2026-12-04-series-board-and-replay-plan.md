# Series Board and Replay Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-04 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-8, §7.1, §7.3.2); decision `docs/decisions/0002-draft-priority-separate-from-side.md`; previous plan `2026-12-04-series-simulator-and-plan-view-plan.md`; UI design canvas "Fearless Series Planner — UI design", artboard Series board |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a coach record a Fearless series as it happens, and replay any historical series. The board has three jobs:
- take bans and picks in draft order from the keyboard;
- show Fearless locks, game results and sides;
- hand the recorded state to the Plan view so its recommendations follow the series.

Replay loads a series from the database and steps through it. At every step it shows what the planner would have recommended, using only data from before the series started.

**Architecture:**
- The backend already validates drafts and predicts the next action (`POST /api/draft/next`) and plans the series (`POST /api/plan`); both accept `as_of`.
- This plan adds three read-only routes: the champion list, a list of replayable series, and one series' drafts.
- The frontend keeps the recorded series in `SeriesContext`, so Scout, Plan and the board share one state.
- The board never re-implements draft rules. It asks `/api/draft/next` for the next step, the legal champions and the likely next actions. It only derives the *reason* a champion is unavailable ("Banned this game", "Locked: picked in game 1"), which is display text, not a rule.

**Tech Stack:** Python 3.13, FastAPI, DuckDB (existing); React, Mantine, TanStack Query, Vitest (existing). No new dependencies.

## Global Constraints

- **No look-ahead (spec §7.3.2):** a replay's `as_of` is the earliest of the series' `scheduled_start` and its first game's `started_at`. Both `/api/draft/next` and `/api/plan` receive it.
- **Replayable series:** every game of the series is valid and has all 20 draft actions. On the current data this is 714 of 745 series. Others are not listed.
- **Keyboard (F-8 done-criterion):** a full Bo5 can be entered without the mouse.
  - Typing filters the champion search; `↑`/`↓` move the highlight; `Enter` locks in; `Backspace` in an empty search undoes the last action.
  - When a draft is complete, `B` or `R` records the blue or red side as the winner.
  - The next game opens with the previous loser on blue and red drafting first (decision 0002). Before its first action, "Swap sides" and "Swap first drafter" are reachable with `Tab`; single-letter shortcuts would clash with typing champion names.
  - In replay, `←`/`→` step back and forward, and `Home`/`End` jump to the start and the end.
- **Latency:** `/api/draft/next` and `/api/plan` already meet their budgets. The board debounces plan requests to the current step only.
- **Licence:** tests use hand-written fixtures only.
- **Commits and PRs:** one-line messages, a CHANGELOG bullet per logical change, no AI tool attribution outside `docs/ai-workflow/`.

## Review Focus

1. **Replay never sees the future.** `as_of` is the series start, not now. *(Task 1: `test_series_detail_as_of_is_series_start`.)*
2. **A series with an invalid or short game is not offered.** *(Task 1: `test_series_list_skips_unreplayable`.)*
3. **Undo across a finished game.** Undoing the first action of a game with no actions reopens the previous game's draft and clears its winner. *(Task 2: `boardReducer` tests.)*
4. **Champion search never offers an illegal champion** as the Enter target: the highlight skips unavailable champions. *(Task 3: `ChampionSearch` tests.)*
5. **The Plan view uses the board's games**: previous games, winners and the current game go into `/api/plan`. *(Task 3: `PlanView` test.)*

---

## File Structure

```
backend/src/planner/api/app.py, models.py      + GET /api/champions, /api/series, /api/series/{id}
backend/tests/test_api.py                       + route tests on the tiny fixture database
frontend/src/api/types.ts, client.ts, hooks.ts  + champions, series list, series detail, draft next
frontend/src/series/board.ts (+ board.test.ts)  pure reducer for the recorded series
frontend/src/series/SeriesContext.tsx           + recorded games, dispatch
frontend/src/board/SeriesBoardView.tsx          page: Live / Replay, game tabs, side columns
frontend/src/board/DraftColumns.tsx             bans and picks per side
frontend/src/board/ChampionSearch.tsx           keyboard champion entry
frontend/src/board/LikelyNext.tsx               next-action predictions
frontend/src/board/ReplayControls.tsx           series picker and stepper
frontend/src/plan/PlanView.tsx                  request built from the recorded series
frontend/src/App.tsx                            + "Series board" under "During the series"
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/api/serve-historical-series` | 1, plus this plan and the worktree rule change |
| 2 | `feat/web/add-series-board` | 2, 3 |
| 3 | `feat/web/replay-historical-series` | 4 |

---

### Task 1: Champion list and historical series routes

**Files:** Modify `backend/src/planner/api/app.py`, `backend/src/planner/api/models.py`, `backend/tests/test_api.py` and `CHANGELOG.md`.

**Interfaces:**
- `GET /api/champions` → `list[ChampionOut]`, where `ChampionOut(champion_id: str, name: str)`, sorted by name.
- `GET /api/series?team={id}&limit={n}` → `list[SeriesSummaryOut]`, newest first, replayable series only. `team` filters to series that team played; `limit` defaults to 50 (1–500).
  - `SeriesSummaryOut(series_id, league: str | None, event: str | None, started_at: datetime, best_of: int, team_a: str, team_a_name: str, team_b: str, team_b_name: str, wins_a: int, wins_b: int)`.
  - `team_a` is the blue side of game 1.
- `GET /api/series/{series_id}` → `SeriesDetailOut(summary: SeriesSummaryOut, as_of: datetime, games: list[ReplayGameOut])`. 404 when unknown or not replayable.
  - `ReplayGameOut(game_number: int, blue_team_id: str, red_team_id: str, first_team_id: str, winner_team_id: str, actions: list[ActionIn])`, actions in `seq` order.
- `best_of` is parsed from `series.format` (`best-of-N`).
- All three return 503 when the database is missing, like the existing routes.

- [ ] **Step 1: Write the failing tests** on the `tiny_db` fixture:
  - `test_champions_sorted_by_name`;
  - `test_series_list_newest_first_and_team_filter`;
  - `test_series_list_skips_unreplayable` (add a series with an invalid game to the fixture if none exists);
  - `test_series_detail_has_ordered_actions_and_winners`;
  - `test_series_detail_as_of_is_series_start`;
  - `test_series_detail_unknown_is_404`.
- [ ] **Step 2:** Run `uv run pytest tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement with SQL in the routes or a small `sql/` file, following the existing style.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(api): serve the champion list and replayable historical series`.

### Task 2: Recorded series state

**Files:** Create `frontend/src/series/board.ts` and `board.test.ts`. Modify `frontend/src/series/SeriesContext.tsx`, `frontend/src/api/*`.

**Interfaces:**
- `BoardGame { blue: string; red: string; first: string; actions: Action[]; winner: string | null }`.
- `BoardState { games: BoardGame[] }`; the last game is the current one.
- `boardReducer(state, event)` with events:
  - `start { ours, opponent }`: one empty game, ours on blue, red first;
  - `act { action }`: append to the current game;
  - `undo`: remove the last action; on an empty game, drop it and reopen the previous game (clearing its winner);
  - `win { team }`: set the current game's winner and, unless the series is decided, open the next game with the loser on blue and red first;
  - `swapSides`, `swapFirst`: only before the current game's first action;
  - `load { games }`: replace the state (replay).
- `seriesRequest(state, setup)`: the `previous`, `winners` and `current` fields of `/api/plan` and `/api/draft/next`.
- API additions: `getChampions`, `getSeriesList`, `getSeriesDetail`, `getDraftNext`, and their hooks.

- [ ] **Step 1:** Write reducer tests: start, act, undo within a game, undo across a game, win opens the next game with swapped sides, decided series opens no game, swaps refused after the first action.
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement the reducer and context fields.
- [ ] **Step 4:** Run `npm run typecheck && npm run test`. Expected: PASS.

### Task 3: Series board (live)

**Files:** Create `frontend/src/board/{SeriesBoardView, DraftColumns, ChampionSearch, LikelyNext}.tsx` and `SeriesBoardView.test.tsx`. Modify `frontend/src/App.tsx`, `frontend/src/plan/PlanView.tsx` and `CHANGELOG.md`.

Layout follows the design artboard:
- page header "Series board", with a Live / Replay segmented control;
- game tabs (Game 1…best_of) marked won, live or empty;
- two side columns (ours blue `#4493f8`, opponent orange `#f0883e`), each with five ban slots and five pick slots; the next slot is outlined in `#d29922`;
- a step line ("Step 9 · Pick — Opponent picks next") with the key hints;
- the champion search with up to 8 matches and their availability note;
- "Most likely next for {team}" from `/api/draft/next` predictions;
- an "Open the updated plan" button that switches to the Plan view.

- [ ] **Step 1:** Write tests: typing and Enter records a ban; the highlight skips a banned champion; Backspace on an empty search undoes; `B` after a complete draft records the winner; Plan request includes the recorded previous game.
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement, then run `npm ci`, `npm run typecheck`, `npm run test`, `npm run build`.
- [ ] **Step 4:** Enter a full Bo5 in the browser without the mouse against the real database.
- [ ] **Step 5:** Commit as `feat(web): record a fearless series from the keyboard on the series board`.

### Task 4: Replay

**Files:** Create `frontend/src/board/ReplayControls.tsx` and its test. Modify `SeriesBoardView.tsx` and `CHANGELOG.md`.

- A series picker (team filter, then series, newest first, labelled "{date} · {team_a} vs {team_b} · {wins_a}–{wins_b}").
- Loading a series sets our team to `team_a`, the opponent to `team_b`, `best_of` from the summary, and `as_of` from the detail.
- A stepper over all actions of all games: position `k` shows the series with the first `k` actions recorded, the winners of finished games, and the predictions and plan recommendations for the next step.
- The recorded action at the next step is shown next to the predictions, so a viewer can compare.

- [ ] **Step 1:** Write tests: loading a series fills the board at step 0; `→` records the first ban; `End` shows every game with its winner; the plan request carries `as_of`.
- [ ] **Step 2:** Implement and run the frontend checks.
- [ ] **Step 3:** Replay a series after 2026-04-01 in the browser and record the plan latency per step in the PR description.
- [ ] **Step 4:** Commit as `feat(web): replay historical series with the planner's advice at each step`.
