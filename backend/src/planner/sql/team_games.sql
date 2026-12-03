-- The valid games a team played before $as_of; the denominator for ban rates.
-- Parameters: $team_id, $as_of, $since, $leagues, $patches (see team_role_pool.sql).
SELECT
    g.game_id,
    epoch(g.started_at) AS started_epoch,
    g.patch
FROM games AS g
JOIN series AS s USING (series_id)
WHERE $team_id IN (g.blue_team_id, g.red_team_id)
  AND g.valid
  AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
  AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
  AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
  AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
ORDER BY g.started_at;
