-- One row per (game, champion the team picked) for the valid games a team played before $as_of, with who took
-- the game's first void grub, first dragon of any element, Rift Herald and first tower. Games without a roster
-- row still return one row with a NULL champion. objectives.team_id is the team that took the objective or
-- destroyed the tower. Dragons are the targets ending in "Drake", so the elder dragon is not a first drake.
-- Parameters: $team_id, $as_of, $since, $leagues, $patches (see team_games.sql).
WITH team_games AS (
    SELECT
        g.game_id,
        g.blue_team_id = $team_id AS is_blue,
        g.winner_team_id = $team_id AS won
    FROM games AS g
    JOIN series AS s USING (series_id)
    WHERE $team_id IN (g.blue_team_id, g.red_team_id)
      AND g.valid
      AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
      AND ($since IS NULL OR g.started_at >= CAST($since AS TIMESTAMPTZ))
      AND (len(CAST($leagues AS VARCHAR[])) = 0 OR list_contains(CAST($leagues AS VARCHAR[]), s.league))
      AND (len(CAST($patches AS VARCHAR[])) = 0 OR list_contains(CAST($patches AS VARCHAR[]), g.patch))
),
firsts AS (
    SELECT
        o.game_id,
        arg_min(o.team_id, o.game_time_s) FILTER (WHERE o.target LIKE 'voidGrub%') AS first_grubs_team,
        arg_min(o.team_id, o.game_time_s) FILTER (WHERE o.target LIKE '%Drake') AS first_drake_team,
        arg_min(o.team_id, o.game_time_s) FILTER (WHERE o.target = 'riftHerald') AS first_herald_team,
        arg_min(o.team_id, o.game_time_s) FILTER (WHERE o.kind = 'player-destroyed-tower') AS first_tower_team,
        min(o.game_time_s) FILTER (WHERE o.kind = 'player-destroyed-tower') AS first_tower_time_s,
        min(o.game_time_s) FILTER (WHERE o.target LIKE '%Drake' AND o.team_id = $team_id) AS own_first_drake_time_s
    FROM objectives AS o
    WHERE o.game_id IN (SELECT game_id FROM team_games)
    GROUP BY o.game_id
),
picks AS (
    SELECT DISTINCT game_id, champion_id
    FROM roster
    WHERE team_id = $team_id AND champion_id IS NOT NULL
)
SELECT
    tg.game_id,
    tg.is_blue,
    tg.won,
    f.first_grubs_team,
    f.first_drake_team,
    f.first_herald_team,
    f.first_tower_team,
    f.first_tower_time_s,
    f.own_first_drake_time_s,
    p.champion_id,
    c.name AS champion_name
FROM team_games AS tg
LEFT JOIN firsts AS f USING (game_id)
LEFT JOIN picks AS p USING (game_id)
LEFT JOIN champions AS c USING (champion_id)
ORDER BY tg.game_id, p.champion_id;
