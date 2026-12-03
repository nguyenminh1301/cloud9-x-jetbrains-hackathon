-- Every ban in a team's valid games before $as_of; by_team tells whether the team or its opponent banned.
-- Bans 1-6 are the first ban phase. Parameters: $team_id, $as_of, $since, $leagues, $patches.
SELECT
    d.champion_id,
    c.name AS champion_name,
    g.game_id,
    epoch(g.started_at) AS started_epoch,
    g.patch,
    d.seq,
    d.team_id = $team_id AS by_team
FROM draft_actions AS d
JOIN games AS g USING (game_id)
JOIN series AS s USING (series_id)
LEFT JOIN champions AS c USING (champion_id)
WHERE d.action = 'ban'
  AND $team_id IN (g.blue_team_id, g.red_team_id)
  AND g.valid
  AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
  AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
  AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
  AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
ORDER BY g.started_at, d.seq;
