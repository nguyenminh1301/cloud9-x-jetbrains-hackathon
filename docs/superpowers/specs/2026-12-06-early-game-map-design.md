# Early-Game Map — Design

| Field | Value |
|---|---|
| Status | Approved (2026-12-06) |
| Date | 2026-12-06 |
| Owner | Project owner (solo entrant) |
| Related | Main spec `2026-12-03-fearless-series-planner-design.md` (§3 non-goals, §5 data facts, F-9); dossier spec `2026-12-06-opponent-dossier-and-draft-tendencies-design.md` (F-17) |

## 1. Intent

The hackathon brief names "automate macro scouting" first. The app's macro layer, map tempo (F-9), counts objectives. It does not show *where* a team fights early or *how* its jungler opens the game. Coaches ask those two questions before every series:

- Where does this team pick fights in the first 15 minutes?
- Which lane does their jungler gank first, and when?

The GRID feed records every kill with the game clock, the positions of the killer and the victim, and each player's assist counter. That is enough to answer both questions. The owner chose this feature on 2026-12-06.

This narrows the main spec's non-goal "deep macro analysis (vision, rotations, wave states)". The feature uses kill events only, not vision or movement tracking. The narrowing is recorded here instead of in a decision record, because the main spec already lists kill positions as available data (§5).

## 2. Goals and non-goals

### Goals

- **F-18 Early-game map.** For a team, over the same window and filters as the pool, show:
  - **Fight map.** Every kill in the first 15:00 of its games, drawn on a simple outline of Summoner's Rift:
    - kills by the team in blue;
    - deaths of the team in orange.

    The positions are mirrored so the team always plays from the bottom-left (blue) corner, which makes games on both sides comparable.
  - **First blood:** the share of games in which the team got first blood ("k of n"), and the median game time of first blood.
  - **Jungler's first gank:** for the team's jungler in each game, the first kill before 8:00 in which the jungler was the killer or an assister.
    - The share of these by region: top, mid, bot, or their own jungle and river.
    - The median time.
    - A line counting the games with no jungler kill before 8:00.
  - **Region shares.** The share of the team's kills before 15:00 in each region.
- **Scout:** an "Early game" box under Draft tendencies, for each team.
- **Dossier:** an "Early game" section after map tempo, in compact form.

### Non-goals

- Heatmaps or density estimates. With roughly 100 to 150 games per team, plain dots are honest and readable.
- Vision, wards, rotations or wave states. The data has no ward events.
- Riot map images. The outline is drawn as simple SVG (lanes, river and bases), so there is no asset licensing question.

## 3. Approaches

| Approach | Outcome |
|---|---|
| Ingest kills into a `kills` table during `planner setup`, then profile them with SQL | **Chosen.** It is the same pattern as objectives and map tempo, and it is fast at request time. |
| Read the feeds at request time | Rejected. Too slow, and the data clone would then be needed while the app runs. |
| Show heatmaps on a Riot minimap image | Rejected. It needs smoothing choices and an asset licence. |

## 4. What gets built

### Ingest

A new `kills` table:

| Column | Meaning |
|---|---|
| `game_id` | The game the kill happened in |
| `game_time_s` | Game clock at the kill, in seconds |
| `killer_player_id`, `killer_team_id` | Who got the kill |
| `victim_player_id`, `victim_team_id` | Who died |
| `x`, `y` | Victim position, scaled to 0–1 by the game's map bounds |
| `assister_ids VARCHAR[]` | The killer's teammates whose kill-assist counter rose in the same event |

Rules for filling it:
- The source is `player-killed-player` events.
- Rolled-back events (`player-!killed-player`) and invalid games are handled exactly as objectives are.
- The table is rebuilt by `planner setup`.
- *Builder's call:* the victim's position marks where the fight was. When the victim's position is missing, the killer's position is used. When both are missing, the row is still kept, with null coordinates.

### Regions

Positions are normalized to `u = x / size` and `v = y / size`. The blue base is at (0, 0) and the red base at (1, 1). Positions on the red side are mirrored with `(u, v) → (1 − v, 1 − u)`, a reflection across the anti-diagonal that keeps lanes, dragon and Baron on their own sides so the team is always blue. The first matching rule gives the region:

| Region | Rule |
|---|---|
| Base | `u + v < 0.30` or `u + v > 1.70` |
| Top | `u < 0.15` or `v > 0.85` |
| Bot | `v < 0.15` or `u > 0.85` |
| Mid | `|u − v| < 0.10` |
| Jungle and river | everything else |

*Builder's call:* these simple geometric rules are documented and tested. They are not calibrated against the real map.

### Profile and API

- The profile lives in `planner.early_game` and uses the same filters as `ProfileQuery`.
- It is served at `GET /api/teams/{id}/early-game`.
- At most 4,000 points are returned; above that, every k-th point in time order is kept, so early and late fights both stay, and `points_total` gives the count before sampling.

### UI

The Scout box and the dossier section show:
- an SVG map at 240×240 px with the dots;
- a legend;
- the first-blood line;
- a list of jungler first-gank regions;
- the region shares.

All strings are translated in six languages.

## 5. Constraints

- GRID data boundary (`.claude/rules/base.md` §3):
  - The `kills` table lives only in `.cache/`.
  - Tests use hand-written fixtures.
  - No positions go into docs or catalogues.
- Catalogue strings never contain digits.
- The setup time may grow by at most 20 %, measured on the owner's machine.

## 6. Done criteria

- `planner setup` fills `kills` for every valid game. The kill count per game matches the box-score kills in at least 98 % of games. The rest are rollbacks or gaps, and the setup report lists them.
- `GET /api/teams/{id}/early-game` answers in under 0.5 s.
- Scout and the dossier show the box for Cloud9 Kia and Team Liquid Alienware. The dossier still prints in two pages or fewer.
- All checks pass.
