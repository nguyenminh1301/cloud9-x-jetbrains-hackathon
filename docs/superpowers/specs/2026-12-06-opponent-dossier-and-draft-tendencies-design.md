# Opponent Dossier and Draft Tendencies — Design

| Field | Value |
|---|---|
| Status | Approved (2026-12-06) |
| Date | 2026-12-06 |
| Owner | Project owner (solo entrant) |
| Related | Main spec `2026-12-03-fearless-series-planner-design.md` (§1 intent, F-3, F-7, F-9, F-10, F-12); onboarding spec `2026-12-05-onboarding-and-languages-design.md` |

## 1. Intent

The hackathon brief for League of Legends asks for a tool that helps "coaching staff spend less time organizing information and more time using it". The app already scouts pools, plans a Fearless series and records it live. Two things are missing:

- **Something to take into the room.** Coaches still copy numbers into a document before a match. A one-click, printable opponent dossier removes that step.
- **How the opponent drafts.** Pools say *what* a team plays. They do not say *how* it drafts: which champions it takes with its first pick, which ones it keeps for last, and which ones it plays in more than one role. Flex picks matter most under Fearless, because they hide intent while the pool drains.

The owner chose these two features, together with the submission material, on 2026-12-06. Early-game map analysis and a scrim import come later.

## 2. Goals and non-goals

### Goals
- **F-16 Draft tendencies.** For a team, over the same window and filters as the pool, show:
  - **First picks:** the champions it took with its first pick, split by whether it drafted first or second.
  - **Last picks:** the champions it took with its last pick, which is where counter-picks usually go.
  - **Flex picks:** the champions it played in two or more roles, with the games played in each role.
  - **Pocket picks:** the champions a player played in at most 3 games but won every time, with at least 2 wins. These are surprise picks to watch.

  Each item shows its games ("k of n"), so the numbers stay honest.
- **F-17 Opponent dossier.** A print-ready page for the chosen matchup. It contains:
  - the header: both teams, format, rule preset and data window;
  - the opponent's players with their top 3 champions;
  - the champions banned against them;
  - their draft tendencies;
  - their map tempo;
  - the series plan's recommendations;
  - the prep brief when one has been written.

  It opens from Scout and Plan. The browser's own print dialog prints it or saves it as a PDF. It follows the chosen interface language.
- **Submission material.** `AI_SHOWCASE.md` and a three-minute demo script, built around the advice judges give: lead with the problem and show one flow working within about 90 seconds.

### Non-goals
- Server-side PDF generation. The browser's print dialog is enough and works on every platform.
- A new statistical model. Tendencies are plain counts, like map tempo.
- Our own team's dossier. The page is about the opponent. Our side appears only in the plan.

## 3. Approaches

| Approach | Outcome |
|---|---|
| Print-styled page in the app, printed with the browser dialog | **Chosen**: no new dependency, uses the existing components and translations |
| Server-side PDF (WeasyPrint or headless Chrome) | Rejected: heavy dependencies that judges would have to install on Windows and Linux |
| Export as Markdown or CSV | Rejected: not something a coach hands to players |

## 4. What gets built

- **Backend.** `planner.tendencies`, backed by a SQL file in `planner/sql/`, reads `draft_actions`, `roster` and `games` with the same `ProfileQuery` filters as the pool. It is served at `GET /api/teams/{id}/tendencies`.
  - A team's first pick is its first `pick` action in the game.
  - A team's last pick is its final `pick` action in the game.
  - "Drafted first" means `games.first_team_id` is the team.
  - Each list holds the 5 most frequent champions. Ties are broken by champion name.
- **Scout.** A "Draft tendencies" box per team, under Map tempo.
- **Dossier.** A route `#/dossier` with print CSS. The print layout drops the sidebar and the controls, fits A4 and Letter portrait, avoids page breaks inside sections, and shows the Riot notice in the footer. The page has a "Print or save as PDF" button that calls `window.print()`. Without both teams it shows the existing empty state.
- **Copy.** The new strings are written in English and added to all six catalogues, following the glossary.

## 5. Constraints

- The GRID data boundary is unchanged. Tests use hand-written fixtures. No dossier is ever generated into the repository.
- Numbers are never written inside catalogue strings.
- The visual style follows the existing console style. On paper it uses a white background with dark text.
  - *Builder's call:* this feature has no separate design-canvas step, because it reuses existing boxes. The owner has to reach the submission quickly.

## 6. Done criteria

- `GET /api/teams/{id}/tendencies` answers in under 0.5 s per team on the real database.
- Scout shows the tendencies box for both teams.
- The dossier for Cloud9 Kia vs Team Liquid Alienware prints to two pages or fewer, in English and in Vietnamese, with no clipped content.
- `AI_SHOWCASE.md` and `docs/submission/demo-script.md` exist.
- All checks pass.
