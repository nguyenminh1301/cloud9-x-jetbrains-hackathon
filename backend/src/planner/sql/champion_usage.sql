-- Every pick and ban in valid games before $as_of, one row per action, with the league it was played in.
-- Parameter: $as_of (ISO timestamp). planner.next_action weights the rows by age and patch.
SELECT
    d.champion_id,
    d.action,
    s.league,
    epoch(g.started_at) AS started_epoch,
    g.patch
FROM draft_actions AS d
JOIN games AS g USING (game_id)
JOIN series AS s USING (series_id)
WHERE g.valid
  AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
ORDER BY g.started_at;
