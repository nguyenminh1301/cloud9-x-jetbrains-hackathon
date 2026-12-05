# Onboarding by Role and Six Interface Languages Implementation Plan

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-05 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-05-onboarding-and-languages-design.md` (F-13, F-14, F-15); main spec `2026-12-03-fearless-series-planner-design.md` (§2, F-7, F-8); UI design canvas "Fearless Series Planner — UI design", artboards Start, Visitor: replay with tour, Coach: checklist and next step, Empty state, Start in Vietnamese, Narrow screen banner |

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a first visit opens a Start page that sends a player or other non-professional to a guided replay of a real series and a coach to a self-ticking checklist, and the whole interface is available in English, Korean, Simplified Chinese, Vietnamese, Brazilian Portuguese and Spanish.

**Architecture:**
- Backend: `POST /api/plan` adds `reason_items`, the planner's reasons as data, next to the English `reasons`.
- Frontend:
  - `react-i18next` holds one JSON catalogue per locale, and every string goes through `t()`.
  - A small hash router replaces the page `useState` in `App.tsx`.
  - `src/prefs/` keeps the role, language, guide progress, last page and live series in `localStorage`.
  - A `GuideProvider` owns the checklist and the tour.
  - Champion names are localized from Data Dragon.

**Tech Stack:** existing React 19, Mantine 9, TanStack Query and Vitest. New dependencies: `i18next`, `react-i18next` and `react-joyride` 3.x, whose peer range covers React 19.

**Spec:** `docs/superpowers/specs/2026-12-05-onboarding-and-languages-design.md`

## Global Constraints

- Locales are `en` (default and fallback), `ko`, `zh-CN`, `vi`, `pt-BR` and `es`. Data Dragon locales are `en_US`, `ko_KR`, `zh_CN`, `vi_VN`, `pt_BR` and `es_MX`.
- The interface never names judges; the non-coach role is "player".
- The interface copy comes from the approved canvas and `docs/i18n/glossary.md` (Task 8). The English strings are the source.
- These stay English in every locale: the prep brief text, the Method page body text below its headings, and team names.
- Only these go to `localStorage`, under the prefix `fsp.`:
  - role, language and last page;
  - guide state;
  - the live series setup (both teams, format, rule preset and the games recorded live).
  - A replay is never written.
- The tour starts only from the Start page, never from a URL.
- Narrow screens are below 900 px. There, a dismissible banner sits above every page.
- Keyboard: every new control is reachable by Tab. The tour moves focus into the step and returns it afterwards, and `Esc` skips it.
- GRID data boundary (`.claude/rules/base.md` §3): tests use hand-written fixtures. Catalogues and docs hold no data beyond illustrative values.
- Commits are one line each, with one CHANGELOG bullet per logical change and no AI tool attribution outside `docs/ai-workflow/`.

## Review Focus

1. **Corrupt or outdated storage.** A malformed `fsp.*` value, or storage that throws (private mode), falls back to defaults without an error. *(Task 3: `test_bad_storage_falls_back_to_defaults`.)*
2. **Stored team no longer in the data.** A team id saved from another data clone is dropped, so Scout shows no team and Plan shows the empty state. *(Task 3: `test_unknown_stored_team_is_dropped`.)*
3. **Replay never overwrites the saved live series.** Loading a replay, then reloading, restores the live setup from before the replay. *(Task 3: `test_replay_is_not_persisted`.)*
4. **Missing translation.** A key missing in a locale shows the English text, not the key. *(Task 2: `test_missing_key_falls_back_to_english`.)*
5. **Data Dragon unreachable or a name unmatched.** Champion names fall back to the English names from the API, and search still works in English. *(Task 7: `test_unmatched_or_failed_locale_keeps_english`.)*

---

## File Structure

```
backend/src/planner/simulator.py            + reason items next to reason strings
backend/src/planner/api/models.py, app.py   + ReasonItemOut, RecommendationOut.reason_items
frontend/src/i18n/index.ts                  i18next setup, locale list, detection, storage
frontend/src/i18n/format.ts                 Intl number/percent/date helpers for the active locale
frontend/src/i18n/locales/<locale>.json     one catalogue per locale
frontend/src/i18n/catalogue.test.ts         key and placeholder parity
frontend/src/prefs/storage.ts               safe localStorage read/write
frontend/src/prefs/persistedSeries.ts       live series save/restore
frontend/src/shell/router.ts                hash routes
frontend/src/shell/NarrowBanner.tsx, EmptyTeams.tsx, LanguageMenu.tsx
frontend/src/start/StartView.tsx, featured.ts, RecentSeries.tsx
frontend/src/guide/GuideContext.tsx, Checklist.tsx, NextStep.tsx, ReplayTour.tsx
frontend/src/champions/localNames.ts        Data Dragon localized names
docs/i18n/glossary.md                       esports terms per locale, review status
```

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/engine/explain-recommendations-as-data` | 1, plus the spec and this plan |
| 2 | `feat/web/translate-the-interface` | 2 |
| 3 | `feat/web/guide-new-users-by-role` | 3, 4, 5, 6 |
| 4 | `feat/web/add-five-interface-languages` | 7, 8 |

---

### Task 1: Recommendation reasons as data (backend)

**Files:** Modify `backend/src/planner/simulator.py` (`_reasons`, `Recommendation`), `backend/src/planner/api/models.py`, `backend/src/planner/api/app.py`, `backend/tests/test_simulator.py`, `backend/tests/test_api.py`, `frontend/src/api/types.ts`, `CHANGELOG.md`.

**Interfaces:**
- `Recommendation.reason_items: tuple[dict, ...]` is parallel to `reasons`: same length, same order.
- There are two item shapes:
  - `{"kind": "comfort", "side": "us"|"them", "role": str, "game": int, "change": float}`. `change` is the relative change as a fraction (`-0.38` means −38%), unrounded.
  - `{"kind": "exhausted", "role": str, "used": int, "of": 4}`.
- API model `ReasonItemOut`: `kind: Literal["comfort", "exhausted"]`, with `side`, `role`, `game`, `change`, `used` and `of` all optional. `RecommendationOut.reason_items: list[ReasonItemOut]`.
- Frontend type `ReasonItem` has the same fields. `RecommendationOut.reason_items: ReasonItem[]`.

- [ ] **Step 1: Write failing tests**
  - `test_reason_items_match_reason_strings` checks every recommendation in a fixture plan:
    - `len(r.reason_items) == len(r.reasons)`;
    - for comfort items, the English string equals the one rebuilt from the item.
  - `test_api_plan_returns_reason_items` checks that each `reason_items[i]["kind"]` is in `{"comfort","exhausted"}`.
- [ ] **Step 2:** `uv run pytest tests/test_simulator.py tests/test_api.py -v`. Expected: FAIL.
- [ ] **Step 3: Implement.** Build each item where its string is built today, and build the English string from the item, so the two cannot drift.
- [ ] **Step 4:** `uv run pytest -v`. Expected: PASS. The brief tests stay green because `reasons` is unchanged.
- [ ] **Step 5:** Commit as `feat(engine): return each recommendation reason as structured data`.

### Task 2: Interface strings through a catalogue (English)

**Files:**
- Create: `frontend/src/i18n/index.ts`, `format.ts`, `locales/en.json`, `catalogue.test.ts`, `frontend/src/shell/LanguageMenu.tsx`.
- Modify: every component under `frontend/src/{scout,plan,board,method,shell}` and `App.tsx`, the components' tests, `frontend/src/test/render.tsx`, `frontend/package.json`, `package-lock.json` and `CHANGELOG.md`.

**Interfaces:**
- `LOCALES = ['en','ko','zh-CN','vi','pt-BR','es'] as const` and `type Locale = typeof LOCALES[number]`.
- `LOCALE_NAMES: Record<Locale, string>`, written in each language: English, 한국어, 简体中文, Tiếng Việt, Português (Brasil), Español.
- `initI18n(lng?: Locale): i18n` behaves as follows:
  - `fallbackLng: 'en'`.
  - Detection order: `localStorage` key `fsp.lang`, then `navigator.languages`, mapped to the closest locale (`zh-*` to `zh-CN`, `pt-*` to `pt-BR`, `es-*` to `es`), otherwise `en`.
  - Non-English catalogues are lazy-loaded with dynamic `import()`.
- `setLocale(l: Locale): void` saves the choice to `fsp.lang` and sets `<html lang>`.
- In `format.ts`:
  - `formatPercent(value: number, digits = 0): string` and `formatNumber(value: number): string` use `Intl` for `i18n.language`.
  - `formatDate(iso: string): string` uses the medium date style.
- `reasonText(item: ReasonItem, t: TFunction): string` renders the Task 1 items. It copies the backend's English rounding: `<1%` when the absolute change is under 0.5%.
- Catalogue keys are grouped by page (`nav.*`, `scout.*`, `plan.*`, `board.*`, `method.*`, `common.*`). Numbers are passed as interpolation values, never written inside strings.
- `renderWithProviders` initialises i18n in `en` synchronously.
- In any locale other than English, `PrepBrief` shows the note key `plan.brief.englishOnly`: the brief is written in English, because the number check reads English text.

- [ ] **Step 1: Write failing tests**
  - `catalogue.test.ts`, test `every locale has every English key with the same placeholders`. It loops over the `locales/*.json` files present; only `en` exists for now.
  - `test_missing_key_falls_back_to_english`: with a stub `ko` catalogue missing `nav.scout`, `t('nav.scout')` is `'Scout'`.
  - `reasonText` cases: a comfort item with `change: -0.38` gives "Their mid comfort in game 4: −38%". `change: 0.004` gives "<1%". The exhausted item text matches the backend string.
  - `LanguageMenu` lists six names and calls `setLocale`.
- [ ] **Step 2:** `npm run test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Move every visible string into `en.json`. Component tests keep asserting the same English text.
  - `Recommendations.tsx` renders `reason_items` with `reasonText`, and uses `reasons[i]` for an unknown kind.
  - `LanguageMenu` sits in the sidebar footer, as on the canvas: a globe icon and the current language name.
- [ ] **Step 4:** `npm run typecheck && npm run test && npm run build`. Expected: PASS, and the app looks unchanged in English.
- [ ] **Step 5:** Commit as `feat(web): route every interface string through a translation catalogue`.

### Task 3: Routes, saved preferences and live series, empty state, narrow banner

**Files:**
- Create: `frontend/src/shell/router.ts`, `frontend/src/prefs/storage.ts` and `persistedSeries.ts`, `frontend/src/shell/EmptyTeams.tsx` and `NarrowBanner.tsx`, with tests.
- Modify: `App.tsx`, `SeriesContext.tsx`, `PlanView.tsx`, `SeriesBoardView.tsx`, `en.json` and `CHANGELOG.md`.

**Interfaces:**
- `type Page = 'start'|'scout'|'plan'|'board'|'method'`.
- `useRoute(): [Page, (p: Page) => void]` reads and writes `location.hash` in the form `#/<page>`.
  - An unknown or empty hash maps to the stored `fsp.page`, then to `'start'` when no role is stored, otherwise `'scout'`.
  - Every change is written to `fsp.page`.
- `readJson<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T` and `writeJson(key: string, value: unknown): void`. Both swallow storage errors.
- `SeriesProvider` accepts `initial?: PersistedSeries`, where `PersistedSeries = { ours, opponent, bestOf, preset, games }`.
  - It saves to `fsp.series` whenever `asOf === null`. While a replay is loaded (`asOf !== null`) it does not save.
  - `App` drops a stored team id that is not in `useTeams()`.
- `<EmptyTeams />` follows the canvas "Empty state". It is shown by Plan and the series board in live mode when either team is missing. Its actions are "Go to Scout" (route `scout`) and "Watch a real series instead" (route `start`).
- `<NarrowBanner />` shows when `useMediaQuery('(max-width: 899px)')` is true and the banner has not been dismissed this session (`sessionStorage`).
- The sidebar gains a "Start" item above "Prepare", as on the canvas.

- [ ] **Step 1: Write failing tests**
  - `test_hash_route_round_trip`: setting the route to `plan` gives `#/plan`, and the `hashchange` event updates the page.
  - `test_first_visit_opens_start` and `test_return_visit_opens_last_page`.
  - `test_bad_storage_falls_back_to_defaults`: covers `'{'`, a wrong shape, and a `getItem` that throws.
  - `test_unknown_stored_team_is_dropped`.
  - `test_live_series_survives_reload`: render, choose teams, record one game, unmount, render again, and the board shows game 1 recorded.
  - `test_replay_is_not_persisted`: a live setup, then `loadReplay`, then remount restores the live setup.
  - `test_plan_without_teams_shows_empty_state`.
  - `test_narrow_banner_dismiss`.
- [ ] **Step 2:** `npm run test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Follow the interfaces above. `useMediaQuery` comes from `@mantine/hooks`.
- [ ] **Step 4:** Run the frontend checks. Expected: PASS.
- [ ] **Step 5:** Commit as `feat(web): remember the live series and open pages from the address`.

### Task 4: Start page

**Files:** Create `frontend/src/start/StartView.tsx`, `RecentSeries.tsx`, `featured.ts` and their tests. Modify `App.tsx`, `en.json` and `CHANGELOG.md`.

**Interfaces:**
- `pickFeatured(own: SeriesSummaryOut[], all: SeriesSummaryOut[]): SeriesSummaryOut | null`. Rules, in order:
  1. The newest of `own` with `best_of === 5 && wins_a + wins_b >= 4`.
  2. Otherwise `own[0]`.
  3. Otherwise `all[0]`.
  4. Otherwise `null`.
  - Lists arrive newest first.
- The default team is `'Cloud9 Kia'`. Move `DEFAULT_TEAM` from `ScoutView.tsx` to `frontend/src/start/featured.ts` and import it in both places.
- Role storage: `type Role = 'player'|'coach'` in `fsp.role`.
- `StartView` follows the canvas "Start":
  - two role cards;
  - a language select bound to `setLocale`;
  - "Recent series", the newest 8 from `useSeriesList(null)`, each row with a Replay button;
  - the line "Your choice is remembered…" with "Restart the guide".
- Card actions:
  - Player: saves the role, calls `guide.requestTour(featured.series_id)` (Task 6) and routes to `board`.
  - Coach: saves the role and routes to `scout`.
  - A Recent series "Replay" routes to `board` with that series loaded, without the tour.

- [ ] **Step 1: Write failing tests**
  - `pickFeatured` cases: Bo5 decided 3–1 is chosen over a newer Bo3. The fallbacks to `own[0]` and `all[0]` work, and both empty gives `null`.
  - `StartView`: both cards are rendered. "Start with Scout" stores `coach` and routes to `scout`. The player card is disabled with an error hint when the series list fails.
  - Changing the language select changes the heading after the catalogue loads (use the stub `vi` catalogue from Task 2's test helper).
- [ ] **Step 2–4:** Fail, implement, then pass the frontend checks.
- [ ] **Step 5:** Commit as `feat(web): add a start page that asks whether the visitor plays or coaches`.

### Task 5: Coach checklist and next-step actions

**Files:** Create `frontend/src/guide/GuideContext.tsx`, `Checklist.tsx` and `NextStep.tsx`, with tests. Modify `App.tsx`, `ScoutView.tsx`, `PlanView.tsx`, `SeriesContext.tsx` (a `liveGamesRecorded` count), `en.json` and `CHANGELOG.md`.

**Interfaces:**
- `GuideState = { steps: [boolean, boolean, boolean, boolean]; hidden: boolean; tourSeen: boolean }` is stored in `fsp.guide`.
- `useGuide()` returns:
  - `{ state, hide(), restart(), requestTour(seriesId: string), pendingTour: string | null, finishTour() }`.
  - `restart()` clears the steps, `hidden` and `tourSeen`.
- Steps latch to `true` and never revert:
  1. Our team is chosen.
  2. The opponent is chosen.
  3. The Plan page was rendered with both teams.
  4. A game result was recorded live (`asOf === null`). Replays do not count.
- `<Checklist />` appears at the top of the sidebar when the role is `coach` and `!hidden`. It follows the canvas: "Get set up", "{done} of 4", a progress bar, the items, and "Hide". When all four steps are done it shows "Guide complete" with Hide.
- `<NextStep page="scout"|"plan" />` is the bar at the end of Scout and Plan, using the canvas copy:
  - Scout: "Plan this series", routing to `plan`.
  - Plan: "Open series board", routing to `board`.
  - It is shown when both teams are chosen, for every role.

- [ ] **Step 1: Write failing tests**
  - Choosing both teams ticks steps 1–2. Opening Plan ticks step 3. Recording a live game ticks step 4.
  - Changing teams afterwards keeps all four ticked.
  - A game stepped through in a replay does not tick step 4.
  - The checklist is not shown for `player`.
  - "Hide" persists across a remount.
  - `NextStep` routes to `plan`, then to `board`.
- [ ] **Step 2–4:** Fail, implement, then pass the frontend checks.
- [ ] **Step 5:** Commit as `feat(web): guide coaches through scout, plan and board with a checklist`.

### Task 6: Player tour on the replay

**Files:** Create `frontend/src/guide/ReplayTour.tsx` and its test. Modify `SeriesBoardView.tsx`, `ReplayControls.tsx` (an `initialSeriesId` prop and `data-tour` targets), `DraftColumns.tsx`, `LikelyNext.tsx`, `ChampionSearch.tsx`, `frontend/package.json`, `package-lock.json`, `en.json` and `CHANGELOG.md`.

**Interfaces:**
- Tour targets:
  - `data-tour="draft"` on the two draft columns;
  - `data-tour="likely"` on Most likely next;
  - `data-tour="search"` on the champion search;
  - `data-tour="plan"` on the replay step controls and the open-plan action.
- When the board opens with `guide.pendingTour`, it switches to Replay, passes `initialSeriesId`, and moves to the first step of game 2, or of game 1 when the series has a single game.
- `<ReplayTour run={boolean} onDone={() => void} />` wraps `react-joyride` with:
  - `continuous`, `showSkipButton`, `disableOverlayClose`, `spotlightClicks: false`;
  - styles taken from the theme tokens, so it matches the canvas popover: `#161b22` panel, `#4493f8` border, 8 px radius;
  - the four steps from the canvas copy in the catalogue (`tour.1.title` … `tour.4.body`);
  - a last step whose primary action is "How the numbers are made", routing to `method`.
- `onDone` (finished or skipped) calls `finishTour()`, which sets `tourSeen` and clears `pendingTour`.
- If the series detail fails to load, the tour does not start, and the error shows as it does today.

- [ ] **Step 1: Write failing tests** (mock `react-joyride` in jsdom with a stub that renders the current step's title and Next/Back/Skip buttons)
  - With a pending tour, the board is in Replay with the series loaded, and the first step's title is visible.
  - "Skip" ends the tour and sets `tourSeen`.
  - Opening `#/board` without a pending tour shows no tour.
  - A failed series detail shows the error and no tour.
- [ ] **Step 2–4:** Fail, implement, then pass the frontend checks. Then check by hand in the browser: walk the tour with the keyboard only (Tab, Enter, `Esc`), and confirm that focus returns to the page afterwards.
- [ ] **Step 5:** Commit as `feat(web): walk players through a real series replay with a short tour`.

### Task 7: Localized champion names

**Files:** Create `frontend/src/champions/localNames.ts` and its test. Modify `ddragon.ts` (export the version lookup), `ChampionSearch.tsx`, the components that print champion names, `CHANGELOG.md`.

**Interfaces:**
- `DDRAGON_LOCALE: Record<Locale, string>`, as in the Global Constraints.
- `loadLocalNames(locale: Locale, fetcher?: typeof fetch): Promise<Map<string, string>>` maps `normaliseName(englishName)` to the localized name. It uses the same Data Dragon version as the icons, is cached per locale, and returns an empty map for `en` or on failure.
- `useChampionName(): (englishName: string) => string` returns the localized name, or the English name when unmatched.
- `ChampionSearch` matches the query against both the English and the localized name.

- [ ] **Step 1: Write failing tests**
  - A stub `ko_KR` `champion.json` maps "Kai'Sa" to the localized name.
  - `test_unmatched_or_failed_locale_keeps_english`: a rejected fetch returns `"Kai'Sa"`, and so does a name missing from the file.
  - Search finds a champion by its localized name and by its English name.
- [ ] **Step 2–4:** Fail, implement, then pass the frontend checks.
- [ ] **Step 5:** Commit as `feat(web): show champion names in the chosen language`.

### Task 8: Five translations and the glossary

**Files:** Create `frontend/src/i18n/locales/{ko,zh-CN,vi,pt-BR,es}.json` and `docs/i18n/glossary.md`. Modify `README.md` (a "Languages" line in the run section) and `CHANGELOG.md`.

**Content:**
- `docs/i18n/glossary.md` has one table with a row per term and a column per locale.
  - Terms: Fearless, Hard/Soft Fearless, ban, pick, comfort, comfort pick, side, blue side, red side, first pick, series, best of, game, draft, scout, plan, series board, replay, role names.
  - Under the table, each locale gets a review status line. `en` and `vi` are reviewed by the owner. `ko`, `zh-CN`, `pt-BR` and `es` are not yet reviewed by a native speaker.
- Each catalogue is translated from `en.json` using the glossary.
  - Placeholders and keys stay unchanged.
  - Brand and champion names stay as in English.
  - The Vietnamese Start page copy is the copy approved on the canvas ("Start in Vietnamese").
- Translators and reviewers receive only `en.json` and the glossary, never data.

- [ ] **Step 1:** Add the five catalogues. Expected: the catalogue parity test from Task 2 now runs over six locales.
- [ ] **Step 2:** `npm run test`. Expected: PASS.
- [ ] **Step 3: Check each language by hand in the browser.** Switch to each of the five languages and visit Start, Scout, Plan and the series board.
  - No English interface string may remain, apart from the stated exceptions.
  - Champion names must appear in that language.
  - Layouts must not overflow; check Vietnamese and Portuguese in particular, as they are the longest.
  - Fix any overflow with wrapping, not with shorter translations.
- [ ] **Step 4:** Ask the owner to review the Vietnamese texts, and record the review in the glossary status.
- [ ] **Step 5:** Commit as `feat(web): add korean, chinese, vietnamese, portuguese and spanish interfaces`.
