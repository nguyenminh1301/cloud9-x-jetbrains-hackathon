-- The role each champion was played in, one row per pick in a valid game before $as_of.
-- Parameter: $as_of (ISO timestamp). Roles are inferred during ingest (decision 0001).
SELECT
    r.champion_id,
    r.role,
    epoch(g.started_at) AS started_epoch,
    g.patch
FROM roster AS r
JOIN games AS g USING (game_id)
WHERE g.valid
  AND r.role IN ('top', 'jungle', 'mid', 'bot', 'support')
  AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
ORDER BY g.started_at;
