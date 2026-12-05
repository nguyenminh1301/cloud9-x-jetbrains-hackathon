# Onboarding by Role and Six Interface Languages — Design

| Field | Value |
|---|---|
| Status | Approved (2026-12-05) |
| Date | 2026-12-05 |
| Owner | Project owner (solo entrant) |
| Related | Main spec `docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md` (§2 audience, §3 goals G-5, §7.1 product flow, F-3, F-7, F-8, F-10); UI design canvas "Fearless Series Planner — UI design" |

## 1. Intent

The app works, but a first-time visitor lands on Scout with Cloud9 Kia already selected and no hint of
where to start. Scout, Plan and the series board are meant to be used in that order, but nothing on
screen says so. Replay, the clearest proof of what the planner does, sits inside the last page.

Two kinds of people open the app for the first time (main spec §2):

- **Players and other non-professionals** (judges among them) have a few minutes. They need to see
  the planner work on a real series, then see why its numbers can be trusted. The interface never
  names judges: a path labelled for them would read as staged, so it is offered to anyone who plays
  or follows League but does not coach (owner's decision, 2026-12-05).
- **Coaches and analysts** use it repeatedly. They need the working order (Scout → Plan → board) made
  visible once, then the app should get out of their way.

The LoL esports audience is spread across languages, so the interface is offered in six languages,
with English as the default.

## 2. Goals, non-goals, anti-goals

### Goals

- **F-13 Start page and role choice.** The first visit opens a Start page that asks who the visitor
  is and which language they want, then sends each role down its own guided path.
- **F-14 Guided paths.** A player reaches a running replay of a real series in one click, with
  a short tour on that page. A coach gets a self-paced checklist of the working order and a "next
  step" action at the end of each page.
- **F-15 Six interface languages.** English (default), Korean, Simplified Chinese, Vietnamese,
  Brazilian Portuguese and Spanish. Every interface string, including the tour and checklist, is
  translated; champion names use Riot's official localized names.

### Non-goals

- Accounts or server-side storage of preferences. Choices are kept in the browser.
- Translating the prep brief (F-10). Its number check is written for English text, so the brief
  stays English and says so in the other languages.
- Translating the Method page's long explanation beyond its headings and short labels in the first
  version *(builder's call: it is long technical prose that nobody can review in four of the six
  languages)*.
- A mobile layout (main spec §3 non-goal). Narrow screens get a short notice instead.

### Anti-goals

- A tour that blocks the app or cannot be skipped at every step.
- A guide that shows up again after it was finished or dismissed.
- Onboarding that only works for Cloud9 Kia or for one specific series.
- A translation that changes a number, a unit or a sign.
- Machine-translated esports terms that a native speaker would not use, left in without a glossary.

## 3. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| A. A spotlight tour across all four pages | Looks polished in a video, but breaks when layouts change, needs every step translated six times, and annoys repeat users. | Rejected. |
| **B. A Start page with role choice; a short tour only on the replay for players; a checklist and "next step" actions for coaches** | One more page to build, but robust, fewer strings to translate, and it serves both audiences. | **Chosen by the owner (2026-12-05).** |
| C. A mandatory step-by-step setup wizard | Blocks exploration and suits a one-time setup, not a daily tool. | Rejected. |

## 4. What gets built

### 4.1 Flow map

```
first visit ─► [Start]  who are you? (Player · Coach/analyst) + language
                 │
                 ├─ Player ──────► [Series board · Replay] featured real series loaded
                 │                     tour, 4 steps: draft so far → likely next →
                 │                     Fearless locks → plan at this moment
                 │                     └─► end card: "How the numbers are made" ─► [Method]
                 │
                 └─ Coach/analyst ─► [Scout] with the checklist in the sidebar
                                       1 choose our team      (done when chosen)
                                       2 choose the opponent  (done when chosen)
                                       3 read the series plan (done when Plan is opened with both teams)
                                       4 record a game        (done when a game result is recorded)
                                       Scout ─"Plan this series"─► Plan ─"Open series board"─► Board

return visit ─► the page last open, with the live series setup restored (§5);
                 the Start page stays in the navigation
```

- The Start page is also reachable from the navigation at any time. It shows the role choice, the
  language choice, and a "Recent series" list (both teams, league, date, score) that opens any of
  them in replay, in the spirit of the recent-games list on gol.gg.
- The role can be changed and the guide restarted from the Start page.
- A page that needs both teams (Plan, series board) and has none shows an empty state with a
  "Choose the teams in Scout" action instead of a blank page.
- Pages get URLs (`#/start`, `#/scout`, `#/plan`, `#/board`, `#/method`) so the browser's back
  button and shared links work *(builder's call: hash routing needs no server change)*.

### 4.2 Featured series for players

The featured replay is the most recent series of the default team (Cloud9 Kia, as in Scout today)
played as a best-of-five (`best_of = 5`) that went to four or five games (`wins_a + wins_b >= 4`).
If there is none, it falls back to the most recent series of the default team, and then to the most
recent series in the data. It is chosen from `GET /api/series`, which already returns league, start
time, best-of, both teams and both scores, so no backend change is needed. It follows whatever data
clone the app was built from *(builder's call)*.

### 4.3 Tour (player path)

- Four steps on the series board in replay, each pointing at one area and saying what it shows in one
  or two sentences. The last step offers the Method page.
- Every step has "Next", "Back" and "Skip". `Esc` skips. Focus moves into the step and returns to
  the page afterwards.
- It starts only from the Start page (the player choice or "Restart the guide"), never from a shared
  `#/board` link. It runs once.
- If the featured series cannot be loaded, the Start page shows the error and the "Recent series"
  list stays usable; the tour does not start.
- Library: React Joyride *(builder's call: its documentation lists keyboard navigation, focus
  handling and ARIA support)*.

### 4.4 Checklist (coach path)

- Shown at the top of the sidebar while incomplete, with progress ("2 of 4").
- Steps tick themselves from the app's state; none of them asks the user to click "done".
- A step stays ticked once earned (stored in the browser), even if the teams change or the board is
  restarted later. Games stepped through in a replay do not count for step 4.
- It can be dismissed. Once all four steps are done it collapses into a single "Guide complete" line
  that can be hidden.
- Scout ends with a "Plan this series" button and Plan ends with an "Open series board" button,
  enabled once both teams are chosen. The teams chosen on one page are already the shared series
  setup, so nothing is chosen twice.

### 4.5 Languages

- Locales: `en` (default), `ko`, `zh-CN`, `vi`, `pt-BR`, `es`.
- First visit: the browser's language if it is one of the six, otherwise English. The choice is
  kept in the browser and can be changed from the Start page and the sidebar footer.
- Library: `react-i18next` with one JSON catalogue per locale *(builder's call: the most widely
  used React option, with plural support and lazy loading)*. A unit test fails if any locale is
  missing a key that English has.
- **Champion names** come from Data Dragon's localized `champion.json` for the chosen locale
  (`ko_KR`, `zh_CN`, `vi_VN`, `pt_BR`, `es_MX`), using the same Data Dragon version as the icons and
  matched by the English name the API returns, with the same name normalisation the icons already
  use. A champion that cannot be matched, or a failed locale fetch, falls back to the English name.
  Champion search accepts both the English and the localized name. Spanish uses `es_MX`, the
  Latin American locale, because most Spanish-language LoL esports viewers are in Latin America
  *(builder's call)*.
- **Numbers and dates** use `Intl` for the chosen locale. Percentages keep the same value and sign;
  only separators change.
- **Glossary.** Each locale has a fixed glossary for the esports terms the app uses (Fearless, ban,
  pick, comfort pick, side, blue/red side, first pick, series, best-of). Translations use the term
  the local community uses, and the glossary is listed in the docs so a native speaker can review it.
  English and Vietnamese are reviewed by the owner; the other four are marked as unreviewed in the
  docs until someone reviews them.
- **Interface copy** is written in English first, edited for natural wording, then translated by the
  builder using the glossary. Brand names and champion names may stay identical to English.
- The catalogue test checks that every locale has every English key and the same interpolation
  placeholders (so no translation can drop or change a number).

### 4.6 Recommendation reasons become structured (backend change)

The planner's reasons are built as English sentences in `planner/simulator.py`
(for example "Their mid comfort in game 2: +0.038"). To translate them, `POST /api/plan` also returns
a parallel list `reason_items`, one item per entry of `reasons` and in the same order, for example
`{"kind": "comfort", "side": "them", "role": "mid", "game": 2, "change": 0.038}` and
`{"kind": "exhausted", "role": "mid", "used": 3, "of": 4}`. These two kinds are the only reasons the simulator
builds today; a new kind added later must get a catalogue entry, and the frontend falls back to the
English string for a kind it does not know. The frontend renders the items through the catalogue.
The English `reasons` strings stay for the prep brief and for API users, so nothing that
reads them breaks.

### 4.7 Narrow screens

Below 900 px wide the app shows a dismissible banner, above every page including Start, saying it is
built for a desktop browser. It does not block the app *(builder's call; the main spec rules out a mobile layout)*.

## 5. Constraints

- The GRID data boundary (main spec C-2, `.claude/rules/base.md` §3) is unchanged. The onboarding uses
  only the app's own API; no data goes into translation catalogues, tests or docs beyond a few
  illustrative values.
- Data Dragon locale files are fetched by the browser from Riot's CDN, as icons already are.
- Kept in the browser (`localStorage`): role, language, guide progress, tour seen, last page, and the
  live series setup (both teams, format, rule preset and the games recorded live). A loaded replay
  is not stored, so no historical draft from the data is written to the browser
  *(builder's call)*.
- Keyboard: every new control is reachable and usable from the keyboard; the tour traps focus while
  open and releases it when closed.
- The visual style follows the existing design canvas (dark console shell, grouped navigation).
  The new screens are drawn on the canvas and approved before they are built.

## 6. Order of work

1. Draw the Start page, the checklist, the tour steps, the "next step" actions, the empty states and
   the language switcher on the existing design canvas, and get the owner's approval.
2. Build from the approved canvas.

## 7. Done criteria

- A first visit with an empty browser profile shows the Start page; choosing "Player" opens a
  running replay with the tour in one click.
- Choosing "Coach/analyst" and doing the four steps ticks all four checklist items without any manual
  ticking.
- Reloading keeps the role, language and progress; the guide does not reappear once finished or
  dismissed.
- Switching to each of the five other languages leaves no English interface string on Start, Scout,
  Plan and the series board (the Method body and the prep brief excepted, as stated above), and
  champion names are shown in that language.
- The catalogue test passes: every locale has every English key.
- Frontend and backend checks pass.

## 8. Left to the builder

- Wording of every string, within the tone above.
- Exact tour step targets and their order inside the four topics.
- Visual details, within the approved canvas.
- How the featured series is cached on the client.
