# Fearless Series Planner — Design

| Field | Value |
|---|---|
| Status | Approved (2026-12-03) |
| Date | 2026-12-03 |
| Owner | Project owner (solo entrant) |
| Related | Hackathon overview, official rules and resources at https://cloud9.devpost.com/; GRID data README at `$STL_DATA_DIR/README.md`; decisions `docs/decisions/0001-infer-player-roles.md`, `docs/decisions/0002-draft-priority-separate-from-side.md` |

Working name: **Fearless Series Planner**. Final product name is open (see §11).

---

## 1. Intent

A local web app for professional League of Legends coaching staff that plans **a whole Fearless Draft
series**, not a single game. Before a Bo3/Bo5 it shows both teams' real champion pools from GRID data,
simulates how Fearless rules will drain those pools game by game, and recommends which champions to
ban or take early and which to save. During the series it tracks every pick and updates the plan.

**Why this exists.** Under Fearless rules (a champion picked in any game of a series cannot be picked
again in that series by either team) a coach's prep is a resource-allocation problem across games.
Today staffs solve it in spreadsheets. Almost every pro series in the provided data (LCK, LEC, LTA,
LCS, 2025–2026) is played under Fearless, so the problem is real and current.

**Why this entry should win.** The hackathon (Cloud9 x JetBrains "Sky's The Limit 2026", Category 2,
LoL) judges five equally weighted criteria. The design targets each:

| Criterion | How this design answers it |
|---|---|
| Technological implementation | Real data pipeline, a measured prediction model, a Monte-Carlo series simulator; built visibly with PyCharm, DataGrip, WebStorm, JetBrains Air and Junie. |
| Design | One coherent product flow (scout → plan → play the series), polished UI, not a notebook. |
| Potential impact | Solves a named pain ("spreadsheet chaos" in the category brief) for a named audience (Cloud9 Kia staff). |
| Quality of idea | Series-level "champion budget" planning with simulation; most draft tools stop at one game. |
| Presentation | A replay of a real historical series makes a clear 3-minute end-to-end demo. |

## 2. Audience

- **Primary:** coaching and analyst staff of a pro LoL team. The default "our team" is **Cloud9 Kia**
  (LCS), which has roughly 140 games in the data. Any team in the data can be chosen as "our team".
- **Secondary:** hackathon judges. They watch the video and may run the app locally.
- The project owner is an experienced casual player, not a pro analyst. Therefore every
  recommendation must be justified by numbers from the data, never by hand-written strategy opinions.

## 3. Goals, non-goals, anti-goals

### Goals
- G-1 Replace the Fearless prep spreadsheet: pools, usage, remaining availability, in one place.
- G-2 Recommend series-level ban/pick/save decisions with the numeric reason shown next to each one.
- G-3 Work live during a series with fast manual input of picks and bans.
- G-4 Prove the predictions are meaningful with a held-out evaluation and a visible metric.
- G-5 Submit a complete, judge-runnable entry before the deadline with a strong 3-minute video.

### Non-goals
- Predicting which team wins from the draft (too little data; not credible to coaches).
- Deep macro analysis (vision, rotations, wave states). The data has no ward events and positions
  are only attached to events.
- Live ingestion from the GRID API. Input during a series is manual.
- User accounts, multi-user collaboration, cloud hosting, mobile layout.

### Anti-goals (failure even if it technically works)
- A recommendation without its supporting numbers.
- An LLM output that states a number not computed by the app.
- Any GRID data, or a derived dataset containing it, committed to the repo or hosted publicly.
- A product that only looks right for Cloud9, or that looks like a prototype or notebook.
- Missing the deadline because a stretch feature was started before the core was finished.

## 4. Constraints

- C-1 **Deadline:** 2027-01-12 11:00 PT (2027-01-13 02:00 ICT). Internal target: submit by **2027-01-11**.
- C-2 **Data license** (`$STL_DATA_DIR/LICENSE.md`):
  - Never commit data files, decompressed copies, `meta/` copies, extracts, caches or databases built from the data.
  - Never host data or derived datasets publicly. Showing results to judges is allowed.
  - The app must **load the data from the participant's own clone** of the data repo, not bundle it.
  - Models trained on the data must not be published or used after the hackathon. The app trains
    them locally at setup time. No model files go in the repo.
  - AI tools that receive data must have training/retention opt-out enabled (Claude API, Junie, Air).
- C-3 **Delivery is local.** Because of C-2 there is no public demo site. Judges run the app from the
  repo with one documented command plus a path to their data clone. The video carries the demo.
- C-4 **Submission requirements:**
  - Public repo with an OSI license (MIT, already present) and a README with run instructions.
  - Committed `.idea`, `.junie` and `.air` folders as evidence of tool use.
  - English text description naming each JetBrains tool and what it did.
  - Methodology write-up.
  - Public YouTube video under 3 minutes with no copyrighted music.
- C-5 **Riot / trademarks:**
  - Champion names come from the data.
  - Champion icons may come from Riot's public Data Dragon CDN.
  - Show a "not endorsed by Riot Games" notice.
  - Do not use Cloud9, GRID or JetBrains logos as product branding.
- C-6 **Solo builder** with coding agents; about 5.5 weeks.

## 5. Data facts the design relies on

Verified on the provided data on 2026-12-03:

- 745 LoL series, 1,741 games: LCK, LEC, LTA North/South/Cross, LCS; 2025-01 to 2026-10.
- `meta/` CSVs give teams, players, rosters (player → champion per game), games (side, winner, patch).
- Every pick and ban is an event (`team-picked-character`, `team-banned-character`) in draft order,
  also present as `draftActions` in the series state.
- Champion repeats inside a series are near zero in every league, so the data is Fearless throughout.
  The handful of exceptions must be checked (data glitch or rule variant) during ingest.
- Objective events exist (drakes by type, Void Grubs, Herald, Baron, Atakhan, towers, plates) with
  game clock and positions. These feed the optional macro-lite layer (F-9).
- 18 LoL series are flagged `valid: false`; one file has two feed sessions (`2885343`). Ingest must
  respect the caveats in the data README.

## 6. Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | **Fearless Series Planner** (draft-centric, data-driven, series simulation) | Exact data, no expert knowledge needed, clear demo; draft tools are a crowded space, so differentiation rests on series-level simulation | **Chosen** |
| B | Automated macro scouting report (jungle paths, objective priority, tempo) | Looks "pro", but needs tactical interpretation the owner can't validate; sparse position data; heavier pipeline | Rejected as core; a thin slice survives as F-9 |
| C | Combined "prep room" (A + B) | Most complete-looking, but solo in 5.5 weeks it becomes two shallow halves, which hurts the Design criterion | Rejected |

Owner chose A on 2026-12-03, including the recommendation method in §7.3. LLM features are optional.

## 7. What gets built

### 7.1 Product flow

```
[Setup] pick our team, opponent, format (Bo3/Bo5), rule preset
   │
   ├─► [Scout]  both teams' pools by role/player, recency, comfort, ban targets
   │
   ├─► [Plan]   simulated series: projected pool drain per game, recommended
   │            bans / early takes / saves, each with its numeric reason
   │
   └─► [Series] live board: enter bans/picks per game in draft order; Fearless
                locks apply; recommendations recompute for the next game
                (Replay mode: load a historical series and step through it)
```

### 7.2 Features

Priority: **M** = must ship, **S** = should ship, **X** = stretch, only after all M and S items are done.

| ID | Pri | Feature | Done when |
|---|---|---|---|
| F-1 | M | **Ingest:** stream every LoL `.zst` + `meta/` CSVs into a local DuckDB file. Tables cover series, games, draft actions in order, rosters, objectives. Handles invalid series and multi-session files. | One command builds the DB from `$STL_DATA_DIR` in a few minutes; the DB is git-ignored; counts match the `meta/` tables. |
| F-2 | M | **Pool profiles:** comfort score per (player, champion) and (team, role, champion), computed *as of* a date (§7.3.2). Combines games played, recency/patch decay and a Beta-smoothed win rate. Also team ban tendencies by draft phase and side. | Profiles are available via the API, and unit tests cover the scoring on tiny fixtures. |
| F-3 | M | **Scout view:** for two teams, a pool table per role. Shows comfort, games, win rate, last played, and "most-banned against them". Filters: date range, patch range, league. | A coach can answer "what does their mid play and what do teams ban against them" in under 10 seconds. |
| F-4 | M | **Rule engine (modular):** configurable presets. Standard draft order (6 bans, 6 picks, 4 bans, 4 picks); side and draft priority (who drafts first) per game, chosen independently (decision 0002). Fearless modes: `off`, `soft` (team can't repick its own champions), `hard` (nobody repicks any champion picked earlier). Option `final_game_reset`. Default: `hard`, no reset. | Rules are pure functions with unit tests; the UI disables illegal champions. |
| F-5 | M | **Next-action model:** probability distribution over the opponent's next pick or ban given draft state, side, phase, Fearless-available pool and team tendencies. Frequency model with back-off (team → league → global), optionally re-ranked by a small gradient-boosted or logistic model. | Evaluated on a time-based hold-out (train before a cutoff date, test after). Reports top-1/top-5 accuracy against a "global popularity" baseline. The metric is shown in the app's About/Method page. |
| F-6 | M | **Series simulator:** Monte-Carlo playout of the remaining series. Opponent actions sample from F-5; our actions follow our comfort-greedy policy. Each candidate action (ban X, take Y now, save Z) is scored as the change in expected comfort differential over the remaining games. | Recommendations recompute in under 2 s per draft step on a laptop. Each recommendation carries 1–3 human-readable reasons with numbers. |
| F-7 | M | **Plan view:** per-game projection of both pools (which comfort picks remain) and ranked recommendations with reasons. | Matches the sketch in §7.4. |
| F-8 | M | **Series board (live + replay):** fast champion search and keyboard input of bans/picks in draft order. Shows Fearless locks, game results and side selection. Replay mode loads any historical series from the DB and steps through it, showing what the planner would have recommended at each step. | A full Bo5 can be entered live without the mouse. Replay works for any valid series. |
| F-9 | S | **Macro-lite context:** per team, and per champion within the scout view: first-objective priority (grubs vs first drake vs herald), average first-tower and first-drake time, side win rates. | Shown in the scout view, sourced only from objective events. |
| F-10 | S | **Prep brief (LLM, optional):** one-click written summary of the scout and plan. The LLM receives only computed numbers and must not add new numbers (validated by a check that every number in the output appears in the input). | Works with `ANTHROPIC_API_KEY`; hidden without it. |
| F-11 | X | **Ask the scout (LLM, optional):** natural-language question → constrained read-only SQL on DuckDB → answer citing the query result. | Read-only connection, query allow-list, result shown with the generated SQL. |
| F-12 | X | Export the plan as a PDF or printable page. | One-click export. |

### 7.3 Recommendation method (decided by owner)

- **Statistics, not opinions:** all scores are computed from data (F-2), with small-sample smoothing.
- **Light ML where it can be measured:** only the next-action model (F-5), always reported with its
  hold-out metric and baseline.
- **Simulation is the differentiator:** F-6 turns predictions into series-level decisions.
- **No draft-to-win-probability model** (non-goal).
- **LLM only narrates or translates questions into queries.** It never produces numbers itself.
  The app is fully functional without an API key.
- **No RAG:** the data is structured; direct queries are more accurate than document retrieval.

#### 7.3.1 What the simulator optimises *(builder's call)*

- **Role availability.** For a team T, a role r and a game g, `avail(T, r, g)` is the comfort of the
  best champion T's player in role r can still pick in game g, after:
  - Fearless locks from earlier games;
  - the expected bans in game g.

  Use the mean of the top-2 available champions, so a single remaining pick doesn't look safe.
- **Game value.** `value(g) = Σ_r avail(us, r, g) − Σ_r avail(opp, r, g)`, summed over the five roles.
- **Series objective.** `E[ Σ_{g ≥ next} P(g is played) · value(g) ]`.
  - `P(g is played)` assumes each game is a **50/50 coin flip**. This is a neutral prior, not a
    result prediction, so it stays within the §3 non-goal.
  - Under that prior, Bo5 games 4 and 5 are played with probability 0.75 and 0.375.
  - The rule is shown in the Method page.
- **Our policy in playouts.** Comfort-greedy, *except* for champions in a "reserved" set that are
  skipped until a chosen game.
  - A **"save Z for G≥k"** recommendation is scored by comparing the objective of the greedy policy
    with the policy that reserves Z until game k.
  - A **"ban X" / "take Y now"** recommendation is scored by forcing that action in the current game.
- **Reasons shown to the user.** The two or three terms that move the objective most, e.g.
  "opp mid availability G4: −38%". Each reason is written in plain numbers.

#### 7.3.2 No look-ahead *(builder's call)*

Replay and evaluation must not use information from the future, or the headline demo looks rigged.

- **F-2 profiles are computed "as of" a date.** They are SQL over events strictly before that date,
  parameterised by date, patch and league filters. DuckDB computes them on demand; cache by parameters.
- **F-5 frequency model** reads the as-of profiles, so it is look-ahead-free by construction.
- **The optional F-5 re-ranker** is trained once on series before a fixed cutoff
  (default **2026-04-01**) and evaluated only on series after it.
- **Replay (F-8)** uses as-of profiles at the replayed series' start time. The video demo replays a
  series after the cutoff, so the model has never seen it.

### 7.4 Plan view sketch

```
┌ Cloud9 Kia vs Opponent · Bo5 · Hard Fearless ─────────────── Game 2 of 5 ┐
│ Used so far:  G1  Azir Rumble Vi Kai'Sa Rell | Orianna Ksante ...         │
├────────────────────────────────────────────────────────────────────────────┤
│ Projected comfort left   G2    G3    G4    G5                             │
│ Opp mid                  ███▌  ██▏   █     ▏      ← runs dry by G4        │
│ Our top                  ████  ███▌  ███   ██▌                            │
├────────────────────────────────────────────────────────────────────────────┤
│ Recommended now                                                            │
│ ▸ Ban Taliyah            opp mid: 3 of top-4 comfort champs used/banned    │
│                          after this → expected opp mid comfort G4: −38%    │
│ ▸ Save Rumble for G3+    our top comfort #1; opp banned it 2/17 games      │
└────────────────────────────────────────────────────────────────────────────┘
```

## 8. Architecture and stack *(builder's call, owner delegated the stack)*

```
$STL_DATA_DIR (data clone, read-only)
      │  F-1 ingest (Python, zstandard streaming)
      ▼
.cache/planner.duckdb  (git-ignored)  ◄── DataGrip for exploration, saved .sql in repo
      │
      ▼
Python package `planner` — profiles (F-2), rules (F-4), model (F-5), simulator (F-6), LLM (F-10/11)
      │  FastAPI JSON API
      ▼
Web UI — React + TypeScript (Vite), served as static files by the same FastAPI process
```

- **Python 3.12+** managed by `uv`. Libraries: DuckDB, zstandard, FastAPI, pydantic, numpy,
  scikit-learn (F-5 re-ranker only), pytest.
- **Frontend:** React + TypeScript + Vite and a component library (builder picks), with Vitest.
  The built bundle is served by FastAPI, so judges run a single process.
- **One-command run:** `uv run planner setup --data <path>` (ingest + train), then `uv run planner serve`.
  A `docker compose` alternative is optional (builder's call).
- **Config:** `STL_DATA_DIR` env var, default `../stl-hackathon-2026-grid-starter`. The data clone currently
  sits at `./data` inside this repo (git-ignored). Moving it to the default sibling path is recommended.
- **Repo layout** (indicative): `backend/` (Python), `frontend/`, `docs/`, `sql/` (DataGrip queries),
  `.idea/`, `.junie/`, `.air/`.

## 9. JetBrains tool plan

The "Technological implementation" criterion scores how well JetBrains tools are used, so tool use
must be real and visible.

| Tool | Role in this project | Evidence for judges |
|---|---|---|
| **PyCharm** | Backend, ingest, model, simulator. Test runner, debugger and profiler on the simulator hot path. Jupyter notebooks for data exploration and model evaluation. | `.idea/` run configurations; notebooks in `notebooks/` (outputs stripped of data). |
| **DataGrip** | Explore the DuckDB file; design and validate the SQL behind profiles and metrics. | `sql/` folder of named queries reused by the backend. |
| **WebStorm** | Frontend development, Vitest, and the debugger for the series board. | `.idea/` configs in `frontend/`. |
| **JetBrains Air** | Orchestrate coding agents (Junie, Claude) on plan tasks and review their diffs alongside the code. | `.air/` folder; screenshots and clips for the video and the bonus write-up. |
| **Junie** | Implement well-scoped plan tasks; project rules live in `.junie/guidelines.md`, mirroring this spec's constraints (especially C-2). | `.junie/` folder. |

**Tool availability and data access.** The owner has PyCharm, WebStorm, DataGrip and JetBrains Air
installed. Junie and the AI features are unlocked by the hackathon's All Products Pack + AI Ultimate codes.

The license allows AI tools to process the data (Section 4(c)) as long as training/retention
opt-out is enabled wherever offered. Week 1 setup therefore includes:
- turning on opt-out in Air, Junie and the Claude account/API used;
- recording that it was done in `docs/ai-workflow/`.

Agents may read the real data locally. Agent rules (`.junie/guidelines.md`, `AGENTS.md`) forbid
pasting data into commits, docs or prompts beyond small illustrative excerpts. A Claude API key is
needed only for F-10/F-11, which are optional.

The bonus prize (Best AI-Powered Workflow Story) is pursued from day one. Keep a dated log in
`docs/ai-workflow/` and turn it into `AI_SHOWCASE.md` plus a short video at the end.

## 10. Schedule

| Week | Dates | Milestone |
|---|---|---|
| 1 | Dec 03 – Dec 09 | Repo scaffold, tool setup (Air/Junie rules), F-1 ingest, DataGrip exploration, resolve data caveats |
| 2 | Dec 10 – Dec 16 | F-2 profiles, F-4 rules, F-5 model + evaluation, F-3 scout view (first UI) |
| 3 | Dec 17 – Dec 23 | F-6 simulator, F-7 plan view |
| 4 | Dec 24 – Dec 30 | F-8 series board + replay, F-9, F-10 |
| 5 | Dec 31 – Jan 06 | UI polish, judge-run test on a clean machine, stretch only if M/S are done |
| 6 | Jan 07 – Jan 11 | Video, description, methodology, AI_SHOWCASE; **submit Jan 11** |

**Cut line if behind:** drop X items first, then F-10, then F-9. F-1…F-8 are the product.

## 11. Left to the builder

- Final product name and visual identity (must not use Cloud9/Riot/GRID/JetBrains logos as branding).
- Exact comfort-score formula and decay constants, chosen with the evaluation data.
- The re-ranker model type for F-5, or none if the frequency model wins on hold-out.
- Monte-Carlo sample count and caching strategy, within the F-6 latency target.
- UI component library and styling.
- Whether to ship a `docker compose` alternative.
- How to handle the few in-series champion repeats found in the data (document what was found).
