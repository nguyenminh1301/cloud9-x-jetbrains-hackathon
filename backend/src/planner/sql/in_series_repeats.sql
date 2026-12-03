-- Champions picked in more than one valid game of the same series.
-- Hard Fearless forbids this, so every row is a data glitch or a rule variant worth looking at.
SELECT
    g.series_id,
    d.champion_id,
    max(d.game_id) AS game_id,
    string_agg(DISTINCT d.game_id, ', ' ORDER BY d.game_id) AS game_ids
FROM draft_actions AS d
JOIN games AS g USING (game_id)
WHERE d.action = 'pick' AND g.valid
GROUP BY g.series_id, d.champion_id
HAVING count(DISTINCT d.game_id) > 1
ORDER BY g.series_id, d.champion_id;
