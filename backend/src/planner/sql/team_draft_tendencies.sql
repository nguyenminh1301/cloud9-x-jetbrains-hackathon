-- Rows describing how a team drafted in the valid games it played before $as_of, tagged by the kind column:
--   'game'       one row per game the team played; drafted_first tells whether the team opened the draft
--                (games.first_team_id alone; NULL when that is unknown).
--   'first_pick' the champion of the team's first pick action in the game; NULL when that pick is unidentified.
--   'last_pick'  the champion of the team's final pick action in the game; NULL when that pick is unidentified.
--   'played'     one row per (game, player, role, champion) of the team's roster, including a NULL role.
-- Games without any pick action have no 'first_pick' or 'last_pick' row.
-- Parameters: $team_id, $as_of, $since, $leagues, $patches (see team_games.sql).
WITH team_games AS (
    SELECT
        g.game_id,
        g.winner_team_id = $team_id AS won,
        g.first_team_id = $team_id AS drafted_first
    FROM games AS g
    JOIN series AS s USING (series_id)
    WHERE $team_id IN (g.blue_team_id, g.red_team_id)
      AND g.valid
      AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
      AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
      AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
      AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
),
pick_ends AS (
    SELECT
        d.game_id,
        first(d.champion_id ORDER BY d.seq) AS first_champion_id,
        last(d.champion_id ORDER BY d.seq) AS last_champion_id
    FROM draft_actions AS d
    WHERE d.game_id IN (SELECT game_id FROM team_games)
      AND d.team_id = $team_id
      AND d.action = 'pick'
    GROUP BY d.game_id
),
rows AS (
    SELECT
        'game' AS kind, tg.game_id, tg.drafted_first, tg.won,
        CAST(NULL AS VARCHAR) AS player_id, CAST(NULL AS VARCHAR) AS role, CAST(NULL AS VARCHAR) AS champion_id
    FROM team_games AS tg
    UNION ALL
    SELECT 'first_pick', tg.game_id, tg.drafted_first, tg.won, NULL, NULL, pe.first_champion_id
    FROM team_games AS tg
    JOIN pick_ends AS pe USING (game_id)
    UNION ALL
    SELECT 'last_pick', tg.game_id, tg.drafted_first, tg.won, NULL, NULL, pe.last_champion_id
    FROM team_games AS tg
    JOIN pick_ends AS pe USING (game_id)
    UNION ALL
    SELECT DISTINCT 'played', tg.game_id, tg.drafted_first, tg.won, r.player_id, r.role, r.champion_id
    FROM team_games AS tg
    JOIN roster AS r USING (game_id)
    WHERE r.team_id = $team_id AND r.champion_id IS NOT NULL
)
SELECT
    rows.kind,
    rows.game_id,
    rows.drafted_first,
    rows.won,
    rows.player_id,
    p.name AS player_name,
    rows.role,
    rows.champion_id,
    c.name AS champion_name
FROM rows
LEFT JOIN champions AS c ON c.champion_id = rows.champion_id
LEFT JOIN players AS p ON p.player_id = rows.player_id
ORDER BY rows.game_id, rows.kind, rows.player_id, rows.champion_id;
