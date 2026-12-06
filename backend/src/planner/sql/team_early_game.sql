-- Two kinds of rows for the valid games a team played before $as_of. A 'game' row per game carries the side the
-- team played and the players it fielded as jungler (roster role 'jungle'; NULL when the roster names none). A
-- 'kill' row per kill of that game carries the clock time, both teams, the positions already scaled to 0-1 (NULL
-- when the feed had none), the killer's assisters and ``seq``, the order the ingest wrote the kills in (the table
-- is only ever appended to, so rowid is that order). Windows and mirroring are applied in planner/early_game.py.
-- Parameters: $team_id, $as_of, $since, $leagues, $patches (see team_games.sql).
WITH team_games AS (
    SELECT
        g.game_id,
        g.blue_team_id = $team_id AS is_blue
    FROM games AS g
    JOIN series AS s USING (series_id)
    WHERE $team_id IN (g.blue_team_id, g.red_team_id)
      AND g.valid
      AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
      AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
      AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
      AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
),
junglers AS (
    SELECT game_id, list(DISTINCT player_id) AS jungler_ids
    FROM roster
    WHERE team_id = $team_id AND role = 'jungle' AND player_id IS NOT NULL
    GROUP BY game_id
)
SELECT
    'game' AS kind,
    tg.game_id,
    tg.is_blue,
    j.jungler_ids,
    NULL::DOUBLE AS game_time_s,
    NULL::VARCHAR AS killer_player_id,
    NULL::VARCHAR AS killer_team_id,
    NULL::VARCHAR AS victim_team_id,
    NULL::DOUBLE AS x,
    NULL::DOUBLE AS y,
    NULL::VARCHAR[] AS assister_ids,
    NULL::BIGINT AS seq
FROM team_games AS tg
LEFT JOIN junglers AS j USING (game_id)
UNION ALL
SELECT
    'kill' AS kind,
    k.game_id,
    tg.is_blue,
    NULL::VARCHAR[] AS jungler_ids,
    k.game_time_s,
    k.killer_player_id,
    k.killer_team_id,
    k.victim_team_id,
    k.x,
    k.y,
    k.assister_ids,
    k.rowid AS seq
FROM kills AS k
JOIN team_games AS tg USING (game_id)
ORDER BY kind, game_id, game_time_s, seq;
