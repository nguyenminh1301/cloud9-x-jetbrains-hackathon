# Opponent Dossier and Draft Tendencies Implementation Plan

| Field | Value |
|---|---|
| Status | Approved (2026-12-06) |
| Date | 2026-12-06 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-06-opponent-dossier-and-draft-tendencies-design.md` (F-16, F-17) |

**Goal:** show how each team drafts (first, last, flex and pocket picks), and give coaches a printable opponent dossier. Also write the submission's AI showcase and demo script.

**Architecture:**
- **Backend:** one SQL file and a thin Python module, `planner.tendencies`, served by a FastAPI route. It is built the same way as `planner.macro`.
- **Frontend:** a Scout box and a `#/dossier` route with print CSS. Both reuse the existing hooks and components.
- **Submission:** the material is Markdown.

## Global Constraints

- Filters: the same `ProfileQuery` as the pool (`as_of`, `since`, leagues, patches). Counts are plain, not decayed, and only valid games before `as_of` count.
- Each list is capped at 5 entries, sorted by games (descending) and then by champion name.
- Pocket picks: a player played the champion in at most 3 games and won every time, with at least 2 wins.
- Flex picks: the team played the champion in at least 2 different roles.
- Catalogue strings never contain digits. Numbers are always interpolated, and every new key goes into all six locales.
- Tests use hand-written fixtures only. Never read `.cache/` or GRID data in tests.
- Commits are one line each, with a CHANGELOG bullet per logical change and no AI attribution outside `docs/ai-workflow/`, `AI_SHOWCASE.md` and the README tools section.

## Review Focus

1. **A team with no games in the window.** The route returns empty lists, not an error. *(Task 1)*
2. **First and last pick in Fearless games.** The pick is taken per game, even when the team drafts second. *(Task 1: `test_first_pick_when_drafting_second`)*
3. **A role that changes during the window.** A champion counts as flex only when it was really played in two roles. *(Task 1)*
4. **The dossier without a brief or without a plan.** The page still prints: the missing sections are left out and the page does not hang. *(Task 3)*
5. **The print layout.** No sidebar and no buttons appear on paper, and boxes do not split across pages. *(Task 3: the print class is tested; the layout is checked in a browser)*

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/engine/profile-draft-tendencies` | 1, 2, plus the spec and this plan |
| 2 | `feat/web/print-an-opponent-dossier` | 3 |
| 3 | `chore/common/write-the-ai-showcase-and-demo-script` | 4 |

### Task 1: Draft tendencies profile and route (backend)

**Files:**
- Create: `backend/src/planner/tendencies.py`, `backend/src/planner/sql/team_draft_tendencies.sql`, `backend/tests/test_tendencies.py`.
- Modify: `backend/src/planner/api/app.py`, `backend/src/planner/api/models.py`, `backend/tests/test_api.py`, `CHANGELOG.md`.

**Interfaces:**
- `team_tendencies(con, team_id: str, q: ProfileQuery) -> TeamTendencies | None` returns `None` for an unknown team.
- `GET /api/teams/{team_id}/tendencies?as_of=&since=&league=&patch=` returns `TeamTendenciesOut`. It answers 404 for an unknown team and 503 without a database:

```
TeamTendenciesOut: team_id, games: int,
  first_picks_drafting_first: list[PickCountOut], first_picks_drafting_second: list[PickCountOut],
  last_picks: list[PickCountOut],
  flex_picks: list[FlexPickOut], pocket_picks: list[PocketPickOut]
PickCountOut: champion_id, champion_name, games: int, of: int        # of = games in that situation
FlexPickOut: champion_id, champion_name, roles: list[RoleCountOut]    # RoleCountOut(role, games)
PocketPickOut: player_id, player_name, role, champion_id, champion_name, games: int, wins: int
```

- [ ] Write failing tests on `tiny_db` with hand-written `draft_actions` and `roster` rows, covering:
  - first pick when drafting first;
  - first pick when drafting second;
  - last pick;
  - a flex champion and a non-flex one;
  - a pocket pick, and a champion that fails the pocket rule (4 games, or 1 loss);
  - the as-of cut;
  - an empty window;
  - the route's 404 and 503.
- [ ] `uv run pytest tests/test_tendencies.py tests/test_api.py -v`: FAIL.
- [ ] Implement.
- [ ] `uv run pytest -v`: PASS.
- [ ] Time the route on the real database and record the time in the report.
- [ ] Commit: `feat(engine): profile how each team drafts its first, last and flex picks`.

### Task 2: Draft tendencies in Scout (frontend)

**Files:**
- Create: `frontend/src/scout/DraftTendencies.tsx` and its test.
- Modify: `frontend/src/scout/TeamColumn.tsx`, `frontend/src/api/{types,client,hooks}.ts`, all six locale files, `CHANGELOG.md`.

- A "Draft tendencies" box per team, under Map tempo, styled like the Map tempo box. It has four small lists:
  - "First pick (drafting first)" and "First pick (drafting second)";
  - "Last pick";
  - "Flex picks", one line per champion, with its roles as "Top {{n}} · Mid {{n}}";
  - "Pocket picks", in the form "player · champion · {{wins}} of {{games}} won".
- Champion icons and localized names go through `ChampionIcon` and `useChampionName()`. Each count is "{{k}} of {{n}}".
- Empty lists show "–". Loading shows a skeleton. Errors use `ErrorHint`.
- [ ] Tests: the four lists render, "–" shows for empty lists, the request uses the Scout filters, and the strings are translated (stub `vi` catalogue).
- [ ] Run `npm run typecheck`, `npm run test` and `npm run build`.
- [ ] Commit: `feat(web): show each team's draft tendencies in scout`.

### Task 3: Opponent dossier page (frontend)

**Files:**
- Create: `frontend/src/dossier/DossierView.tsx`, `frontend/src/dossier/dossier.css`, and the test.
- Modify:
  - `frontend/src/shell/router.ts`: add the `dossier` page. It is not shown in the navigation.
  - `App.tsx`.
  - `ScoutView.tsx` and `PlanView.tsx`: a "Opponent dossier" button that is enabled when both teams are chosen.
  - All six locale files and `CHANGELOG.md`.

**Content, in this order:**
1. A header: "Opponent dossier · {{opponent}}", with "vs {{ours}}", the format, the rule preset, the data window (`as_of` date, leagues, patches) and the date it was generated.
2. Their players, one row per role: the player and the top 3 champions, each with games, win rate and comfort.
3. The champions banned against them, top 5.
4. Draft tendencies, reusing the Task 2 component in compact mode.
5. Map tempo, reusing `MapTempo` in compact mode.
6. The series plan's recommendations for the next game, with their reasons.
7. The prep brief, only if one was written in this session.

**Behaviour:**
- The page uses the same filters and series setup as Scout and Plan.
- A "Print or save as PDF" button calls `window.print()`.
- `@media print`:
  - hide the sidebar, the banner and every button;
  - use a white background and black text;
  - set `break-inside: avoid` on each section;
  - use `@page { margin: 12mm }`.
- Without both teams, the page shows `EmptyTeams`.
- [ ] Tests:
  - the sections render in order;
  - a missing brief and a failed plan are left out without errors;
  - the print button calls `window.print`;
  - the route opens from both buttons;
  - the empty state shows without teams.
- [ ] Run the frontend checks.
- [ ] Check in the browser:
  - print preview of Cloud9 Kia vs Team Liquid Alienware fits on two pages or fewer, in English and in Vietnamese;
  - nothing is clipped.
- [ ] Commit: `feat(web): print an opponent dossier for the coming series`.

### Task 4: AI showcase and demo script (docs)

**Files:**
- Create: `AI_SHOWCASE.md` and `docs/submission/demo-script.md`.
- Modify: `README.md` (link both from the tools section) and `CHANGELOG.md`.

**`AI_SHOWCASE.md`** is the "Best AI-Powered Workflow Story" entry. It draws on `docs/ai-workflow/*.md`:
- how the work was split between Claude Code, Junie CLI, Kiro CLI, JetBrains IDEs and Air;
- how context was given: specs, plans, briefs and rules files;
- how agents reviewed each other across model families, with the concrete defects they caught;
- what did not work;
- what was learned.

It must contain no GRID data and no invented numbers. Every number in it comes from the logs.

**`docs/submission/demo-script.md`** is a script for a video of at most 3 minutes, with times on each line:
- 0:00–0:20: the problem. Fearless prep happens in spreadsheets.
- By 1:30 at the latest, one complete flow: Start → Scout → Plan → dossier → live board.
- Then a replay of a real series, which shows the model's prediction against the real pick.
- Then the method and the hold-out metric.
- Then the JetBrains tools.
- Then a closing line.

Each line says what is on screen and what is said, in plain English.

- [ ] `python3 scripts/check_repository.py`.
- [ ] Commit: `docs(common): write the ai showcase and the demo video script`.
