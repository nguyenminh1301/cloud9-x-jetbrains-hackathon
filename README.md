<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo/fearless-horizontal-dark.svg">
    <img alt="Fearless Series Planner" src="docs/brand/logo/fearless-horizontal-light.svg" width="420">
  </picture>
</p>

<p align="center">
  <b>Plan a whole Fearless Draft series, not just one game.</b><br>
  Real champion pools from GRID match data, a simulation of how Fearless rules drain them game by game,<br>
  and ban, take-now and save calls with the numbers behind each one.
</p>

<p align="center">
  <a href="https://github.com/nguyenminh1301/cloud9-x-jetbrains-hackathon/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/nguyenminh1301/cloud9-x-jetbrains-hackathon/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
  <img alt="Python 3.13" src="https://img.shields.io/badge/python-3.13-3776AB?logo=python&logoColor=white">
  <img alt="React and TypeScript" src="https://img.shields.io/badge/react-TypeScript-61DAFB?logo=react&logoColor=black">
  <img alt="DuckDB" src="https://img.shields.io/badge/DuckDB-local-FFF000?logo=duckdb&logoColor=black">
  <img alt="Six languages" src="https://img.shields.io/badge/languages-6-orange">
</p>

<p align="center">
  <a href="https://cloud9-x-jetbrains-hackathon.vercel.app"><b>🌐 Live demo</b></a> ·
  <a href="https://youtu.be/VsLbGuKVm1I"><b>▶ Demo video (2:44)</b></a> ·
  <a href="#run-it">Run it locally</a> ·
  <a href="AI_SHOWCASE.md">How it was built with AI agents</a> ·
  <a href="#how-it-works">How it works</a>
</p>

<p align="center">
  <img alt="The Plan page: the series box, comfort left per role for every remaining game, and ranked recommendations" src="docs/screenshots/plan.jpg" width="900">
</p>

Built for the Cloud9 x JetBrains **Sky's The Limit 2026** hackathon, Category 2: League of Legends Macro Scouting & Draft Management.

## The problem

Under Fearless Draft rules, a champion played in one game of a series is locked for both teams for the rest of it.
By game four, both teams pick from what is left.
Coaching staff usually track those shrinking pools in a spreadsheet, by hand, one game at a time, and the question they really need answered spans the whole series: *if we take this champion now, what does it cost us in game three?*

Fearless Series Planner answers that question from real professional games.

## What it does

### Scout: both teams' real pools

Pick your team and an opponent. Scout shows each team's champions by role, with games played, win rate, a comfort score and when each champion was last played, filtered by league, patch and date.
Under the pools are each team's map tempo (first grubs, drake, Herald and tower rates and times), its draft tendencies (first picks, last picks, flex and pocket picks) and an early-game fight map.

<img alt="Scout comparing Cloud9 Kia and Dignitas by role" src="docs/screenshots/scout.jpg" width="900">

### Plan: the rest of the series, simulated

Plan plays out the rest of a best-of-one, three or five many times, game by game, while the pools shrink.
It shows how much comfort each role has left in each game and ranks what to **ban**, what to **take now** and what to **save** for later.
Every call comes with its reasons in plain numbers, for example *"their jungle comfort in game 1: −38%"*. Select a game card to highlight that game's column.

<img alt="Plan with game 3 selected and its column highlighted in the comfort table" src="docs/screenshots/plan-select-game.jpg" width="900">

### Series board: live or replayed

During the series, the board records every ban and pick from the keyboard, locks used champions for both teams and updates the plan.
Replay mode steps through a real series from the data, showing the model's five most likely next champions next to what the team really did, using only games played before that series started.

<img alt="Series board replaying a real series step by step" src="docs/screenshots/series-board-replay.gif" width="900">

### And also

| | |
|---|---|
| **Opponent dossier** | A printable two-page brief: the opponent's players and their top champions, bans against them, draft tendencies, map tempo and the plan's recommendations. |
| **Method page** | How comfort, the next-action model and the simulation work, with the model's hold-out result. |
| **Start page and guided replay** | Players and newcomers watch a guided replay of a real Cloud9 Kia series; coaches get a short setup checklist. |
| **Six languages** | English, Korean, Simplified Chinese, Vietnamese, Brazilian Portuguese and Latin American Spanish, using each community's esports terms. |

<table>
  <tr>
    <td><img alt="Start page asking whether you play or coach" src="docs/screenshots/start.jpg"></td>
    <td><img alt="First step of the guided replay tour" src="docs/screenshots/replay-tour.jpg"></td>
  </tr>
  <tr>
    <td align="center">Start page</td>
    <td align="center">Guided replay for newcomers</td>
  </tr>
</table>

## How it meets the Category 2 brief

| The brief asks for | Fearless Series Planner |
|---|---|
| Draft tendency analysis from historical data (champion pools, patches, recent games) | As-of champion pools per team, role and player, weighted by age and patch; bans by and against a team; first, last, flex and pocket picks. |
| Opponent pick and ban patterns | A next-action model gives every legal champion a probability at each draft step; Scout and the dossier summarise the opponent's habits. |
| C9-specific draft recommendations | Plan ranks ban, take-now and save calls for your team over the whole series, each with numeric reasons. |
| A modular draft organizer that tracks pools, picks and bans | The series board records bans and picks per game, for live series and for replays. |
| Fearless Draft restrictions across a series | A rule engine with hard, soft and off Fearless presets and an optional last-game reset; locks carry across games. |
| Macro scouting | Map tempo and early-game fight maps per team. |

## How it works

```mermaid
flowchart LR
    A[GRID LoL feeds<br>and meta CSVs] -->|planner setup<br>streaming ingest| B[(DuckDB<br>.cache/planner.duckdb)]
    B --> C[As-of profiles<br>pools, bans, tempo]
    C --> D[Next-action model<br>pick and ban probabilities]
    D --> E[Monte-Carlo<br>series simulator]
    C --> F[FastAPI]
    D --> F
    E --> F
    F --> G[React web app<br>Scout · Plan · Board · Dossier]
```

1. **Ingest.** `planner setup` streams the GRID feeds into DuckDB in parallel. It keeps only games that were played, records draft order, objectives and kills, and infers each player's role from jungle and lane signals, because roles are not in the data.
2. **Profiles.** Every number is computed *as of* a chosen moment, so a replay or a plan never sees games from its own future.
3. **Next-action model.** For each legal champion it mixes the acting team's comfort in its open roles, its ban habits and league and overall usage.
4. **Simulator.** Plan plays out the remaining games, with our side drafting for comfort and the opponent sampled from the model, and scores each candidate ban, pick or save against the same random draws. A real best-of-five plan takes about one and a half seconds.

**Measured, not claimed.** The model was tuned on games before 1 April 2026 and scored on the 271 games after it, which it never saw.
The real pick or ban was in its top five **45%** of the time, against **33%** for a popularity baseline (top one: 13% against 10%).
`planner setup` repeats this measurement on your machine, and the Method page shows the result.

## Run it

**Try it without installing anything:** the [live demo](https://cloud9-x-jetbrains-hackathon.vercel.app) runs the same app on the hackathon data, no login needed. The first request after a quiet period can take a few seconds while the server starts.

To run it on your own machine:

Requirements: [uv](https://docs.astral.sh/uv/) (it installs Python 3.13 when needed), Node 24 or newer to build the web UI once, and a clone of the hackathon data repository.
CI tests it on Linux and Windows.

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
cd frontend && npm ci && npm run build && cd ..
cd backend
uv run planner setup
uv run planner serve
```

Then open http://127.0.0.1:8000.

- `planner setup` reads the data from `--data <path>`, from `STL_DATA_DIR` (see [.env.example](.env.example)) or from `../stl-hackathon-2026-grid-starter` next to this repository. It builds `.cache/planner.duckdb` (ignored by Git) and prints a short report. It takes about four minutes on a 16-thread laptop and ends with the hold-out measurement; `uv run planner evaluate` repeats it.
- Choose a language from the sidebar or the Start page.
- The API documentation is at http://127.0.0.1:8000/docs while the server runs.

### Develop the web UI

The frontend lives in `frontend/` (Vite, React, TypeScript; Node 24 LTS, see `frontend/.nvmrc`). Run the backend and the Vite dev server in two terminals:

```bash
cd backend && uv run planner serve
```

```bash
cd frontend && npm ci && npm run dev
```

Open http://localhost:5173; Vite forwards `/api` to the backend on port 8000.
Checks: `uv run pytest` in `backend/`, and `npm run typecheck`, `npm run test` and `npm run build` in `frontend/`. CI runs them on Linux and Windows.

<details>
<summary><b>API reference</b></summary>

| Route | Returns |
|---|---|
| `GET /api/teams` | Teams in the data. |
| `GET /api/teams/{team_id}/pool` | Champion pool per role and per player, as of a moment, with `as_of`, `since`, `league` and `patch` filters. |
| `GET /api/teams/{team_id}/bans` | Ban tendencies by and against the team. |
| `GET /api/teams/{team_id}/macro` | Early-map tempo: first grubs, drake, Herald and tower rates as "k of n games", times, side records and per-champion rates. |
| `GET /api/teams/{team_id}/tendencies` | First, last, flex and pocket picks. |
| `GET /api/teams/{team_id}/early-game` | Kills and deaths in the first 15 minutes as map points, first blood and the jungler's first gank. |
| `GET /api/meta` | Leagues, patches and the game date range available as filters. |
| `GET /api/champions` | Every champion, sorted by name. |
| `GET /api/rules/presets` | Fearless rule presets. |
| `POST /api/draft/next` | Next pick or ban probabilities for a draft in progress. |
| `POST /api/plan` | The rest of a series: each game's chance of being played, comfort per role and ranked recommendations with reasons. |
| `GET /api/series`, `GET /api/series/{series_id}` | Replayable historical series and their ordered drafts. |
| `GET /api/model/evaluation` | The stored hold-out evaluation. |

When `frontend/dist/index.html` exists, `planner serve` also serves the web UI at `/`; without a build, `/` explains how to build it.

</details>

## Built with JetBrains tools

| Tool | What it did in this project |
|---|---|
| **PyCharm** | The main IDE. Shared run configurations for the backend tests, `planner setup` and `planner serve` ([.idea/runConfigurations](.idea/runConfigurations)), inspections, the profiler that found a repeated sort in the simulator, and its MCP server, which let the coding agents run the same tests and inspections. |
| **WebStorm** | The React and TypeScript frontend, with the "frontend dev" and "frontend test" run configurations. |
| **DataGrip** | Opening the app's DuckDB file read-only to check the tables the planner reads and the named SQL in `backend/src/planner/sql/`. |
| **Junie** | Implemented tasks such as map tempo and the translation catalogue, and ran second-opinion reviews with a model from a different family. Its guidelines are in [.junie/](.junie/guidelines.md). |
| **JetBrains Air** | In the later part of the build, each task ran as its own Air session inside PyCharm, so the agent's diff could be reviewed next to the code. |

The full story, with the agent team, the brief-to-merge loop and a worked example, is in **[AI_SHOWCASE.md](AI_SHOWCASE.md)**.

<p align="center">
  <img alt="A read-only review session in JetBrains Air inside PyCharm" src="docs/screenshots/air-review.jpg" width="900">
</p>

## Tech stack

| Layer | Technologies |
|---|---|
| Data | GRID LoL event feeds (zstd JSON Lines), DuckDB |
| Backend | Python 3.13, uv, FastAPI, Pydantic, pytest, ruff |
| Frontend | React, TypeScript, Vite, Mantine, TanStack Query, i18next, Vitest, oxlint |
| Quality | GitHub Actions on Linux and Windows, a repository check that blocks GRID data from being committed |

## Data

The app reads the official hackathon GRID data from your own clone of the data repository.
The data is licensed for the hackathon only, so it is never bundled with or committed to this repository; the repository check in CI fails if a data-like file is staged.

## Team logos

The team badges in the web app show the logos in `frontend/public/teams/`, downsized copies of the team logo images published on [Leaguepedia](https://lol.fandom.com). The logos are trademarks of their teams, are used here only to identify teams, and are not covered by this repository's MIT licence. A team without a bundled logo shows a monogram.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## License

Source code is released under the [MIT License](LICENSE). The GRID match data keeps its own licence.

Fearless Series Planner was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. It is not endorsed by Cloud9, GRID or JetBrains either.
