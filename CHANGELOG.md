# Changelog

## Unreleased

### Added

- The approved design for the Fearless Series Planner (`docs/superpowers/specs/`) and the documentation conventions that specs, plans and decision records follow (`docs/README.md`).
- Agent instructions (`AGENTS.md`, `CLAUDE.md` and the mirrored `.agents/` and `.claude/` rules), the private `.workspace/` working directory and the Git policy: branch names, one-line commit messages with allowlisted scopes, and the PR template.
- Repository checks (`scripts/check_repository.py`, `scripts/check_git.py`) and the CI and PR Lint workflows that run them; the repository check fails when GRID data or anything derived from it is about to be committed.
- The implementation plan for the data foundation (`docs/superpowers/plans/2026-12-03-data-foundation-plan.md`): backend scaffold, GRID ingest into DuckDB, inferred player roles, as-of champion pool profiles and a read-only profile API.
- The implementation plan for the draft rules and the next-action model (`docs/superpowers/plans/2026-12-04-draft-rules-and-next-action-model-plan.md`): draft priority recorded per game, Fearless rule presets, a mixture model over comfort and usage, a time-based hold-out evaluation, and the matching API.
- The implementation plan for the web frontend (`docs/superpowers/plans/2026-12-04-frontend-and-scout-view-plan.md`): the UI served by `planner serve`, filter metadata, Data Dragon champion icons, the Scout view and a Method page with the model metric.
- The Python backend scaffold in `backend/` (uv project, `planner` command, data-directory and database-path configuration) and a CI job that runs its tests on Linux and Windows.
- The DuckDB schema and a loader that reads the LoL rows of the metadata CSVs (series, games, teams, players, champions, active rosters) into it, with test helpers that write hand-made metadata fixtures.
- A streaming reader for GRID League of Legends feeds that splits feed sessions, keeps only games that were actually played, and extracts draft actions in order, objective kills with game time, and per-player role signals (support item, scuttle crabs, early positions, end-of-game minion and monster kills).
- Player role inference: GRID leaves player roles empty, so each player's role is detected per game from box-score kills, the support item and early lane positions, then taken as their most common role within a team, with roster order only as a last resort.
- The `planner setup` command, which builds `.cache/planner.duckdb` from the data clone in parallel, writes it atomically, records in-series champion repeats and incomplete drafts as ingest notes, and prints a build report; checks on the full data set run with `pytest -m real_data`.
- The `tzdata` package on Windows, which has no system time-zone database, so DuckDB timestamps load there too.
- As-of champion pool profiles: per team and role, per player, and ban tendencies by and against a team, counting only valid games before a chosen moment and weighting them by age and patch, with a smoothed win rate; the named SQL behind them lives in `backend/src/planner/sql/`.
- The `planner serve` command and a read-only HTTP API (`/api/health`, `/api/teams`, `/api/teams/{team_id}/pool`, `/api/teams/{team_id}/bans`) that returns team pools and ban tendencies as of a chosen moment, with league, patch and start-date filters.
- Shared IDE project settings: PyCharm run configurations for the backend tests, `planner setup` and `planner serve`, a read-only DuckDB data source for the named SQL, agent guidelines in `.junie/`, and a dated AI workflow log in `docs/ai-workflow/`; the repository check no longer requires a final newline in IDE-generated `.idea/` files.
- DuckDB is the project SQL dialect in the shared IDE settings, so the IDE checks and completes the embedded and named SQL.
- Ingest records which team drafts first in each game (`games.first_team_id`), because since 2026 the side and the right to draft first are chosen separately; the spec's draft rules now take both per game.
- A pure Fearless draft rule engine (`planner.rules`): the 20-step draft order relative to the team that drafts first, hard, soft and off Fearless presets with an optional reset in the last possible game, and legality checks that reject repeated picks and bans of champions no team can use; `python -m planner.rules --check` replays the built database through it.
- A next-action model that gives every legal champion a probability at the next draft step, mixing the acting team's comfort in its open roles (or, for bans, its ban habits and the opponent's comfort) with league and overall usage, all computed as of a chosen moment.
- The `planner evaluate` command (also run at the end of `planner setup`), which replays every valid game after 2026-04-01 with information available at its series start, reports top-1 and top-5 accuracy of the next-action model against a popularity baseline, and stores the result next to the database; mixture weights are fitted on January–March 2026 only.
- API routes for the draft rule presets (`GET /api/rules/presets`), next pick or ban probabilities for a draft in progress (`POST /api/draft/next`, which rejects illegal histories and unknown champions or teams with HTTP 422) and the stored hold-out evaluation (`GET /api/model/evaluation`).
- The web frontend scaffold in `frontend/` (Vite, React, TypeScript, Mantine dark theme, TanStack Query, Vitest), with an app shell that carries the Riot Games notice, a CI job that type-checks, tests and builds it on Linux and Windows, and shared IDE run configurations.
