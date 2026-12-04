# Draft Rules and Next-Action Model Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-04 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-4, F-5, §7.3, §7.3.2, §11); previous plan `2026-12-03-data-foundation-plan.md`; decision `docs/decisions/0001-infer-player-roles.md` |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two capabilities, and a measured result for the second.
- A pure, tested rule engine for Fearless drafts (F-4).
- A next-action model that gives a probability for every legal champion at each draft step (F-5).

The model is evaluated on a time-based hold-out against a popularity baseline, and the metric is served by the API.

**Architecture:**
- `planner.rules` is pure Python with no database access. It holds the draft order, the Fearless locks and legality checks.
- `planner.next_action` scores legal candidates by mixing three distributions: the team's own comfort and ban habits, the league's recent usage, and global usage. All three are computed as of the series start through the existing profile code and one new usage query.
- `planner.evaluation` replays every valid game after the cutoff step by step. It reports top-1 and top-5 accuracy for the model and for the baseline.
- `planner setup` fits the mixture weights and writes the evaluation to `.cache/`, and the API serves it.

**Tech Stack:** Python 3.13, DuckDB, FastAPI, pytest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md`. Read §5, §7.2 (F-4, F-5), §7.3 and §7.3.2 first.

## Global Constraints

- **Data licence (C-2):** tests use hand-written fixtures only. Evaluation output in `.cache/` holds aggregate metrics only, no data rows.
- **No look-ahead (§7.3.2):**
  - Every prediction for a game uses profiles and usage as of that game's series start; series start is the earliest `started_at` of the series' valid games.
  - Mixture weights are fitted only on games before the cutoff **2026-04-01T00:00:00Z** and evaluated only on games on or after it.
- **Valid games only** (`games.valid`). Games without 20 draft actions are skipped by the evaluation.
- **Draft order:** the order is relative to the team that drafts first, not to the side (see Data facts).
- **Commits and PRs** follow `.agents/rules/git_workflow.md`: one-line messages and a CHANGELOG bullet per logical change.
- **Backend checks:** `uv sync --frozen` and `uv run pytest` in `backend/`.

## Data facts this plan relies on

Measured on the built database on 2026-12-04.

- **Standard order, relative to the first drafter (F) and the second drafter (S):**
  - bans: F S F S F S
  - picks: F S S F F S
  - bans: S F S F
  - picks: S F F S
- **Draft priority is separate from side.**
  - 1,445 valid games follow the order above with F = blue.
  - 238 valid games, all in 2026, follow it with F = red. The feed confirms both the side and the first drafter.
  - Since 2026 the side and the right to draft first are chosen separately.
- **Fearless:** zero champions are picked twice in one series, by either team. Zero bans target a champion picked earlier in the series. The data is hard Fearless throughout.
- **Size:**
  - 1,697 valid games: 1,425 before the cutoff and 272 on or after it.
  - Series formats: Bo1 173, Bo3 439, Bo5 133.
  - Games 4 and 5 are played 76 and 30 times.

## Review Focus

1. **A red side that drafts first.** Legality and prediction must follow the first drafter, not blue. *(Task 2: `test_order_follows_first_drafter_not_side`; Task 1: `test_first_team_is_recorded_from_draft`.)*
2. **`final_game_reset` in a Bo3 game 3 and a Bo5 game 5**, but not in Bo5 game 3. *(Task 2: `test_final_game_reset_only_in_last_possible_game`.)*
3. **A candidate set that empties.** For example, a team whose whole history is locked by Fearless. The model must still return a distribution, by falling back to league and global usage, and never divide by zero. *(Task 3: `test_prediction_falls_back_when_team_has_no_available_history`.)*
4. **Evaluation leakage.** A test game's own picks must not appear in the usage counts used to predict it. *(Task 4: `test_evaluation_uses_series_start_as_of`.)*
5. **Unknown champions in an API request**, such as a typo. They return HTTP 422 naming the champion, not a 500. *(Task 5: `test_unknown_champion_is_422`.)*

---

## File Structure

```
backend/src/planner/
  ingest/schema.sql          + games.first_team_id
  ingest/build.py            fills games.first_team_id from draft action 1
  rules.py                   draft order, presets, Fearless locks, legality
  next_action.py             usage priors, open-role estimate, mixture model
  evaluation.py              hold-out replay, metrics, weight fitting, report file
  sql/champion_usage.sql     weighted pick/ban usage by champion and league, as of a moment
  sql/champion_roles.sql     role distribution per champion, as of a moment
  api/app.py, api/models.py  + /api/rules/presets, /api/draft/next, /api/model/evaluation
  cli.py                     setup runs the evaluation; new `planner evaluate`
backend/tests/
  test_rules.py  test_next_action.py  test_evaluation.py  (+ test_build.py, test_api.py additions)
docs/decisions/0002-draft-priority-separate-from-side.md
docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md   (F-4 row and Related row only)
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/ingest/record-draft-priority` | 1 |
| 2 | `feat/engine/add-fearless-draft-rules` | 2 |
| 3 | `feat/engine/predict-next-draft-action` | 3, 4, 5 |

---

### Task 1: Record draft priority and amend the spec

**Files:**
- Modify: `backend/src/planner/ingest/schema.sql`, `backend/src/planner/ingest/build.py`, `backend/tests/test_build.py`, `backend/tests/conftest.py` (add one game where red drafts first), `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md`, `CHANGELOG.md`
- Create: `docs/decisions/0002-draft-priority-separate-from-side.md`

**Interfaces:**
- Produces:
  - column `games.first_team_id VARCHAR`, the drafter of draft action 1, or NULL when the game has no draft actions;
  - report field `BuildReport.first_drafter_red: int`, the number of valid games where the first drafter is the red team.

- [ ] **Step 1: Write the failing tests** in `test_build.py`:
  - `test_first_team_is_recorded_from_draft`: in the fixture's new game `g4`, bravo is red and drafts first. Assert `games.first_team_id` is `'bravo'` for `g4` and `'alpha'` for `g1`.
  - `test_report_counts_red_first_drafts`: `report.first_drafter_red == 1`.

  Add `g4` to `conftest.GAMES`, in series `1002`, game 2, started 2025-04-01T11:00:00Z. The drafter order is swapped: `draft(game_id, "bravo", "alpha", champions)` while alpha stays blue. Use champions `c41..c60`, and add `c41..c60` to `champions.csv`. Then update the fixed counts in `test_build.py` and `test_profiles.py`/`test_api.py` that change because of the extra game.
- [ ] **Step 2:** Run `uv run pytest`. Expected: the two new tests FAIL; adjusted counts may also fail until Step 3.
- [ ] **Step 3:** Add the column. In `build.py`, run `UPDATE games SET first_team_id = d.team_id FROM draft_actions d WHERE d.game_id = games.game_id AND d.seq = 1` after the draft actions are inserted, and add the report field.
- [ ] **Step 4:** Run `uv run pytest`. Expected: PASS. Then run `uv run planner setup` and record `first_drafter_red` (expected 238) for the PR.
- [ ] **Step 5:** Write the decision record and amend the spec.
  - Write `docs/decisions/0002-draft-priority-separate-from-side.md`, with Status `Accepted`. It covers:
    - the data fact (238 of 1,697 valid games, all in 2026);
    - the decision: rules, prediction and the series board take a `first_team_id` per game alongside the sides;
    - the consequence: F-8 input asks for both side and draft priority.
  - In the spec's F-4 row, change "side per game" to "side and draft priority (who drafts first) per game, chosen independently (decision 0002)", and add the decision to the `Related` row. Change nothing else in the spec.
- [ ] **Step 6:** Commit as `feat(ingest): record which team drafts first in each game`, with a CHANGELOG bullet.

### Task 2: Fearless rule engine (F-4)

**Files:**
- Create: `backend/src/planner/rules.py`, `backend/tests/test_rules.py`
- Modify: `CHANGELOG.md`

**Interfaces** (pure module; no DuckDB import):
- Produces:
  - `FearlessMode = Literal["off", "soft", "hard"]`
  - `Action = Literal["ban", "pick"]`
  - `DraftStep(seq: int, action: Action, drafter: Literal["first", "second"])`, frozen
  - `STANDARD_ORDER: tuple[DraftStep, ...]`, the 20 steps in Data facts order
  - `RulePreset(name: str, fearless: FearlessMode = "hard", final_game_reset: bool = False)`, frozen
  - `PRESETS: dict[str, RulePreset]`, with keys `"hard"`, `"hard-final-reset"`, `"soft"` and `"off"`
  - `PlayedAction(action: Action, team_id: str, champion_id: str)`, frozen
  - `GameDraft(game_number: int, blue_team_id: str, red_team_id: str, first_team_id: str, actions: tuple[PlayedAction, ...] = ())`, frozen
  - `step_at(game: GameDraft, index: int) -> tuple[DraftStep, str] | None`, giving (step, acting team id) for 0-based `index`, or None after step 20
  - `locked_champions(preset: RulePreset, best_of: int, previous: Sequence[GameDraft], team_id: str, game_number: int) -> frozenset[str]`, the champions this team may not pick in this game
  - `legal_champions(preset: RulePreset, best_of: int, previous: Sequence[GameDraft], game: GameDraft, pool: Iterable[str]) -> frozenset[str]`, the legal champions for the next step of `game`, drawn from `pool`
  - `IllegalAction(ValueError)`
  - `apply(preset: RulePreset, best_of: int, previous: Sequence[GameDraft], game: GameDraft, champion_id: str) -> GameDraft`, which appends the next action or raises `IllegalAction` with a readable message

Rules:
- **`off`:** nothing is locked.
- **`soft`:** a team may not pick a champion it picked in an earlier game of the series.
- **`hard`:** nobody may pick a champion picked by anyone in an earlier game.
- **`final_game_reset`:** in game `best_of`, the last possible game, nothing is locked.
- **Within one game:** a champion already banned or picked is unavailable to everyone.
- **Bans:** a ban may not target a champion that is unavailable to *both* teams for this game. Banning a locked champion is pointless, so the UI disables it.

- [ ] **Step 1: Write the failing tests** in `test_rules.py`:
  - `test_standard_order_has_ten_bans_and_ten_picks_in_fearless_pattern`: `"".join(s.action[0] for s in STANDARD_ORDER) == "bbbbbbppppppbbbbpppp"`, and the first-drafter string is `"FSFSFSFSSFFSSFSFSFFS"`.
  - `test_order_follows_first_drafter_not_side`: in a game with red first, `step_at(game, 0)[1] == red_team_id` and `step_at(game, 6)[1] == red_team_id`.
  - `test_hard_locks_both_teams_picks` and `test_soft_locks_only_own_picks`.
  - `test_off_locks_nothing`.
  - `test_final_game_reset_only_in_last_possible_game`: covers Bo3 g3, Bo5 g5 and Bo5 g3.
  - `test_bans_are_not_locked_by_fearless`: a champion banned in game 1 is pickable in game 2.
  - `test_cannot_ban_a_champion_locked_for_both`.
  - `test_apply_rejects_repeat_and_names_champion`: `pytest.raises(IllegalAction, match="c7")`.
  - `test_apply_after_twenty_steps_raises`.
- [ ] **Step 2:** Run `uv run pytest tests/test_rules.py -v`. Expected: FAIL (ImportError).
- [ ] **Step 3:** Implement `rules.py` with the standard library only.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Check the rules against real data. Write a short check run as `uv run python -m planner.rules --check` that replays every valid series in `.cache/planner.duckdb` through `apply` with preset `"hard"`, and expect 0 illegal actions. Put the check in `rules.py` under `if __name__ == "__main__"` so it needs no new file. Record the count in the PR.
- [ ] **Step 6:** Commit as `feat(engine): add fearless draft rules with presets and legality checks`, with a CHANGELOG bullet.

### Task 3: Next-action model (F-5)

**Files:**
- Create: `backend/src/planner/next_action.py`, `backend/src/planner/sql/champion_usage.sql`, `backend/src/planner/sql/champion_roles.sql`, `backend/tests/test_next_action.py`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: `planner.profiles` (`ProfileQuery`, `team_role_pool`, `ban_tendencies`, `ROLES`, `game_weight`, `ComfortParams`) and `planner.rules` (`GameDraft`, `step_at`, `legal_champions`, `RulePreset`).
- Produces:
  - `Usage(picks: dict[str, float], bans: dict[str, float])`: weighted counts per champion.
  - `Priors(league: dict[str, Usage], overall: Usage, role_share: dict[str, dict[str, float]])`. `role_share[champion][role]` sums to 1 over the roles the champion was played in.
  - `load_priors(con, as_of: datetime, p: ComfortParams = ComfortParams()) -> Priors`. Usage uses the same game weights as the profiles. `league` is keyed by `series.league`.
  - `open_roles(picks: Sequence[str], pool: Mapping[str, Sequence[ChampionComfort]], role_share: Mapping[str, Mapping[str, float]]) -> tuple[str, ...]`. Picks are assigned to roles greedily, in pick order, to the free role with the highest `role_share[c][role] + comfort_in_role`. It returns the roles still free, in `ROLES` order.
  - `MixtureWeights(team: float = 0.5, league: float = 0.3, overall: float = 0.2, own_bans: float = 0.4)`, frozen. `own_bans` is the share of the team component for bans that comes from the team's own ban habits; the rest comes from the opponent's comfort.
  - `TeamContext(team_id: str, league: str, pool: dict[str, list[ChampionComfort]], bans: list[BanTendency])`
  - `predict(game: GameDraft, previous: Sequence[GameDraft], best_of: int, preset: RulePreset, acting: TeamContext, opponent: TeamContext, priors: Priors, champions: Iterable[str], w: MixtureWeights = MixtureWeights()) -> list[tuple[str, float]]`. It covers every legal champion, sorted by probability descending, and the probabilities sum to 1.
  - `popularity_baseline(game, previous, best_of, preset, priors, champions) -> list[tuple[str, float]]`: the overall usage of the step's action type (picks or bans) over legal champions.

Scoring, fixed here *(builder's call; the spec lets the builder choose, and the evaluation in Task 4 measures it)*:
- **Candidates:** `legal_champions(...)` for the next step.
- **Pick step:**
  - The team component is ∝ the sum, over the acting team's open roles r, of `comfort(acting, r, c)`.
  - The league component is ∝ `league[acting.league].picks[c]`.
  - The overall component is ∝ `overall.picks[c]`.
- **Ban step:**
  - The team component is `own_bans · norm(ban_rate_by_team) + (1 − own_bans) · norm(Σ_{r ∈ opponent open roles} comfort(opponent, r, c))`.
  - The league and overall components use `bans`.
- **Normalising:** each component is normalised over the candidates, with an additive floor of `1e-6` before normalising. A component whose candidates are all zero contributes a uniform distribution. The result is `w.team·T + w.league·L + w.overall·O`, normalised again.

- [ ] **Step 1: Write the failing tests** in `test_next_action.py`, on hand-made `TeamContext`, `Priors` and three to six champions; no database is needed.
  - `test_probabilities_sum_to_one_over_legal_champions`.
  - `test_locked_and_used_champions_get_no_probability`.
  - `test_pick_prefers_comfort_in_open_roles`: a top comfort pick loses to a jungle pick once top is filled.
  - `test_ban_targets_opponent_comfort`.
  - `test_prediction_falls_back_when_team_has_no_available_history`: empty pools still give a non-degenerate distribution equal to the league/overall mixture.
  - `test_open_roles_assigns_flex_pick_to_best_free_role`.
  - `test_baseline_ranks_by_overall_usage`.
  - `test_load_priors_respects_as_of(tiny_db)`: champion usage excludes games at or after `as_of`.
- [ ] **Step 2:** Run `uv run pytest tests/test_next_action.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `next_action.py` and the two SQL files, with the same filters and `$as_of` parameter style as `team_role_pool.sql`.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(engine): predict the next pick or ban from comfort and usage`, with a CHANGELOG bullet.

### Task 4: Hold-out evaluation and weight fitting

**Files:**
- Create: `backend/src/planner/evaluation.py`, `backend/tests/test_evaluation.py`
- Modify: `backend/src/planner/cli.py` (new `evaluate` subcommand; `setup` runs it at the end), `backend/tests/test_real_data.py`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Produces:
  - `CUTOFF = datetime(2026, 4, 1, tzinfo=UTC)`
  - `StepScore(action: str, rank: int | None)`, where `rank` is 1-based, or None when the true champion was not a candidate
  - `Metrics(steps: int, top1: float, top5: float, log_loss: float)`
  - `EvaluationReport(cutoff: str, weights: MixtureWeights, train_games: int, test_games: int, model: dict[str, Metrics], baseline: dict[str, Metrics], seconds: float)`. Its dicts are keyed `"all"`, `"pick"` and `"ban"`.
  - `replay_games(con, start: datetime | None, end: datetime | None, w: MixtureWeights, preset: RulePreset) -> tuple[list[StepScore], list[StepScore], list[float], list[float]]`. It returns the model ranks, the baseline ranks, the model log-probabilities of the true champions and the baseline log-probabilities.
  - `fit_weights(con, end: datetime) -> MixtureWeights`: a grid search over team ∈ {0.3, 0.5, 0.7}, league ∈ {0.1, 0.2, 0.3}, own_bans ∈ {0.2, 0.4, 0.6}, with overall = 1 − team − league. It maximises top-5 over **2026-01-01 ≤ game < end** (a validation window inside the training period) and uses as-of profiles.
  - `evaluate(con, cutoff: datetime = CUTOFF) -> EvaluationReport`
  - `write_report(report, path: Path) -> None` and `read_report(path: Path) -> EvaluationReport | None`. The report is JSON at `<db dir>/next_action_evaluation.json`.
  - CLI `planner evaluate [--db PATH]` prints a table of model and baseline top-1 and top-5 for picks, bans and all. `planner setup` calls it after the build.

Replay rules:
- For each valid game with 20 actions, ordered by `started_at`, set `as_of` to the series start.
- Build `previous` from the series' earlier valid games.
- At each step, call `predict` with the state before the step and score the true champion.
- Load profiles and `Priors` once per (series, team) and cache them in a dict for the duration of the replay.

- [ ] **Step 1: Write the failing tests** in `test_evaluation.py`, using `tiny_db` and a cutoff between the fixture's March and April games:
  - `test_report_counts_train_and_test_games`.
  - `test_ranks_are_within_candidates_and_metrics_in_unit_range`.
  - `test_evaluation_uses_series_start_as_of`: monkeypatch `load_priors` to record each `as_of`, and assert they all equal series start times.
  - `test_report_round_trips_through_json`.
- [ ] **Step 2:** Run `uv run pytest tests/test_evaluation.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `evaluation.py` and the CLI changes.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Extend `test_real_data.py` with `test_model_beats_popularity_baseline`: on the real data, `model["all"].top5 > baseline["all"].top5`, and the evaluation finishes in under 600 s. Run `STL_DATA_DIR=../../stl-hackathon-2026-grid-starter uv run pytest -m real_data -v`.
  - If the model does not beat the baseline, stop and report the numbers. Do not tune on the test window.
- [ ] **Step 6:** Run `uv run planner evaluate` and paste its table into the PR description. Add a README line on `planner evaluate`. Commit as `feat(engine): evaluate the next-action model on a time-based hold-out`, with a CHANGELOG bullet.

### Task 5: Rules and prediction API

**Files:**
- Modify: `backend/src/planner/api/app.py`, `backend/src/planner/api/models.py`, `backend/tests/test_api.py`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - **`GET /api/rules/presets`** returns `list[PresetOut{name, fearless, final_game_reset}]`.
  - **`POST /api/draft/next`** takes the body `DraftRequestIn`:

    ```
    {
      as_of?, preset, best_of,
      team_a, team_b,
      previous: [GameIn],
      current: GameIn
    }
    GameIn = {blue_team_id, red_team_id, first_team_id, actions: [{action, team_id, champion_id}]}
    ```

    It returns `DraftNextOut`: `{step: {seq, action, team_id} | null, legal: [champion_id], predictions: [{champion_id, name, probability}] (top 20)}`.
  - **Request errors:** an illegal action history returns 422 with the `IllegalAction` message. Unknown champion or team ids return 422 naming the id.
  - **`GET /api/model/evaluation`** returns the stored `EvaluationReport` as JSON, or 404 with detail ``"no evaluation yet; run `uv run planner evaluate`"``.

- [ ] **Step 1: Write the failing tests**, using `tiny_db` and, where needed, a report written into its directory:
  - `test_presets_listed`.
  - `test_next_returns_step_legal_and_predictions`.
  - `test_next_rejects_repeat_pick_under_hard_fearless`.
  - `test_unknown_champion_is_422`.
  - `test_evaluation_404_then_200`.
- [ ] **Step 2:** Run `uv run pytest tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the routes. Each request uses one read-only connection, with `load_priors` cached per (db mtime, as_of date) like the existing pool cache.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS. Then run `planner serve` and time `POST /api/draft/next` for a real Cloud9 Kia series state. Record it in the PR; the target is under 500 ms, leaving room for the simulator's 2 s budget.
- [ ] **Step 5:** Commit as `feat(api): serve draft rules, next-action predictions and the model metric`, with a CHANGELOG bullet.

---

## After this plan

The roadmap in `2026-12-03-data-foundation-plan.md` continues with three plans:
- frontend scaffold and scout view (F-3);
- series simulator and plan view (F-6, F-7), which reuses `predict` as the opponent policy;
- series board and replay (F-8), which needs the side **and** the draft priority as inputs (decision 0002).
