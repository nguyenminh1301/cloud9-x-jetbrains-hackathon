# Frontend and Scout View Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-04 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (F-3, F-5 metric display, C-3, C-5, §7.1, §8, §9); previous plans `2026-12-03-data-foundation-plan.md`, `2026-12-04-draft-rules-and-next-action-model-plan.md` |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A React web app served by the same FastAPI process. It offers:
- a **Scout** view (F-3), where a coach compares two teams' champion pools by role, sees what gets banned against each team, and filters by date, league and patch;
- a **Method** page that shows the next-action model's hold-out metric (F-5).

**Architecture:**
- `frontend/` is a Vite + React + TypeScript app.
- In development, Vite proxies `/api` to `planner serve`.
- For judges, `npm run build` writes `frontend/dist/`, and `planner serve` serves it at `/` beside the API. That keeps one process and one URL.
- Champion icons come from Riot's public Data Dragon CDN. Names are matched at runtime, and initials are the offline fallback.

**Tech Stack:**
- Node 24 LTS (`.nvmrc`), React 19, TypeScript, Vite, Mantine (components and dark theme), TanStack Query (API state).
- Vitest, Testing Library and jsdom for tests.
- On the backend side: FastAPI `StaticFiles`.

**Spec:** `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md`. Read §2, §4 (C-3, C-5), §7.1, F-3 and §8.

## Global Constraints

- **Data licence (C-2):**
  - Frontend tests use hand-written API fixtures with invented teams and champions.
  - Screenshots in the repository may show only a few illustrative rows.
- **Riot trademarks (C-5):**
  - Champion names come from the data, and icons come from Data Dragon at runtime; no icon files are committed.
  - Every page shows the footer "Fearless Series Planner is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing League of Legends."
  - Cloud9, GRID and JetBrains logos are not used as branding.
- **Default team (spec §2):** the "our team" default is the team named `Cloud9 Kia`. If that team is absent, the first team alphabetically is used.
- **No look-ahead:**
  - The Scout view's "as of" date defaults to today.
  - The date filter maps to the API's `since` and `as_of` parameters.
- **Commands:**
  - Frontend: `npm ci`, `npm run typecheck`, `npm run test` and `npm run build` in `frontend/` must pass (base rule §4).
  - Backend checks are unchanged.
- **Platforms:** Linux and Windows. No shell-specific npm scripts (no `rm -rf` or `&&` chains that assume a POSIX shell).
- **Commits and PRs:**
  - One-line messages, CHANGELOG bullets, scope `web` for the frontend and `api` for the backend.
  - No AI tool attribution outside `docs/ai-workflow/` (base rule §6).

## Review Focus

1. **The API is not running, or the database is missing.** The UI shows a clear message ("Run `uv run planner setup`") instead of a blank page. *(Task 3: `test_api_error_shows_setup_hint`.)*
2. **Data Dragon is unreachable (offline judge).** Icons fall back to initials, and nothing else breaks. *(Task 3: `test_icon_falls_back_to_initials_when_cdn_fails`.)*
3. **Champion names that differ between the data and Data Dragon.** Examples are "Wukong" (Data Dragon id `MonkeyKing`), "Nunu & Willump" and "Kai'Sa". Matching uses Data Dragon's display `name`, normalised. *(Task 3: `test_ddragon_lookup_matches_display_names`.)*
4. **A team with no games in the chosen window.** Each role shows "No games in this window", not an empty table. *(Task 4: `test_role_without_games_shows_empty_state`.)*
5. **`planner serve` with no `frontend/dist`.** The API still works, and `/` returns a short page that explains how to build the UI. *(Task 1: `test_root_without_build_explains_how_to_build`.)*

---

## File Structure

```
backend/src/planner/api/app.py      + GET /api/meta; static UI mount with SPA fallback
backend/src/planner/api/models.py   + MetaOut
backend/tests/test_api.py           + meta and static tests
frontend/
  .nvmrc  package.json  package-lock.json  tsconfig.json  vite.config.ts  index.html
  src/
    main.tsx              Mantine provider (dark), QueryClient, router-free tab shell
    App.tsx               header, tabs (Scout | Method), footer notice
    api/types.ts          TypeScript mirrors of the API models
    api/client.ts         fetch wrappers; ApiError with a setup hint
    api/hooks.ts          TanStack Query hooks: useTeams, useMeta, usePool, useBans, useEvaluation
    champions/ddragon.ts  Data Dragon version + name -> icon URL lookup
    champions/ChampionIcon.tsx
    scout/ScoutView.tsx   team pickers, filters, two TeamColumns
    scout/TeamColumn.tsx  roles with pools and players, bans-against list
    scout/RolePool.tsx    one role's table
    method/MethodView.tsx model vs baseline table
    test/setup.ts         jsdom + Testing Library setup
  src/**/*.test.tsx
.github/workflows/ci.yml            + frontend job (Linux and Windows)
.idea/runConfigurations/            + "frontend dev" and "frontend test" npm configurations
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/api/serve-ui-and-filter-metadata` | 1 |
| 2 | `chore/web/scaffold-react-frontend` | 2 |
| 3 | `feat/web/add-scout-and-method-views` | 3, 4, 5 |

---

### Task 1: Filter metadata and UI hosting in the API

**Files:**
- Modify: `backend/src/planner/api/app.py`, `api/models.py`, `backend/tests/test_api.py`, `backend/src/planner/config.py`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Produces:
  - **`GET /api/meta`** returns `MetaOut{leagues: list[str], patches: list[str], first_game: datetime | None, last_game: datetime | None}`, built over valid games.
    - `leagues` are sorted by name.
    - `patches` are sorted newest first by numeric order (reuse `planner.profiles.patch_key`), and empty patches are excluded.
  - **`planner.config.default_ui_dir() -> Path`**, which is `REPO_ROOT / "frontend" / "dist"`.
  - **`create_app(db_path: Path, ui_dir: Path | None = None)`**, where `ui_dir` defaults to `default_ui_dir()`.
    - When `ui_dir/index.html` exists, the app mounts `ui_dir/assets` at `/assets`, serves `index.html` for `/`, and serves `index.html` for any other non-`/api` GET path (SPA fallback).
    - When it is missing, `/` returns HTML that says "The web UI is not built yet. Run `npm ci` and `npm run build` in `frontend/`, then restart `planner serve`."

- [ ] **Step 1: Write the failing tests** in `test_api.py`:
  - `test_meta_lists_leagues_and_patches`: on `tiny_db`, `leagues == ["LCS"]` and `patches == ["15.6", "15.4"]`.
  - `test_root_without_build_explains_how_to_build`: use `create_app(tiny_db, ui_dir=tmp_path / "none")`, then `/` gives 200 and the text contains `npm run build`.
  - `test_built_ui_is_served_with_spa_fallback`: write `index.html` and `assets/app.js` into `tmp_path`. Then `/`, `/scout` and `/assets/app.js` are served, and `/api/health` still returns JSON.
- [ ] **Step 2:** Run `uv run pytest tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the route, the model, `default_ui_dir` and the mount. Register the SPA fallback route **after** every `/api` route.
- [ ] **Step 4:** Run `uv run pytest -v`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(api): serve the built web ui and the filter metadata`, with a CHANGELOG bullet.

### Task 2: Frontend scaffold, tooling and CI

**Files:**
- Create: `frontend/` with the files listed in File Structure, except the views (`src/App.tsx` renders a placeholder shell); `.idea/runConfigurations/frontend_dev.xml`, `frontend_test.xml`
- Modify: `.github/workflows/ci.yml`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Produces:
  - **npm scripts:**
    - `dev` runs `vite`;
    - `build` runs `tsc -b && vite build`;
    - `typecheck` runs `tsc -b --noEmit`;
    - `test` runs `vitest run`;
    - `preview` runs `vite preview`.
  - **`vite.config.ts`:**
    - `server.proxy` maps `/api` to `http://127.0.0.1:8000`;
    - `build.outDir` is `dist`;
    - Vitest uses `environment: "jsdom"`, `setupFiles: ["src/test/setup.ts"]` and `globals: true`.
  - **`package.json`** has `"engines": {"node": ">=24"}` and `"private": true`; `.nvmrc` contains `24`.

- [ ] **Step 1:** Scaffold with `npm create vite@latest frontend -- --template react-ts`. Then add the dependencies:
  - `npm i @mantine/core @mantine/hooks @tanstack/react-query`
  - `npm i -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event postcss postcss-preset-mantine postcss-simple-vars`

  Remove the template's demo assets, logos and CSS.
- [ ] **Step 2: Write the failing smoke test** `src/App.test.tsx`: `renders the product name and the Riot notice`. It renders `<App />` inside the providers and expects the heading "Fearless Series Planner" and the text "not endorsed by Riot Games".
- [ ] **Step 3:** Run `npm run test`. Expected: FAIL until `App.tsx` renders the shell. Then implement the shell:
  - a header with the product name;
  - Mantine `Tabs` "Scout" and "Method", each with placeholder content;
  - the footer notice from Global Constraints.
- [ ] **Step 4:** Run `npm run typecheck`, `npm run test` and `npm run build`. Expected: all pass, and `frontend/dist/index.html` exists. `dist/` is already git-ignored.
- [ ] **Step 5:** Add the CI job `frontend` ("Frontend checks"):
  - matrix `ubuntu-latest` and `windows-latest`;
  - `defaults.run.working-directory: frontend`;
  - checkout (pinned SHA as in the other jobs);
  - `actions/setup-node` pinned to a release commit SHA with a version comment, `node-version-file: frontend/.nvmrc`, `cache: npm`, `cache-dependency-path: frontend/package-lock.json`;
  - then `npm ci`, `npm run typecheck`, `npm run test` and `npm run build`.
- [ ] **Step 6:** Add the shared WebStorm/PyCharm npm run configurations "frontend dev" and "frontend test", which run the `dev` and `test` scripts of `frontend/package.json`. Add a README section on development with two terminals: `planner serve` and `npm run dev`.
- [ ] **Step 7:** Commit as `chore(web): scaffold the react frontend with tests and ci`, with a CHANGELOG bullet. Stage `frontend/` files by name or by `git add frontend/package.json frontend/package-lock.json frontend/src ...`, never `dist/` or `node_modules/`.

### Task 3: API client, Data Dragon icons and error states

**Files:**
- Create: `frontend/src/api/types.ts`, `api/client.ts`, `api/hooks.ts`, `champions/ddragon.ts`, `champions/ChampionIcon.tsx`, and tests `api/client.test.ts`, `champions/ddragon.test.ts`, `champions/ChampionIcon.test.tsx`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Produces:
  - **`types.ts`** mirrors `TeamOut`, `ChampionComfortOut`, `RolePlayerOut`, `TeamPoolOut`, `BanTendencyOut`, `MetaOut`, `EvaluationOut`, `MetricsOut` and `WeightsOut` field-for-field. Datetimes are typed as ISO `string`.
  - **`Role = "top" | "jungle" | "mid" | "bot" | "support"`** and `ROLES: Role[]`, in that order.
  - **`ApiError extends Error {status: number; hint: string}`.**
    - For 503, the `hint` is "The database is missing. Run `uv run planner setup` in backend/."
    - For network errors (`status: 0`), the `hint` is "The API is not reachable. Start it with `uv run planner serve` in backend/."
  - **`client.ts`:**
    - `getTeams(): Promise<TeamOut[]>`
    - `getMeta(): Promise<MetaOut>`
    - `getPool(teamId: string, f: ScoutFilters): Promise<TeamPoolOut>`
    - `getBans(teamId: string, f: ScoutFilters): Promise<BanTendencyOut[]>`
    - `getEvaluation(): Promise<EvaluationOut | null>`, where a 404 gives `null`
  - **`ScoutFilters = {asOf: string; since: string | null; leagues: string[]; patches: string[]}`**. It becomes the query string `as_of`, `since`, and `league`/`patch` repeated per value.
  - **`hooks.ts`:** `useTeams()`, `useMeta()`, `usePool(teamId, filters)`, `useBans(teamId, filters)` and `useEvaluation()`, as TanStack Query hooks with `staleTime: 60_000`.
  - **`ddragon.ts`:**
    - `normaliseName(name: string): string` lowercases and keeps only `a-z0-9`.
    - `loadChampionIndex(fetcher = fetch): Promise<Map<string, string>>` fetches `https://ddragon.leagueoflegends.com/api/versions.json`, takes the first version, fetches `.../cdn/{v}/data/en_US/champion.json`, and returns a map from normalised display `name` to the icon URL `.../cdn/{v}/img/champion/{image.full}`. The promise is cached at module level, and on any failure it resolves to an empty map.
  - **`<ChampionIcon name size?>`** shows the icon when the index has it, and otherwise a Mantine `Avatar` with up to two initials. `alt` and `title` are the champion name.

- [ ] **Step 1: Write the failing tests:**
  - `test_query_string_repeats_leagues_and_patches`.
  - `test_api_error_shows_setup_hint`: a 503 response gives an `ApiError` with the database hint, and a rejected fetch gives `status 0` with the API hint.
  - `test_evaluation_404_is_null`.
  - `test_ddragon_lookup_matches_display_names`: a fake `champion.json` holds `MonkeyKing` named "Wukong", `Kaisa` named "Kai'Sa" and `Nunu` named "Nunu & Willump". `normaliseName("Kai'Sa") === "kaisa"`, and all three resolve to their `image.full` URLs.
  - `test_icon_falls_back_to_initials_when_cdn_fails`: the fetcher rejects, and the icon renders "KS" for "K'Sante".
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement the files.
- [ ] **Step 4:** Run `npm run typecheck` and `npm run test`. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(web): add the typed api client and champion icons`, with a CHANGELOG bullet.

### Task 4: Scout view (F-3)

**Files:**
- Create: `frontend/src/scout/ScoutView.tsx`, `TeamColumn.tsx`, `RolePool.tsx`, `scout/ScoutView.test.tsx`
- Modify: `frontend/src/App.tsx`, `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 3.
- Produces: `<ScoutView />` with the layout and behaviour below.

  **Filter bar:**
  - an "Our team" searchable select (default Cloud9 Kia);
  - an "Opponent" searchable select (default: none, and the column shows "Pick an opponent");
  - leagues and patches as multi-selects from `/api/meta`;
  - "Since" and "As of" as date inputs (defaults: none and today).

  **Two `TeamColumn`s** side by side. Below 1100 px they stack. Each column shows:
  - a header with the team name, league and games in the window;
  - five `RolePool` blocks, in `ROLES` order;
  - a "Most banned against them" list: the top 8 of `/bans`, by `ban_rate_against_team`, with icon, name and percentage.

  **`RolePool`:**
  - The role title and the main player (most games; others as "+N").
  - A table of up to 6 champions with these columns:
    - icon + name;
    - games;
    - win rate (`win_rate_smoothed` as a percentage);
    - comfort, a Mantine `Progress` bar from 0 to 100 with the value in a tooltip;
    - last played, as a relative date such as "12 d ago".
  - "Show all" expands to the full list.
  - With no champions, it shows "No games in this window".

  **Loading and errors:** Mantine `Skeleton`s while loading. An `ApiError` shows a Mantine `Alert` with its `hint`.

- [ ] **Step 1: Write the failing tests** in `ScoutView.test.tsx`. They mock `client.ts` with two invented teams, "Team Alpha" and "Team Bravo", and invented champions.
  - `test_defaults_to_cloud9_kia_when_present`: a team list that contains "Cloud9 Kia" selects it.
  - `test_role_tables_show_comfort_ordered_champions`.
  - `test_role_without_games_shows_empty_state`.
  - `test_bans_against_list_shows_top_eight`.
  - `test_changing_league_refetches_with_filter`: after choosing "LEC", `getPool` is called with `leagues: ["LEC"]`.
  - `test_api_error_renders_hint`.
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement the components and put `<ScoutView />` in the "Scout" tab.
- [ ] **Step 4:** Run `npm run typecheck`, `npm run test` and `npm run build`. Expected: PASS.
- [ ] **Step 5: Check it manually against the real database.**
  - Run `uv run planner serve`, then `npm run dev`, and open `http://localhost:5173`.
  - With Cloud9 Kia against any LCS opponent, answer "what does their mid play and what do teams ban against them" and time it. The target is under 10 s (F-3 done-criterion).
  - Record the time and one screenshot in the PR description. The screenshot shows only a few rows.
- [ ] **Step 6:** Commit as `feat(web): add the scout view with role pools and bans against`, with a CHANGELOG bullet.

### Task 5: Method page and single-process serving

**Files:**
- Create: `frontend/src/method/MethodView.tsx`, `method/MethodView.test.tsx`
- Modify: `frontend/src/App.tsx`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Produces: `<MethodView />`, which has two parts:
  - **Explanation:** short paragraphs on how comfort is scored (recency and patch weighting, smoothed win rate) and what the next-action model mixes. The copy reuses the spec's own wording, with no new claims.
  - **Results:** a table of model vs baseline top-1 and top-5 for picks, bans and all; the cutoff; the number of games before and after it; and the skipped count.
  - **No evaluation:** it says "No evaluation yet. Run `uv run planner evaluate` in backend/."

- [ ] **Step 1: Write the failing tests:**
  - `test_method_shows_model_and_baseline`, with a mocked `EvaluationOut`. It expects "44.9%"-style formatting with one decimal place.
  - `test_method_without_evaluation_shows_command`.
- [ ] **Step 2:** Run `npm run test`. Expected: FAIL.
- [ ] **Step 3:** Implement and wire the "Method" tab.
- [ ] **Step 4:** Run `npm run build`, then `uv run planner serve` alone, and open `http://127.0.0.1:8000`. Check that both tabs work from the single process.
- [ ] **Step 5:** Update the README "Run it" section:

  ```bash
  cd frontend && npm ci && npm run build
  ```

  Then `cd backend && uv run planner serve`, and open http://127.0.0.1:8000.
- [ ] **Step 6:** Commit as `feat(web): show the next-action model metric on a method page`, with a CHANGELOG bullet.

---

## After this plan

- **Series simulator and plan view (F-6, F-7).** The plan view becomes a third tab and reuses `TeamColumn`'s role blocks to show the projected pool drain per game.
- **Series board and replay (F-8).**
- **Submission.** Decide whether judges get a prebuilt `frontend/dist` (for example as a release asset built by CI) so they do not need Node. Until then, the README asks them to build it once.
