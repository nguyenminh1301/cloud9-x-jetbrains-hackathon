# Fearless Series Planner

A local web app that helps professional League of Legends coaching staff plan a whole **Fearless Draft series**, not just one game.
Before a Bo3 or Bo5 it shows both teams' real champion pools from GRID match data, simulates how Fearless rules drain those pools game by game, and recommends which champions to ban, take early or save, each with the numbers behind it.
During the series it tracks every pick and updates the plan.

Built for the Cloud9 x JetBrains "Sky's The Limit 2026" hackathon, Category 2 (League of Legends: Macro Scouting & Draft Management).

## Status

The app runs end to end on the GRID data. A Start page asks whether you play or coach. Scout shows both teams' champion pools by role, what is banned against them and their map tempo. Plan simulates the rest of the series and ranks which champions to ban, take now or save, with the numbers behind each. The series board records a live series draft step by step, or replays a historical one against the planner's predictions. The Method page shows the next-action model's hold-out result. An optional prep brief needs an `ANTHROPIC_API_KEY`. The interface is available in six languages.
The design is in [docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md](docs/superpowers/specs/2026-12-03-fearless-series-planner-design.md).

## Data

The app reads the official hackathon GRID data from your own clone of the data repository, set with `STL_DATA_DIR` (see [.env.example](.env.example)).
The data is licensed for the hackathon only, so it is never bundled with or committed to this repository.

## Run it

Requirements: [uv](https://docs.astral.sh/uv/) (it installs Python 3.13 when needed) and a clone of the hackathon data repository.

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
cd frontend && npm ci && npm run build && cd ..
cd backend
uv run planner setup
uv run planner serve
```

Then open http://127.0.0.1:8000. Building the web UI needs Node 24 or newer, once.

Languages: the interface is available in English, Korean, Simplified Chinese, Vietnamese, Brazilian Portuguese and Spanish; choose one from the sidebar or the Start page.

`planner setup` reads the data from `--data <path>`, from `STL_DATA_DIR`, or from `../stl-hackathon-2026-grid-starter` next to this repository.
It builds `.cache/planner.duckdb` (ignored by Git) and prints a short report; on a laptop it takes between one and three minutes.
Player roles are not in the data, so they are inferred during the build; see [docs/decisions/0001-infer-player-roles.md](docs/decisions/0001-infer-player-roles.md).

`planner setup` ends by measuring the next-action model on games after 2026-04-01, which it never trains on, against a popularity baseline; run `uv run planner evaluate` to repeat that measurement.

Explore the API: run `uv run planner serve` in `backend/` and open http://127.0.0.1:8000/docs, or request `/api/teams`, `/api/teams/{team_id}/pool` and `/api/teams/{team_id}/bans`.

The API also serves the draft rule presets (`GET /api/rules/presets`), the next pick or ban probabilities for a draft in progress (`POST /api/draft/next`) and the stored hold-out evaluation (`GET /api/model/evaluation`). `POST /api/plan` plans the rest of a series and returns each remaining game's chance of being played, both teams' comfort per role and ranked ban, take-now and save recommendations with reasons. `GET /api/champions` lists every champion sorted by name, `GET /api/series` lists replayable historical series newest first (with optional `team` and `limit` filters), and `GET /api/series/{series_id}` returns a series' ordered drafts, game winners and pre-series `as_of` timestamp.

`GET /api/teams/{team_id}/macro` returns a team's early-map tempo (first grubs, first drake, Rift Herald and first tower rates as "k of n games", first tower and first drake times, blue and red side records and per-champion first-objective rates) with the same `as_of`, `since`, `league` and `patch` filters as the pool.

### Optional prep brief

Set `ANTHROPIC_API_KEY` before `uv run planner serve` to enable a one-click prep brief (`POST /api/brief`, and `brief: true` in `GET /api/health`).
The brief is written by Claude (`claude-opus-5-5` by default; set `PLANNER_BRIEF_MODEL` to change it) from numbers the planner already computed: the two teams' top comfort picks, the champions banned against them, their map tempo and the series plan.
It never receives the match data files, and the request always goes to `https://api.anthropic.com` (an inherited `ANTHROPIC_BASE_URL` is ignored).
Every number in the text, with its sign and unit, must appear among those computed numbers, and spelled-out numbers above five are refused; otherwise the brief is not shown.
The check confirms that each number was computed, not which claim it supports, so read the brief next to the plan.
Without the key the feature is hidden and the rest of the app works the same.

`GET /api/meta` lists the leagues and patches that can be used as filters, with the first and last game dates. When `frontend/dist/index.html` exists, `planner serve` also serves the built web UI at `/`; without a build, `/` shows a short page that explains how to build it (`npm ci` and `npm run build` in `frontend/`).

## Develop the web UI

The frontend lives in `frontend/` (Vite, React, TypeScript; Node 24 LTS, see `frontend/.nvmrc`). Use two terminals:

```bash
cd backend && uv run planner serve
```

```bash
cd frontend && npm ci && npm run dev
```

Open http://localhost:5173; Vite forwards `/api` to the backend on port 8000.
Checks: `npm run typecheck`, `npm run test` and `npm run build` in `frontend/`.
The shared IDE run configurations "frontend dev" and "frontend test" run the same scripts.

## Built with JetBrains tools and coding agents

The backend was built in PyCharm, using its test run configurations, inspections, profiler and database tools. The shared run configurations are in `.idea/runConfigurations/`.
Every agent session ran in JetBrains Air inside PyCharm, which runs coding agents side by side in the IDE and shows their progress. The owner followed, reviewed and steered each session there and reviewed the diffs with the IDE's diff view and tests.
Claude Code planned the work and wrote parts such as the series simulator. Junie in Air and Kiro in Air took delegated tasks, and agents from different model families reviewed each other's changes.
The agents read the project rules in `AGENTS.md` and `.junie/guidelines.md`.

- [AI_SHOWCASE.md](AI_SHOWCASE.md) tells the story: how the work was split, how context was given, which defects the reviews caught, what did not work and what was learned. It is built from the dated log in [docs/ai-workflow/](docs/ai-workflow/).
- [docs/submission/demo-script.md](docs/submission/demo-script.md) is the script for the demo video of at most three minutes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Source code is released under the [MIT License](LICENSE). The GRID match data keeps its own licence.

Fearless Series Planner was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. It is not endorsed by Cloud9, GRID or JetBrains either.
