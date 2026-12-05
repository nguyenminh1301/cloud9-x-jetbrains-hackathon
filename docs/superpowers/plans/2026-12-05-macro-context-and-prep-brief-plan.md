# Macro Context and Prep Brief Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-05 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-9, F-10, §3 non-goals, §7.3); previous plan `2026-12-04-series-board-and-replay-plan.md` |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the two "should" features.
- **F-9 macro-lite:** per team, and per champion, how the team plays the early map: who takes the first void grubs, first drake and Rift Herald, when the team takes its first tower and first drake, and its win rate on each side. Shown in Scout.
- **F-10 prep brief:** one click writes a short prep note from the scout and plan numbers. The language model only narrates: every number in its text must appear in the numbers it was given, or the brief is rejected. Without `ANTHROPIC_API_KEY` the feature is hidden.

**Architecture:**
- `planner.macro` reads the `objectives` table through SQL in `planner/sql/`, with the same filters as the pool profiles (`ProfileQuery`: as-of date, since, leagues, patches). Counts are plain, not decayed, so each rate reads as "k of n games".
- `GET /api/teams/{id}/macro` serves it; Scout shows a "Map tempo" box per team.
- `planner.brief` builds a facts document from computed numbers (pools, bans, macro, plan), asks the model for a brief, and checks every number in the answer against the facts. `POST /api/brief` serves it; `GET /api/health` reports whether a brief can be written.
- The Plan page gets a "Write prep brief" action when available.

**Tech Stack:** existing backend and frontend; the official `anthropic` Python SDK is the only new dependency (F-10).

## Global Constraints

- **Definitions (F-9):**
  - *First grubs / first drake / Rift Herald:* the share of the team's games in which the team took the game's first void grub, first dragon of any element, or the Rift Herald. Games where nobody took it are left out of that rate's denominator.
  - *First tower:* the share of games in which the team destroyed the game's first tower, and the mean game time of that tower when they did.
  - *First drake time:* the mean game time of the team's own first dragon, over games where it took one.
  - *Side win rates:* games and wins on blue and on red.
  - *Per champion:* for each champion the team picked in at least 3 games of the window, the same three first-objective rates in those games. At most 10 champions, most played first.
- **No look-ahead:** only games before `as_of` count.
- **LLM boundary (spec §7.3, §3):**
  - The model receives only numbers the app computed; it never sees raw events.
  - Every number in its output (integers, decimals, percentages, game times) must appear in the facts document, after normalising `%`, thousands separators and trailing zeros. Small integers up to 5 used as counts in words ("two", "game 3") are allowed, because games and roles are numbered 1–5.
  - On a failed check the brief is not shown; the API answers 422 with the offending numbers.
  - Unit tests mock the client. No test or CI job calls the API.
- **Data boundary:** GRID-derived numbers may go to the Anthropic API because its retention and training opt-out is confirmed for this account; the README states that the brief sends computed numbers, not the data files.
- **Commits and PRs:** one-line messages, a CHANGELOG bullet per logical change, no AI tool attribution outside `docs/ai-workflow/`.

## Review Focus

1. **Objective ownership.** `objectives.team_id` is the team that took the objective or destroyed the tower, so first tower is the earliest tower event of the game. *(Task 1: `test_first_tower_belongs_to_the_destroying_team`.)*
2. **Empty windows.** A team with no games in the window gets zero games and null rates, not a division error. *(Task 1.)*
3. **Number check.** "62%" in the output passes only if 62 or 0.62 appears in the facts; an invented "70%" fails. *(Task 3: `test_invented_number_is_rejected`.)*
4. **No key, no feature.** Without the key, health says so, `POST /api/brief` answers 503, and the button is absent. *(Tasks 3 and 4.)*

---

## File Structure

```
backend/src/planner/macro.py, sql/team_objectives.sql   macro-lite profile (F-9)
backend/src/planner/brief.py                             facts, prompt, number check, client (F-10)
backend/src/planner/api/app.py, models.py                + GET /api/teams/{id}/macro, POST /api/brief, health flag
backend/tests/test_macro.py, test_brief.py, test_api.py
frontend/src/scout/MapTempo.tsx (+ test)                 "Map tempo" box per team
frontend/src/plan/PrepBrief.tsx (+ test)                 brief action and text
frontend/src/api/*                                       types, client, hooks
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/engine/profile-map-tempo` | 1, plus this plan |
| 2 | `feat/web/show-map-tempo-in-scout` | 2 |
| 3 | `feat/llm/write-prep-brief` | 3, 4 |

---

### Task 1: Map tempo profile and route (F-9 backend)

**Files:** Create `backend/src/planner/macro.py`, `backend/src/planner/sql/team_objectives.sql`, `backend/tests/test_macro.py`. Modify `backend/src/planner/api/app.py`, `models.py`, `backend/tests/test_api.py`, `CHANGELOG.md`, `README.md`.

**Interfaces:**
- `team_macro(con, team_id: str, q: ProfileQuery) -> TeamMacro | None` (None for an unknown team).
- `GET /api/teams/{team_id}/macro?as_of=&since=&league=&patch=` → `TeamMacroOut`, 404 for an unknown team, 503 without a database:

```
TeamMacroOut:
  team_id: str
  games: int
  first_grubs, first_drake, first_herald, first_tower: RateOut   # RateOut(taken: int, games: int, rate: float | None)
  first_tower_time_s: float | None
  first_drake_time_s: float | None
  blue, red: SideOut                                               # SideOut(games: int, wins: int, win_rate: float | None)
  champions: list[ChampionTempoOut]
ChampionTempoOut: champion_id, champion_name, games, first_grubs: RateOut, first_drake: RateOut, first_herald: RateOut
```

- [ ] **Step 1: Write failing tests** on `tiny_db`, inserting hand-written `objectives` rows: first-objective shares, first tower ownership and time, first drake time, side records, the 3-game champion threshold, the as-of cut, an empty window, and the route's 404/503.
- [ ] **Step 2:** `uv run pytest tests/test_macro.py tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement with one SQL file and a thin Python layer.
- [ ] **Step 4:** `uv run pytest -v`. Expected: PASS. Time the route on the real database.
- [ ] **Step 5:** Commit as `feat(engine): profile each team's early objectives, first tower and side record`.

### Task 2: Map tempo in Scout (F-9 frontend)

**Files:** Create `frontend/src/scout/MapTempo.tsx` and `MapTempo.test.tsx`. Modify `frontend/src/scout/TeamColumn.tsx`, `frontend/src/api/*`, `CHANGELOG.md`.

- One "Map tempo" box per team column, under its pool tables, using the same filters as the pool.
- Rows: "First grubs", "First drake", "Rift Herald", "First tower" as `rate%` with "k of n" in muted text; "First tower at" and "First drake at" as `m:ss`; "Blue side" and "Red side" as `win% (w–l)`.
- A "By champion" table: champion icon and name, games, and the three first-objective rates.
- Missing rates show "–". Loading shows a skeleton; errors use `ErrorHint`.
- [ ] Tests: formatting of rates and times, "–" for null, the champion table, the request using the scout filters.
- [ ] `npm run typecheck`, `npm run test`, `npm run build`.
- [ ] Commit as `feat(web): show each team's map tempo in the scout view`.

### Task 3: Prep brief service (F-10 backend)

**Files:** Create `backend/src/planner/brief.py`, `backend/tests/test_brief.py`. Modify `backend/pyproject.toml` and `uv.lock` (add `anthropic`), `backend/src/planner/api/app.py`, `models.py`, `backend/tests/test_api.py`, `CHANGELOG.md`, `README.md`.

**Interfaces:**
- `numbers_in(text: str) -> set[str]` and `unsupported_numbers(answer: str, facts: str) -> list[str]`.
- `build_facts(...) -> dict`: both teams' top 3 champions per role with comfort and games, the five most-banned champions against each, map tempo, and the plan's games and recommendations with reasons.
- `write_brief(facts: dict, client) -> Brief(text: str, model: str)`; raises `UnsupportedNumbers` when the check fails twice (one retry with the offending numbers named).
- `POST /api/brief` takes the plan request plus the scout filters and returns `BriefOut(text, model, seconds)`; 503 when no key is configured; 422 on `UnsupportedNumbers`.
- `GET /api/health` gains `brief: bool`.
- [ ] Tests with a fake client: the facts contain only computed numbers, a faithful answer passes, an invented number is rejected after one retry, no key means 503 and `brief: false`.
- [ ] `uv sync --frozen`, `uv run pytest`.
- [ ] Commit as `feat(llm): write a prep brief that only repeats computed numbers`.

### Task 4: Prep brief on the Plan page (F-10 frontend)

**Files:** Create `frontend/src/plan/PrepBrief.tsx` and its test. Modify `PlanView.tsx`, `frontend/src/api/*`, `CHANGELOG.md`.

- When health reports `brief: true`, the Plan page shows "Write prep brief". The text appears in a box with the model name and time; "Copy" copies it.
- A 422 shows "The brief quoted numbers the app did not compute, so it was not shown." with a retry.
- [ ] Tests: hidden without the flag, shown text, the 422 message.
- [ ] Frontend checks; commit as `feat(web): write a prep brief from the plan page`.
