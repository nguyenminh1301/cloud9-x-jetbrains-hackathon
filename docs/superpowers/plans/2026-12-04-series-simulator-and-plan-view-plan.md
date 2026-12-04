# Series Simulator and Plan View Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-04 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-6, F-7, §7.3, §7.3.1, §7.4); decision `docs/decisions/0002-draft-priority-separate-from-side.md`; previous plans `2026-12-04-draft-rules-and-next-action-model-plan.md`, `2026-12-04-frontend-and-scout-view-plan.md`; UI design canvas "Fearless Series Planner — UI design", artboard Plan |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the profiles, rules and next-action model into series-level advice. The simulator plays out the rest of a Fearless series many times. It estimates how much comfort each role keeps in each remaining game, and scores three kinds of recommendation, each with numeric reasons:
- "ban X";
- "take Y now";
- "save Z for game k or later".

The Plan view shows that projection and those recommendations.

**Architecture:**
- `planner.series` holds the pure series arithmetic.
- `planner.simulator` holds the Monte-Carlo playouts, the objective of spec §7.3.1, candidate scoring and reason texts. It builds each team's model once per request from as-of profiles and the next-action model's components.
- `POST /api/plan` serves it.
- The frontend's Plan page follows the approved design: a series box, a comfort-left matrix and recommendation cards.

**Tech Stack:** Python 3.13 (standard library and the existing modules; no numpy), FastAPI, React and Mantine (existing).

**Spec:** read §7.2 F-6 and F-7, §7.3.1 and §7.4 first.

## Global Constraints

- **Objective (spec §7.3.1, exact):**
  - `avail(T, r, g)` is the mean of the two highest comfort values among champions in T's role-r pool that T may still pick in game g, after Fearless locks and after the bans of game g. A missing second champion counts as 0.
  - `value(g) = Σ_r avail(us, r, g) − Σ_r avail(them, r, g)`.
  - The objective is `Σ_{g ≥ current} P(g is played) · value(g)`, averaged over playouts.
  - Every game is a 50/50 coin flip, so Bo5 games 4 and 5 are played with probability 0.75 and 0.375 from 0–0.
- **No look-ahead:** profiles and usage are computed as of the request's `as_of`, which defaults to now. Replays pass the series start.
- **Latency (F-6 done-criterion):** `plan()` for a real Bo5 state takes under **2 s** on the owner's laptop. The real-data test measures it.
- **Determinism:** a fixed seed gives identical output. Candidates use **common random numbers**: every candidate replays the same random stream as the baseline, so gains are not noise.
- **Rules:** locks come from `planner.rules.locked_champions` with the request's preset. For the draft priority of future games, the first drafter is a 50/50 draw per playout (decision 0002).
- **Commits and PRs:**
  - One-line messages and a CHANGELOG bullet per logical change.
  - No AI tool attribution outside `docs/ai-workflow/`.
  - PR descriptions record measured latency.

## Simulator design *(builder's call; spec §11 leaves sample counts and caching to the builder)*

Per team, the simulator builds a `SimTeam` once per request:
- `comfort[role][champion]` comes from `team_role_pool` as of `as_of`.
- `pick_weight[champion]` and `ban_weight[champion]` come from `next_action.components` evaluated at the team's first pick step and first ban step of an empty game. They use the fitted `MixtureWeights` from the stored evaluation report, or the defaults. **This is how the opponent "samples from F-5"**: the model's per-game distribution is sampled per role, instead of calling `predict` at every step, which keeps playouts within the latency budget.

One playout of a game, starting from the game's known actions:
1. **Bans** until each team has 5.
   - **Us:** ban the available champion with the highest opponent comfort in the opponent's open roles.
   - **Them:** sample from `ban_weight` over available champions.
2. **Values:** compute `avail` for both teams and all roles, which gives `value(g)`.
3. **Picks** until each team has 5, the first drafter first, then alternating.
   - **Us (comfort-greedy):** take the (open role, champion) pair with the highest comfort. Skip a champion **reserved** until a later game.
   - **Them:** sample a champion from `pick_weight` restricted to champions in their open roles' pools, and assign it to the open role where its comfort is highest. Champions with no pool entry in any open role cannot be sampled. If none remain, fill the role with "unknown", which locks nothing.
4. **Locks:** apply the picks to later games according to the preset.

The current game, if its draft has started, continues from its recorded actions. Games after it start empty.

**Candidates**, all scored against the same baseline policy:

| Kind | Candidates | Applies when | Forced change |
|---|---|---|---|
| `ban` | their 5 highest-threat available champions | we still have a ban in the current game | our next ban is this champion |
| `take` | our 5 highest-comfort pickable champions | we still have a pick in the current game | our next pick is this champion |
| `save` | our 5 highest-comfort champions | a later game can be played | the champion is reserved until game `current + 1` |

`gain = objective(candidate) − objective(baseline)`. Recommendations are those with `gain > 0`, sorted by gain, at most 5.

**Reasons** give the two largest probability-weighted changes in the playout means `avail(side, role, g)` between candidate and baseline. Each is written as `"{Our|Their} {role} comfort in game {g}: {+|−}{n}%"`, the relative change rounded to a whole percent. Ban candidates also get `"Their {role}: {k} of their top-4 champions are already used, banned or locked"` when `k ≥ 2`.

## Review Focus

1. **A series already decided, or the last possible game.** `P(played)` is 0 for games after the decision. No `save` is offered in the last game. *(Task 1: `test_decided_series_plays_no_more_games`; Task 2: `test_no_save_in_last_game`.)*
2. **A role with fewer than two available champions.** `avail` counts the missing one as 0, never fails, and a role with no pool gives 0. *(Task 2: `test_avail_counts_missing_second_champion_as_zero`.)*
3. **A current game whose draft is complete.** Only `save` is offered. Values for that game come from its real bans. *(Task 2: `test_complete_current_game_offers_only_saves`.)*
4. **Soft Fearless.** Our pick locks only us. Under `hard` it locks both. *(Task 2: `test_soft_preset_locks_only_the_picking_team`.)*
5. **Unknown teams or champions in the request** give HTTP 422, not 500. *(Task 3: `test_plan_rejects_unknown_ids`.)*

---

## File Structure

```
backend/src/planner/series.py         P(game played), next game number
backend/src/planner/simulator.py      SimTeam, playouts, objective, candidates, reasons, plan()
backend/src/planner/api/app.py, models.py   + POST /api/plan
backend/tests/test_series.py  test_simulator.py  (+ test_api.py, test_real_data.py additions)
frontend/src/api/types.ts, client.ts, hooks.ts   + plan types and usePlan
frontend/src/series/SeriesContext.tsx  shared series setup (teams, format, preset) for Scout and Plan
frontend/src/plan/PlanView.tsx, SeriesBox.tsx, ComfortMatrix.tsx, Recommendations.tsx (+ tests)
frontend/src/App.tsx                   + "Plan" navigation item under Prepare
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/engine/simulate-fearless-series` | 1, 2 |
| 2 | `feat/api/serve-series-plans` | 3 |
| 3 | `feat/web/add-plan-view` | 4, 5 |

---

### Task 1: Series arithmetic

**Files:** Create `backend/src/planner/series.py` and `backend/tests/test_series.py`. Modify `CHANGELOG.md`.

**Interfaces:**
- Produces:
  - `game_play_probabilities(best_of: int, wins_a: int, wins_b: int) -> dict[int, float]`: for every game number from `wins_a + wins_b + 1` to `best_of`, the probability that it is played when every game is 50/50. A decided series returns all zeros.
  - `wins_needed(best_of: int) -> int`, which is `best_of // 2 + 1`.

- [ ] **Step 1: Write the failing tests:**
  - `test_bo5_from_zero`: `{1: 1, 2: 1, 3: 1, 4: 0.75, 5: 0.375}`.
  - `test_bo3_after_one_win`: `(3, 1, 0)` gives `{2: 1, 3: 0.5}`.
  - `test_decided_series_plays_no_more_games`: `(5, 3, 1)` gives `{5: 0}`.
  - `test_bo1`.
- [ ] **Step 2:** Run `uv run pytest tests/test_series.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement it with a small dynamic program over (wins_a, wins_b).
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(engine): compute the chance each remaining game is played`.

### Task 2: Monte-Carlo series simulator (F-6)

**Files:** Create `backend/src/planner/simulator.py` and `backend/tests/test_simulator.py`. Modify `backend/tests/test_real_data.py` and `CHANGELOG.md`.

**Interfaces:**
- Consumes: `planner.rules` (`RulePreset`, `GameDraft`, `PlayedAction`, `locked_champions`, `step_at`, `STANDARD_ORDER`), `planner.series`, `planner.profiles` (`team_role_pool`, `ProfileQuery`, `ROLES`), `planner.next_action` (`components`, `load_priors`, `TeamContext`, `MixtureWeights`), and `planner.evaluation` (`read_report`, `report_path`).
- Produces:
  - **`SimTeam(team_id: str, comfort: dict[str, dict[str, float]], pick_weight: dict[str, float], ban_weight: dict[str, float])`**, frozen. `comfort[role][champion]` holds the comfort values.
  - **`SeriesState(best_of: int, preset: RulePreset, us: str, them: str, previous: tuple[GameDraft, ...] = (), winners: tuple[str, ...] = (), current: GameDraft | None = None)`**. `winners[i]` is the team that won `previous[i]`. When `current` is None, the next game starts empty and its draft priority is a playout draw.
  - **`Candidate(kind: Literal["ban", "take", "save"], champion_id: str)`**
  - **`RoleOutlook(side: Literal["us", "them"], role: str, avail: float)`**
  - **`GameOutlook(game_number: int, p_played: float, rows: tuple[RoleOutlook, ...])`**
  - **`Recommendation(candidate: Candidate, gain: float, reasons: tuple[str, ...], from_game: int | None)`**. `from_game` is set for `save`.
  - **`SeriesPlan(games: tuple[GameOutlook, ...], recommendations: tuple[Recommendation, ...], playouts: int, seconds: float)`**
  - **`avail_for(team: SimTeam, role: str, unavailable: frozenset[str]) -> float`**: the mean of the top 2.
  - **`build_team(con, team_id: str, opponent_id: str, as_of: datetime, priors: Priors, weights: MixtureWeights) -> SimTeam`**
  - **`simulate(state: SeriesState, us: SimTeam, them: SimTeam, role_share: Mapping[str, Mapping[str, float]], playouts: int, seed: int, candidate: Candidate | None = None) -> tuple[float, dict[tuple[str, str, int], float]]`**: the mean objective, and the mean `avail` per (side, role, game).
  - **`plan(state: SeriesState, us: SimTeam, them: SimTeam, role_share, playouts: int = 64, seed: int = 7) -> SeriesPlan`**
  - **`plan_for(con, state: SeriesState, as_of: datetime, db_path: Path | None = None, playouts: int = 64) -> SeriesPlan`**: builds the teams and priors and calls `plan`. It reads the fitted weights from the evaluation report next to `db_path` when present.

- [ ] **Step 1: Write the failing tests** with hand-made `SimTeam`s of 2–4 champions per role and fixed seeds.
  - `test_avail_counts_missing_second_champion_as_zero`: one available champion at 0.8 gives 0.4, and an empty pool gives 0.0.
  - `test_objective_weights_games_by_play_probability`: with identical teams, the objective is 0. When their mid pool is empty, the objective equals `Σ_g P(g)·avail(us, mid, g)`.
  - `test_banning_their_only_comfort_pick_has_positive_gain`: they have one strong mid champion, so `ban` on it beats the baseline.
  - `test_save_reserves_until_next_game`: with `save` of our best top champion, game 1's simulated top pick is never that champion, and game 2's top avail rises.
  - `test_soft_preset_locks_only_the_picking_team`.
  - `test_no_save_in_last_game`.
  - `test_complete_current_game_offers_only_saves`.
  - `test_same_seed_gives_same_plan`.
  - `test_reasons_name_side_role_game_and_percent`: matches the regex `^(Our|Their) \w+ comfort in game \d: [+−]\d+%$`.
- [ ] **Step 2:** Run `uv run pytest tests/test_simulator.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement as specified in "Simulator design". Use `random.Random(seed + playout_index)` per playout so candidates share streams. Precompute sorted role pools once per request.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5: Real-data latency.** Add `test_plan_is_fast_enough_on_a_real_bo5` to `test_real_data.py`:
  - Pick the first valid Bo5 game 2 from the database.
  - Build `previous` from game 1 and set `current` empty.
  - Assert `plan_for(...).seconds < 2.0` and that at least one recommendation is returned.

  Run `STL_DATA_DIR=... uv run pytest -m real_data -v`. If it is too slow, lower the playouts to 48, or profile with PyCharm's profiler and fix the hot path. Record the timing and the playout count.
- [ ] **Step 6:** Commit as `feat(engine): simulate fearless series and score bans, takes and saves`.

### Task 3: Plan API

**Files:** Modify `backend/src/planner/api/app.py`, `api/models.py`, `backend/tests/test_api.py` and `CHANGELOG.md`.

**Interfaces:**
- Produces:
  - **`POST /api/plan`.** The body is `PlanRequestIn{as_of?, preset, best_of, us, them, previous: [GameIn], winners: [team_id], current: GameIn | null, playouts?: int (default 64, max 256)}`.
  - **Response:** `PlanOut` contains:
    - `games: [{game_number, p_played, rows: [{side, role, avail}]}]`;
    - `recommendations: [{kind, champion_id, name, from_game, gain, reasons}]`;
    - `playouts`, `seconds`.
  - **Errors:** unknown teams or champions, a `winners` length that differs from `previous`, or an illegal current draft give 422 naming the problem.

- [ ] **Step 1: Write the failing tests** on `tiny_db`:
  - `test_plan_for_new_bo3_returns_three_games`.
  - `test_plan_rejects_unknown_ids`.
  - `test_plan_rejects_mismatched_winners`.
  - `test_plan_after_game_one_locks_its_picks`: a champion picked in `previous` never appears as a `take` or `save`.
- [ ] **Step 2:** Run `uv run pytest tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement it with one read-only connection per request.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(api): serve series plans with recommendations and reasons`.

### Task 4: Plan view (F-7)

**Files:**
- Create: `frontend/src/series/SeriesContext.tsx`, `frontend/src/plan/PlanView.tsx`, `SeriesBox.tsx`, `ComfortMatrix.tsx`, `Recommendations.tsx`, `plan/PlanView.test.tsx`
- Modify: `frontend/src/api/types.ts`, `client.ts`, `hooks.ts`, `frontend/src/App.tsx`, `frontend/src/scout/ScoutView.tsx` (team selection moves into the shared context), `CHANGELOG.md`

**Interfaces:**
- Consumes: `POST /api/plan`.
- Produces:
  - **`SeriesContext`** holds `{ours, opponent, bestOf: 3 | 5, preset: string}` plus setters. Scout's team pickers read and write it, so choosing an opponent in Scout carries over to Plan.
  - **`<PlanView />`**, laid out as the design's Plan artboard:
    - **Header:** "Plan", subtitle, and two controls, Format (Bo3/Bo5) and Rules (preset).
    - **Series box:** the two team names with their colours; one tile per game with "Next game", "Will be played", or "75% chance" from `p_played`; and the locked champions. The locked list is empty until the series board exists.
    - **Comfort-left matrix:** rows "Our top" … "Their support", columns per game, cells as a bar plus a percentage. Below 30% the number turns red, and the matrix title says what the number means.
    - **Recommendations:** cards with a kind label (Ban red, Save blue, Take now green), the champion with its icon, the gain and the reasons.
    - Empty state "Pick an opponent in Scout or above to plan the series".
- `usePlan(request)` is a TanStack Query keyed by the request JSON.

- [ ] **Step 1: Write the failing tests** with a mocked `getPlan`:
  - `test_plan_shows_games_with_play_chance`.
  - `test_matrix_marks_low_comfort`.
  - `test_recommendations_show_kind_gain_and_reasons`.
  - `test_opponent_chosen_in_scout_carries_to_plan`.
  - `test_plan_without_opponent_shows_hint`.
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement it, using the design tokens from `theme.ts`.
- [ ] **Step 4:** Run `npm run typecheck`, `npm run test` and `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(web): add the plan view with comfort projection and recommendations`.

### Task 5: Real-data check, Method copy and demo clip

**Files:** Modify `frontend/src/method/MethodView.tsx` (the third box now describes the simulation, as in the design), `docs/ai-workflow/<date>.md` and `CHANGELOG.md`.

- [ ] **Step 1:** Build the UI and run `uv run planner serve`. Plan Cloud9 Kia against an LCS opponent in a Bo5, and check:
  - the recommendations make sense against the Scout tables;
  - each response takes under 2 s.

  Record the timing and a screenshot that shows only a few rows.
- [ ] **Step 2:** Update the Method page's third box to the simulation text from the design.
- [ ] **Step 3:** With the screen unlocked, record a clip of the Plan view and of the simulator tests running in the IDE.
- [ ] **Step 4:** Log the work in `docs/ai-workflow/`. Commit as `feat(web): describe the series simulation on the method page`.

---

## After this plan

- **Series board and replay (F-8).** It feeds `previous`, `winners` and `current` into the shared series context. Replay loads a historical series as of its start.
- **Macro-lite (F-9) and the prep brief (F-10).**
- **Submission.**
