# Early-Game Map Implementation Plan

| Field | Value |
|---|---|
| Status | Approved (2026-12-06) |
| Date | 2026-12-06 |
| Owner | Project owner (solo entrant) |
| Related | Spec `docs/superpowers/specs/2026-12-06-early-game-map-design.md` (F-18) |

**Goal:** Show where a team fights in the first 15 minutes, and where and when its jungler first ganks. This adds a new `kills` table built at setup, a profile route, a Scout box and a section in the opponent dossier.

**Architecture:** The pattern follows objectives and map tempo:
- The ingest adds a `kills` table.
- `planner.early_game` holds the SQL and a thin Python layer, served by FastAPI.
- The frontend draws the map as SVG and reuses the same component in Scout and in the dossier.

## Global Constraints

- **Window:** kills from 0 to 900 s count for the fight map and the region shares. Kills from 0 to 480 s count for the jungler's first gank. Only valid games before `as_of` count, with the `ProfileQuery` filters applied.
- **Coordinates and regions:**
  - `x` and `y` are stored normalized to 0–1 by the game's map bounds.
  - When the team played red, its points are mirrored with `(1 − v, 1 − u)` (a reflection across the anti-diagonal, so top stays top and the dragon stays on the bottom side).
  - Regions are decided by the first matching rule:

    | Region | Rule |
    |---|---|
    | base | `u + v < 0.30` or `u + v > 1.70` |
    | top | `u < 0.15` or `v > 0.85` |
    | bot | `v < 0.15` or `u > 0.85` |
    | mid | `|u − v| < 0.10` |
    | jungle | everything else |
- **The team's jungler** is the roster player with role `jungle` in that game.
- **Assisters** are the killer's teammates whose kill-assist counter increased in the same event.
- **Point cap:** at most 4,000 points per response; above that, every k-th point in time order, with `points_total` for the count before sampling.
- **Language:** catalogue strings never contain digits. Every new key goes into all six locales.
- **Data:** tests use hand-written fixtures only. No GRID data goes into the repository.
- **Commits:** one line each, with a CHANGELOG bullet per logical change and no AI attribution outside the allowed files.

## Review Focus

1. **Rolled-back kills** (`player-!killed-player`) must not stay in the table. *(Task 1)*
2. **A kill without a position** keeps its row with null coordinates. It counts for first blood but not for the map or the regions. *(Task 1, Task 2)*
3. **Red-side mirroring.** The same fight seen from both teams lands in the same region. *(Task 2: `test_red_side_is_mirrored`)*
4. **A game with no jungler kill before 8:00** counts in the "no early gank" line, not in any region. *(Task 2)*
5. **The dossier's print length.** It stays at two pages or fewer with the new section. *(Task 3: checked by the controller)*

## Branches and pull requests

| PR | Branch | Tasks |
|---|---|---|
| 1 | `feat/ingest/record-kills-with-positions` | 1 and 2, plus the spec and this plan |
| 2 | `feat/web/show-the-early-game-map` | 3 |

### Task 1: Kills table at setup (ingest)

**Files:** Modify:
- `backend/src/planner/ingest/feeds.py`: add a `KillEvent` dataclass and parse kills in `handle`;
- `backend/src/planner/ingest/schema.sql`: the `kills` table from the spec;
- `backend/src/planner/ingest/build.py`: insert the kills and add a kill-count check to the setup report;
- `backend/tests/test_feeds.py` and `backend/tests/test_build.py` (or the closest existing test files);
- `CHANGELOG.md`.

**Interfaces:**
- `KillEvent(game_id, game_time_s, killer_player_id, killer_team_id, victim_player_id, victim_team_id, x: float | None, y: float | None, assister_ids: tuple[str, ...])`.
- `SessionResult` gains `kills: tuple[KillEvent, ...]`. It is filtered to the kept games, as `objectives` are.
- The setup report adds the number of games whose ingested kill count differs from the final box-score kills.

**Steps:**
- [ ] **Write failing tests on hand-written feed events** for:
  - a kill with both positions, where the victim position is used and normalized by the map size;
  - a kill with only the killer's position;
  - a kill with no position;
  - assisters taken from teammates' assist counters that rose in the same event, using the `seriesStateDelta` or the state that the existing parser already reads;
  - a rolled-back kill that is removed;
  - a kill in an invalid game that is dropped;
  - the schema row, written and read back.
- [ ] Run `uv run pytest`. Expected: FAIL.
- [ ] Implement.
- [ ] Run `uv run pytest`. Expected: PASS.
- [ ] Do not run `planner setup` on the real data. The controller runs it.
- [ ] Commit: `feat(ingest): record every kill with its position, time and assisters`.

### Task 2: Early-game profile and route (backend)

**Files:**
- Create `backend/src/planner/early_game.py`, `backend/src/planner/sql/team_early_game.sql` and `backend/tests/test_early_game.py`.
- Modify `api/app.py`, `api/models.py`, `backend/tests/test_api.py` and `CHANGELOG.md`.

**Interfaces:**
- `team_early_game(con, team_id, q: ProfileQuery) -> TeamEarlyGame | None`.
- `GET /api/teams/{team_id}/early-game?as_of=&since=&league=&patch=`. It returns 404 for an unknown team and 503 without a database.

```
TeamEarlyGameOut: team_id, games: int,
  points: list[KillPointOut]            # KillPointOut(u, v, kind: 'kill'|'death', game_time_s, region)
  first_blood: RateOut, first_blood_time_s: float | None   # median
  first_gank: list[RegionCountOut], first_gank_games: int, no_early_gank: int, first_gank_time_s: float | None
  kill_regions: list[RegionCountOut]    # RegionCountOut(region, count)
```

**Steps:**
- [ ] **Write failing tests on `tiny_db`** with `kills` rows covering:
  - region rules at their boundaries;
  - `test_red_side_is_mirrored`;
  - first blood rate and median time;
  - a jungler first gank as the killer;
  - a jungler first gank as an assister;
  - no early gank;
  - the 900 s and 480 s windows;
  - the as-of cut;
  - the point cap;
  - an empty window;
  - the route returning 404 and 503.
- [ ] Implement.
- [ ] Run `uv run pytest`. Expected: PASS.
- [ ] Commit: `feat(engine): profile where each team fights early and how its jungler opens`.

### Task 3: Early-game box in Scout and the dossier (frontend)

**Files:**
- Create `frontend/src/scout/EarlyGame.tsx` and its test.
- Modify `TeamColumn.tsx`, `frontend/src/dossier/DossierView.tsx`, `dossier.css`, `frontend/src/api/{types,client,hooks}.ts`, the six locale files and `CHANGELOG.md`.

**What it shows:**
- An "Early game" box per team, under Draft tendencies, with a `compact` prop.
- An SVG of 240×240 px:
  - a square map with a thin outline;
  - the three lanes, drawn as lines along the left and top edges, the diagonal, and the bottom and right edges;
  - the river, drawn as the other diagonal;
  - both bases, drawn as corner arcs;
  - kills as blue dots (`tokens.ours`) and deaths as orange dots (`tokens.theirs`), each with an opacity of 0.55.
- An accessible summary text, so the dots are not the only way to read the data.
- A legend.
- The lines:
  - "First blood: {{k}} of {{n}} games · median {{time}}";
  - the jungler's first gank as region shares;
  - "No kill involving the jungler before {{time}}: {{n}} games";
  - kill shares by region.
- The dossier adds the same box in compact mode after map tempo. The print layout places the map beside the lines.

**Steps:**
- [ ] **Write tests** that check:
  - the dots render with their kind;
  - the summary text;
  - "–" for an empty window;
  - the request uses the Scout filters;
  - the dossier includes the section;
  - the strings are translated, using a stub `vi` catalogue.
- [ ] Run `npm run typecheck`, `npm run test` and `npm run build`.
- [ ] Commit: `feat(web): show the early-game fight map and jungle openings`.
