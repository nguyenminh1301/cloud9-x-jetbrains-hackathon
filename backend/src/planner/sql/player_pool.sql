-- Every champion one player played in valid games before $as_of, for any team, one row per game.
-- Parameters: $player_id, $as_of, $since, $leagues, $patches (see team_role_pool.sql).
SELECT
    r.champion_id,
    c.name AS champion_name,
    g.game_id,
    epoch(g.started_at) AS started_epoch,
    g.patch,
    g.winner_team_id = r.team_id AS won
FROM roster AS r
JOIN games AS g USING (game_id)
JOIN series AS s USING (series_id)
LEFT JOIN champions AS c USING (champion_id)
WHERE r.player_id = $player_id
  AND g.valid
  AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
  AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
  AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
  AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
ORDER BY g.started_at;
