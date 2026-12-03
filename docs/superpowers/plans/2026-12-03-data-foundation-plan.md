# Data Foundation Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-03 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-1, F-2, C-2, §7.3.2, §8, §9, §10 weeks 1–2) |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command (`uv run planner setup`) turns the owner's GRID data clone into a local DuckDB file. A small JSON API then serves look-ahead-free champion pool profiles for any team from that file.

**Architecture:** A Python package `planner` in `backend/` streams every LoL `.zst` feed with a process pool. It loads the LoL rows of `meta/` and infers each player's role. It writes everything into `.cache/planner.duckdb`, building into a temporary file and renaming it at the end. Profiles are named SQL files, which DataGrip can open and run, plus a small Python scoring function. FastAPI serves them read-only.

**Tech Stack:** Python 3.13 via uv (`requires-python >=3.12`), DuckDB, zstandard, FastAPI, uvicorn, pydantic v2, pytest, httpx.

**Spec:** `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md`. Read §4, §5, §7.2 (F-1, F-2), §7.3.2 and §8 before starting.

This is the first of several plans (see [Roadmap](#roadmap-of-later-plans)). It covers the spec's week 1 and the F-2 part of week 2. It produces working, tested software without any UI.

## Global Constraints

- **Data licence (C-2):**
  - Never commit data, decompressed feeds, `meta/` or `series.csv` copies, DuckDB files or extracts.
  - Tests use hand-written fixtures built at test time inside `tmp_path`.
  - Run `git diff --cached --name-only` before every commit. Never use `git add -A` or `git add .`.
- **Data location:** read the data from `STL_DATA_DIR`. The default is `../stl-hackathon-2026-grid-starter`, resolved against the repository root, not the working directory.
- **Derived data location:** derived data goes only to `<repo root>/.cache/` (git-ignored).
- **Python versions:** Python 3.13 managed by uv; `requires-python = ">=3.12"`.
- **Platforms:** Linux and Windows. Use `pathlib` everywhere. Process-pool workers are top-level functions, because Windows starts workers by spawning.
- **No look-ahead (§7.3.2):** every profile counts only games with `started_at < as_of`.
- **Valid games only:** profiles count only valid games, meaning `games.valid = true`, defined as `session_valid AND finished` from `meta/games.csv` *(builder's call: the 42 finished-but-invalid LoL games from the 18 invalid series are kept in the DB but excluded from profiles)*.
- **Commits** follow `.agents/rules/git_workflow.md`:
  - The message is exactly one line, `<type>(<scope>): <subject>`, lowercase, at most 80 characters, with no body and no trailers.
  - Each completed logical change adds a CHANGELOG.md bullet.
- **Branches and PRs:** one branch per PR listed in [Branches and pull requests](#branches-and-pull-requests). Each is cut from an up-to-date `develop`.
- **Backend verification:** run `uv sync --frozen` and `uv run pytest` in `backend/`, plus `python scripts/check_repository.py` at the root.

## Data facts this plan relies on

These were checked on the real data on 2026-12-03. They extend spec §5.

- **IDs:** feed game IDs (`series-started-game` target id, `seriesState.games[].id`) equal `meta/games.csv` `game_id`.
- **Draft actions:** the last full `seriesState` of a feed session holds `games[].draftActions`. Each action has:
  - `sequenceNumber`;
  - `type` (`ban` | `pick`);
  - `drafter {id, type: "team"}`;
  - `draftable {id, name}`.

  Valid games have 20 actions in the order 6 bans, 6 picks, 4 bans, 4 picks. A few have 19.
- **Roles:** GRID's `players[].roles` is empty or null in every game sampled. Roster order matches the real role only about 65–75% of the time, and swaps whole teams within a series. **Roles must therefore be inferred** (Task 4).
- **Role signals found in the feed:**
  - `player-purchased-item` with target name `World Atlas` (support starting item);
  - `player-killed-BTierNPC` (scuttle crabs, mostly the jungler);
  - `actor.state.game.position {x, y}` on player-actor events.

  A probe on 93 series gave a median per-player role consistency of 1.0. About a quarter of team-games had no detectable support item, and a few top and bot players were swapped. Taking each player's modal role within a team removes most of the noise.
- **Game clock:** game time is the event's `occurredAt` minus the `occurredAt` of that game's `game-started-gameClock` event.
- **Actor state:** player actor state has `teamId`, `name`, `side` and `game.position`. The `actor.state.game.id` field is **not** the game ID; it identifies the player's game state. Track the current game from `series-started-game`.
- **Objectives:**
  - `player-killed-ATierNPC`: void grubs, the six drake types, Rift Herald, Atakhan variants.
  - `player-killed-STierNPC`: Baron, Elder Dragon.
  - `player-destroyed-tower`.
- **meta values:**
  - `team1_side` is `blue` or `red`.
  - `patch` looks like `15.10` or `16.9`, and is sometimes empty.
  - League is the `lol/series.csv` `event` text before `" - "`: `LCK`, `LEC`, `LCS`, `LTA North`, `LTA South`, `LTA Cross-Conference`.
- **Rosters:** use only `participation_status = active` rows; 17 team-games list 6 players.
- **Speed:** parsing takes about 0.14 s per series file on one core.

## Review Focus

These are the inputs most likely to bite a user that no feature test would naturally cover. Each one has a test in the owning task.

1. **The two-session feed (`2885343`).** Its second session starts with an empty `games` list and must not overwrite the first session's draft actions. *(Task 3: `test_second_session_does_not_erase_first_session_drafts`.)*
2. **A wrong or missing data path.** `planner setup` must fail with a message that names the missing `lol/` or `meta/` folder, and must leave no partial `.duckdb` behind. *(Task 5: `test_setup_fails_cleanly_on_missing_data_dir`, `test_failed_build_leaves_previous_db_untouched`.)*
3. **A game starting exactly at `as_of`.** It must be excluded, so replay at a series' start time does not see that series. *(Task 6: `test_game_at_as_of_is_excluded`.)*
4. **A team with no valid games before `as_of`.** The early-2025 dates happen in replay. The API must return empty pools with HTTP 200, not an error. *(Task 7: `test_pool_for_team_without_history_is_empty`.)*
5. **Rolled-back or abandoned games** (`series-!started-game`). Their objectives and role signals must not leak into a real game's rows. *(Task 3: `test_rolled_back_game_is_dropped`.)*

---

## File Structure

```
backend/
  pyproject.toml            package "planner", console script planner = planner.cli:main
  uv.lock
  .python-version           3.13
  src/planner/
    __init__.py
    config.py               REPO_ROOT, data-dir and DB-path resolution
    cli.py                  argparse: setup, serve
    ingest/
      __init__.py
      meta.py               load LoL rows of meta/*.csv and lol/series.csv
      feeds.py              stream one .zst feed -> per-session drafts, objectives, role signals
      roles.py              per-game role detection + modal role assignment
      build.py              orchestrate: schema, process pool, notes, atomic rename
      schema.sql            DuckDB DDL
    profiles.py             ProfileQuery, ComfortParams, comfort_score, pool and ban queries
    sql/                    named queries, also opened in DataGrip
      team_role_pool.sql
      player_pool.sql
      ban_tendencies.sql
      in_series_repeats.sql
    api/
      __init__.py
      app.py                create_app(db_path) and routes
      models.py             pydantic response models
  tests/
    conftest.py             fixtures: tiny data dir, built tiny DB
    feedfactory.py          helpers that write hand-made .zst feeds and meta CSVs
    test_config.py
    test_meta.py
    test_feeds.py
    test_roles.py
    test_build.py
    test_profiles.py
    test_api.py
    test_real_data.py       marked real_data; skipped unless STL_DATA_DIR is set
docs/decisions/0001-infer-player-roles.md
.github/workflows/ci.yml    + backend job
```

*(Builder's call: the spec's indicative `sql/` folder lives at `backend/src/planner/sql/`, so the backend ships the same files DataGrip edits.)*

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `chore/common/scaffold-python-backend` | 1 |
| 2 | `feat/ingest/build-duckdb-from-grid-data` | 2, 3, 4, 5 |
| 3 | `feat/engine/serve-as-of-pool-profiles` | 6, 7 |
| 4 | `chore/common/share-jetbrains-workspace-setup` | 8 |

Task 0 is the owner's own setup and produces no PR.

---

### Task 0: Owner setup (manual, before Task 1)

Steps are done by the owner, in the JetBrains tools, not by a coding agent.

- [ ] **Step 1:** Move the data clone out of the repo so that it sits next to the repo as `../stl-hackathon-2026-grid-starter`. Then run `git status` and confirm it is clean.
- [ ] **Step 2:** Activate the hackathon's All Products Pack and AI Ultimate codes.
- [ ] **Step 3:** Turn on the data-training and retention opt-out in JetBrains AI, Junie and Air, and in the Claude account used. This is required by C-2.
- [ ] **Step 4:** Install uv (already present on the owner's Linux machine) and Python 3.13 (`uv python install 3.13`).
- [ ] **Step 5:** Write the date and the opt-out settings into a note for Task 8. Task 8 records them in `docs/ai-workflow/`.

### Task 1: Python backend scaffold, config and CI job

**Files:**
- Create: `backend/pyproject.toml`, `backend/.python-version`, `backend/uv.lock`, `backend/src/planner/__init__.py`, `backend/src/planner/config.py`, `backend/src/planner/cli.py`, `backend/tests/test_config.py`
- Modify: `.github/workflows/ci.yml` (new `backend` job), `README.md` (Status line), `CHANGELOG.md`

**Interfaces:**
- Produces:
  - `planner.config.REPO_ROOT: Path` (= `Path(__file__).resolve().parents[3]`)
  - `planner.config.DataDirError(Exception)`
  - `planner.config.default_data_dir() -> Path` (= `REPO_ROOT.parent / "stl-hackathon-2026-grid-starter"`)
  - `planner.config.resolve_data_dir(cli_value: str | None) -> Path`
  - `planner.config.default_db_path() -> Path`
  - `planner.cli.main(argv: list[str] | None = None) -> int`

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_config.py`:

```python
def test_cli_value_wins_over_env(tmp_path, monkeypatch): ...
    # make tmp_path/a/{lol,meta}, tmp_path/b/{lol,meta}; set STL_DATA_DIR=b
    assert resolve_data_dir(str(tmp_path / "a")) == (tmp_path / "a").resolve()
def test_env_used_when_no_cli_value(tmp_path, monkeypatch): ...
    assert resolve_data_dir(None) == (tmp_path / "b").resolve()
def test_default_is_sibling_of_repo_root():
    assert default_data_dir() == REPO_ROOT.parent / "stl-hackathon-2026-grid-starter"
def test_missing_subfolder_is_named(tmp_path):
    (tmp_path / "meta").mkdir()
    with pytest.raises(DataDirError, match="lol"): resolve_data_dir(str(tmp_path))
def test_default_db_path_is_in_repo_cache(monkeypatch):
    monkeypatch.delenv("PLANNER_DB", raising=False)
    assert default_db_path() == REPO_ROOT / ".cache" / "planner.duckdb"
```

- [ ] **Step 2:** Scaffold with `uv init --package --name planner backend`, then add dependencies:
  - `uv add duckdb zstandard fastapi "uvicorn[standard]" pydantic`
  - `uv add --dev pytest httpx`

  Set `requires-python = ">=3.12"` and the console script `planner = "planner.cli:main"`. Add `[tool.pytest.ini_options]` with `markers = ["real_data: needs STL_DATA_DIR"]` and `addopts = "-m 'not real_data'"`.

- [ ] **Step 3:** Run `cd backend && uv run pytest tests/test_config.py -v`. Expected: FAIL (ImportError).

- [ ] **Step 4:** Implement `config.py`:
  - **Data dir precedence:** CLI value, then `STL_DATA_DIR`, then `default_data_dir()`.
  - **Missing data:** raise `DataDirError` naming the path and each missing subfolder (`lol`, `meta`).
  - **DB path:** `default_db_path()` honours `PLANNER_DB`, else `REPO_ROOT / ".cache" / "planner.duckdb"`.

  Also write `cli.main` with `setup` and `serve` subcommands that print "not implemented yet" and return 2. Task 5 and Task 7 replace them.

- [ ] **Step 5:** Run `uv run pytest -v`. Expected: 5 passed.

- [ ] **Step 6:** Add the CI job to `.github/workflows/ci.yml`:
  - job `backend`, named "Backend tests";
  - `strategy.matrix.os: [ubuntu-latest, windows-latest]`;
  - `defaults.run.working-directory: backend`;
  - steps: checkout (same pinned SHA as the existing job), `astral-sh/setup-uv` pinned to a release commit SHA with a version comment like the other actions, `uv sync --frozen`, `uv run pytest`.

- [ ] **Step 7:** Update the root `README.md` Status line and add a CHANGELOG `Added` bullet. Then run `python scripts/check_repository.py` and `python scripts/check_git.py --range develop..HEAD`. Actionlint runs in CI because Go is not installed locally; say so in the PR.

- [ ] **Step 8: Commit**
```bash
git add backend/pyproject.toml backend/.python-version backend/uv.lock backend/src backend/tests .github/workflows/ci.yml README.md CHANGELOG.md
git diff --cached --name-only
git commit -m "chore(common): scaffold the python backend with data-dir config and ci"
```

### Task 2: DuckDB schema and meta loader

**Files:**
- Create: `backend/src/planner/ingest/__init__.py`, `ingest/schema.sql`, `ingest/meta.py`, `backend/tests/feedfactory.py` (meta part), `backend/tests/test_meta.py`

**Interfaces:**
- Consumes: none.
- Produces:
  - `planner.ingest.meta.load_meta(con: duckdb.DuckDBPyConnection, data_dir: Path) -> None`, which fills `series`, `games`, `teams`, `players`, `champions` and `roster` from the LoL rows only (`title = 'lol'`);
  - `planner.ingest.meta.league_of(event: str) -> str`;
  - `tests.feedfactory.write_meta(data_dir: Path, *, series, games, rosters, teams, players, champions) -> None`, which writes minimal CSVs with the real column headers listed in the spec's data README.

`schema.sql` (exact DDL; later tasks depend on these names):

```sql
CREATE TABLE series (series_id VARCHAR PRIMARY KEY, league VARCHAR, event VARCHAR, stage VARCHAR,
  scheduled_start TIMESTAMPTZ, format VARCHAR);
CREATE TABLE games (game_id VARCHAR PRIMARY KEY, series_id VARCHAR, game_number INTEGER, session INTEGER,
  patch VARCHAR, started_at TIMESTAMPTZ, blue_team_id VARCHAR, red_team_id VARCHAR,
  winner_team_id VARCHAR, valid BOOLEAN);
CREATE TABLE teams (team_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE players (player_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE champions (champion_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE roster (game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, champion_id VARCHAR,
  slot INTEGER, role VARCHAR, role_source VARCHAR);   -- role filled by Task 5
CREATE TABLE draft_actions (game_id VARCHAR, seq INTEGER, action VARCHAR, team_id VARCHAR, champion_id VARCHAR);
CREATE TABLE objectives (game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, kind VARCHAR,
  target VARCHAR, game_time_s DOUBLE);
CREATE TABLE ingest_notes (kind VARCHAR, series_id VARCHAR, game_id VARCHAR, detail VARCHAR);
```

`slot` is the 0-based position of an active player within the (game, team) in `rosters.csv` row order.

- [ ] **Step 1: Write the failing tests** in `test_meta.py`:
  - `test_only_lol_rows_are_loaded`: a `val` row in each CSV is absent from the tables.
  - `test_league_is_event_prefix`: `league_of("LTA North - Split 2 2025") == "LTA North"`.
  - `test_sides_map_to_blue_and_red`: team1 `red` gives `blue_team_id == team2_id`.
  - `test_valid_requires_finished_and_session_valid`: (`True`,`False`) → `valid` is false; (`True`,`True`) → true.
  - `test_inactive_roster_rows_are_dropped_and_slots_count_active_only`.
  - `test_empty_patch_is_stored_as_null`.
- [ ] **Step 2:** Run `uv run pytest tests/test_meta.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `load_meta`. Read the CSVs with `csv.DictReader` (UTF-8) and insert with `executemany`. `format` stays NULL here; Task 5 fills it from the feed. Parse timestamps as UTC.
- [ ] **Step 4:** Run `uv run pytest tests/test_meta.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(ingest): load lol metadata tables into duckdb`, staging only the files above.

### Task 3: Feed reader

**Files:**
- Create: `backend/src/planner/ingest/feeds.py`, `backend/tests/test_feeds.py`
- Modify: `backend/tests/feedfactory.py` (feed part)

**Interfaces:**
- Produces (all frozen dataclasses in `planner.ingest.feeds`):
  - `DraftAction(game_id: str, seq: int, action: Literal["ban", "pick"], team_id: str, champion_id: str)`
  - `ObjectiveEvent(game_id: str, team_id: str, player_id: str, kind: str, target: str, game_time_s: float)`. `kind` is the event type, for example `player-killed-ATierNPC`. `target` is `target.state.name`, or else `target.id`.
  - `PlayerGameSignals(game_id: str, team_id: str, player_id: str, bought_support_item: bool, scuttle_kills: int, early_positions: tuple[tuple[float, float], ...])`
  - `SessionResult(session: int, format: str | None, valid: bool | None, game_ids: tuple[str, ...], draft_actions: tuple[DraftAction, ...], objectives: tuple[ObjectiveEvent, ...], signals: tuple[PlayerGameSignals, ...], map_size: float)`
  - `read_feed(path: Path) -> list[SessionResult]`, where sessions are numbered from 1 in file order.
  - `SUPPORT_ITEMS: frozenset[str]` (starts as `{"World Atlas"}`; Task 5 may extend it from measurements)
  - `EARLY_WINDOW_S = (90.0, 480.0)`
- Also produces the test helpers:
  - `tests.feedfactory.write_feed(path: Path, sessions: list[list[dict]]) -> Path`, which writes zstd JSONL;
  - `envelope(seq, occurred_at, events)`;
  - `started_game(game_id)`, `rolled_back_game(game_id)`, `clock_started(game_id)`;
  - `purchase(player_id, team_id, item)`, `npc_kill(tier, player_id, team_id, name, pos)`;
  - `final_state(series_id, games, valid=True, fmt="best-of-3")`.

Reader rules:
- **Sessions:** a session runs from `grid-started-feed` to `grid-ended-feed`.
- **Current game:** set it on `series-started-game` (target id).
- **Game time:** event `occurredAt` minus the current game's `game-started-gameClock` `occurredAt`.
- **Final games:** take `game_ids`, `draft_actions`, `format`, `valid` and map size from the **last** event with `includesFullState` and a non-null `seriesState` in that session. Map size is the larger of `map.bounds` max x and max y, falling back to 15000.0.
- **Rolled-back games:** drop objectives and signals of games not in the final `game_ids`. This covers rolled-back ones.
- **Early positions:** keep up to 120 positions per player within `EARLY_WINDOW_S`.

- [ ] **Step 1: Write the failing tests** in `test_feeds.py`:
  - `test_draft_actions_come_from_final_state_in_sequence_order`. Assert the 20 actions keep seq 1..20 and the ban/pick pattern `bbbbbbppppppbbbbpppp`.
  - `test_second_session_does_not_erase_first_session_drafts`. Two sessions; session 2's final state has `games: []`. Assert `[s.session for s in r] == [1, 2]`, that session 1 has its 20 actions and that session 2 has none.
  - `test_rolled_back_game_is_dropped`. Assert objectives of the rolled-back id are absent.
  - `test_objective_game_time_is_relative_to_game_clock_start`. The clock starts at T and a drake falls at T+600 s, so `game_time_s == 600.0`.
  - `test_support_item_and_scuttle_signals`.
  - `test_positions_outside_early_window_are_ignored`.
- [ ] **Step 2:** Run `uv run pytest tests/test_feeds.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `read_feed`. Stream with `zstandard.open(path, "rt", encoding="utf-8")` and parse line by line; never decompress to disk. Parse timestamps with `datetime.fromisoformat` after replacing `Z` with `+00:00`.
- [ ] **Step 4:** Run `uv run pytest tests/test_feeds.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(ingest): stream grid feeds into drafts, objectives and role signals`.

### Task 4: Role inference

**Files:**
- Create: `backend/src/planner/ingest/roles.py`, `backend/tests/test_roles.py`

**Interfaces:**
- Consumes: `PlayerGameSignals` (Task 3).
- Produces:
  - `ROLES = ("top", "jungle", "mid", "bot", "support")`
  - `lane_distances(x: float, y: float, size: float) -> dict[str, float]`, where `top = min(x, size - y)`, `bot = min(y, size - x)` and `mid = abs(x - y) / sqrt(2)`
  - `detect_game_roles(team_signals: Sequence[PlayerGameSignals], size: float) -> dict[str, str] | None`, mapping player_id to role
  - `RosterSlot(game_id: str, team_id: str, player_id: str, slot: int)`
  - `assign_roles(rosters: Sequence[RosterSlot], detections: Mapping[tuple[str, str], str]) -> dict[tuple[str, str], tuple[str, str]]`, mapping (game_id, player_id) to (role, role_source)

The algorithm. Neither the signatures nor the tests determine it, so it is fixed here:
1. `detect_game_roles` returns `None` unless there are exactly 5 players and exactly one of them has `bought_support_item`.
2. Steps for one detected game:
   - **support:** the unique support-item buyer.
   - **jungle:** among the remaining four, the maximum of `(scuttle_kills, min(lane_distances(median position)))`. A player with no positions uses the map centre.
   - **top, mid and bot:** the permutation of the remaining three that minimises the summed lane distance (exhaustive, 6 permutations).
3. `assign_roles` takes, per (player_id, team_id), the modal detected role across all of that pairing's games. Ties are broken by `ROLES` order. `role_source = "modal"`.
4. Per (game, team), if two players get the same modal role, or a player has no detections:
   - use that game's own detection for those players if it exists (`role_source = "game"`);
   - otherwise use slot order among the roles still free (`role_source = "slot"`).

   Every (game, team) with 5 active players ends with 5 distinct roles.

- [ ] **Step 1: Write the failing tests** in `test_roles.py`:
  - `test_lane_distances_for_corners`. `(1000, 14000)` on size 15000 has the smallest distance to `top`; `(14000, 1000)` to `bot`; `(7500, 7500)` gives `mid == 0`.
  - `test_detect_assigns_all_five_roles`.
  - `test_detect_returns_none_without_unique_support_item`.
  - `test_modal_role_overrides_one_noisy_game`. A player detected as top in 4 games and bot in 1 is top in all 5.
  - `test_conflict_falls_back_to_game_detection_then_slot`.
  - `test_every_team_game_gets_five_distinct_roles`, a property-style loop over 50 random signal sets with a fixed seed.
- [ ] **Step 2:** Run `uv run pytest tests/test_roles.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `roles.py` with the standard library only.
- [ ] **Step 4:** Run `uv run pytest tests/test_roles.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(ingest): infer player roles from items, scuttles and lane positions`.

### Task 5: Build orchestration, `planner setup` and data checks

**Files:**
- Create: `backend/src/planner/ingest/build.py`, `backend/src/planner/sql/in_series_repeats.sql`, `backend/tests/conftest.py`, `backend/tests/test_build.py`, `backend/tests/test_real_data.py`, `docs/decisions/0001-infer-player-roles.md`
- Modify: `backend/src/planner/cli.py` (setup), `README.md` (run instructions), `CHANGELOG.md`

**Interfaces:**
- Consumes: `load_meta` (Task 2), `read_feed` (Task 3), `detect_game_roles`, `assign_roles`, `RosterSlot` (Task 4), `resolve_data_dir` and `default_db_path` (Task 1).
- Produces:
  - `BuildReport(series: int, games: int, valid_games: int, draft_actions: int, objectives: int, valid_games_with_20_actions: int, in_series_repeats: int, team_games_detected: int, team_games_total: int, role_source_counts: dict[str, int], seconds: float)`
  - `build_database(data_dir: Path, db_path: Path, *, workers: int | None = None) -> BuildReport`
  - CLI `planner setup [--data PATH] [--db PATH] [--workers N]`. It prints the report as aligned `key: value` lines. It returns 0, or 1 with the `DataDirError` message.
  - Pytest fixtures `tiny_data_dir(tmp_path) -> Path` and `tiny_db(tiny_data_dir, tmp_path) -> Path`, holding 2 series, 3 games and two teams. The drafts follow hard Fearless except for one deliberate repeated pick inside a series.

The build:
1. Create the schema in `<db>.building`, deleting any stale one first.
2. Run `load_meta`.
3. Map `read_feed` over `lol/*.zst` with `concurrent.futures.ProcessPoolExecutor(workers)`.
4. Insert draft actions, objectives and `series.format` for **session numbers that match `games.session`**.
5. Run role detection per (game, team) and `assign_roles`, then update `roster.role` and `role_source`.
6. Write `ingest_notes`:
   - `in_series_repeat`: one row per champion picked in two valid games of one series, from `in_series_repeats.sql`;
   - `draft_incomplete`: one row per valid game without 20 actions.
7. `CHECKPOINT`, close, then `os.replace` onto `db_path`. Create the parent directory if needed.

- [ ] **Step 1: Write the failing tests** in `test_build.py`:
  - `test_build_produces_expected_counts(tiny_data_dir, tmp_path)`: `series`, `games` and `draft_actions` counts equal the fixture's.
  - `test_every_team_game_has_five_distinct_roles`.
  - `test_in_series_repeat_is_noted`: the fixture includes one repeated pick, giving exactly 1 `in_series_repeat` note.
  - `test_failed_build_leaves_previous_db_untouched`: make `read_feed` raise via monkeypatch and assert the old file's bytes are unchanged and no `.building` file remains.
  - `test_setup_fails_cleanly_on_missing_data_dir(capsys)`: `main(["setup", "--data", str(tmp_path / "nope")])` returns 1, stderr names `lol`, and no DB file exists.
- [ ] **Step 2:** Run `uv run pytest tests/test_build.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `build.py`, `in_series_repeats.sql` and the `setup` subcommand.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: all pass.
- [ ] **Step 5:** Write `test_real_data.py` (marker `real_data`; skipped when `STL_DATA_DIR` is unset). It builds into `tmp_path` and asserts:
  - `series == 745`;
  - `games == ` the number of `lol` rows in `meta/games.csv`, read in the test;
  - `valid_games_with_20_actions / valid_games >= 0.98`;
  - every team-game with 5 active players has 5 distinct roles;
  - **role consistency:** at least 90% of players with 10 or more valid games keep one role in at least 90% of them;
  - `seconds < 300` (F-1: "a few minutes").
- [ ] **Step 6:** Run `STL_DATA_DIR=../../stl-hackathon-2026-grid-starter uv run pytest -m real_data -v`.
  - If role consistency fails: list the item names bought in the first 60 s by players in undetected team-games, and add the support starting items you find to `SUPPORT_ITEMS`.
  - Re-run until it passes. Record the final numbers.
- [ ] **Step 7:** Write `docs/decisions/0001-infer-player-roles.md` with Status `Accepted`. It states:
  - the data fact (empty `roles`, unreliable slot order);
  - the method from Task 4;
  - the measured consistency and `role_source` shares from Step 6;
  - the effect on F-2 and F-6.

  Add a run section to `README.md` (`cd backend`, `uv run planner setup --data <path>`) and a CHANGELOG bullet.
- [ ] **Step 8:** Run `uv run planner setup` against the real data, and paste the printed report into the PR description, not into a commit. Run `python scripts/check_repository.py`.
- [ ] **Step 9:** Commit as `feat(ingest): build the planner database with one setup command`, staging only the files above and checking that no `.duckdb` file is staged.

### Task 6: As-of pool profiles (F-2)

**Files:**
- Create: `backend/src/planner/profiles.py`, `backend/src/planner/sql/team_role_pool.sql`, `backend/src/planner/sql/player_pool.sql`, `backend/src/planner/sql/ban_tendencies.sql`, `backend/tests/test_profiles.py`

**Interfaces:**
- Consumes: the schema (Task 2), `tiny_db` (Task 5).
- Produces:
  - `ProfileQuery(as_of: datetime, since: datetime | None = None, leagues: tuple[str, ...] = (), patches: tuple[str, ...] = ())`, frozen and hashable
  - `ComfortParams(half_life_days: float = 90.0, patch_decay: float = 0.85, prior_wins: float = 2.0, prior_losses: float = 2.0, experience_scale: float = 3.0)`, frozen
  - `game_weight(age_days: float, patch_distance: int, p: ComfortParams) -> float`
  - `comfort_score(n_eff: float, wins_eff: float, p: ComfortParams) -> tuple[float, float]`, returning (win_rate_smoothed, comfort)
  - `ChampionComfort(champion_id: str, champion_name: str, games: int, wins: int, n_eff: float, win_rate_smoothed: float, comfort: float, last_played: datetime)`
  - `team_role_pool(con, team_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()) -> dict[str, list[ChampionComfort]]`. It has a key for each of the 5 roles; each list is sorted by `comfort` descending.
  - `player_pool(con, player_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()) -> list[ChampionComfort]`
  - `role_players(con, team_id: str, q: ProfileQuery) -> dict[str, list[tuple[str, str, int]]]`, giving (player_id, name, games) per role, most games first
  - `BanTendency(champion_id: str, champion_name: str, ban_rate_by_team: float, ban_rate_against_team: float, phase1_share_by_team: float)`
  - `ban_tendencies(con, team_id: str, q: ProfileQuery, p: ComfortParams = ComfortParams()) -> list[BanTendency]`, sorted by `ban_rate_against_team` descending

The scoring is fixed here *(builder's call; plan 2 tunes the constants with the F-5 hold-out, per spec §11)*:
- **Game weight:** `w = 0.5 ** (age_days / half_life_days) * patch_decay ** patch_distance`.
  - `age_days` is measured from `as_of`.
  - `patch_distance` is the number of distinct non-empty patches, among valid games before `as_of`, that are newer than the game's patch. Patches are ordered by `tuple(int(x) for x in patch.split("."))`.
  - An empty patch gives distance 0.
- **Effective sample:** `n_eff = Σ w` and `wins_eff = Σ w·won`.
- **Smoothed win rate:** `win_rate_smoothed = (wins_eff + prior_wins) / (n_eff + prior_wins + prior_losses)`.
- **Comfort:** `comfort = (1 - exp(-n_eff / experience_scale)) * (0.5 + win_rate_smoothed) / 1.5`, which falls in [0, 1].
- **Filters:** every SQL query filters `g.valid AND g.started_at < $as_of`. It also applies `$since`, league and patch filters when given.
- **Where weights are computed:** SQL returns per-game rows (or per-game aggregates), and Python applies the weights. *(Builder's call: this keeps the formula in one tested function.)*
- **Ban phases:** seq 1–6 is phase 1 and seq 13–16 is phase 2. The `ban_rate_*` values are weighted ban counts divided by the team's weighted game count.

- [ ] **Step 1: Write the failing tests** in `test_profiles.py`:
  - `test_weight_halves_after_half_life`: `game_weight(90, 0, ComfortParams()) == pytest.approx(0.5)`.
  - `test_patch_decay_applies_per_patch`: `game_weight(0, 2, ComfortParams()) == pytest.approx(0.85**2)`.
  - `test_comfort_is_zero_without_games`: `comfort_score(0, 0, ComfortParams()) == (0.5, 0.0)`.
  - `test_comfort_grows_with_experience_and_win_rate`: (5, 5) > (5, 0) > (1, 1) in comfort.
  - `test_game_at_as_of_is_excluded`: `as_of` equal to a game's `started_at` drops that game's picks.
  - `test_invalid_games_are_ignored`.
  - `test_team_role_pool_has_all_roles_sorted`.
  - `test_ban_tendencies_split_by_and_against_team`, on the fixture's known bans.
  - `test_patch_order_is_numeric`: patch `15.10` is newer than `15.9`.
- [ ] **Step 2:** Run `uv run pytest tests/test_profiles.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `profiles.py` and the three SQL files. Load each file with `importlib.resources.files("planner.sql")` and use DuckDB named parameters (`$as_of`, `$team_id`, …), so the same files run in DataGrip.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: all pass.
- [ ] **Step 5:** Commit as `feat(engine): score as-of champion comfort and ban tendencies`.

### Task 7: Read-only profile API and `planner serve`

**Files:**
- Create: `backend/src/planner/api/__init__.py`, `api/models.py`, `api/app.py`, `backend/tests/test_api.py`
- Modify: `backend/src/planner/cli.py` (serve), `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: everything in Task 6.
- Produces: `planner.api.app.create_app(db_path: Path) -> FastAPI`, with these routes:
  - `GET /api/health` → `{"status": "ok", "database": bool}`.
  - `GET /api/teams` → `list[TeamOut{team_id, name, league, games, last_played}]`. It covers teams with at least one valid game, sorted by name. `league` is the league of the team's latest game.
  - `GET /api/teams/{team_id}/pool?as_of=&since=&league=&patch=`, where `league` and `patch` may repeat, → `TeamPoolOut`:
    - `team_id`, `as_of`;
    - `roles: dict[str, list[ChampionComfortOut]]`;
    - `players: dict[str, list[RolePlayerOut{player_id, name, games}]]`.
  - `GET /api/teams/{team_id}/bans?…`, same query parameters → `list[BanTendencyOut]`.
- Errors and defaults:
  - An unknown `team_id` gives 404.
  - A missing DB file gives 503 with detail ``"database not found; run `uv run planner setup` first"``.
  - `as_of` defaults to the current UTC time.
- Connections: a read-only DuckDB connection opened per request (`duckdb.connect(str(db_path), read_only=True)`). Profile results are cached with `functools.lru_cache(maxsize=256)` keyed by `(db_path, db mtime, team_id, ProfileQuery)`.
- CLI `planner serve [--db PATH] [--host 127.0.0.1] [--port 8000]` runs `uvicorn.run(create_app(...))`.

- [ ] **Step 1: Write the failing tests** in `test_api.py`, using `fastapi.testclient.TestClient(create_app(tiny_db))`:
  - `test_health_reports_database`.
  - `test_teams_lists_fixture_teams`.
  - `test_pool_returns_five_roles_with_comfort`.
  - `test_pool_for_team_without_history_is_empty`: with `as_of` before every fixture game, the status is 200, each role list is `[]` and players are empty.
  - `test_unknown_team_is_404`.
  - `test_missing_database_is_503`.
  - `test_league_filter_repeats`: `?league=LCK&league=LEC` is accepted.
- [ ] **Step 2:** Run `uv run pytest tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `models.py` (pydantic v2), `app.py` and the `serve` subcommand.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: all pass.
- [ ] **Step 5:** Check it manually against the real DB.
  - Run `uv run planner serve`, then `curl "http://127.0.0.1:8000/api/teams"`. Find Cloud9 Kia's id and request its `/pool`.
  - Expected: five roles with plausible champions and a response time under 1 s.
  - Record the timing in the PR description.
- [ ] **Step 6:** Add an "Explore the API" line to the README and a CHANGELOG bullet. Commit as `feat(api): serve team pools and ban tendencies over a read-only api`.

### Task 8: Shared JetBrains workspace setup (owner in the IDEs)

This task is done in the IDEs so that the tool use is real (spec §9). A coding agent may draft the text files.

**Files:**
- Create: `.junie/guidelines.md`, `.idea/runConfigurations/*.xml` (shared from PyCharm), `docs/ai-workflow/2026-12-03.md`, plus `docs/ai-workflow/<date>.md` for each later working day
- Modify: `.gitignore` (only if PyCharm writes new per-user files), `CHANGELOG.md`

- [ ] **Step 1:** Write `.junie/guidelines.md`. It points to `AGENTS.md`, the spec, the current plan and `.agents/rules/`. It also restates the C-2 data rules in five lines. Keep it tool-neutral apart from its location.
- [ ] **Step 2:** In PyCharm, open `backend/` with the uv interpreter. Create run configurations "pytest (backend)", "planner setup" and "planner serve", each with **Store as project file** ticked.
- [ ] **Step 3:** In DataGrip, add a DuckDB data source on `.cache/planner.duckdb` (read-only) and attach `backend/src/planner/sql/` as the scripts folder.
  - Run `team_role_pool.sql` with a real `$team_id` and screenshot the result for the video. Keep the screenshots outside the repo if they show more than a few rows.
  - Leave `dataSources.local.xml` ignored.
- [ ] **Step 4:** In JetBrains Air, open the repo and confirm whether Air writes a project folder (`.air/`). Commit whatever project-level, non-secret config it creates.
- [ ] **Step 5:** Write `docs/ai-workflow/2026-12-03.md`: the opt-out settings from Task 0, which tool did which task so far, and what worked. Write one dated file per working day from then on.
- [ ] **Step 6:** Run `git status --ignored`, make sure no data, `.duckdb` or per-user IDE file is staged, then run `python scripts/check_repository.py`.
- [ ] **Step 7:** Commit as `chore(common): share ide run configurations and agent guidelines`.

---

## Roadmap of later plans

Each later plan is written when the previous one is merged, so it can build on real interfaces.

| Plan | Spec items | Target week |
|---|---|---|
| Draft rules and next-action model | F-4 rule engine, F-5 frequency model with back-off, time-based hold-out (cutoff 2026-04-01), top-1/top-5 vs popularity baseline, comfort-constant tuning | 2 |
| Frontend scaffold and scout view | Vite + React + TS app served by FastAPI, F-3 scout view, champion icons from Data Dragon, "not endorsed by Riot" notice | 2 |
| Series simulator and plan view | F-6 Monte-Carlo objective (§7.3.1), <2 s per step, F-7 plan view | 3 |
| Series board and replay | F-8 live keyboard input and replay with as-of profiles | 4 |
| Macro-lite and prep brief | F-9 from `objectives`, F-10 with the number-check guard | 4 |
| Submission | Clean-machine run on Windows and Linux, README, methodology, `AI_SHOWCASE.md`, video | 5–6 |
